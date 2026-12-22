(function (global) {
  "use strict";

  const SUPPORTED_MONTH_FORMATS = new Set(["short", "long"]);
  const dateFormatters = new Map();

  function validateYear(year) {
    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      throw new RangeError("Year must be an integer from 1 to 9999.");
    }
  }

  function validateMonth(month) {
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new RangeError("Month must be an integer from 1 to 12.");
    }
  }

  function isLeapYear(year) {
    validateYear(year);
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  }

  function getDaysInYear(year) {
    return isLeapYear(year) ? 366 : 365;
  }

  function getDateFromDayNumber(year, dayNumber) {
    validateYear(year);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > getDaysInYear(year)) {
      throw new RangeError(`Day number must be from 1 to ${getDaysInYear(year)} for ${year}.`);
    }

    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, 0, dayNumber);
    return date;
  }

  function getDayNumberFromDate(date) {
    if (Object.prototype.toString.call(date) !== "[object Date]" || !Number.isFinite(date.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }

    const year = date.getFullYear();
    validateYear(year);
    let dayNumber = date.getDate();
    for (let month = 1; month < date.getMonth() + 1; month += 1) {
      dayNumber += getDaysInMonth(year, month);
    }
    return dayNumber;
  }

  function getDaysInMonth(year, month) {
    validateYear(year);
    validateMonth(month);

    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month, 0);
    return date.getDate();
  }

  function getMonthlyChallengeAmounts(year, month) {
    validateYear(year);
    validateMonth(month);

    let firstAmount = 1;
    for (let priorMonth = 1; priorMonth < month; priorMonth += 1) {
      firstAmount += getDaysInMonth(year, priorMonth);
    }

    return Array.from(
      { length: getDaysInMonth(year, month) },
      (_, index) => firstAmount + index
    );
  }

  function calculateMonthlyChallengeTarget(year, month) {
    const amounts = getMonthlyChallengeAmounts(year, month);
    const firstAmount = amounts[0];
    const lastAmount = amounts[amounts.length - 1];
    return amounts.length * (firstAmount + lastAmount) / 2;
  }

  function calculateMonthlyChallengeProgress(year, month, completedAmounts) {
    if (!completedAmounts || typeof completedAmounts[Symbol.iterator] !== "function") {
      throw new TypeError("Completed amounts must be an iterable collection.");
    }

    const amounts = getMonthlyChallengeAmounts(year, month);
    const completedSet = new Set(completedAmounts);
    const completedInMonth = amounts.filter((amount) => completedSet.has(amount));
    const target = calculateMonthlyChallengeTarget(year, month);
    const completedValue = completedInMonth.reduce((total, amount) => total + amount, 0);

    return {
      year,
      month,
      amounts,
      target,
      completedValue,
      remainingValue: target - completedValue,
      completedTileCount: completedInMonth.length,
      totalTileCount: amounts.length,
      financialCompletionPercent: target ? completedValue / target * 100 : 0,
      tileCompletionPercent: amounts.length ? completedInMonth.length / amounts.length * 100 : 0
    };
  }

  function formatChallengeDate(year, dayNumber, { month = "short", includeYear = false } = {}) {
    validateYear(year);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > getDaysInYear(year)) {
      throw new RangeError(`Day number must be from 1 to ${getDaysInYear(year)} for ${year}.`);
    }
    if (!SUPPORTED_MONTH_FORMATS.has(month)) {
      throw new RangeError("Month format must be short or long.");
    }

    const formatterKey = `${month}:${includeYear}`;
    if (!dateFormatters.has(formatterKey)) {
      const options = { day: "numeric", month };
      if (includeYear) {
        options.year = "numeric";
      }
      dateFormatters.set(formatterKey, new Intl.DateTimeFormat("en-GB", options));
    }
    const formattedDate = dateFormatters.get(formatterKey).format(
      getDateFromDayNumber(year, dayNumber)
    );
    return month === "short" ? formattedDate.replace(/\bSept\b/g, "Sep") : formattedDate;
  }

  global.Save365CalendarUtils = Object.freeze({
    isLeapYear,
    getDaysInYear,
    getDateFromDayNumber,
    getDayNumberFromDate,
    getDaysInMonth,
    getMonthlyChallengeAmounts,
    calculateMonthlyChallengeTarget,
    calculateMonthlyChallengeProgress,
    formatChallengeDate
  });
})(typeof window === "undefined" ? globalThis : window);
