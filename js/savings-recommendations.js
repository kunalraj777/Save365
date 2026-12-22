(function (global) {
  "use strict";

  const UNREACHABLE = 0xffff;
  const CHECKPOINT_SIZE = 24;
  const STRATEGIES = Object.freeze([
    "best-match",
    "larger-amounts",
    "complete-more-days"
  ]);
  const STRATEGY_LABELS = Object.freeze({
    "best-match": "Best budget match",
    "larger-amounts": "Larger amounts first",
    "complete-more-days": "Complete more amounts"
  });

  function createState(capacity, strategy) {
    const state = {
      counts: new Uint16Array(capacity + 1)
    };
    state.counts.fill(UNREACHABLE);
    state.counts[0] = 0;
    if (strategy === "larger-amounts") {
      state.priorities = new Uint32Array(capacity + 1);
    }
    return state;
  }

  function cloneState(state) {
    return {
      counts: state.counts.slice(),
      priorities: state.priorities ? state.priorities.slice() : null
    };
  }

  function isBetter(strategy, candidateCount, candidatePriority, currentCount, currentPriority) {
    if (currentCount === UNREACHABLE) {
      return true;
    }
    if (strategy === "complete-more-days") {
      return candidateCount > currentCount;
    }
    if (strategy === "larger-amounts") {
      return candidatePriority > currentPriority
        || (candidatePriority === currentPriority && candidateCount < currentCount);
    }
    return candidateCount < currentCount;
  }

  function addAmount(state, amount, capacity, strategy) {
    const amountPriority = amount * amount;
    for (let subtotal = capacity; subtotal >= amount; subtotal -= 1) {
      const previousCount = state.counts[subtotal - amount];
      if (previousCount === UNREACHABLE) {
        continue;
      }

      const candidateCount = previousCount + 1;
      const candidatePriority = state.priorities
        ? state.priorities[subtotal - amount] + amountPriority
        : 0;
      if (isBetter(
        strategy,
        candidateCount,
        candidatePriority,
        state.counts[subtotal],
        state.priorities ? state.priorities[subtotal] : 0
      )) {
        state.counts[subtotal] = candidateCount;
        if (state.priorities) {
          state.priorities[subtotal] = candidatePriority;
        }
      }
    }
  }

  function didImprove(strategy, before, after, subtotal) {
    if (after.counts[subtotal] === UNREACHABLE) {
      return false;
    }
    return isBetter(
      strategy,
      after.counts[subtotal],
      after.priorities ? after.priorities[subtotal] : 0,
      before.counts[subtotal],
      before.priorities ? before.priorities[subtotal] : 0
    );
  }

  function optimizeCombination(pendingAmounts, budget, strategy = "best-match") {
    if (!Array.isArray(pendingAmounts)
      || !Number.isSafeInteger(budget)
      || budget < 1
      || !STRATEGIES.includes(strategy)) {
      return null;
    }

    const seen = new Set();
    const amounts = [];
    pendingAmounts.forEach((amount) => {
      if (Number.isInteger(amount) && amount >= 1 && amount <= 366 && !seen.has(amount)) {
        seen.add(amount);
        amounts.push(amount);
      }
    });
    amounts.sort((first, second) => strategy === "larger-amounts"
      ? second - first
      : first - second);
    if (!amounts.length) {
      return null;
    }

    const availableTotal = amounts.reduce((total, amount) => total + amount, 0);
    const capacity = Math.min(budget, availableTotal);
    const usableAmounts = amounts.filter((amount) => amount <= capacity);
    if (!usableAmounts.length) {
      return null;
    }

    if (capacity === availableTotal) {
      const selectedAmounts = amounts.slice().sort((first, second) => first - second);
      return {
        strategy,
        strategyLabel: STRATEGY_LABELS[strategy],
        amounts: selectedAmounts,
        total: availableTotal,
        transactionCount: selectedAmounts.length,
        unusedBudget: budget - availableTotal
      };
    }

    const state = createState(capacity, strategy);
    const checkpoints = new Map([[0, cloneState(state)]]);

    usableAmounts.forEach((amount, index) => {
      addAmount(state, amount, capacity, strategy);
      const completedItems = index + 1;
      if (completedItems % CHECKPOINT_SIZE === 0 || completedItems === usableAmounts.length) {
        checkpoints.set(completedItems, cloneState(state));
      }
    });

    let target = capacity;
    while (target > 0 && state.counts[target] === UNREACHABLE) {
      target -= 1;
    }
    if (target === 0) {
      return null;
    }

    const selectedAmounts = [];
    let remainingSubtotal = target;
    let blockEnd = usableAmounts.length;
    while (blockEnd > 0) {
      const blockStart = Math.floor((blockEnd - 1) / CHECKPOINT_SIZE) * CHECKPOINT_SIZE;
      const startState = checkpoints.get(blockStart);
      if (!startState) {
        throw new Error("Recommendation reconstruction checkpoint is missing.");
      }

      const states = [cloneState(startState)];
      const blockState = cloneState(startState);
      for (let index = blockStart; index < blockEnd; index += 1) {
        addAmount(blockState, usableAmounts[index], capacity, strategy);
        states.push(cloneState(blockState));
      }

      for (let index = blockEnd - 1; index >= blockStart; index -= 1) {
        const before = states[index - blockStart];
        const after = states[index - blockStart + 1];
        if (didImprove(strategy, before, after, remainingSubtotal)) {
          selectedAmounts.push(usableAmounts[index]);
          remainingSubtotal -= usableAmounts[index];
        }
      }
      blockEnd = blockStart;
    }

    if (remainingSubtotal !== 0 || selectedAmounts.length !== state.counts[target]) {
      throw new Error("Recommendation reconstruction did not match its calculated total.");
    }

    selectedAmounts.sort((first, second) => first - second);
    return {
      strategy,
      strategyLabel: STRATEGY_LABELS[strategy],
      amounts: selectedAmounts,
      total: target,
      transactionCount: selectedAmounts.length,
      unusedBudget: budget - target
    };
  }

  function generateRecommendations(pendingAmounts, budget, selectedStrategy = "best-match") {
    if (!STRATEGIES.includes(selectedStrategy)
      || !Number.isSafeInteger(budget)
      || budget < 1) {
      return [];
    }

    const strategyOrder = [
      selectedStrategy,
      ...STRATEGIES.filter((strategy) => strategy !== selectedStrategy)
    ];
    const seenCombinations = new Set();
    const recommendations = [];

    strategyOrder.forEach((strategy) => {
      const recommendation = optimizeCombination(pendingAmounts, budget, strategy);
      if (!recommendation) {
        return;
      }
      const key = recommendation.amounts.join(",");
      if (!seenCombinations.has(key)) {
        seenCombinations.add(key);
        recommendations.push(recommendation);
      }
    });

    return recommendations.slice(0, 3);
  }

  function suggestSurpriseAmount(pendingAmounts, budget, random = Math.random) {
    if (!Array.isArray(pendingAmounts) || !Number.isSafeInteger(budget) || budget < 1
      || typeof random !== "function") {
      return null;
    }
    const available = [...new Set(pendingAmounts)]
      .filter((amount) => Number.isInteger(amount) && amount >= 1 && amount <= 366 && amount <= budget);
    if (!available.length) {
      return null;
    }
    const choice = Math.floor(random() * available.length);
    return available[Math.min(Math.max(choice, 0), available.length - 1)];
  }

  function getChallengeInsights(year, transactions, today = new Date()) {
    if (!Number.isInteger(year) || !Array.isArray(transactions)) {
      throw new TypeError("A valid challenge year and transaction list are required.");
    }

    const calendar = global.Save365CalendarUtils;
    const daysInYear = calendar.getDaysInYear(year);
    const completedAmounts = new Set(
      transactions
        .filter((transaction) => Number.isInteger(transaction.amount)
          && transaction.amount >= 1
          && transaction.amount <= daysInYear)
        .map((transaction) => transaction.amount)
    );
    const month = today.getMonth() + 1;
    const monthLength = calendar.getDaysInMonth(year, month);
    const challengeDay = calendar.getMonthlyChallengeAmounts(year, month)[0]
      + Math.min(today.getDate(), monthLength) - 1;
    const annualGoal = daysInYear * (daysInYear + 1) / 2;
    const completedCount = completedAmounts.size;
    const tilePercent = completedCount / daysInYear * 100;
    const monthlyProgress = calendar.calculateMonthlyChallengeProgress(
      year,
      month,
      completedAmounts
    );
    const monthAmounts = calendar.getMonthlyChallengeAmounts(year, month);
    const monthStart = monthAmounts[0];
    const monthEnd = monthAmounts[monthAmounts.length - 1];
    const monthlyTarget = calendar.calculateMonthlyChallengeTarget(year, month);
    const completedValue = monthlyProgress.completedValue;
    const monthName = new Intl.DateTimeFormat("en-IN", { month: "long" }).format(
      new Date(2000, month - 1, 1)
    );
    const currency = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0
    });

    return [
      {
        label: "Challenge progress",
        text: `You've completed ${completedCount} of ${daysInYear} challenge amounts (${tilePercent.toFixed(1)}% of the tiles).`
      },
      {
        label: `${monthName} challenge amounts`,
        text: `Amounts ${monthStart}–${monthEnd} represent ${currency.format(monthlyTarget)}. Completed tiles in this range represent ${currency.format(completedValue)}.`
      },
      {
        label: "Calendar reference",
        text: `On this month and day in the selected challenge year, the cumulative target is ${currency.format(challengeDay * (challengeDay + 1) / 2)} of ${currency.format(annualGoal)}. This is a reference only; you can save any amount on any date.`
      }
    ];
  }

  global.Save365Recommendations = Object.freeze({
    STRATEGIES,
    STRATEGY_LABELS,
    optimizeCombination,
    generateRecommendations,
    suggestSurpriseAmount,
    getChallengeInsights
  });
})(window);
