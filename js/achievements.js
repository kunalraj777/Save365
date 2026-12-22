(function (global) {
  "use strict";

  const calendar = global.Save365CalendarUtils;
  const streaks = global.Save365Streaks;
  const levels = global.Save365Levels;
  const definitions = global.Save365AchievementDefinitions;

  function getAnnualGoal(year) {
    const days = calendar.getDaysInYear(year);
    return days * (days + 1) / 2;
  }

  function getMonthLabel(year, month) {
    const date = calendar.getDateFromDayNumber(
      year,
      calendar.getMonthlyChallengeAmounts(year, month)[0]
    );
    return new Intl.DateTimeFormat("en-IN", { month: "long" }).format(date);
  }

  function getMonthProgress(year, completedAmounts) {
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const amounts = calendar.getMonthlyChallengeAmounts(year, month);
      const completed = amounts.filter((amount) => completedAmounts.has(amount)).length;
      return {
        month,
        monthLabel: getMonthLabel(year, month),
        completed,
        total: amounts.length,
        target: calendar.calculateMonthlyChallengeTarget(year, month),
        percent: amounts.length ? completed / amounts.length * 100 : 0,
        isComplete: completed === amounts.length
      };
    });

    return months;
  }

  function getQuarterProgress(year, completedAmounts) {
    return Array.from({ length: 4 }, (_, index) => {
      const firstMonth = index * 3 + 1;
      const months = [firstMonth, firstMonth + 1, firstMonth + 2];
      const amounts = months.flatMap((month) => calendar.getMonthlyChallengeAmounts(year, month));
      const completed = amounts.filter((amount) => completedAmounts.has(amount)).length;
      return {
        quarter: index + 1,
        label: `Quarter ${index + 1}`,
        months,
        completed,
        total: amounts.length,
        percent: amounts.length ? completed / amounts.length * 100 : 0,
        isComplete: completed === amounts.length
      };
    });
  }

  function createSnapshot(transactions, year, today = new Date()) {
    if (!Array.isArray(transactions)) {
      throw new TypeError("Transactions must be an array.");
    }
    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      throw new RangeError("Challenge year must be an integer from 1 to 9999.");
    }
    if (Object.prototype.toString.call(today) !== "[object Date]"
      || !Number.isFinite(today.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }

    const challengeTransactions = transactions.filter(
      (transaction) => transaction.challengeYear === year
    );
    const completedAmounts = new Set(challengeTransactions.map((transaction) => transaction.amount));
    const daysInYear = calendar.getDaysInYear(year);
    const annualGoal = getAnnualGoal(year);
    const totalSaved = challengeTransactions.reduce(
      (total, transaction) => total + transaction.amount,
      0
    );
    const dailyStreaks = streaks.calculateDailyStreaks(challengeTransactions, today);
    const weeklyStreaks = streaks.calculateWeeklyStreaks(challengeTransactions, today);
    const months = getMonthProgress(year, completedAmounts);
    const quarters = getQuarterProgress(year, completedAmounts);
    const bestMonthProgress = months.reduce((best, month) => (
      month.percent > best.percent ? month : best
    ), months[0]);
    const bestQuarterProgress = quarters.reduce((best, quarter) => (
      quarter.percent > best.percent ? quarter : best
    ), quarters[0]);
    const highestAmount = challengeTransactions.reduce(
      (highest, transaction) => Math.max(highest, transaction.amount),
      0
    );
    const savedDays = [...streaks.getCompletedDays(challengeTransactions, today)]
      .map(streaks.getDayNumber)
      .sort((first, second) => first - second);
    let hasComeback = false;
    for (let index = 1; index < savedDays.length; index += 1) {
      if (savedDays[index] - savedDays[index - 1] >= 8) {
        hasComeback = true;
        break;
      }
    }
    const todayNumber = streaks.getDayNumber(streaks.getLocalDateKey(today));
    const latestSavedDay = savedDays.length ? savedDays[savedDays.length - 1] : null;
    const comebackProgressDays = latestSavedDay === null
      ? 0
      : Math.min(7, Math.max(0, todayNumber - latestSavedDay - 1));
    const smartBatchCount = challengeTransactions.filter(
      (transaction) => transaction.source === "smart-batch"
    ).length;

    return {
      year,
      today,
      isHistoricalChallenge: year < today.getFullYear(),
      daysInYear,
      annualGoal,
      transactions: challengeTransactions,
      completedAmounts,
      completedCount: completedAmounts.size,
      totalSaved,
      highestAmount,
      dailyStreaks,
      weeklyStreaks,
      months,
      quarters,
      completedMonths: months.filter((month) => month.isComplete).length,
      completedQuarters: quarters.filter((quarter) => quarter.isComplete).length,
      bestMonthProgress,
      bestQuarterProgress,
      hasComeback,
      comebackProgressDays,
      smartBatchCount
    };
  }

  function evaluateAchievements(transactions, year, today = new Date()) {
    const snapshot = createSnapshot(transactions, year, today);
    const achievements = definitions.map((definition) => ({
      id: definition.id,
      title: definition.title,
      category: definition.category,
      icon: definition.icon,
      description: definition.description,
      requirements: typeof definition.requirements === "function"
        ? definition.requirements(snapshot)
        : definition.requirements,
      eligible: definition.isUnlocked(snapshot),
      progress: definition.getProgress(snapshot)
    }));
    return { snapshot, achievements };
  }

  function metadataKey(challengeYear, achievementId) {
    return `${challengeYear}:${achievementId}`;
  }

  function copyMetadata(metadata) {
    return metadata.map((record) => ({ ...record }));
  }

  function getYearSet(transactions, metadata) {
    return new Set([
      ...transactions.map((transaction) => transaction.challengeYear),
      ...metadata.map((record) => record.challengeYear)
    ]);
  }

  function seedExistingAchievementMetadata(transactions, metadata) {
    const seeded = copyMetadata(metadata);
    const existing = new Set(seeded.map(
      (record) => metadataKey(record.challengeYear, record.achievementId)
    ));
    getYearSet(transactions, seeded).forEach((year) => {
      const result = evaluateAchievements(transactions, year);
      result.achievements.forEach((achievement) => {
        const key = metadataKey(year, achievement.id);
        if (achievement.eligible && !existing.has(key)) {
          seeded.push({
            challengeYear: year,
            achievementId: achievement.id,
            firstObservedAt: null,
            celebrationAcknowledged: true
          });
          existing.add(key);
        }
      });
    });
    return {
      metadata: seeded,
      changed: seeded.length !== metadata.length
    };
  }

  function reconcileTransactions(previousTransactions, nextTransactions, metadata, now = new Date()) {
    if (Object.prototype.toString.call(now) !== "[object Date]"
      || !Number.isFinite(now.getTime())) {
      throw new TypeError("A valid Date object is required.");
    }

    const nextMetadata = copyMetadata(metadata);
    const metadataIndex = new Map(nextMetadata.map((record) => [
      metadataKey(record.challengeYear, record.achievementId),
      record
    ]));
    const years = [...getYearSet(previousTransactions, nextMetadata),
      ...getYearSet(nextTransactions, nextMetadata)];
    const uniqueYears = [...new Set(years)];
    const newlyUnlocked = [];
    const levelChanges = [];
    const challengeCompletions = [];
    const timestamp = now.toISOString();

    uniqueYears.forEach((year) => {
      const previous = evaluateAchievements(previousTransactions, year, now);
      const current = evaluateAchievements(nextTransactions, year, now);
      const previousById = new Map(previous.achievements.map((achievement) => [
        achievement.id,
        achievement
      ]));
      current.achievements.forEach((achievement) => {
        if (!achievement.eligible) {
          return;
        }
        const key = metadataKey(year, achievement.id);
        if (metadataIndex.has(key)) {
          return;
        }

        const wasEligible = previousById.get(achievement.id)?.eligible === true;
        const record = {
          challengeYear: year,
          achievementId: achievement.id,
          firstObservedAt: wasEligible ? null : timestamp,
          celebrationAcknowledged: wasEligible
        };
        metadataIndex.set(key, record);
        nextMetadata.push(record);
        if (!wasEligible) {
          newlyUnlocked.push({
            id: achievement.id,
            title: achievement.title,
            challengeYear: year
          });
          if (achievement.id === "year-champion") {
            challengeCompletions.push({ challengeYear: year, completedAt: timestamp });
          }
        }
      });

      const previousLevel = levels.getLevelProgress(
        previous.snapshot.totalSaved,
        previous.snapshot.annualGoal
      );
      const currentLevel = levels.getLevelProgress(
        current.snapshot.totalSaved,
        current.snapshot.annualGoal
      );
      if (currentLevel.levelIndex > previousLevel.levelIndex) {
        levelChanges.push({
          challengeYear: year,
          previousLevel: previousLevel.level,
          level: currentLevel.level
        });
      }
    });

    return {
      metadata: nextMetadata,
      newlyUnlocked,
      levelChanges,
      challengeCompletions,
      affectedYears: uniqueYears
    };
  }

  function getAchievementViews(transactions, year, metadata, today = new Date()) {
    const result = evaluateAchievements(transactions, year, today);
    const recordsById = new Map(metadata
      .filter((record) => record.challengeYear === year)
      .map((record) => [record.achievementId, record]));
    return {
      snapshot: result.snapshot,
      achievements: result.achievements.map((achievement) => {
        const record = recordsById.get(achievement.id);
        return {
          ...achievement,
          firstObservedAt: record ? record.firstObservedAt : null,
          previouslyEarned: Boolean(record),
          celebrationAcknowledged: record
            ? record.celebrationAcknowledged
            : true
        };
      })
    };
  }

  function getPendingCelebrations(transactions, metadata, today = new Date()) {
    const pending = [];
    metadata.forEach((record) => {
      if (record.celebrationAcknowledged || record.firstObservedAt === null) {
        return;
      }
      const { achievements } = evaluateAchievements(transactions, record.challengeYear, today);
      const achievement = achievements.find(
        (item) => item.id === record.achievementId && item.eligible
      );
      if (achievement) {
        pending.push({
          id: achievement.id,
          title: achievement.title,
          challengeYear: record.challengeYear,
          firstObservedAt: record.firstObservedAt
        });
      }
    });
    return pending;
  }

  function acknowledgeCelebrations(metadata, challengeYear, achievementIds) {
    const ids = new Set(achievementIds);
    return metadata.map((record) => (
      record.challengeYear === challengeYear && ids.has(record.achievementId)
        ? { ...record, celebrationAcknowledged: true }
        : { ...record }
    ));
  }

  function getLevelProgress(transactions, year) {
    const { snapshot } = evaluateAchievements(transactions, year);
    return levels.getLevelProgress(snapshot.totalSaved, snapshot.annualGoal);
  }

  global.Save365AchievementEngine = Object.freeze({
    createSnapshot,
    evaluateAchievements,
    getAchievementViews,
    seedExistingAchievementMetadata,
    reconcileTransactions,
    getPendingCelebrations,
    acknowledgeCelebrations,
    getLevelProgress
  });
})(typeof window === "undefined" ? globalThis : window);
