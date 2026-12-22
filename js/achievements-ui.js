"use strict";

const achievementApp = window.Save365App;
const achievementStreaks = window.Save365Streaks;
const achievementAnalytics = window.Save365AnalyticsCalculations;
const achievementCurrency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});
const achievementNumber = new Intl.NumberFormat("en-IN");
const achievementDateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "long" });
const achievementWeekdayFormatter = new Intl.DateTimeFormat("en-IN", { weekday: "short" });
const achievementMonthFormatter = new Intl.DateTimeFormat("en-IN", { month: "short" });
const achievementCategoryNames = Object.freeze({
  savings: "Savings",
  "annual-goal": "Annual goal",
  consistency: "Consistency",
  challenge: "Challenge",
  "smart-savings": "Smart Savings"
});
const achievementIconNamespace = "http://www.w3.org/2000/svg";
const achievementDetailsDialog = document.querySelector("#achievement-details-dialog");
const gamificationCelebration = document.querySelector("#gamification-celebration");
let activeAchievementFilter = "all";
let activeAchievementCategory = "all";
let activeAchievementSort = "recent";
let activeAchievementId = null;
let selectedActivityDate = null;
let celebrationTimer = 0;
let celebrationCloseListeners = new WeakSet();
let queuedLevelChanges = [];
let queuedCompletion = null;
let acknowledgedCelebrationIds = new Set();
let celebratedYear = null;

function formatAchievementCurrency(amount) {
  return achievementCurrency.format(amount);
}

function formatAchievementDate(dateKey) {
  return achievementDateFormatter.format(parseLocalDateKey(dateKey));
}

function formatAchievementTimestamp(timestamp) {
  if (!timestamp) {
    return "";
  }
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? achievementDateFormatter.format(date) : "";
}

function formatMetric(value, unit, withCurrency = false) {
  const amount = achievementNumber.format(value);
  if (withCurrency || unit === "rupees" || unit === "amount") {
    return formatAchievementCurrency(value);
  }
  if (unit === "month-amounts" || unit === "quarter-amounts") {
    return `${amount} ${value === 1 ? "amount" : "amounts"}`;
  }
  const labels = {
    days: value === 1 ? "day" : "days",
    weeks: value === 1 ? "week" : "weeks",
    amounts: value === 1 ? "amount" : "amounts",
    batches: value === 1 ? "batch" : "batches"
  };
  return `${amount} ${labels[unit] || unit}`;
}

function getProgressPercent(progress) {
  if (!progress || progress.target <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, progress.current / progress.target * 100));
}

function createSvgIcon(iconId, className = "icon") {
  const svg = document.createElementNS(achievementIconNamespace, "svg");
  const use = document.createElementNS(achievementIconNamespace, "use");
  svg.classList.add(...className.split(" ").filter(Boolean));
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `#${iconId}`);
  svg.append(use);
  return svg;
}

function setProgressBar(progressbar, fill, percent, label) {
  const boundedPercent = Math.min(100, Math.max(0, percent));
  progressbar.setAttribute("aria-valuenow", boundedPercent.toFixed(2));
  if (label) {
    progressbar.setAttribute("aria-valuetext", label);
  }
  fill.style.width = `${boundedPercent}%`;
}

function getCurrentAchievementData(year = achievementApp.getSelectedYear()) {
  return achievementApp.getAchievementViews(year);
}

function getAchievementProgressText(achievement) {
  const progress = achievement.progress;
  const current = formatMetric(progress.current, progress.unit);
  const target = formatMetric(progress.target, progress.unit);
  return `${current} / ${target}`;
}

function getAchievementProgressDetail(achievement) {
  const percent = getProgressPercent(achievement.progress);
  if (achievement.eligible) {
    return "Complete";
  }
  return `${percent.toFixed(0)}% complete`;
}

function getAchievementStatus(achievement) {
  if (achievement.eligible) {
    return achievement.firstObservedAt ? "Unlocked" : "Unlocked earlier";
  }
  if (achievement.previouslyEarned) {
    return "Locked again";
  }
  return "Locked";
}

function createAchievementCard(achievement, index) {
  const card = document.createElement("article");
  const button = document.createElement("button");
  const top = document.createElement("span");
  const icon = document.createElement("span");
  const titleGroup = document.createElement("span");
  const title = document.createElement("strong");
  const category = document.createElement("span");
  const status = document.createElement("span");
  const description = document.createElement("span");
  const progressLabel = document.createElement("span");
  const progress = document.createElement("span");
  const progressFill = document.createElement("span");
  const percent = getProgressPercent(achievement.progress);

  card.className = `achievement-card${achievement.eligible ? " is-unlocked" : ""}`;
  card.dataset.category = achievement.category;
  card.dataset.order = String(index);
  button.className = "achievement-card-button";
  button.type = "button";
  button.dataset.achievementId = achievement.id;
  button.setAttribute(
    "aria-label",
    `${achievement.title}. ${getAchievementStatus(achievement)}. ${getAchievementProgressText(achievement)}. View details.`
  );
  top.className = "achievement-card-topline";
  icon.className = "achievement-card-icon";
  icon.append(createSvgIcon(achievement.icon));
  titleGroup.className = "achievement-card-title-group";
  title.className = "achievement-card-title";
  title.textContent = achievement.title;
  category.className = "achievement-category-label";
  category.textContent = achievementCategoryNames[achievement.category];
  status.className = "achievement-status-label";
  status.textContent = getAchievementStatus(achievement);
  titleGroup.append(title, category, status);
  top.append(icon, titleGroup);
  description.className = "achievement-card-description";
  description.textContent = achievement.description;
  progressLabel.className = "achievement-card-progress-label";
  progressLabel.append(
    document.createTextNode(getAchievementProgressText(achievement)),
    Object.assign(document.createElement("span"), {
      textContent: getAchievementProgressDetail(achievement)
    })
  );
  progress.className = "achievement-progress-track";
  progress.setAttribute("aria-hidden", "true");
  progressFill.className = "achievement-progress-fill";
  progressFill.style.width = `${percent}%`;
  progress.append(progressFill);
  button.append(top, description, progressLabel, progress);
  button.addEventListener("click", () => openAchievementDetails(achievement.id, button));
  card.append(button);
  return card;
}

