(function (global) {
  "use strict";

  function defineAchievement({
    id,
    title,
    category,
    icon,
    description,
    requirements,
    getProgress,
    isUnlocked
  }) {
    return Object.freeze({
      id,
      title,
      category,
      icon,
      description,
      requirements,
      getProgress,
      isUnlocked: isUnlocked || ((snapshot) => {
        const progress = getProgress(snapshot);
        return progress.current >= progress.target;
      })
    });
  }

  function savingsAmountProgress(threshold) {
    return (snapshot) => ({
      current: Math.min(snapshot.totalSaved, threshold),
      target: threshold,
      unit: "rupees"
    });
  }

  function annualProgress(percent) {
    return (snapshot) => ({
      current: Math.min(snapshot.totalSaved, Math.ceil(snapshot.annualGoal * percent / 100)),
      target: Math.ceil(snapshot.annualGoal * percent / 100),
      unit: "rupees"
    });
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0
    }).format(amount);
  }

  function dailyStreakProgress(days) {
    return (snapshot) => ({
      current: Math.min(snapshot.dailyStreaks.longestStreak, days),
      target: days,
      unit: "days"
    });
  }

  function weeklyStreakProgress(weeks) {
    return (snapshot) => ({
      current: Math.min(snapshot.weeklyStreaks.longestWeeklyStreak, weeks),
      target: weeks,
      unit: "weeks"
    });
  }

  function uniqueAmountProgress(count) {
    return (snapshot) => ({
      current: Math.min(snapshot.completedCount, count),
      target: count,
      unit: "amounts"
    });
  }

  const definitions = [
    defineAchievement({
      id: "first-save",
      title: "First Step",
      category: "savings",
      icon: "icon-wallet",
      description: "Record your first savings amount.",
      requirements: "Save any one available challenge amount.",
      getProgress: savingsAmountProgress(1)
    }),
    ...[
      [1000, "Rupee Rookie"],
      [5000, "Growing Nest"],
      [10000, "Five Figures"],
      [25000, "Big Dream Builder"],
      [50000, "Savings Powerhouse"]
    ].map(([amount, title]) => defineAchievement({
      id: `saved-${amount}`,
      title,
      category: "savings",
      icon: "icon-wallet",
      description: `Reach ${new Intl.NumberFormat("en-IN").format(amount)} in confirmed savings.`,
      requirements: `Save a total of at least ₹${new Intl.NumberFormat("en-IN").format(amount)} in this challenge year.`,
      getProgress: savingsAmountProgress(amount),
      isUnlocked: (snapshot) => snapshot.totalSaved >= amount
    })),
    ...[5, 10, 25, 50, 75, 100].map((percent) => defineAchievement({
      id: `annual-${percent}`,
      title: `${percent}% Goal`,
      category: "annual-goal",
      icon: "icon-target",
      description: `Complete ${percent}% of this year's annual savings goal.`,
      requirements: (snapshot) => `Reach ${percent}% of the ${formatCurrency(snapshot.annualGoal)} annual target.`,
      getProgress: annualProgress(percent),
      isUnlocked: (snapshot) => snapshot.totalSaved * 100 >= snapshot.annualGoal * percent
    })),
    ...[
      [3, "Three-Day Rhythm"],
      [7, "Week of Wins"],
      [14, "Fortnight Focus"],
      [30, "Month of Momentum"]
    ].map(([days, title]) => defineAchievement({
      id: `daily-streak-${days}`,
      title,
      category: "consistency",
      icon: "icon-flame",
      description: `Save on ${days} consecutive calendar days.`,
      requirements: `Build a ${days}-day daily savings streak using actual savings dates.`,
      getProgress: dailyStreakProgress(days)
    })),
    defineAchievement({
      id: "weekly-streak-4",
      title: "Four-Week Rhythm",
      category: "consistency",
      icon: "icon-calendar",
      description: "Record savings in four consecutive Monday-to-Sunday weeks.",
      requirements: "Have at least one savings date in each of four consecutive calendar weeks.",
      getProgress: weeklyStreakProgress(4)
    }),
    defineAchievement({
      id: "comeback",
      title: "Comeback Saver",
      category: "consistency",
      icon: "icon-sparkle",
      description: "Return to saving after at least seven complete days away.",
      requirements: "After previous savings activity, make another record following seven full calendar days without a savings date.",
      getProgress: (snapshot) => ({
        current: Math.min(snapshot.comebackProgressDays, 7),
        target: 7,
        unit: "days"
      }),
      isUnlocked: (snapshot) => snapshot.hasComeback
    }),
    ...[
      [10, "First Ten"],
      [50, "Fifty Steps"],
      [100, "Century Saver"],
      [250, "Quarter Thousand"]
    ].map(([count, title]) => defineAchievement({
      id: `amounts-${count}`,
      title,
      category: "challenge",
      icon: "icon-check",
      description: `Complete ${count} different challenge amounts.`,
      requirements: `Save ${count} unique amounts in this challenge year.`,
      getProgress: uniqueAmountProgress(count)
    })),
    defineAchievement({
      id: "big-saver",
      title: "Big Saver",
      category: "challenge",
      icon: "icon-trophy",
      description: "Save the largest amount available in this challenge year.",
      requirements: "Complete the highest amount tile: ₹365 in a normal year or ₹366 in a leap year.",
      getProgress: (snapshot) => ({
        current: Math.min(snapshot.highestAmount, snapshot.daysInYear),
        target: snapshot.daysInYear,
        unit: "amount"
      }),
      isUnlocked: (snapshot) => snapshot.completedAmounts.has(snapshot.daysInYear)
    }),
    defineAchievement({
      id: "month-master",
      title: "Month Master",
      category: "challenge",
      icon: "icon-calendar",
      description: "Complete every challenge amount mapped to a calendar month.",
      requirements: "Save every amount assigned to any one calendar month in the selected challenge year.",
      getProgress: (snapshot) => ({
        current: snapshot.bestMonthProgress.completed,
        target: snapshot.bestMonthProgress.total,
        unit: "month-amounts",
        detail: snapshot.bestMonthProgress.monthLabel
      }),
      isUnlocked: (snapshot) => snapshot.completedMonths > 0
    }),
    defineAchievement({
      id: "quarter-conqueror",
      title: "Quarter Conqueror",
      category: "challenge",
      icon: "icon-trophy",
      description: "Complete all challenge amounts in any calendar quarter.",
      requirements: "Save every amount mapped to any January–March, April–June, July–September, or October–December challenge quarter.",
      getProgress: (snapshot) => ({
        current: snapshot.bestQuarterProgress.completed,
        target: snapshot.bestQuarterProgress.total,
        unit: "quarter-amounts",
        detail: snapshot.bestQuarterProgress.label
      }),
      isUnlocked: (snapshot) => snapshot.completedQuarters > 0
    }),
    defineAchievement({
      id: "year-champion",
      title: "Year Champion",
      category: "challenge",
      icon: "icon-trophy",
      description: "Complete every unique amount in the selected challenge year.",
      requirements: "Save all 365 amounts, or all 366 amounts in a leap year.",
      getProgress: (snapshot) => ({
        current: snapshot.completedCount,
        target: snapshot.daysInYear,
        unit: "amounts"
      }),
      isUnlocked: (snapshot) => snapshot.completedCount === snapshot.daysInYear
    }),
    defineAchievement({
      id: "smart-saver",
      title: "Smart Saver",
      category: "smart-savings",
      icon: "icon-sparkle",
      description: "Confirm your first Smart Savings recommendation.",
      requirements: "Confirm a batch from the offline Smart Savings planner.",
      getProgress: (snapshot) => ({
        current: snapshot.smartBatchCount > 0 ? 1 : 0,
        target: 1,
        unit: "batches"
      })
    })
  ];

  global.Save365AchievementDefinitions = Object.freeze(definitions);
})(typeof window === "undefined" ? globalThis : window);
