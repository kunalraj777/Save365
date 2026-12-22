(function (global) {
  "use strict";

  const LEVELS = Object.freeze([
    Object.freeze({ id: "beginner", name: "Beginner", thresholdPercent: 0 }),
    Object.freeze({ id: "starter", name: "Starter", thresholdPercent: 5 }),
    Object.freeze({ id: "steady-saver", name: "Steady Saver", thresholdPercent: 10 }),
    Object.freeze({ id: "committed-saver", name: "Committed Saver", thresholdPercent: 20 }),
    Object.freeze({ id: "goal-builder", name: "Goal Builder", thresholdPercent: 35 }),
    Object.freeze({ id: "halfway-hero", name: "Halfway Hero", thresholdPercent: 50 }),
    Object.freeze({ id: "goal-chaser", name: "Goal Chaser", thresholdPercent: 75 }),
    Object.freeze({ id: "save365-champion", name: "Save365 Champion", thresholdPercent: 100 })
  ]);

  function getThresholdAmount(annualGoal, thresholdPercent) {
    return Math.ceil(annualGoal * thresholdPercent / 100);
  }

  function getLevelProgress(totalSaved, annualGoal) {
    if (!Number.isSafeInteger(totalSaved) || totalSaved < 0
      || !Number.isSafeInteger(annualGoal) || annualGoal < 1) {
      throw new RangeError("A non-negative saved total and positive annual goal are required.");
    }

    const boundedTotal = Math.min(totalSaved, annualGoal);
    let levelIndex = 0;
    LEVELS.forEach((level, index) => {
      if (boundedTotal * 100 >= annualGoal * level.thresholdPercent) {
        levelIndex = index;
      }
    });

    const currentLevel = LEVELS[levelIndex];
    const nextLevel = LEVELS[levelIndex + 1] || null;
    const currentThreshold = getThresholdAmount(annualGoal, currentLevel.thresholdPercent);
    const nextThreshold = nextLevel
      ? getThresholdAmount(annualGoal, nextLevel.thresholdPercent)
      : annualGoal;
    const interval = nextThreshold - currentThreshold;
    const progressWithinLevel = nextLevel && interval > 0
      ? Math.min(1, Math.max(0, (boundedTotal - currentThreshold) / interval))
      : 1;

    return {
      level: currentLevel,
      levelIndex: levelIndex + 1,
      nextLevel,
      totalSaved: boundedTotal,
      annualGoal,
      progressPercent: progressWithinLevel * 100,
      nextThreshold,
      amountToNextLevel: nextLevel ? Math.max(0, nextThreshold - boundedTotal) : 0,
      nextLevelPercent: nextLevel ? nextLevel.thresholdPercent : null
    };
  }

  global.Save365Levels = Object.freeze({
    LEVELS,
    getLevelProgress,
    getThresholdAmount
  });
})(typeof window === "undefined" ? globalThis : window);