function getVisibleAchievements(achievements) {
  const selected = achievements.filter((achievement) => {
    const matchesStatus = activeAchievementFilter === "all"
      || (activeAchievementFilter === "unlocked" && achievement.eligible)
      || (activeAchievementFilter === "locked" && !achievement.eligible);
    const matchesCategory = activeAchievementCategory === "all"
      || achievement.category === activeAchievementCategory;
    return matchesStatus && matchesCategory;
  });

  const definitionOrder = new Map(achievements.map((achievement, index) => [achievement.id, index]));
  selected.sort((first, second) => {
    if (activeAchievementSort === "closest") {
      if (first.eligible !== second.eligible) {
        return first.eligible ? 1 : -1;
      }
      return getProgressPercent(second.progress) - getProgressPercent(first.progress)
        || definitionOrder.get(first.id) - definitionOrder.get(second.id);
    }
    if (activeAchievementSort === "category") {
      return achievementCategoryNames[first.category].localeCompare(
        achievementCategoryNames[second.category]
      ) || definitionOrder.get(first.id) - definitionOrder.get(second.id);
    }
    if (first.eligible !== second.eligible) {
      return first.eligible ? -1 : 1;
    }
    if (first.eligible) {
      const firstTime = first.firstObservedAt ? Date.parse(first.firstObservedAt) : 0;
      const secondTime = second.firstObservedAt ? Date.parse(second.firstObservedAt) : 0;
      return secondTime - firstTime || definitionOrder.get(first.id) - definitionOrder.get(second.id);
    }
    return definitionOrder.get(first.id) - definitionOrder.get(second.id);
  });
  return selected;
}

