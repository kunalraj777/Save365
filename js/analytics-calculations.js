(function (global) {
  "use strict";

  const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

  function isLeapYear(year) {
    return global.Save365App.isLeapYear(year);
  }

  function getDaysInYear(year) {
    return global.Save365App.getDaysInYear(year);
  }

  function getAnnualGoal(year) {
    return global.Save365App.calculateAnnualGoal(year);
  }

  function createUTCDate(year, monthIndex, day) {
    const date = new Date(0);
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCFullYear(year, monthIndex, day);
    return date;
  }

  function getLocalDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function getDayOfYear(date) {
    const start = createUTCDate(date.getFullYear(), 0, 1);
    const selected = createUTCDate(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.floor((selected.getTime() - start.getTime()) / DAY_IN_MILLISECONDS) + 1;
  }

  function getDateKeyParts(dateKey) {
    const [year, month, day] = dateKey.split("-").map(Number);
    return { year, month, day };
  }

  function dateKeyFromYearDay(year, dayOfYear) {
    const date = createUTCDate(year, 0, dayOfYear);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }

  function getChallengeTransactions(transactions, year) {
    return transactions.filter((transaction) => transaction.challengeYear === year);
  }

  function getTransactionTotal(transactions) {
    return transactions.reduce((total, transaction) => total + transaction.amount, 0);
  }

  function getActiveDayCount(transactions) {
    return new Set(transactions.map((transaction) => transaction.savingsDate)).size;
  }

  function getMonthlyTotals(transactions, year) {
    const totals = Array(12).fill(0);
    transactions.forEach((transaction) => {
      const { year: actualYear, month } = getDateKeyParts(transaction.savingsDate);
      if (actualYear === year) {
        totals[month - 1] += transaction.amount;
      }
    });
    return totals;
  }

  function getOutOfYearBreakdown(transactions, year) {
    const years = new Map();
    transactions.forEach((transaction) => {
      const { year: actualYear } = getDateKeyParts(transaction.savingsDate);
      if (actualYear === year) {
        return;
      }
      if (!years.has(actualYear)) {
        years.set(actualYear, { year: actualYear, total: 0, count: 0 });
      }
      const group = years.get(actualYear);
      group.total += transaction.amount;
      group.count += 1;
    });
    return [...years.values()].sort((first, second) => second.year - first.year);
  }

  function getMonthlyPerformance(transactions, year, today) {
    const monthlyTransactions = Array.from({ length: 12 }, () => []);
    transactions.forEach((transaction) => {
      const { year: actualYear, month } = getDateKeyParts(transaction.savingsDate);
      if (actualYear === year) {
        monthlyTransactions[month - 1].push(transaction);
      }
    });

    return monthlyTransactions.map((monthTransactions, index) => {
      const month = index + 1;
      const total = getTransactionTotal(monthTransactions);
      const previousTotal = index === 0
        ? null
        : getTransactionTotal(monthlyTransactions[index - 1]);
      const monthStart = createUTCDate(year, index, 1);
      const monthStatus = year < today.getFullYear()
        || (year === today.getFullYear() && month < today.getMonth() + 1)
        ? "elapsed"
        : year > today.getFullYear()
          || (year === today.getFullYear() && month > today.getMonth() + 1)
          ? "future"
          : "current";
      let growthType = "not-applicable";
      let growthPercent = null;

      if (previousTotal !== null) {
        if (previousTotal === 0 && total > 0) {
          growthType = "new-savings";
        } else if (previousTotal > 0) {
          growthType = "percentage";
          growthPercent = ((total - previousTotal) / previousTotal) * 100;
        }
      }

      return {
        month,
        label: new Intl.DateTimeFormat("en-IN", { month: "long" }).format(monthStart),
        total,
        transactionCount: monthTransactions.length,
        activeDays: getActiveDayCount(monthTransactions),
        averagePerActiveDay: monthTransactions.length
          ? total / getActiveDayCount(monthTransactions)
          : 0,
        contributionPercent: getAnnualGoal(year) ? total / getAnnualGoal(year) * 100 : 0,
        previousTotal,
        growthType,
        growthPercent,
        status: monthStatus,
        isIncomplete: monthStatus === "current"
      };
    });
  }

  function getYearlyComparisonData(transactions, years) {
    const byYear = new Map();
    transactions.forEach((transaction) => {
      if (!byYear.has(transaction.challengeYear)) {
        byYear.set(transaction.challengeYear, []);
      }
      byYear.get(transaction.challengeYear).push(transaction);
    });

    return [...new Set(years)]
      .filter((year) => byYear.has(year))
      .sort((first, second) => second - first)
      .map((year) => {
        const yearTransactions = byYear.get(year);
        const goal = getAnnualGoal(year);
        const total = getTransactionTotal(yearTransactions);
        return {
          year,
          total,
          goal,
          completionPercent: goal ? Math.min((total / goal) * 100, 100) : 0,
          completedAmounts: yearTransactions.length,
          remainingSavings: Math.max(goal - total, 0)
        };
      });
  }

  function buildHeatmapData(transactions, year, today = new Date()) {
    const dailyTotals = new Map();
    transactions.forEach((transaction) => {
      if (!transaction.savingsDate.startsWith(`${year}-`)) {
        return;
      }
      const current = dailyTotals.get(transaction.savingsDate) || { total: 0, count: 0 };
      current.total += transaction.amount;
      current.count += 1;
      dailyTotals.set(transaction.savingsDate, current);
    });

    const days = getDaysInYear(year);
    const firstWeekday = createUTCDate(year, 0, 1).getUTCDay();
    const cells = [];

    for (let index = 0; index < firstWeekday; index += 1) {
      cells.push({ isPlaceholder: true, weekday: index, week: 0 });
    }

    for (let day = 1; day <= days; day += 1) {
      const dateKey = dateKeyFromYearDay(year, day);
      const daily = dailyTotals.get(dateKey) || { total: 0, count: 0 };
      const future = dateKey > getLocalDateKey(today);
      cells.push({
        dateKey,
        dayOfYear: day,
        weekday: (firstWeekday + day - 1) % 7,
        week: Math.floor((firstWeekday + day - 1) / 7),
        total: daily.total,
        transactionCount: daily.count,
        isFuture: future,
        isToday: dateKey === getLocalDateKey(today),
        isPlaceholder: false
      });
    }

    const months = Array.from({ length: 12 }, (_, index) => {
      const firstDay = createUTCDate(year, index, 1);
      const dayOfYear = Math.floor(
        (firstDay.getTime() - createUTCDate(year, 0, 1).getTime()) / DAY_IN_MILLISECONDS
      ) + 1;
      return {
        month: index + 1,
        label: new Intl.DateTimeFormat("en-IN", { month: "short" }).format(firstDay),
        week: Math.floor((firstWeekday + dayOfYear - 1) / 7)
      };
    });

    return { cells, months, weekCount: Math.ceil((firstWeekday + days) / 7) };
  }

  function buildCumulativeSeries(transactions, year, interval, today = new Date()) {
    const totalDays = getDaysInYear(year);
    const annualGoal = getAnnualGoal(year);
    const allDailyTotals = new Map();
    transactions.forEach((transaction) => {
      const { year: actualYear } = getDateKeyParts(transaction.savingsDate);
      if (actualYear !== year) {
        return;
      }
      allDailyTotals.set(
        transaction.savingsDate,
        (allDailyTotals.get(transaction.savingsDate) || 0) + transaction.amount
      );
    });

    const elapsedDays = year < today.getFullYear()
      ? totalDays
      : year > today.getFullYear()
        ? 0
        : getDayOfYear(today);
    const cutoffDay = year < today.getFullYear() ? totalDays : elapsedDays;
    const actualByDay = Array(totalDays + 1).fill(0);
    let runningTotal = 0;
    for (let day = 1; day <= totalDays; day += 1) {
      runningTotal += allDailyTotals.get(dateKeyFromYearDay(year, day)) || 0;
      actualByDay[day] = runningTotal;
    }

    const periods = [];
    if (interval === "daily") {
      for (let day = 1; day <= totalDays; day += 1) {
        periods.push({ endDay: day, startDay: day, dateKey: dateKeyFromYearDay(year, day) });
      }
    } else if (interval === "weekly") {
      for (let startDay = 1; startDay <= totalDays; startDay += 7) {
        const endDay = Math.min(startDay + 6, totalDays);
        periods.push({
          startDay,
          endDay,
          dateKey: dateKeyFromYearDay(year, endDay)
        });
      }
    } else {
      for (let month = 0; month < 12; month += 1) {
        const endDay = Math.min(
          totalDays,
          Math.floor((createUTCDate(year, month + 1, 0).getTime()
            - createUTCDate(year, 0, 1).getTime()) / DAY_IN_MILLISECONDS) + 1
        );
        const startDay = Math.floor(
          (createUTCDate(year, month, 1).getTime()
            - createUTCDate(year, 0, 1).getTime()) / DAY_IN_MILLISECONDS
        ) + 1;
        periods.push({ startDay, endDay, dateKey: dateKeyFromYearDay(year, endDay) });
      }
    }

    const labels = [];
    const actual = [];
    const expected = [];
    const dateLabels = [];
    periods.forEach((period) => {
      const { month, day } = getDateKeyParts(period.dateKey);
      const date = createUTCDate(year, month - 1, day);
      const endDay = Math.min(period.endDay, cutoffDay);
      const hasActual = period.startDay <= cutoffDay;
      actual.push(hasActual ? actualByDay[endDay] : null);
      expected.push(annualGoal * period.endDay / totalDays);
      dateLabels.push(period.dateKey);

      if (interval === "daily") {
        labels.push(new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date));
      } else if (interval === "weekly") {
        const startDate = getDateKeyParts(dateKeyFromYearDay(year, period.startDay));
        labels.push(new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
          createUTCDate(year, startDate.month - 1, startDate.day)
        ));
      } else {
        labels.push(new Intl.DateTimeFormat("en-IN", { month: "short" }).format(date));
      }
    });

    return { labels, actual, expected, dateLabels, elapsedDays, totalDays };
  }

  function getForecast(transactions, year, today = new Date()) {
    const challengeTransactions = getChallengeTransactions(transactions, year);
    const goal = getAnnualGoal(year);
    const totalSaved = getTransactionTotal(challengeTransactions);
    const remainingSavings = Math.max(goal - totalSaved, 0);
    const totalDays = getDaysInYear(year);
    const calendarYear = today.getFullYear();
    const elapsedDays = year < calendarYear
      ? totalDays
      : year > calendarYear
        ? 0
        : getDayOfYear(today);
    const remainingDays = Math.max(totalDays - elapsedDays, 0);
    const todayKey = getLocalDateKey(today);
    const inYearToDate = challengeTransactions.filter((transaction) => (
      transaction.savingsDate.startsWith(`${year}-`)
      && transaction.savingsDate <= todayKey
    ));
    const observedTotal = getTransactionTotal(inYearToDate);
    const observedActiveDays = getActiveDayCount(inYearToDate);
    const averagePerElapsedDay = elapsedDays ? observedTotal / elapsedDays : null;
    const requiredPerRemainingDay = remainingDays
      ? remainingSavings / remainingDays
      : null;
    const isComplete = remainingSavings === 0;
    const hasEnoughHistory = elapsedDays >= 7 && observedActiveDays >= 3;
    const isCurrentYear = year === calendarYear;
    const isPastYear = year < calendarYear;
    const isFutureYear = year > calendarYear;
    let projectedYearEndSavings = null;
    let estimatedShortfall = null;
    let status = "insufficient-data";

    if (isComplete) {
      projectedYearEndSavings = goal;
      estimatedShortfall = 0;
      status = "complete";
    } else if (isFutureYear) {
      status = "future-year";
    } else if (isPastYear) {
      status = "past-year";
    } else if (remainingDays === 0) {
      projectedYearEndSavings = Math.min(totalSaved, goal);
      estimatedShortfall = remainingSavings;
      status = "year-ended";
    } else if (hasEnoughHistory) {
      projectedYearEndSavings = Math.min(
        goal,
        totalSaved + averagePerElapsedDay * remainingDays
      );
      estimatedShortfall = Math.max(goal - projectedYearEndSavings, 0);
      status = "estimate-available";
    }

    return {
      year,
      goal,
      totalSaved,
      remainingSavings,
      totalDays,
      elapsedDays,
      remainingDays,
      observedTotal,
      observedActiveDays,
      averagePerElapsedDay,
      requiredPerRemainingDay,
      projectedYearEndSavings,
      estimatedShortfall,
      hasEnoughHistory,
      isComplete,
      isCurrentYear,
      isPastYear,
      isFutureYear,
      status
    };
  }

  function calculateAnalytics(transactions, year, today = new Date()) {
    const challengeTransactions = getChallengeTransactions(transactions, year);
    const totalSaved = getTransactionTotal(challengeTransactions);
    const goal = getAnnualGoal(year);
    const daysInYear = getDaysInYear(year);
    const activeDays = getActiveDayCount(challengeTransactions);
    const monthlyTotals = getMonthlyTotals(challengeTransactions, year);
    const monthlyPerformance = getMonthlyPerformance(challengeTransactions, year, today);
    const highestTransaction = challengeTransactions.reduce(
      (highest, transaction) => Math.max(highest, transaction.amount),
      0
    );
    const bestMonth = monthlyTotals.reduce((best, total, index) => (
      total > best.total ? { month: index + 1, total } : best
    ), { month: null, total: 0 });
    const outOfYearBreakdown = getOutOfYearBreakdown(challengeTransactions, year);

    return {
      year,
      todayKey: getLocalDateKey(today),
      todayYear: today.getFullYear(),
      totalSaved,
      goal,
      remainingSavings: Math.max(goal - totalSaved, 0),
      completionPercent: goal ? Math.min((totalSaved / goal) * 100, 100) : 0,
      completedAmounts: challengeTransactions.length,
      transactionCount: challengeTransactions.length,
      averagePerTransaction: challengeTransactions.length
        ? totalSaved / challengeTransactions.length
        : 0,
      averagePerCalendarDay: daysInYear ? totalSaved / daysInYear : 0,
      averagePerActiveDay: activeDays ? totalSaved / activeDays : 0,
      activeDays,
      highestTransaction,
      requiredAveragePerChallengeDay: daysInYear ? goal / daysInYear : 0,
      daysInYear,
      challengeTransactions,
      inYearTransactions: challengeTransactions.filter(
        (transaction) => transaction.savingsDate.startsWith(`${year}-`)
      ),
      monthlyTotals,
      monthlyPerformance,
      bestMonth: bestMonth.total > 0 ? bestMonth : null,
      outOfYearBreakdown,
      outOfYearTotal: getTransactionTotal(
        challengeTransactions.filter((transaction) => !transaction.savingsDate.startsWith(`${year}-`))
      ),
      heatmap: buildHeatmapData(challengeTransactions, year, today),
      dailyCumulative: buildCumulativeSeries(challengeTransactions, year, "daily", today),
      weeklyCumulative: buildCumulativeSeries(challengeTransactions, year, "weekly", today),
      monthlyCumulative: buildCumulativeSeries(challengeTransactions, year, "monthly", today),
      forecast: getForecast(challengeTransactions, year, today)
    };
  }

  function getAvailableChallengeYears(transactions) {
    return [...new Set(transactions.map((transaction) => transaction.challengeYear))]
      .sort((first, second) => second - first);
  }

  function generateFinancialInsights(analytics) {
    if (!analytics.challengeTransactions.length) {
      return [];
    }

    const currency = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2
    });
    const insights = [];
    const monthName = (month) => new Intl.DateTimeFormat("en-IN", { month: "long" })
      .format(createUTCDate(analytics.year, month - 1, 1));

    if (analytics.completionPercent >= 100) {
      insights.push("You have reached your annual savings goal. Well done.");
    } else if (analytics.totalSaved > 0) {
      insights.push(
        `You have completed ${analytics.completionPercent.toFixed(2).replace(/\.?0+$/, "")}% of your annual savings goal.`
      );
    }
    if (analytics.bestMonth) {
      insights.push(`${monthName(analytics.bestMonth.month)} is your highest saving month so far.`);
    }
    if (analytics.activeDays > 0) {
      insights.push(`You have recorded savings on ${analytics.activeDays} different ${analytics.activeDays === 1 ? "day" : "days"}.`);
    }
    if (analytics.highestTransaction > 0) {
      insights.push(`Your highest individual saving was ${currency.format(analytics.highestTransaction)}.`);
    }

    const today = getDateKeyParts(analytics.todayKey);
    const currentMonth = analytics.monthlyPerformance[today.month - 1];
    if (analytics.year === analytics.todayYear
      && currentMonth
      && currentMonth.growthType === "percentage"
      && currentMonth.total > 0) {
      const direction = currentMonth.growthPercent >= 0 ? "increased" : "decreased";
      const difference = Math.abs(currentMonth.growthPercent).toFixed(1);
      insights.push(
        `So far this month, your savings have ${direction} by ${difference}% compared with last month's full total.`
      );
    }

    const forecast = analytics.forecast;
    if (forecast.isCurrentYear && forecast.hasEnoughHistory && forecast.remainingDays > 0) {
      const expectedToDate = analytics.goal * forecast.elapsedDays / analytics.daysInYear;
      const isAhead = forecast.observedTotal >= expectedToDate;
      insights.push(isAhead
        ? "Your in-year savings are ahead of the expected challenge pace."
        : "Your in-year savings are currently below the expected challenge pace. Your progress can change at any time.");
      if (forecast.requiredPerRemainingDay !== null && forecast.remainingSavings > 0) {
        insights.push(
          `To reach your goal, aim for about ${currency.format(forecast.requiredPerRemainingDay)} per remaining day.`
        );
      }
    }

    return insights.slice(0, 6);
  }

  global.Save365AnalyticsCalculations = Object.freeze({
    isLeapYear,
    getDaysInYear,
    getAnnualGoal,
    getLocalDateKey,
    getDayOfYear,
    getChallengeTransactions,
    getTransactionTotal,
    getMonthlyTotals,
    getMonthlyPerformance,
    getYearlyComparisonData,
    getAvailableChallengeYears,
    buildHeatmapData,
    buildCumulativeSeries,
    getForecast,
    generateFinancialInsights,
    calculateAnalytics
  });
})(window);
