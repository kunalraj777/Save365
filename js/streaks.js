(function (global) {
  "use strict";

  const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

  function getDayNumber(dateKey) {
    if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return null;
    }

    const [year, month, day] = dateKey.split("-").map(Number);
    if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }

    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    if (date.getUTCFullYear() !== year
      || date.getUTCMonth() !== month - 1
      || date.getUTCDate() !== day) {
      return null;
    }
    return Math.floor(date.getTime() / DAY_IN_MILLISECONDS);
  }

  function getDateKey(dayNumber) {
    const date = new Date(dayNumber * DAY_IN_MILLISECONDS);
    return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }

  function getLocalDateKey(date) {
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function getValidSavingsDays(transactions, todayNumber) {
    return [...new Set(transactions
      .map((transaction) => getDayNumber(transaction.savingsDate))
      .filter((dayNumber) => dayNumber !== null && dayNumber <= todayNumber))]
      .sort((first, second) => first - second);
  }

  function findLongestRun(dayNumbers, interval) {
    let longest = 0;
    let longestStart = null;
    let longestEnd = null;
    let runStart = null;
    let runLength = 0;
    let previous = null;

    dayNumbers.forEach((dayNumber) => {
      if (previous === null || dayNumber !== previous + interval) {
        runStart = dayNumber;
        runLength = 1;
      } else {
        runLength += 1;
      }

      if (runLength > longest) {
        longest = runLength;
        longestStart = runStart;
        longestEnd = dayNumber;
      }
      previous = dayNumber;
    });

    return { length: longest, start: longestStart, end: longestEnd };
  }

  function calculateDailyStreaks(transactions, today = new Date()) {
    if (!Array.isArray(transactions)) {
      throw new TypeError("Transactions must be an array.");
    }
    if (Object.prototype.toString.call(today) !== "[object Date]"
      || !Number.isFinite(today.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }

    const todayNumber = getDayNumber(getLocalDateKey(today));
    const activeDays = getValidSavingsDays(transactions, todayNumber);
    const activeSet = new Set(activeDays);
    const longest = findLongestRun(activeDays, 1);
    const currentAnchor = activeSet.has(todayNumber)
      ? todayNumber
      : activeSet.has(todayNumber - 1)
        ? todayNumber - 1
        : null;
    let currentStreak = 0;

    if (currentAnchor !== null) {
      for (let dayNumber = currentAnchor; activeSet.has(dayNumber); dayNumber -= 1) {
        currentStreak += 1;
      }
    }
    const activeRunStart = currentAnchor === null
      ? null
      : currentAnchor - currentStreak + 1;
    const previousLongestStreak = activeRunStart === null
      ? longest.length
      : findLongestRun(activeDays.filter((dayNumber) => dayNumber < activeRunStart), 1).length;

    return {
      currentStreak,
      longestStreak: longest.length,
      previousLongestStreak,
      isNewRecord: currentStreak > previousLongestStreak,
      daysToMatchLongest: Math.max(0, longest.length - currentStreak),
      activeDays: activeDays.length,
      lastSavingsDate: activeDays.length ? getDateKey(activeDays[activeDays.length - 1]) : null,
      longestStreakStart: longest.start === null ? null : getDateKey(longest.start),
      longestStreakEnd: longest.end === null ? null : getDateKey(longest.end),
      isTodayActive: activeSet.has(todayNumber)
    };
  }

  function getMondayStart(dayNumber) {
    const weekday = new Date(dayNumber * DAY_IN_MILLISECONDS).getUTCDay();
    return dayNumber - ((weekday + 6) % 7);
  }

  function calculateWeeklyStreaks(transactions, today = new Date()) {
    if (!Array.isArray(transactions)) {
      throw new TypeError("Transactions must be an array.");
    }
    if (Object.prototype.toString.call(today) !== "[object Date]"
      || !Number.isFinite(today.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }

    const todayNumber = getDayNumber(getLocalDateKey(today));
    const savingsDays = getValidSavingsDays(transactions, todayNumber);
    const qualifyingWeeks = [...new Set(savingsDays.map(getMondayStart))]
      .sort((first, second) => first - second);
    const qualifyingSet = new Set(qualifyingWeeks);
    const currentWeekStart = getMondayStart(todayNumber);
    const previousWeekStart = currentWeekStart - 7;
    const currentWeekHasSavings = qualifyingSet.has(currentWeekStart);
    const streakAnchor = currentWeekHasSavings
      ? currentWeekStart
      : qualifyingSet.has(previousWeekStart)
        ? previousWeekStart
        : null;
    let currentWeeklyStreak = 0;

    if (streakAnchor !== null) {
      for (let weekStart = streakAnchor; qualifyingSet.has(weekStart); weekStart -= 7) {
        currentWeeklyStreak += 1;
      }
    }

    const longest = findLongestRun(qualifyingWeeks, 7);
    const activeRunStart = streakAnchor === null
      ? null
      : streakAnchor - (currentWeeklyStreak - 1) * 7;
    const previousLongestWeeklyStreak = activeRunStart === null
      ? longest.length
      : findLongestRun(
        qualifyingWeeks.filter((weekStart) => weekStart < activeRunStart),
        7
      ).length;
    const currentWeekEnd = currentWeekStart + 6;

    return {
      currentWeeklyStreak,
      longestWeeklyStreak: longest.length,
      previousLongestWeeklyStreak,
      isNewRecord: currentWeeklyStreak > previousLongestWeeklyStreak,
      weeksToMatchLongest: Math.max(0, longest.length - currentWeeklyStreak),
      qualifyingWeeks: qualifyingWeeks.length,
      currentWeekHasSavings,
      currentWeekStart: getDateKey(currentWeekStart),
      currentWeekEnd: getDateKey(currentWeekEnd),
      longestStreakStart: longest.start === null ? null : getDateKey(longest.start),
      longestStreakEnd: longest.end === null ? null : getDateKey(longest.end)
    };
  }

  function getCurrentWeekDates(today = new Date()) {
    if (Object.prototype.toString.call(today) !== "[object Date]"
      || !Number.isFinite(today.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }
    const todayNumber = getDayNumber(getLocalDateKey(today));
    const monday = getMondayStart(todayNumber);
    return Array.from({ length: 7 }, (_, index) => getDateKey(monday + index));
  }

  function getCompletedDays(transactions, today = new Date()) {
    if (!Array.isArray(transactions)) {
      throw new TypeError("Transactions must be an array.");
    }
    if (Object.prototype.toString.call(today) !== "[object Date]"
      || !Number.isFinite(today.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }
    const todayNumber = getDayNumber(getLocalDateKey(today));
    return new Set(getValidSavingsDays(transactions, todayNumber).map(getDateKey));
  }

  global.Save365Streaks = Object.freeze({
    getDayNumber,
    getDateKey,
    getLocalDateKey,
    getCurrentWeekDates,
    getCompletedDays,
    calculateDailyStreaks,
    calculateWeeklyStreaks
  });
})(typeof window === "undefined" ? globalThis : window);