function renderAchievementFilters(achievements) {
  const unlockedCount = achievements.filter((achievement) => achievement.eligible).length;
  const counts = {
    all: achievements.length,
    unlocked: unlockedCount,
    locked: achievements.length - unlockedCount
  };
  document.querySelectorAll("[data-achievement-filter]").forEach((button) => {
    const selected = button.dataset.achievementFilter === activeAchievementFilter;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll("[data-achievement-filter-count]").forEach((count) => {
    count.textContent = achievementNumber.format(counts[count.dataset.achievementFilterCount]);
  });
  document.querySelectorAll("[data-achievement-category]").forEach((button) => {
    const selected = button.dataset.achievementCategory === activeAchievementCategory;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelector("#achievement-unlocked-summary").textContent =
    `${achievementNumber.format(unlockedCount)} of ${achievementNumber.format(achievements.length)} unlocked`;
}

function renderAchievementCards(achievements) {
  const grid = document.querySelector("#achievement-card-grid");
  const emptyState = document.querySelector("#achievement-empty-state");
  const title = document.querySelector("#achievement-empty-title");
  const copy = document.querySelector("#achievement-empty-copy");
  const visible = getVisibleAchievements(achievements);
  const fragment = document.createDocumentFragment();
  visible.forEach((achievement) => {
    fragment.append(createAchievementCard(
      achievement,
      achievements.findIndex((item) => item.id === achievement.id)
    ));
  });
  grid.replaceChildren(fragment);
  emptyState.hidden = visible.length > 0;
  if (!visible.length) {
    if (activeAchievementFilter === "unlocked") {
      title.textContent = "Your first achievement is waiting";
      copy.textContent = "Save when it feels right for your budget to begin collecting achievements.";
    } else if (activeAchievementFilter === "locked") {
      title.textContent = "Nothing is locked";
      copy.textContent = "You have unlocked every achievement in this challenge year.";
    } else {
      title.textContent = "No achievements in this category";
      copy.textContent = "Choose another category to view more milestones.";
    }
  }
}

function getLevelCopy(levelProgress) {
  if (!levelProgress.nextLevel) {
    return "You have reached the annual challenge goal. You are a Save365 Champion.";
  }
  if (levelProgress.amountToNextLevel === 0) {
    return `You are ready for ${levelProgress.nextLevel.name}.`;
  }
  return `${formatAchievementCurrency(levelProgress.amountToNextLevel)} more in confirmed savings to reach ${levelProgress.nextLevel.name}.`;
}

function renderLevelSummary(snapshot) {
  const levelProgress = achievementApp.getLevelProgress(snapshot.year);
  const fill = document.querySelector("#achievements-level-progress-fill");
  const progressbar = document.querySelector("#achievements-level-progress");
  const homeFill = document.querySelector("#home-level-progress-fill");
  const homeProgressbar = document.querySelector("#home-level-progress");
  const copy = getLevelCopy(levelProgress);
  const progressText = `${levelProgress.progressPercent.toFixed(1)}% of the way to ${levelProgress.nextLevel?.name || "the annual goal"}`;

  document.querySelector("#achievements-level-name").textContent = levelProgress.level.name;
  document.querySelector("#achievements-level-copy").textContent = copy;
  document.querySelector("#achievements-level-saved").textContent =
    `${formatAchievementCurrency(snapshot.totalSaved)} of ${formatAchievementCurrency(snapshot.annualGoal)}`;
  document.querySelector("#achievements-level-percent").textContent =
    `${levelProgress.progressPercent.toFixed(1)}%`;
  setProgressBar(progressbar, fill, levelProgress.progressPercent, progressText);

  document.querySelector("#home-level-name").textContent = levelProgress.level.name;
  document.querySelector("#home-level-next").textContent = copy;
  setProgressBar(homeProgressbar, homeFill, levelProgress.progressPercent, progressText);
}

function renderStreakSummary(snapshot) {
  const daily = snapshot.dailyStreaks;
  const weekly = snapshot.weeklyStreaks;
  const historical = snapshot.isHistoricalChallenge;
  document.querySelector("#home-current-streak").textContent =
    achievementNumber.format(daily.currentStreak);
  document.querySelector("#daily-streak-label").textContent =
    historical ? "Historical daily streak" : "Current daily streak";
  document.querySelector("#home-daily-streak-label").textContent =
    historical ? "Historical daily streak" : "Daily streak";
  document.querySelector("#achievements-daily-current").textContent =
    `${achievementNumber.format(daily.currentStreak)} ${daily.currentStreak === 1 ? "day" : "days"}`;
  document.querySelector("#achievements-daily-longest").textContent =
    `${achievementNumber.format(daily.longestStreak)} ${daily.longestStreak === 1 ? "day" : "days"}`;
  document.querySelector("#achievements-daily-context").textContent = historical
    ? "Past challenge year; this is shown as historical, not an active challenge streak."
    : daily.currentStreak > 0
      ? daily.isTodayActive
        ? "You have saved today. Continue at your own pace."
        : "Your streak includes yesterday; today is still available."
      : "Save on a day that suits you to begin a streak.";
  document.querySelector("#achievements-daily-next").textContent = historical
    ? daily.longestStreak > 0
      ? `Historical best: ${daily.longestStreak} consecutive ${daily.longestStreak === 1 ? "day" : "days"}.`
      : "No daily streak has been recorded for this challenge yet."
    : daily.isNewRecord
      ? `New personal best: ${daily.currentStreak} consecutive ${daily.currentStreak === 1 ? "day" : "days"}.`
      : daily.currentStreak > 0 && daily.currentStreak === daily.previousLongestStreak
        ? "You have matched your previous best daily run."
        : daily.longestStreak === 0
          ? "Your best run starts whenever you are ready."
          : daily.daysToMatchLongest > 0
            ? `${daily.daysToMatchLongest} more consecutive ${daily.daysToMatchLongest === 1 ? "day" : "days"} to match your best.`
            : "You are matching your best daily run.";
  document.querySelector("#achievements-weekly-current").textContent =
    `${achievementNumber.format(weekly.currentWeeklyStreak)} ${weekly.currentWeeklyStreak === 1 ? "week" : "weeks"}`;
  document.querySelector("#achievements-weekly-longest").textContent =
    `${achievementNumber.format(weekly.longestWeeklyStreak)} ${weekly.longestWeeklyStreak === 1 ? "week" : "weeks"}`;
  document.querySelector("#achievements-weekly-next").textContent = historical
    ? weekly.longestWeeklyStreak > 0
      ? `Historical best: ${weekly.longestWeeklyStreak} consecutive ${weekly.longestWeeklyStreak === 1 ? "week" : "weeks"}.`
      : "No active weeks have been recorded for this challenge yet."
    : weekly.isNewRecord
      ? `New personal best: ${weekly.currentWeeklyStreak} consecutive ${weekly.currentWeeklyStreak === 1 ? "week" : "weeks"}.`
      : weekly.currentWeeklyStreak > 0
        && weekly.currentWeeklyStreak === weekly.previousLongestWeeklyStreak
        ? "You have matched your previous best weekly run."
        : weekly.longestWeeklyStreak === 0
          ? "Your best weekly run starts when you are ready."
          : weekly.weeksToMatchLongest > 0
            ? `${weekly.weeksToMatchLongest} more consecutive ${weekly.weeksToMatchLongest === 1 ? "week" : "weeks"} to match your best.`
            : "You are matching your best weekly run.";
  document.querySelector("#achievements-weekly-context").textContent = historical
    ? "Historical challenge; weekly activity is still based on actual savings dates."
    : weekly.currentWeekHasSavings
      ? "At least one savings date is recorded this week."
      : weekly.currentWeeklyStreak > 0
        ? "Your previous active week remains counted until this week ends."
        : "One savings date in a week is enough to count it.";
  document.querySelector("#home-weekly-streak").textContent =
    `${achievementNumber.format(weekly.currentWeeklyStreak)} ${weekly.currentWeeklyStreak === 1 ? "week" : "weeks"}`;
  document.querySelector("#home-weekly-status").textContent = historical
    ? "Historical challenge; counted from actual savings dates."
    : weekly.currentWeekHasSavings
      ? `${weekly.longestWeeklyStreak} week${weekly.longestWeeklyStreak === 1 ? "" : "s"} is your longest run.`
      : weekly.currentWeeklyStreak > 0
        ? "Last week's activity remains active until this week ends."
        : "A week counts when you save at least once.";
  document.querySelector("#achievements-last-savings-date").textContent =
    daily.lastSavingsDate
      ? `Most recent savings date in this challenge: ${formatAchievementDate(daily.lastSavingsDate)}.`
      : "No savings dates recorded yet.";
}

function parseLocalDateKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

function getWeekActivityMap(transactions, weekDates, today) {
  const calendarYears = new Set(weekDates.map((dateKey) => Number(dateKey.slice(0, 4))));
  const activity = new Map();
  calendarYears.forEach((year) => {
    const heatmap = achievementAnalytics.buildHeatmapData(transactions, year, today);
    heatmap.cells.forEach((cell) => {
      if (!cell.isPlaceholder && weekDates.includes(cell.dateKey)) {
        activity.set(cell.dateKey, cell);
      }
    });
  });
  return activity;
}

function renderWeeklyActivity(snapshot) {
  const today = new Date();
  const todayKey = achievementStreaks.getLocalDateKey(today);
  const dates = achievementStreaks.getCurrentWeekDates(today);
  const activity = getWeekActivityMap(snapshot.transactions, dates, today);
  if (!dates.includes(selectedActivityDate)) {
    selectedActivityDate = todayKey;
  }
  const fragment = document.createDocumentFragment();
  let activeDayCount = 0;
  let weekTotal = 0;

  dates.forEach((dateKey) => {
    const day = activity.get(dateKey) || {
      dateKey,
      total: 0,
      transactionCount: 0,
      isFuture: dateKey > todayKey
    };
    const date = parseLocalDateKey(dateKey);
    const button = document.createElement("button");
    const weekday = document.createElement("span");
    const dayNumber = document.createElement("strong");
    const total = document.createElement("small");
    const isActive = day.transactionCount > 0 && !day.isFuture;
    if (isActive) {
      activeDayCount += 1;
      weekTotal += day.total;
    }
    button.type = "button";
    button.className = "weekly-activity-day";
    button.classList.toggle("is-today", dateKey === todayKey);
    button.classList.toggle("is-active", isActive);
    button.classList.toggle("is-future", day.isFuture);
    button.classList.toggle("is-selected", dateKey === selectedActivityDate);
    button.dataset.date = dateKey;
    button.setAttribute("aria-pressed", String(dateKey === selectedActivityDate));
    button.setAttribute("aria-label",
      `${achievementWeekdayFormatter.format(date)}, ${formatAchievementDate(dateKey)}, `
      + (isActive
        ? `${formatAchievementCurrency(day.total)} across ${day.transactionCount} savings ${day.transactionCount === 1 ? "entry" : "entries"}`
        : day.isFuture
          ? "Future date"
          : "No savings recorded"));
    weekday.textContent = achievementWeekdayFormatter.format(date);
    dayNumber.textContent = String(date.getDate());
    total.textContent = isActive ? formatAchievementCurrency(day.total) : "—";
    button.append(weekday, dayNumber, total);
    button.addEventListener("click", () => {
      selectedActivityDate = dateKey;
      renderWeeklyActivity(snapshot);
      document.querySelector(`.weekly-activity-day[data-date="${dateKey}"]`)
        ?.focus({ preventScroll: true });
    });
    fragment.append(button);
  });

  document.querySelector("#weekly-activity-grid").replaceChildren(fragment);
  document.querySelector("#weekly-activity-summary").textContent = activeDayCount
    ? `${activeDayCount} active ${activeDayCount === 1 ? "day" : "days"} · ${formatAchievementCurrency(weekTotal)} saved`
    : "No savings recorded this week";
  const selected = activity.get(selectedActivityDate);
  const selectedDate = parseLocalDateKey(selectedActivityDate);
  const selectedLabel = `${achievementWeekdayFormatter.format(selectedDate)}, ${formatAchievementDate(selectedActivityDate)}`;
  const detail = document.querySelector("#weekly-activity-detail");
  if (selected && selected.transactionCount > 0 && !selected.isFuture) {
    detail.textContent = `${selectedLabel}: ${formatAchievementCurrency(selected.total)} across ${selected.transactionCount} savings ${selected.transactionCount === 1 ? "entry" : "entries"} in this challenge year.`;
  } else if (selected && selected.isFuture) {
    detail.textContent = `${selectedLabel} has not happened yet.`;
  } else {
    detail.textContent = `${selectedLabel}: no savings recorded for this challenge year.`;
  }
  const actualYear = today.getFullYear();
  document.querySelector("#weekly-history-note").textContent =
    `Activity uses actual savings dates in the current calendar week (${actualYear}), filtered to the ${snapshot.year} challenge. Multiple entries on one day count as one active day.`;
}

function createMonthlyMilestone(month) {
  const card = document.createElement("article");
  const heading = document.createElement("div");
  const title = document.createElement("strong");
  const statusIcon = document.createElement("span");
  const count = document.createElement("small");
  const progressbar = document.createElement("span");
  const fill = document.createElement("span");
  card.className = `monthly-milestone${month.isComplete ? " is-complete" : ""}`;
  heading.className = "monthly-milestone-heading";
  title.textContent = month.monthLabel;
  if (month.isComplete) {
    statusIcon.append(createSvgIcon("icon-check"));
    statusIcon.setAttribute("aria-label", "Completed");
  }
  heading.append(title, statusIcon);
  count.textContent = `${month.completed} of ${month.total} amounts`;
  progressbar.className = "achievement-progress-track";
  progressbar.setAttribute("role", "progressbar");
  progressbar.setAttribute("aria-label", `${month.monthLabel} challenge amounts completed`);
  progressbar.setAttribute("aria-valuemin", "0");
  progressbar.setAttribute("aria-valuemax", String(month.total));
  progressbar.setAttribute("aria-valuenow", String(month.completed));
  fill.className = "achievement-progress-fill";
  fill.style.width = `${month.percent}%`;
  progressbar.append(fill);
  card.append(heading, count, progressbar);
  return card;
}

function renderMonthlyMilestones(snapshot) {
  const grid = document.querySelector("#monthly-milestone-grid");
  const fragment = document.createDocumentFragment();
  snapshot.months.forEach((month) => fragment.append(createMonthlyMilestone(month)));
  grid.replaceChildren(fragment);
  document.querySelector("#monthly-milestones-summary").textContent =
    `${snapshot.completedMonths} of 12 months complete`;
}

function getMilestoneProgress(achievement, snapshot) {
  if (achievement.id.startsWith("daily-streak-")) {
    return Math.max(
      achievement.progress.current,
      snapshot.dailyStreaks.currentStreak
    ) / achievement.progress.target;
  }
  if (achievement.id === "weekly-streak-4") {
    return Math.max(
      achievement.progress.current,
      snapshot.weeklyStreaks.currentWeeklyStreak
    ) / achievement.progress.target;
  }
  return getProgressPercent(achievement.progress) / 100;
}

function getMilestoneGuidance(achievement, snapshot) {
  const remaining = Math.max(0, achievement.progress.target - achievement.progress.current);
  if (achievement.category === "annual-goal" || achievement.category === "savings") {
    return `${formatAchievementCurrency(remaining)} more in confirmed savings to reach this milestone.`;
  }
  if (achievement.id.startsWith("daily-streak-")) {
    const current = snapshot.dailyStreaks.currentStreak;
    return current
      ? `Continue your current streak for ${Math.max(0, achievement.progress.target - current)} more consecutive ${achievement.progress.target - current === 1 ? "day" : "days"}.`
      : "Begin with a savings date when it suits you, then build a consecutive-day rhythm.";
  }
  if (achievement.id === "weekly-streak-4") {
    return snapshot.weeklyStreaks.currentWeeklyStreak
      ? `Continue the weekly rhythm for ${Math.max(0, achievement.progress.target - snapshot.weeklyStreaks.currentWeeklyStreak)} more active ${achievement.progress.target - snapshot.weeklyStreaks.currentWeeklyStreak === 1 ? "week" : "weeks"}.`
      : "One or more savings dates in a week count. There is no required amount or schedule.";
  }
  if (achievement.id === "comeback") {
    return snapshot.comebackProgressDays >= 7
      ? "Seven full days have passed; a new record can unlock this if you choose to save."
      : `After previous activity, allow ${7 - snapshot.comebackProgressDays} more full calendar ${7 - snapshot.comebackProgressDays === 1 ? "day" : "days"} without a record, then save only if it suits your budget.`;
  }
  if (achievement.id === "month-master") {
    return `${remaining} more challenge ${remaining === 1 ? "amount" : "amounts"} to finish ${snapshot.bestMonthProgress.monthLabel}.`;
  }
  if (achievement.id === "quarter-conqueror") {
    return `${remaining} more challenge ${remaining === 1 ? "amount" : "amounts"} to finish ${snapshot.bestQuarterProgress.label.toLowerCase()}.`;
  }
  if (achievement.id === "big-saver") {
    return `The largest available tile is ${formatAchievementCurrency(snapshot.daysInYear)}.`;
  }
  if (achievement.id === "year-champion") {
    return `${remaining} unique ${remaining === 1 ? "amount" : "amounts"} remain in this challenge.`;
  }
  if (achievement.id === "smart-saver") {
    return "Review an offline Smart Savings plan and confirm it only if it fits your budget.";
  }
  return `${remaining} more ${achievement.progress.unit} to reach this milestone.`;
}

function createUpcomingMilestone(achievement, snapshot) {
  const card = document.createElement("article");
  const heading = document.createElement("div");
  const title = document.createElement("h3");
  const copy = document.createElement("p");
  const progressbar = document.createElement("span");
  const fill = document.createElement("span");
  const count = document.createElement("small");
  const ratio = Math.min(1, Math.max(0, getMilestoneProgress(achievement, snapshot)));
  card.className = "upcoming-milestone";
  card.dataset.category = achievement.category;
  heading.className = "upcoming-milestone-heading";
  heading.append(createSvgIcon(achievement.icon), title);
  title.textContent = achievement.title;
  copy.textContent = getMilestoneGuidance(achievement, snapshot);
  progressbar.className = "achievement-progress-track";
  progressbar.setAttribute("aria-hidden", "true");
  fill.className = "achievement-progress-fill";
  fill.style.width = `${ratio * 100}%`;
  progressbar.append(fill);
  count.textContent = `${(ratio * 100).toFixed(0)}% progress`;
  card.append(heading, copy, progressbar, count);
  return card;
}

function renderUpcomingMilestones(achievements, snapshot) {
  const grid = document.querySelector("#upcoming-milestones-grid");
  const candidates = achievements
    .filter((achievement) => !achievement.eligible)
    .slice()
    .sort((first, second) => (
      getMilestoneProgress(second, snapshot) - getMilestoneProgress(first, snapshot)
      || first.title.localeCompare(second.title)
    ))
    .slice(0, 3);
  const fragment = document.createDocumentFragment();
  candidates.forEach((achievement) => {
    fragment.append(createUpcomingMilestone(achievement, snapshot));
  });
  grid.replaceChildren(fragment);
}

function renderRecentAchievements(achievements) {
  const recent = achievements
    .filter((achievement) => achievement.eligible && achievement.firstObservedAt)
    .slice()
    .sort((first, second) => Date.parse(second.firstObservedAt) - Date.parse(first.firstObservedAt))
    .slice(0, 3);
  const list = document.querySelector("#recent-achievement-list");
  const empty = document.querySelector("#recent-achievement-empty");
  const fragment = document.createDocumentFragment();
  recent.forEach((achievement) => {
    const button = document.createElement("button");
    const details = document.createElement("span");
    const title = document.createElement("strong");
    const date = document.createElement("small");
    button.className = "recent-achievement-row";
    button.type = "button";
    button.setAttribute(
      "aria-label",
      `${achievement.title}, unlocked ${formatAchievementTimestamp(achievement.firstObservedAt)}. View details.`
    );
    button.append(createSvgIcon(achievement.icon));
    title.textContent = achievement.title;
    date.textContent = `Unlocked ${formatAchievementTimestamp(achievement.firstObservedAt)}`;
    details.append(title, date);
    button.append(details, createSvgIcon("icon-arrow"));
    button.addEventListener("click", () => openAchievementDetails(achievement.id, button));
    fragment.append(button);
  });
  list.replaceChildren(fragment);
  empty.hidden = recent.length > 0;
}

function updateAchievementDetails(achievement) {
  const progressPercent = getProgressPercent(achievement.progress);
  const title = document.querySelector("#achievement-details-title");
  const icon = document.querySelector("#achievement-details-icon");
  const status = document.querySelector("#achievement-details-status");
  const progressbar = achievementDetailsDialog.querySelector(".achievement-detail-progress .achievement-progress-track");
  const fill = document.querySelector("#achievement-details-progress-fill");
  const detailRow = document.querySelector("#achievement-details-unlocked-row");
  const previousRow = document.querySelector("#achievement-details-previous-row");
  title.textContent = achievement.title;
  document.querySelector("#achievement-details-category").textContent =
    achievementCategoryNames[achievement.category].toLocaleUpperCase("en-IN");
  document.querySelector("#achievement-details-description").textContent =
    achievement.description;
  document.querySelector("#achievement-details-requirement").textContent =
    achievement.requirements;
  status.textContent = achievement.eligible
    ? achievement.firstObservedAt
      ? `Unlocked · ${formatAchievementTimestamp(achievement.firstObservedAt)}`
      : "Unlocked before achievement tracking began"
    : achievement.previouslyEarned
      ? "Locked now · this achievement was earned before"
      : "Not unlocked yet";
  document.querySelector("#achievement-details-progress-label").textContent =
    `${getAchievementProgressText(achievement)} · ${getAchievementProgressDetail(achievement)}`;
  icon.replaceChildren(createSvgIcon(achievement.icon));
  setProgressBar(progressbar, fill, progressPercent, getAchievementProgressText(achievement));
  detailRow.hidden = !achievement.eligible;
  document.querySelector("#achievement-details-unlocked-date").textContent =
    achievement.firstObservedAt
      ? formatAchievementTimestamp(achievement.firstObservedAt)
      : "Date not recorded";
  previousRow.hidden = !achievement.previouslyEarned || achievement.eligible;
  document.querySelector("#achievement-details-previous-date").textContent =
    achievement.firstObservedAt
      ? formatAchievementTimestamp(achievement.firstObservedAt)
      : "Date not recorded";
}

function openAchievementDetails(achievementId, returnFocusElement) {
  const { achievements } = getCurrentAchievementData();
  const achievement = achievements.find((item) => item.id === achievementId);
  if (!achievement) {
    return;
  }
  activeAchievementId = achievementId;
  updateAchievementDetails(achievement);
  achievementApp.openAppDialog(achievementDetailsDialog, returnFocusElement);
}

function renderAchievements() {
  const year = achievementApp.getSelectedYear();
  const { snapshot, achievements } = getCurrentAchievementData(year);
  document.querySelector("#achievements-year").textContent = String(year);
  renderLevelSummary(snapshot);
  renderStreakSummary(snapshot);
  renderWeeklyActivity(snapshot);
  renderMonthlyMilestones(snapshot);
  renderUpcomingMilestones(achievements, snapshot);
  renderRecentAchievements(achievements);
  renderAchievementFilters(achievements);
  renderAchievementCards(achievements);
  if (activeAchievementId && achievementDetailsDialog.open) {
    const active = achievements.find((achievement) => achievement.id === activeAchievementId);
    if (active) {
      updateAchievementDetails(active);
    }
  }
}

function formatCelebrationDescription(achievementCount, levelChange) {
  const parts = [];
  if (achievementCount) {
    parts.push(`${achievementCount} new achievement${achievementCount === 1 ? "" : "s"} unlocked.`);
  }
  if (levelChange) {
    parts.push(`You reached ${levelChange.level.name}.`);
  }
  return parts.join(" ");
}

function renderChallengeCompletion(completionYear, completionDate) {
  const snapshot = achievementApp.getGamificationSnapshot(completionYear);
  const level = achievementApp.getLevelProgress(completionYear);
  const summary = document.querySelector("#challenge-complete-summary");
  summary.hidden = false;
  document.querySelector("#completion-year").textContent =
    `${completionYear} challenge complete`;
  document.querySelector("#completion-amounts").textContent =
    `${achievementNumber.format(snapshot.completedCount)} / ${achievementNumber.format(snapshot.daysInYear)}`;
  document.querySelector("#completion-total").textContent =
    formatAchievementCurrency(snapshot.totalSaved);
  document.querySelector("#completion-active-days").textContent =
    achievementNumber.format(snapshot.dailyStreaks.activeDays);
  document.querySelector("#completion-daily-streak").textContent =
    `${achievementNumber.format(snapshot.dailyStreaks.longestStreak)} days`;
  document.querySelector("#completion-weekly-streak").textContent =
    `${achievementNumber.format(snapshot.weeklyStreaks.longestWeeklyStreak)} weeks`;
  document.querySelector("#completion-percent").textContent =
    `${Math.min(100, snapshot.totalSaved / snapshot.annualGoal * 100).toFixed(2)}%`;
  document.querySelector("#completion-level").textContent = level.level.name;
  document.querySelector("#completion-date-copy").textContent = completionDate
    ? `Challenge completed on ${formatAchievementTimestamp(completionDate)}.`
    : "Challenge completion date is not available.";
  document.querySelector("#celebration-actions").hidden = false;
}

function persistCelebrationAcknowledgement() {
  if (celebratedYear === null || !acknowledgedCelebrationIds.size) {
    return;
  }
  const saved = achievementApp.acknowledgeAchievementCelebrations(
    celebratedYear,
    [...acknowledgedCelebrationIds]
  );
  if (!saved) {
    return;
  }
  acknowledgedCelebrationIds.clear();
}

function closeGamificationCelebration() {
  if (celebrationTimer) {
    window.clearTimeout(celebrationTimer);
    celebrationTimer = 0;
  }
  gamificationCelebration.hidden = true;
  gamificationCelebration.classList.remove("is-completion");
  persistCelebrationAcknowledgement();
  queuedLevelChanges = [];
  queuedCompletion = null;
  celebratedYear = null;
}

function hideStaleGamificationCelebration() {
  if (celebrationTimer) {
    window.clearTimeout(celebrationTimer);
    celebrationTimer = 0;
  }
  persistCelebrationAcknowledgement();
  gamificationCelebration.hidden = true;
  gamificationCelebration.classList.remove("is-completion");
  queuedLevelChanges = [];
  queuedCompletion = null;
  celebratedYear = null;
}

function renderGamificationCelebration(year) {
  if (document.querySelector("dialog[open]")) {
    return false;
  }
  const pending = achievementApp.getPendingCelebrations()
    .filter((item) => item.challengeYear === year);
  const levelChange = queuedLevelChanges.find((item) => item.challengeYear === year) || null;
  const completion = pending.find((item) => item.id === "year-champion")
    ? {
      challengeYear: year,
      completedAt: pending.find((item) => item.id === "year-champion").firstObservedAt
    }
    : queuedCompletion && queuedCompletion.challengeYear === year
      ? queuedCompletion
      : null;
  if (!pending.length && !levelChange) {
    return false;
  }

  const completionPanel = Boolean(completion);
  const title = document.querySelector("#gamification-celebration-title");
  const copy = document.querySelector("#gamification-celebration-copy");
  const list = document.querySelector("#celebration-achievement-list");
  const levelCopy = document.querySelector("#celebration-level-copy");
  const completionSummary = document.querySelector("#challenge-complete-summary");
  title.textContent = completionPanel
    ? "A year of progress!"
    : pending.length
      ? pending.length === 1 ? "Achievement unlocked!" : "Achievements unlocked!"
      : "Level up!";
  document.querySelector("#gamification-celebration-eyebrow").textContent =
    completionPanel ? "CHALLENGE COMPLETE" : "A MOMENT TO CELEBRATE";
  copy.textContent = completionPanel
    ? `You completed every unique amount in the ${year} challenge. Your records, effort, and consistency all added up.`
    : formatCelebrationDescription(pending.length, levelChange);

  const fragment = document.createDocumentFragment();
  pending.slice(0, 6).forEach((achievement) => {
    const item = document.createElement("li");
    item.append(createSvgIcon("icon-check"), document.createTextNode(achievement.title));
    fragment.append(item);
    acknowledgedCelebrationIds.add(achievement.id);
  });
  if (pending.length > 6) {
    const additional = document.createElement("li");
    additional.textContent = `And ${pending.length - 6} more achievement${pending.length - 6 === 1 ? "" : "s"}.`;
    fragment.append(additional);
  }
  pending.forEach((achievement) => acknowledgedCelebrationIds.add(achievement.id));
  list.replaceChildren(fragment);
  list.hidden = pending.length === 0;
  levelCopy.textContent = levelChange
    ? `New level: ${levelChange.level.name}.`
    : "";
  levelCopy.hidden = !levelChange;
  completionSummary.hidden = !completionPanel;
  document.querySelector("#celebration-actions").hidden = !completionPanel;
  if (completionPanel) {
    renderChallengeCompletion(year, completion.completedAt);
  }
  gamificationCelebration.classList.toggle("is-completion", completionPanel);
  gamificationCelebration.hidden = false;
  celebratedYear = year;
  queuedLevelChanges = queuedLevelChanges.filter(
    (item) => item.challengeYear !== year
  );
  if (completionPanel) {
    queuedCompletion = null;
  }
  if (celebrationTimer) {
    window.clearTimeout(celebrationTimer);
  }
  celebrationTimer = completionPanel
    ? 0
    : window.setTimeout(closeGamificationCelebration, 12000);
  return true;
}

function waitForDialogsToClose(year) {
  if (!document.querySelector("dialog[open]")) {
    renderGamificationCelebration(year);
    return;
  }
  document.querySelectorAll("dialog[open]").forEach((dialog) => {
    if (!celebrationCloseListeners.has(dialog)) {
      celebrationCloseListeners.add(dialog);
      dialog.addEventListener("close", () => {
        celebrationCloseListeners.delete(dialog);
        if (!document.querySelector("dialog[open]")) {
          renderGamificationCelebration(year);
        }
      }, { once: true });
    }
  });
}

function handleGamificationChange(change = {}) {
  const selectedYear = achievementApp.getSelectedYear();
  if (change.type === "transactions" && !gamificationCelebration.hidden
    && celebratedYear !== null) {
    const pending = achievementApp.getPendingCelebrations()
      .filter((item) => item.challengeYear === celebratedYear);
    const hasCompletion = pending.some((item) => item.id === "year-champion");
    const wasCompletion = gamificationCelebration.classList.contains("is-completion");
    if ((wasCompletion && !hasCompletion) || (!pending.length && !queuedLevelChanges.length)) {
      hideStaleGamificationCelebration();
    } else {
      renderGamificationCelebration(celebratedYear);
    }
  }
  const relevantLevels = (change.levelChanges || [])
    .filter((item) => item.challengeYear === selectedYear);
  relevantLevels.forEach((item) => {
    if (!queuedLevelChanges.some((queued) => (
      queued.challengeYear === item.challengeYear
      && queued.level.id === item.level.id
    ))) {
      queuedLevelChanges.push(item);
    }
  });
  queuedCompletion = (change.challengeCompletions || [])
    .find((item) => item.challengeYear === selectedYear) || queuedCompletion;
  if (relevantLevels.length || queuedCompletion) {
    window.setTimeout(() => waitForDialogsToClose(selectedYear), 220);
  }

  const pending = achievementApp.getPendingCelebrations()
    .some((item) => item.challengeYear === selectedYear);
  if (pending && !relevantLevels.length && !queuedCompletion) {
    window.setTimeout(() => waitForDialogsToClose(selectedYear), 0);
  }
}

document.querySelectorAll("[data-achievement-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    activeAchievementFilter = button.dataset.achievementFilter;
    renderAchievements();
  });
});

document.querySelectorAll("[data-achievement-category]").forEach((button) => {
  button.addEventListener("click", () => {
    activeAchievementCategory = button.dataset.achievementCategory;
    renderAchievements();
  });
});

document.querySelector("#achievement-sort").addEventListener("change", (event) => {
  activeAchievementSort = event.currentTarget.value;
  renderAchievements();
});

document.querySelector("#close-achievement-details").addEventListener("click", () => {
  achievementApp.closeAppDialog(achievementDetailsDialog);
});

achievementDetailsDialog.addEventListener("close", () => {
  activeAchievementId = null;
});

document.querySelector("#close-gamification-celebration").addEventListener(
  "click",
  closeGamificationCelebration
);

document.querySelectorAll("#celebration-view-analytics, #celebration-view-achievements")
  .forEach((button) => {
    button.addEventListener("click", () => {
      closeGamificationCelebration();
    });
  });

achievementApp.subscribe((change) => {
  renderAchievements();
  handleGamificationChange(change);
});
