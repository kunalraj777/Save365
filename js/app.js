"use strict";

const currentYear = new Date().getFullYear();
const yearSelect = document.querySelector("#year-select");
const amountGrid = document.querySelector("#amount-grid");
const amountSearch = document.querySelector("#amount-search");
const clearSearchButton = document.querySelector("#clear-search");
const emptyState = document.querySelector("#grid-empty-state");
const toastContainer = document.querySelector("#toast-container");
const saveDialog = document.querySelector("#save-dialog");
const batchConfirmDialog = document.querySelector("#batch-confirm-dialog");
const transactionDialog = document.querySelector("#transaction-dialog");
const noteEditDialog = document.querySelector("#note-edit-dialog");
const removeDialog = document.querySelector("#remove-dialog");
const saveNote = document.querySelector("#savings-note");
const confirmSaveButton = document.querySelector("#confirm-save");
const transactionNoteInput = document.querySelector("#transaction-note-input");
const saveNoteEditButton = document.querySelector("#save-note-edit");
const reminderPanel = document.querySelector("#reminder-settings-panel");
const notificationButton = document.querySelector("#notification-button");
const challengeCard = document.querySelector("#challenge-card");
const homeChallengeSlot = document.querySelector("#home-challenge-slot");
const saveChallengeSlot = document.querySelector("#save-challenge-slot");
const storageService = window.Save365Storage;
const calendarUtils = window.Save365CalendarUtils;
const achievementEngine = window.Save365AchievementEngine;
const challengeMonthFormatter = new Intl.DateTimeFormat("en-IN", { month: "long" });
const appStateListeners = new Set();
const toastTimers = new WeakMap();
const dialogFocusTargets = new WeakMap();
const closingDialogs = new WeakSet();
const monthlyViewMonths = new Map();
const viewScrollPositions = new Map();
let toastSequence = 0;
let transactionSequence = 0;
let reminderPanelOpen = false;
let reminderPanelTimer = 0;
let reminderPanelSequence = 0;
let pendingSave = null;
let pendingBatch = null;
let activeTransaction = null;
let pendingRemoval = null;
let isConfirmingSave = false;
let isConfirmingBatch = false;
let isConfirmingRemoval = false;
let isSavingNote = false;
let activeViewName = document.querySelector("[data-section].is-active")?.dataset.section || "home";
let navigationSequence = 0;

const appState = {
  selectedYear: currentYear,
  daysInYear: getDaysInYear(currentYear),
  annualSavingsGoal: calculateAnnualGoal(currentYear),
  transactionsByYear: new Map([[currentYear, []]]),
  achievementMetadata: [],
  activeFilter: "all",
  searchQuery: "",
  gridView: "amount",
  theme: "light",
  themePreference: "system",
  animationsEnabled: true,
  privacyEnabled: false,
  hapticsEnabled: true,
  reminder: { enabled: false, time: "09:00", lastReminderDate: null },
  profile: { name: "", onboardingComplete: false },
  onboarding: { version: 0, completed: false },
  storageRevision: 0,
  storageWritable: true
};

function isLeapYear(year) {
  return calendarUtils.isLeapYear(year);
}

function getDaysInYear(year) {
  return isLeapYear(year) ? 366 : 365;
}

function calculateAnnualGoal(year) {
  const numberOfAmounts = getDaysInYear(year);
  return numberOfAmounts * (numberOfAmounts + 1) / 2;
}

function formatRupees(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(amount);
}

function getYearTransactions(year = appState.selectedYear) {
  if (!appState.transactionsByYear.has(year)) {
    appState.transactionsByYear.set(year, []);
  }
  return appState.transactionsByYear.get(year);
}

function getAllTransactions(transactionsByYear = appState.transactionsByYear) {
  return Array.from(transactionsByYear.values()).flat();
}

function createTransactionsByYear(transactions) {
  const transactionsByYear = new Map();
  transactions.forEach((transaction) => {
    if (!transactionsByYear.has(transaction.challengeYear)) {
      transactionsByYear.set(transaction.challengeYear, []);
    }
    transactionsByYear.get(transaction.challengeYear).push(transaction);
  });
  return transactionsByYear;
}

function notifyStateChange(change = {}) {
  for (const listener of appStateListeners) {
    try {
      listener(change);
    } catch (error) {
      console.error("Save365 could not refresh a subscribed view.", error);
    }
  }
}

function getCompletedAmounts(year = appState.selectedYear) {
  return new Set(getYearTransactions(year).map((transaction) => transaction.amount));
}

function getMonthlyViewMonth(year = appState.selectedYear) {
  if (!monthlyViewMonths.has(year)) {
    const initialMonth = year === currentYear ? new Date().getMonth() + 1 : 1;
    monthlyViewMonths.set(year, initialMonth);
  }
  return monthlyViewMonths.get(year);
}

function getDashboardStats(year = appState.selectedYear) {
  const transactions = getYearTransactions(year);
  const numberOfAmounts = getDaysInYear(year);
  const annualGoal = calculateAnnualGoal(year);
  const totalSavings = transactions.reduce((total, transaction) => total + transaction.amount, 0);
  const completedCount = transactions.length;

  return {
    completedCount,
    totalSavings,
    remainingSavings: annualGoal - totalSavings,
    remainingCount: numberOfAmounts - completedCount,
    progressPercent: annualGoal === 0
      ? 0
      : totalSavings / annualGoal * 100
  };
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatSavingsDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long" })
    .format(new Date(year, month - 1, day));
}

function formatCreatedAt(timestamp) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(timestamp));
}

function createTransactionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  transactionSequence += 1;
  return `save365-${Date.now()}-${transactionSequence}`;
}

function recordSavingsTransaction(amount, challengeYear, note, savingsDate) {
  if (!Number.isInteger(challengeYear) || !Number.isInteger(amount)
    || amount < 1 || amount > getDaysInYear(challengeYear)) {
    return { success: false, reason: "invalid" };
  }

  if (getYearTransactions(challengeYear).some((transaction) => transaction.amount === amount)) {
    return { success: false, reason: "duplicate" };
  }

  const transaction = {
    id: createTransactionId(),
    amount,
    challengeYear,
    savingsDate,
    createdAt: new Date().toISOString(),
    note: note.trim()
  };

  return { success: true, transaction };
}

function findTransactionById(transactionId) {
  for (const [challengeYear, transactions] of appState.transactionsByYear) {
    const transaction = transactions.find((item) => item.id === transactionId);
    if (transaction) {
      return { challengeYear, transaction };
    }
  }
  return null;
}

function removeSavingsTransaction(transactionId, challengeYear) {
  const transactions = getAllTransactions();
  const transactionIndex = transactions.findIndex(
    (item) => item.id === transactionId && item.challengeYear === challengeYear
  );
  if (transactionIndex === -1) {
    return null;
  }
  const [transaction] = transactions.splice(transactionIndex, 1);
  return { transaction, transactions };
}

function removeSavingsTransactions(transactionIds, challengeYear) {
  if (!Array.isArray(transactionIds) || !transactionIds.length
    || !Number.isInteger(challengeYear)) {
    return null;
  }

  const ids = new Set(transactionIds);
  if (ids.size !== transactionIds.length) {
    return null;
  }

  const transactions = getAllTransactions();
  const removed = transactions.filter((transaction) => ids.has(transaction.id));
  if (removed.length !== ids.size
    || removed.some((transaction) => transaction.challengeYear !== challengeYear)) {
    return null;
  }

  return {
    removed,
    transactions: transactions.filter((transaction) => !ids.has(transaction.id))
  };
}

function recordSavingsBatch(amounts, challengeYear, budget, note) {
  if (!Array.isArray(amounts) || !amounts.length
    || !Number.isInteger(challengeYear)
    || challengeYear !== appState.selectedYear
    || !Number.isSafeInteger(budget) || budget < 1
    || typeof note !== "string" || note.length > 200) {
    return { success: false, reason: "invalid" };
  }

  const existingAmounts = getCompletedAmounts(challengeYear);
  const requestedAmounts = new Set();
  let total = 0;
  for (const amount of amounts) {
    if (!Number.isInteger(amount) || amount < 1 || amount > getDaysInYear(challengeYear)) {
      return { success: false, reason: "invalid" };
    }
    if (existingAmounts.has(amount) || requestedAmounts.has(amount)) {
      return { success: false, reason: "duplicate" };
    }
    requestedAmounts.add(amount);
    total += amount;
  }
  if (!Number.isSafeInteger(total) || total > budget) {
    return { success: false, reason: "budget" };
  }

  const savingsDate = getLocalDateString();
  const normalizedNote = note.trim();
  const transactions = amounts.map((amount) => ({
    id: createTransactionId(),
    amount,
    challengeYear,
    savingsDate,
    createdAt: new Date().toISOString(),
    note: normalizedNote,
    source: "smart-batch"
  }));
  const commitResult = commitTransactions([...getAllTransactions(), ...transactions]);
  if (!commitResult.success) {
    return { success: false, reason: "storage", code: commitResult.code };
  }

  refreshSelectedYear(challengeYear);
  return {
    success: true,
    challengeYear,
    total,
    transactions: transactions.map((transaction) => ({ ...transaction }))
  };
}

function undoSavingsBatch(transactionIds, challengeYear) {
  const removal = removeSavingsTransactions(transactionIds, challengeYear);
  if (!removal) {
    return { success: false, reason: "stale" };
  }

  const result = commitTransactions(removal.transactions);
  if (!result.success) {
    return { success: false, reason: "storage", code: result.code };
  }
  refreshSelectedYear(challengeYear);
  return { success: true, removed: removal.removed.map((transaction) => ({ ...transaction })) };
}

function populateYearOptions(selectedYear = currentYear) {
  yearSelect.replaceChildren();
  const years = [];
  for (let year = currentYear - 5; year <= currentYear + 10; year += 1) {
    years.push(year);
  }
  if (!years.includes(selectedYear)) {
    years.push(selectedYear);
    years.sort((first, second) => first - second);
  }
  for (const year of years) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    option.selected = year === selectedYear;
    yearSelect.append(option);
  }
}

function updateSavingsCompanion(progress) {
  const percent = Math.max(0, Math.min(progress, 100));
  const stage = percent >= 100
    ? { label: "Completed golden savings tree", message: "Your full-year journey has blossomed!" }
    : percent >= 75
      ? { label: "Money tree", message: "Look how far you've come." }
      : percent >= 50
        ? { label: "Growing plant", message: "Your consistency is paying off." }
        : percent >= 25
          ? { label: "Young plant", message: "Your savings are taking root." }
          : percent >= 5
            ? { label: "Small sprout", message: "A little growth, one rupee at a time." }
            : { label: "Seed", message: "Every rupee helps you grow." };
  document.querySelector("#companion-percent").textContent = `${Number(percent.toFixed(1))}%`;
  document.querySelector("#companion-stage").textContent = `${stage.label} · ${stage.message}`;
  document.querySelector("#companion-art").dataset.stage =
    percent >= 100 ? "complete" : percent >= 75 ? "tree" : percent >= 50 ? "growing" : percent >= 25 ? "young" : percent >= 5 ? "sprout" : "seed";
  document.querySelector("#companion-crown").setAttribute("display", percent >= 75 ? "block" : "none");
  document.querySelector("#companion-leaf-left").style.opacity = percent >= 25 ? "1" : "0";
  document.querySelector("#companion-leaf-right").style.opacity = percent >= 50 ? "1" : "0";
}

function applyPrivacyMode() {
  const hidden = appState.privacyEnabled;
  const masked = "••••";
  const selectors = [
    "#total-saved",
    "#save-total-saved",
    "#annual-target",
    "#saved-label",
    "#remaining-label"
  ];
  selectors.forEach((selector) => {
    const element = document.querySelector(selector);
    if (!element) return;
    if (element.textContent !== masked) {
      element.dataset.actualText = element.textContent;
    }
    if (hidden) {
      element.textContent = masked;
    } else {
      element.textContent = element.dataset.actualText;
    }
  });
  const toggle = document.querySelector("#privacy-toggle");
  if (toggle) {
    toggle.setAttribute("aria-pressed", String(hidden));
    toggle.setAttribute("aria-label", hidden ? "Show savings amounts" : "Hide savings amounts");
  }
  document.body.classList.toggle("privacy-enabled", hidden);
}

function updateDashboard() {
  const stats = getDashboardStats();
  const displayedPercent = stats.progressPercent > 0 && stats.progressPercent < 0.01
    ? "<0.01"
    : String(Number(stats.progressPercent.toFixed(2)));

  document.querySelector("#challenge-year-label").textContent = String(appState.selectedYear);
  document.querySelector("#annual-target").textContent = formatRupees(appState.annualSavingsGoal);
  document.querySelector("#total-saved").textContent = formatRupees(stats.totalSavings);
  document.querySelector("#save-total-saved").textContent = formatRupees(stats.totalSavings);
  document.querySelector("#goal-percent-number").textContent = displayedPercent;
  document.querySelector("#goal-progress").setAttribute("aria-valuenow", String(stats.progressPercent));
  document.querySelector(".progress-fill").style.width = `${Math.min(stats.progressPercent, 100)}%`;
  document.querySelector("#saved-label").textContent = `${formatRupees(stats.totalSavings)} saved`;
  document.querySelector("#remaining-label").textContent = `${formatRupees(stats.remainingSavings)} to go`;
  document.querySelector("#completed-count").textContent = String(stats.completedCount);
  document.querySelector("#remaining-count").textContent = String(stats.remainingCount);
  document.querySelector("#completed-summary").textContent = String(stats.completedCount);
  document.querySelector("#remaining-summary").textContent = String(stats.remainingCount);
  applyPrivacyMode();
  updateSavingsCompanion(stats.progressPercent);
  document.querySelector("#days-total").textContent = String(appState.daysInYear);
  document.querySelector("#all-filter-count").textContent = String(appState.daysInYear);
  document.querySelector("#pending-filter-count").textContent = String(stats.remainingCount);
  document.querySelector("#saved-filter-count").textContent = String(stats.completedCount);
}

function renderAmountView(options = {}) {
  renderSavingsGridView("amount", options);
}

function renderDateView(options = {}) {
  renderSavingsGridView("date", options);
}

function renderMonthlyView(options = {}) {
  renderSavingsGridView("monthly", options);
}

function renderGrid(options = {}) {
  if (appState.gridView === "date") {
    renderDateView(options);
  } else if (appState.gridView === "monthly") {
    renderMonthlyView(options);
  } else {
    renderAmountView(options);
  }
}

function highlightToday(tile, amount, todayAmount) {
  const isToday = amount === todayAmount;
  if (isToday) {
    tile.classList.add("is-today");
  }
  return isToday;
}

function renderSavingsGridView(view, { animateTransactionId = null } = {}) {
  const completedAmounts = getCompletedAmounts();
  const transactionsByAmount = new Map(
    getYearTransactions().map((transaction) => [transaction.amount, transaction])
  );
  const isMonthlyView = view === "monthly";
  const selectedMonth = isMonthlyView ? getMonthlyViewMonth() : null;
  const availableAmounts = isMonthlyView
    ? calendarUtils.getMonthlyChallengeAmounts(appState.selectedYear, selectedMonth)
    : Array.from({ length: appState.daysInYear }, (_, index) => index + 1);
  const today = new Date();
  const todayAmount = appState.selectedYear === today.getFullYear()
    ? calendarUtils.getDayNumberFromDate(today)
    : null;
  const fragment = document.createDocumentFragment();
  let visibleCount = 0;
  let savedCount = 0;

  amountGrid.classList.toggle("is-date-view", view === "date");
  amountGrid.classList.toggle("is-monthly-view", isMonthlyView);
  document.querySelectorAll("[data-savings-view]").forEach((button) => {
    const isSelected = button.dataset.savingsView === appState.gridView;
    button.classList.toggle("is-selected", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });
  amountSearch.placeholder = view === "amount"
    ? "Search amount"
    : "Search amount or date";
  amountSearch.closest(".search-field").querySelector(".visually-hidden").textContent =
    view === "amount" ? "Search amounts" : "Search amounts or challenge dates";

  const monthlyToolbar = document.querySelector("#monthly-view-toolbar");
  const monthlySummary = document.querySelector("#monthly-challenge-summary");
  monthlyToolbar.hidden = !isMonthlyView;
  monthlySummary.hidden = !isMonthlyView;
  if (isMonthlyView) {
    const monthSelect = document.querySelector("#challenge-month-select");
    const selectedYear = String(appState.selectedYear);
    if (monthSelect.dataset.year !== selectedYear) {
      monthSelect.replaceChildren();
      for (let month = 1; month <= 12; month += 1) {
        const firstAmount = calendarUtils.getMonthlyChallengeAmounts(appState.selectedYear, month)[0];
        const monthDate = calendarUtils.getDateFromDayNumber(appState.selectedYear, firstAmount);
        const monthLabel = challengeMonthFormatter.format(monthDate);
        monthSelect.add(new Option(monthLabel, String(month)));
      }
      monthSelect.dataset.year = selectedYear;
    }
    monthSelect.value = String(selectedMonth);
    document.querySelector("#previous-challenge-month").disabled = selectedMonth === 1;
    document.querySelector("#next-challenge-month").disabled = selectedMonth === 12;

    const progress = calendarUtils.calculateMonthlyChallengeProgress(
      appState.selectedYear,
      selectedMonth,
      completedAmounts
    );
    const monthName = challengeMonthFormatter
      .format(calendarUtils.getDateFromDayNumber(appState.selectedYear, availableAmounts[0]));
    document.querySelector("#monthly-summary-title").textContent =
      `${monthName} ${appState.selectedYear}`;
    document.querySelector("#monthly-challenge-target").textContent = formatRupees(progress.target);
    document.querySelector("#monthly-challenge-completed").textContent =
      formatRupees(progress.completedValue);
    document.querySelector("#monthly-challenge-remaining").textContent =
      formatRupees(progress.remainingValue);
    document.querySelector("#monthly-challenge-tiles").textContent =
      `${progress.completedTileCount} of ${progress.totalTileCount}`;
    const financialPercent = progress.financialCompletionPercent;
    const displayedFinancialPercent = financialPercent > 0 && financialPercent < 0.01
      ? "<0.01"
      : financialPercent.toFixed(2);
    document.querySelector("#monthly-financial-percent").textContent =
      `${displayedFinancialPercent}%`;
    const progressBar = document.querySelector("#monthly-financial-progress");
    progressBar.setAttribute("aria-valuenow", String(financialPercent));
    progressBar.querySelector(".monthly-progress-fill").style.width =
      `${Math.min(financialPercent, 100)}%`;
    const displayedTilePercent = progress.tileCompletionPercent.toFixed(2);
    document.querySelector("#monthly-tile-percent").textContent =
      `${displayedTilePercent}% of challenge tiles completed`;
  }

  const normalizedSearch = appState.searchQuery.toLocaleLowerCase().replace(/,/g, " ");
  const normalizedSearchWords = normalizedSearch.replace(/\s+/g, " ").trim();
  function matchesSearch(amount) {
    if (!normalizedSearchWords || String(amount).includes(normalizedSearchWords)) {
      return true;
    }
    if (view === "amount") {
      return false;
    }

    const challengeDate = calendarUtils.getDateFromDayNumber(appState.selectedYear, amount);
    const day = challengeDate.getDate();
    const monthName = challengeMonthFormatter.format(challengeDate);
    const dateTerms = [
      calendarUtils.formatChallengeDate(appState.selectedYear, amount),
      calendarUtils.formatChallengeDate(appState.selectedYear, amount, { month: "long" }),
      calendarUtils.formatChallengeDate(appState.selectedYear, amount, {
        month: "long",
        includeYear: true
      }),
      `${monthName} ${day}`,
      `${monthName} ${day} ${appState.selectedYear}`
    ];
    return dateTerms.some((term) => (
      term.toLocaleLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim()
        .includes(normalizedSearchWords)
    ));
  }

  availableAmounts.forEach((amount) => {
    const transaction = transactionsByAmount.get(amount);
    const isSaved = completedAmounts.has(amount);
    const matchesFilter = appState.activeFilter === "all"
      || (appState.activeFilter === "saved" && isSaved)
      || (appState.activeFilter === "pending" && !isSaved);

    if (isSaved) {
      savedCount += 1;
    }
    if (!matchesFilter || !matchesSearch(amount)) {
      return;
    }

    const tile = document.createElement("button");
    const amountLabel = document.createElement("span");
    tile.type = "button";
    tile.id = `amount-${appState.selectedYear}-${amount}`;
    tile.className = `amount-tile${isSaved ? " is-saved" : ""}`;
    if (view === "date") {
      tile.classList.add("has-challenge-date");
    } else if (isMonthlyView) {
      tile.classList.add("has-challenge-date", "monthly-challenge-tile");
    }
    const isToday = highlightToday(tile, amount, todayAmount);
    if (transaction && transaction.id === animateTransactionId) {
      tile.classList.add("just-completed");
    }
    tile.dataset.amount = String(amount);
    tile.dataset.year = String(appState.selectedYear);
    if (transaction) {
      tile.dataset.transactionId = transaction.id;
    }
    const dateLabel = view === "amount"
      ? ""
      : calendarUtils.formatChallengeDate(appState.selectedYear, amount);
    const longChallengeDate = view === "amount"
      ? ""
      : calendarUtils.formatChallengeDate(appState.selectedYear, amount, {
        month: "long",
        includeYear: true
      });
    const statusLabel = isSaved ? "saved. Activate to view transaction details."
      : "pending. Activate to confirm savings.";
    tile.setAttribute("aria-label",
      `${formatRupees(amount)}${dateLabel ? `, challenge date ${longChallengeDate}` : ""}, ${statusLabel}`
      + (isToday ? " Today's challenge amount." : ""));
    amountLabel.className = "amount-value";
    amountLabel.textContent = formatRupees(amount);
    tile.append(amountLabel);

    if (dateLabel) {
      const dateElement = document.createElement("span");
      dateElement.className = "challenge-date-label";
      dateElement.textContent = dateLabel;
      tile.append(dateElement);
    }

    if (isSaved) {
      const checkIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const useIcon = document.createElementNS("http://www.w3.org/2000/svg", "use");
      checkIcon.classList.add("icon");
      checkIcon.setAttribute("aria-hidden", "true");
      useIcon.setAttribute("href", "#icon-check");
      checkIcon.append(useIcon);
      tile.append(checkIcon);
    }

    fragment.append(tile);
    visibleCount += 1;
  });

  amountGrid.replaceChildren(fragment);
  amountGrid.hidden = visibleCount === 0;
  emptyState.hidden = visibleCount !== 0;
  clearSearchButton.hidden = appState.searchQuery.length === 0;
  document.querySelector("#all-filter-count").textContent = String(availableAmounts.length);
  document.querySelector("#pending-filter-count").textContent =
    String(availableAmounts.length - savedCount);
  document.querySelector("#saved-filter-count").textContent = String(savedCount);
  document.querySelector("#grid-results-summary").textContent =
    `Showing ${visibleCount} of ${availableAmounts.length} amounts`;

  if (visibleCount > 0) {
    emptyState.textContent = "";
  } else if (appState.activeFilter === "saved" && !appState.searchQuery) {
    emptyState.textContent = isMonthlyView
      ? "No saved amounts in this challenge month yet."
      : "No saved amounts yet. Your completed amounts will appear here.";
  } else if (appState.activeFilter === "saved") {
    emptyState.textContent = "No saved amounts match your search. Try another number.";
  } else {
    emptyState.textContent = isMonthlyView
      ? "No challenge amounts in this month match your search."
      : "No amounts match your search. Try another number.";
  }
}

function applyTheme(theme) {
  const button = document.querySelector("#theme-toggle");
  appState.themePreference = theme;
  const resolvedTheme = theme === "system"
    ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : theme;
  appState.theme = resolvedTheme;
  document.documentElement.dataset.theme = resolvedTheme;
  button.setAttribute("aria-pressed", String(resolvedTheme === "dark"));
  button.setAttribute("aria-label", `Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`);
}

function applyStoredData(data, writable = true) {
  appState.transactionsByYear = createTransactionsByYear(data.transactions);
  appState.achievementMetadata = data.achievementMetadata.map((record) => ({ ...record }));
  appState.storageRevision = data.revision;
  appState.storageWritable = writable;
  appState.selectedYear = data.preferences.selectedYear;
  appState.gridView = data.preferences.gridView || "amount";
  appState.animationsEnabled = data.preferences.animationsEnabled !== false;
  appState.privacyEnabled = data.preferences.privacyEnabled === true;
  appState.hapticsEnabled = data.preferences.hapticsEnabled !== false;
  appState.reminder = { ...data.preferences.reminder };
  appState.profile = { ...data.preferences.profile };
  appState.onboarding = { ...data.preferences.onboarding };
  appState.daysInYear = getDaysInYear(appState.selectedYear);
  appState.annualSavingsGoal = calculateAnnualGoal(appState.selectedYear);
  populateYearOptions(appState.selectedYear);
  yearSelect.value = String(appState.selectedYear);
  applyTheme(data.preferences.theme);
  document.documentElement.dataset.animations = appState.animationsEnabled ? "on" : "off";
}

function storageErrorMessage(code) {
  if (code === "unavailable") {
    return "Device storage is unavailable. Your change was not saved.";
  }
  if (code === "quota") {
    return "Device storage is full. Your change was not saved.";
  }
  if (code === "conflict") {
    return "Your data changed in another tab. The latest version was loaded; please try again.";
  }
  if (code === "corrupt" || code === "invalid" || code === "unsupported") {
    return "Saved data could not be updated safely. The original data was preserved.";
  }
  return "Unable to save your progress. Please try again.";
}

function getCurrentPreferences(overrides = {}) {
  return {
    selectedYear: overrides.selectedYear ?? appState.selectedYear,
    theme: overrides.theme ?? appState.themePreference,
    gridView: overrides.gridView ?? appState.gridView,
    animationsEnabled: overrides.animationsEnabled ?? appState.animationsEnabled,
    privacyEnabled: overrides.privacyEnabled ?? appState.privacyEnabled,
    hapticsEnabled: overrides.hapticsEnabled ?? appState.hapticsEnabled,
    reminder: overrides.reminder ?? { ...appState.reminder },
    profile: overrides.profile ?? { ...appState.profile },
    onboarding: overrides.onboarding ?? { ...appState.onboarding }
  };
}

function updatePreferences(updates) {
  const preferences = getCurrentPreferences(updates);
  const result = saveDataSnapshot(getAllTransactions(), preferences);
  if (!result.success) {
    return result;
  }
  applyStoredData(result.data);
  updateDashboard();
  renderGrid();
  notifyStateChange({ type: "preferences" });
  return result;
}

function restoreBackup(backup) {
  if (!appState.storageWritable) {
    return { success: false, code: "invalid" };
  }
  const result = storageService.replaceApplicationData(backup, appState.storageRevision);
  if (!result.success) {
    return result;
  }
  applyStoredData(result.data);
  updateDashboard();
  renderGrid();
  notifyStateChange({ type: "restore" });
  showToast("Backup restored successfully.", { type: "success" });
  return result;
}

function saveDataSnapshot(
  transactions,
  preferences,
  achievementMetadata = appState.achievementMetadata
) {
  if (!appState.storageWritable) {
    showToast("Saved data is read-only to protect it from being overwritten.", { type: "error" });
    return { success: false, code: "invalid" };
  }

  let result;
  try {
    result = storageService.saveApplicationData({
      transactions,
      achievementMetadata,
      preferences,
      revision: appState.storageRevision
    });
  } catch (error) {
    console.error("Save365 could not write application data.", error);
    result = { success: false, code: "write" };
  }

  if (result.success) {
    appState.storageRevision = result.data.revision;
    appState.achievementMetadata = result.data.achievementMetadata
      .map((record) => ({ ...record }));
    return result;
  }

  if (result.code === "conflict" && result.data) {
    applyStoredData(result.data);
    updateDashboard();
    renderGrid();
    notifyStateChange();
  }
  showToast(storageErrorMessage(result.code), { type: "error", duration: 4500 });
  return result;
}

function commitTransactions(transactions) {
  const previousIds = new Set(getAllTransactions().map((transaction) => transaction.id));
  const gamification = achievementEngine.reconcileTransactions(
    getAllTransactions(),
    transactions,
    appState.achievementMetadata,
    new Date()
  );
  const result = saveDataSnapshot(
    transactions,
    getCurrentPreferences(),
    gamification.metadata
  );
  if (!result.success) {
    return result;
  }

  appState.transactionsByYear = createTransactionsByYear(result.data.transactions);
  const addedTransactions = result.data.transactions.filter(
    (transaction) => !previousIds.has(transaction.id)
  );
  if (addedTransactions.length) {
    window.dispatchEvent(new CustomEvent("save365:saved", {
      detail: { transactions: addedTransactions }
    }));
  }
  result.gamification = {
    newlyUnlocked: gamification.newlyUnlocked,
    levelChanges: gamification.levelChanges,
    challengeCompletions: gamification.challengeCompletions,
    affectedYears: gamification.affectedYears
  };
  notifyStateChange({
    type: "transactions",
    ...result.gamification
  });
  return result;
}

function acknowledgeAchievementCelebrations(challengeYear, achievementIds) {
  const metadata = achievementEngine.acknowledgeCelebrations(
    appState.achievementMetadata,
    challengeYear,
    achievementIds
  );
  const result = saveDataSnapshot(getAllTransactions(), getCurrentPreferences(), metadata);
  return result.success;
}

function updateSelectedYear(year) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    yearSelect.value = String(appState.selectedYear);
    return;
  }

  const result = saveDataSnapshot(getAllTransactions(), getCurrentPreferences({
    selectedYear: year
  }));
  if (!result.success) {
    yearSelect.value = String(appState.selectedYear);
    return;
  }

  appState.selectedYear = year;
  appState.daysInYear = getDaysInYear(year);
  appState.annualSavingsGoal = calculateAnnualGoal(year);
  getYearTransactions(year);
  updateDashboard();
  renderGrid();
  notifyStateChange();
}

function describeFocusTarget(element) {
  if (element && element.matches(".amount-tile")) {
    return {
      element,
      year: Number(element.dataset.year),
      amount: Number(element.dataset.amount)
    };
  }
  return {
    element,
    view: element?.closest("[data-section]")?.dataset.section
  };
}

function restoreDialogFocus(dialog) {
  const target = dialogFocusTargets.get(dialog);
  dialogFocusTargets.delete(dialog);

  if (!target || target.restore === false) {
    return;
  }

  requestAnimationFrame(() => {
    let element = target.element && target.element.isConnected ? target.element : null;
    if (!element && target.year && target.amount) {
      element = document.querySelector(`#amount-${target.year}-${target.amount}`);
    }
    if (!element && target.view === "history" && !document.querySelector("#history-section").hidden) {
      element = document.querySelector("#history-title");
    }
    const activeSection = document.querySelector("[data-section].is-active");
    if (!element && activeSection) {
      if (activeSection.dataset.section === "home") {
        element = appState.searchQuery
          ? amountSearch
          : document.querySelector(`[data-filter="${appState.activeFilter}"]`);
      } else {
        element = activeSection.querySelector("[tabindex='-1'], h1");
        if (element && !element.hasAttribute("tabindex")) {
          element.tabIndex = -1;
        }
      }
    }
    element = element
      || amountGrid;
    element?.focus({ preventScroll: true });
  });
}

function openDialog(dialog, returnFocusElement) {
  dialogFocusTargets.set(dialog, describeFocusTarget(returnFocusElement));
  if (!dialog.open) {
    dialog.showModal();
  }
  document.documentElement.classList.add("dialog-open");
  document.body.classList.add("dialog-open");
  requestAnimationFrame(() => {
    if (dialog.open) {
      dialog.querySelector("[data-initial-focus]")?.focus();
    }
  });
}

function closeDialog(dialog) {
  if (!dialog.open || closingDialogs.has(dialog)) {
    return;
  }
  closingDialogs.add(dialog);
  dialog.classList.add("is-closing");
  window.setTimeout(() => {
    if (dialog.open) {
      dialog.close();
    }
    dialog.classList.remove("is-closing");
    closingDialogs.delete(dialog);
    finishDialogClose(dialog);
  }, 150);
}

function finishDialogClose(dialog) {
  if (dialog === saveDialog) {
    pendingSave = null;
    isConfirmingSave = false;
    confirmSaveButton.disabled = false;
  } else if (dialog === batchConfirmDialog) {
    pendingBatch = null;
    isConfirmingBatch = false;
    document.querySelector("#confirm-batch-save").disabled = false;
  } else if (dialog === transactionDialog) {
    activeTransaction = null;
  } else if (dialog === noteEditDialog) {
    isSavingNote = false;
    saveNoteEditButton.disabled = false;
  } else if (dialog === removeDialog) {
    pendingRemoval = null;
    isConfirmingRemoval = false;
    document.querySelector("#confirm-remove").disabled = false;
  }

  if (!document.querySelector("dialog[open]")) {
    document.documentElement.classList.remove("dialog-open");
    document.body.classList.remove("dialog-open");
  }
  restoreDialogFocus(dialog);
}

function openSaveConfirmation(amount, tile) {
  const challengeYear = appState.selectedYear;
  const today = getLocalDateString();
  pendingSave = { amount, challengeYear, savingsDate: today };
  saveNote.value = "";
  document.querySelector("#confirm-amount").textContent = formatRupees(amount);
  const currentTotal = getDashboardStats(challengeYear).totalSavings;
  document.querySelector("#confirm-current-total").textContent = formatRupees(currentTotal);
  document.querySelector("#confirm-new-total").textContent = formatRupees(currentTotal + amount);
  document.querySelector("#confirm-challenge-date").textContent =
    `Challenge date: ${calendarUtils.formatChallengeDate(challengeYear, amount, {
      month: "long",
      includeYear: true
    })}`;
  document.querySelector("#confirm-date").textContent = `Recording date: ${formatSavingsDate(today)}`;
  document.querySelector("#confirm-challenge-year").textContent = `Challenge year: ${challengeYear}`;

  const yearNotice = document.querySelector("#confirm-year-notice");
  const calendarYear = new Date().getFullYear();
  yearNotice.hidden = challengeYear === calendarYear;
  yearNotice.textContent = `This entry will be added to your ${challengeYear} challenge, even though the current calendar year is ${calendarYear}.`;

  isConfirmingSave = false;
  confirmSaveButton.disabled = false;
  openDialog(saveDialog, tile);
}

function renderTransactionDetails(transaction) {
  document.querySelector("#details-amount").textContent = formatRupees(transaction.amount);
  document.querySelector("#details-date").textContent = formatSavingsDate(transaction.savingsDate);
  document.querySelector("#details-year").textContent = String(transaction.challengeYear);
  document.querySelector("#details-challenge-day").textContent = `Day ${transaction.amount}`;
  document.querySelector("#details-challenge-date").textContent =
    calendarUtils.formatChallengeDate(transaction.challengeYear, transaction.amount, {
      month: "long",
      includeYear: true
    });
  document.querySelector("#details-note").textContent = transaction.note || "";
  document.querySelector("#details-note-row").hidden = !transaction.note;
  document.querySelector("#details-created-at").textContent = formatCreatedAt(transaction.createdAt);
  document.querySelector("#details-id").textContent = transaction.id;
}

function openTransactionDetails(transaction, tile) {
  activeTransaction = transaction;
  renderTransactionDetails(transaction);
  openDialog(transactionDialog, tile);
}

function openNoteEditor() {
  if (!activeTransaction || closingDialogs.has(noteEditDialog)) {
    return;
  }

  transactionNoteInput.value = activeTransaction.note || "";
  document.querySelector("#note-edit-amount").textContent =
    `${formatRupees(activeTransaction.amount)} · ${formatSavingsDate(activeTransaction.savingsDate)}`;
  document.querySelector("#note-character-count").textContent =
    `${transactionNoteInput.value.length}/200`;
  isSavingNote = false;
  saveNoteEditButton.disabled = false;
  openDialog(noteEditDialog, document.querySelector("#edit-transaction-note"));
}

function saveTransactionNote() {
  if (!activeTransaction || isSavingNote || closingDialogs.has(noteEditDialog)) {
    return;
  }

  const note = transactionNoteInput.value.trim();
  if (note.length > 200) {
    showToast("Notes must be 200 characters or fewer.", { type: "error" });
    return;
  }

  const transactionId = activeTransaction.id;
  const updatedTransactions = getAllTransactions().map((transaction) => (
    transaction.id === transactionId ? { ...transaction, note } : transaction
  ));
  if (!updatedTransactions.some((transaction) => transaction.id === transactionId)) {
    showToast("This savings record is no longer available.", { type: "error" });
    return;
  }

  isSavingNote = true;
  saveNoteEditButton.disabled = true;
  const result = commitTransactions(updatedTransactions);
  if (!result.success) {
    isSavingNote = false;
    saveNoteEditButton.disabled = false;
    return;
  }

  const updated = findTransactionById(transactionId);
  activeTransaction = updated ? updated.transaction : null;
  if (activeTransaction) {
    renderTransactionDetails(activeTransaction);
  }
  closeDialog(noteEditDialog);
  showToast("Savings note updated.", { type: "success" });
}

function showToast(message, {
  type = "info",
  undoTransactionId = null,
  undoTransactionIds = null,
  undoChallengeYear = null,
  duration = 3200
} = {}) {
  toastSequence += 1;
  const toast = document.createElement("div");
  const text = document.createElement("p");
  const actions = document.createElement("div");
  const dismissButton = document.createElement("button");

  toast.className = "toast-message";
  toast.dataset.type = type;
  toast.id = `toast-${toastSequence}`;
  text.className = "toast-text";
  text.setAttribute("role", type === "error" ? "alert" : "status");
  text.textContent = message;
  actions.className = "toast-actions";

  const batchIds = Array.isArray(undoTransactionIds)
    ? [...new Set(undoTransactionIds)]
    : [];
  if (undoTransactionId || batchIds.length) {
    const undoButton = document.createElement("button");
    undoButton.className = "toast-action-button";
    undoButton.type = "button";
    undoButton.textContent = "Undo";
    undoButton.setAttribute("aria-label", `Undo: ${message}`);
    undoButton.addEventListener("click", () => {
      undoButton.disabled = true;
      if (batchIds.length) {
        const result = undoSavingsBatch(batchIds, undoChallengeYear);
        if (!result.success) {
          if (result.reason === "storage") {
            undoButton.disabled = false;
            return;
          }
          dismissToast(toast);
          showToast("This undo action is no longer available.", { type: "error" });
          return;
        }

        dismissToast(toast);
        showToast(`${result.removed.length} savings entries removed.`, { type: "info" });
        return;
      }

      const located = findTransactionById(undoTransactionId);
      const removal = located
        ? removeSavingsTransaction(undoTransactionId, located.challengeYear)
        : null;

      if (!removal) {
        dismissToast(toast);
        showToast("This undo action is no longer available.", { type: "error" });
        return;
      }

      const result = commitTransactions(removal.transactions);
      if (!result.success) {
        undoButton.disabled = false;
        return;
      }

      dismissToast(toast);
      refreshSelectedYear(located.challengeYear);
      showToast(`${formatRupees(removal.transaction.amount)} savings entry removed.`, { type: "info" });
    });
    actions.append(undoButton);
  }

  dismissButton.className = "toast-dismiss-button";
  dismissButton.type = "button";
  dismissButton.setAttribute("aria-label", "Dismiss message");
  const closeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const closeIconUse = document.createElementNS("http://www.w3.org/2000/svg", "use");
  closeIcon.classList.add("icon");
  closeIcon.setAttribute("aria-hidden", "true");
  closeIconUse.setAttribute("href", "#icon-close");
  closeIcon.append(closeIconUse);
  dismissButton.append(closeIcon);
  dismissButton.addEventListener("click", () => dismissToast(toast));
  actions.append(dismissButton);
  toast.append(text, actions);
  toastContainer.append(toast);
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  toastTimers.set(toast, window.setTimeout(() => dismissToast(toast), duration));
}

function dismissToast(toast) {
  const timer = toastTimers.get(toast);
  if (timer) {
    window.clearTimeout(timer);
  }
  toast.remove();
  toastTimers.delete(toast);
}

function openBatchConfirmation(recommendation, challengeYear, budget, returnFocusElement) {
  if (!recommendation || !Array.isArray(recommendation.amounts)
    || !Number.isInteger(challengeYear)
    || challengeYear !== appState.selectedYear
    || !Number.isSafeInteger(budget) || budget < 1
    || batchConfirmDialog.open || closingDialogs.has(batchConfirmDialog)) {
    showToast("That recommendation is no longer available. Please review the current challenge.", {
      type: "error"
    });
    return false;
  }

  const amounts = recommendation.amounts.slice();
  const uniqueAmounts = new Set(amounts);
  const existingAmounts = getCompletedAmounts(challengeYear);
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const isValid = amounts.length > 0
    && uniqueAmounts.size === amounts.length
    && amounts.every((amount) => Number.isInteger(amount)
      && amount >= 1
      && amount <= getDaysInYear(challengeYear)
      && !existingAmounts.has(amount))
    && Number.isSafeInteger(total)
    && total === recommendation.total
    && total <= budget;

  if (!isValid) {
    showToast("The challenge changed before this recommendation could be reviewed. Please try again.", {
      type: "error"
    });
    return false;
  }

  const recordingDate = getLocalDateString();
  pendingBatch = {
    amounts,
    challengeYear,
    budget,
    total,
    recordingDate
  };
  isConfirmingBatch = false;
  document.querySelector("#batch-confirm-total").textContent = formatRupees(total);
  document.querySelector("#batch-confirm-summary").textContent =
    `${amounts.length} distinct challenge amount${amounts.length === 1 ? "" : "s"} will be recorded after confirmation.`;
  document.querySelector("#batch-confirm-year").textContent =
    `Challenge year: ${challengeYear}${challengeYear !== currentYear
      ? " — separate from today's recording date"
      : ""}`;
  document.querySelector("#batch-confirm-date").textContent =
    `Actual savings date: ${formatSavingsDate(recordingDate)}`;
  const amountList = document.querySelector("#batch-confirm-amounts");
  amountList.replaceChildren();
  amounts.forEach((amount) => {
    const item = document.createElement("li");
    item.textContent = formatRupees(amount);
    amountList.append(item);
  });
  document.querySelector("#batch-savings-note").value = "";
  document.querySelector("#confirm-batch-save").disabled = false;
  openDialog(batchConfirmDialog, returnFocusElement);
  return true;
}

function refreshSelectedYear(challengeYear, options = {}) {
  if (challengeYear === appState.selectedYear) {
    updateDashboard();
    renderGrid(options);
  }
}

function runHaptic(kind) {
  if (!appState.hapticsEnabled) return;
  if (window.Save365Native?.isAvailable) {
    const method = kind === "success" ? "hapticSuccess" : "hapticImpact";
    window.Save365Native[method]?.().catch((error) => {
      console.warn("Save365 haptic feedback could not be played.", error);
    });
  } else if (navigator.vibrate) {
    navigator.vibrate(kind === "success" ? [20, 30, 30] : 12);
  }
}

function confirmSavings() {
  if (!pendingSave || isConfirmingSave || closingDialogs.has(saveDialog)) {
    return;
  }

  isConfirmingSave = true;
  confirmSaveButton.disabled = true;
  runHaptic("impact");
  const result = recordSavingsTransaction(
    pendingSave.amount,
    pendingSave.challengeYear,
    saveNote.value,
    pendingSave.savingsDate
  );

  if (!result.success) {
    isConfirmingSave = false;
    confirmSaveButton.disabled = false;
    const message = result.reason === "duplicate"
      ? "This amount has already been saved."
      : "Unable to record savings. Please try again.";
    showToast(message, { type: "error" });
    return;
  }

  const transaction = result.transaction;
  const commitResult = commitTransactions([...getAllTransactions(), transaction]);
  if (!commitResult.success) {
    isConfirmingSave = false;
    confirmSaveButton.disabled = false;
    return;
  }

  pendingSave = null;
  refreshSelectedYear(transaction.challengeYear, { animateTransactionId: transaction.id });
  closeDialog(saveDialog);
  runHaptic("success");
  const encouragement = [
    "Nicely done!",
    "Another step closer!",
    "Small savings, big progress!",
    "Your future self will thank you.",
    "Every rupee counts."
  ];
  const message = encouragement[Math.floor(Math.random() * encouragement.length)];
  showToast(`${formatRupees(transaction.amount)} saved successfully! ${message}`, {
    type: "success",
    undoTransactionId: transaction.id,
    duration: 8000
  });
}

function confirmBatchSavings() {
  if (!pendingBatch || isConfirmingBatch || closingDialogs.has(batchConfirmDialog)) {
    return;
  }

  isConfirmingBatch = true;
  const confirmButton = document.querySelector("#confirm-batch-save");
  confirmButton.disabled = true;
  const currentDate = getLocalDateString();
  if (currentDate !== pendingBatch.recordingDate) {
    pendingBatch.recordingDate = currentDate;
    document.querySelector("#batch-confirm-date").textContent =
      `Actual savings date: ${formatSavingsDate(currentDate)}`;
    isConfirmingBatch = false;
    confirmButton.disabled = false;
    showToast("The date changed. Please review it and confirm again.", { type: "info" });
    return;
  }

  const batch = pendingBatch;
  const result = recordSavingsBatch(
    batch.amounts,
    batch.challengeYear,
    batch.budget,
    document.querySelector("#batch-savings-note").value
  );
  if (!result.success) {
    isConfirmingBatch = false;
    confirmButton.disabled = false;
    if (result.reason === "storage") {
      return;
    }
    const message = result.reason === "duplicate"
      ? "At least one amount has already been saved. Review the current challenge and try again."
      : result.reason === "budget"
        ? "The selected amounts exceed this budget. Review the recommendation and try again."
        : "The challenge changed before these savings could be recorded. Please review the suggestions again.";
    showToast(message, { type: "error" });
    return;
  }

  pendingBatch = null;
  closeDialog(batchConfirmDialog);
  const countMessage = result.transactions.length === 1
    ? "saved successfully!"
    : `saved successfully across ${result.transactions.length} amounts!`;
  showToast(`${formatRupees(result.total)} ${countMessage}`, {
    type: "success",
    undoTransactionIds: result.transactions.map((transaction) => transaction.id),
    undoChallengeYear: result.challengeYear,
    duration: 8000
  });
}

function beginSavingsRemoval() {
  if (!activeTransaction || closingDialogs.has(removeDialog)) {
    return;
  }
  pendingRemoval = activeTransaction;
  document.querySelector("#remove-amount").textContent = formatRupees(activeTransaction.amount);
  document.querySelector("#remove-date").textContent =
    `Savings date: ${formatSavingsDate(activeTransaction.savingsDate)}`;
  document.querySelector("#remove-year").textContent =
    `Challenge year: ${activeTransaction.challengeYear}`;
  isConfirmingRemoval = false;
  document.querySelector("#confirm-remove").disabled = false;
  openDialog(removeDialog, document.querySelector("#start-remove"));
}

function confirmSavingsRemoval() {
  if (!pendingRemoval || isConfirmingRemoval || closingDialogs.has(removeDialog)) {
    return;
  }

  isConfirmingRemoval = true;
  document.querySelector("#confirm-remove").disabled = true;
  const removal = removeSavingsTransaction(pendingRemoval.id, pendingRemoval.challengeYear);
  if (!removal) {
    isConfirmingRemoval = false;
    document.querySelector("#confirm-remove").disabled = false;
    showToast("Unable to remove this savings entry. Please try again.", { type: "error" });
    return;
  }

  const result = commitTransactions(removal.transactions);
  if (!result.success) {
    isConfirmingRemoval = false;
    document.querySelector("#confirm-remove").disabled = false;
    return;
  }

  const removed = removal.transaction;
  const challengeYear = removed.challengeYear;
  refreshSelectedYear(challengeYear);
  const tileFocusTarget = dialogFocusTargets.get(transactionDialog);
  if (tileFocusTarget) {
    dialogFocusTargets.set(removeDialog, tileFocusTarget);
  }
  pendingRemoval = null;
  activeTransaction = null;
  closeDialog(transactionDialog);
  closeDialog(removeDialog);
  showToast(`${formatRupees(removed.amount)} savings entry removed.`, { type: "info" });
}

function showView(viewName, {
  updateHistory = true,
  animate = true,
  restoreScroll = true
} = {}) {
  const sections = Array.from(document.querySelectorAll("[data-section]"));
  const nextSection = sections.find((section) => section.dataset.section === viewName);
  if (!nextSection) {
    return false;
  }
  if (viewName === activeViewName) {
    return true;
  }

  if (activeViewName) {
    viewScrollPositions.set(activeViewName, window.scrollY);
  }
  activeViewName = viewName;

  sections.forEach((section) => {
    const isActive = section === nextSection;
    section.hidden = !isActive;
    section.classList.toggle("is-active", isActive);
    section.classList.remove("is-entering");
  });

  const navigationView = ["smart-savings", "achievements", "settings"].includes(viewName)
    ? "more"
    : viewName;
  document.querySelectorAll(".primary-nav [data-view], .bottom-nav [data-view], .brand[data-view]")
    .forEach((button) => {
      const isActive = button.dataset.view === navigationView;
      button.classList.toggle("is-active", isActive);
      if (isActive) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    });

  if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    nextSection.classList.add("is-entering");
  }

  if (updateHistory && window.location.hash !== `#${viewName}`) {
    window.history.pushState({ view: viewName }, "", `#${viewName}`);
  }

  const targetScroll = restoreScroll ? viewScrollPositions.get(viewName) || 0 : 0;
  const sequence = ++navigationSequence;
  requestAnimationFrame(() => {
    if (sequence !== navigationSequence || activeViewName !== viewName) {
      return;
    }
    const previousBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, targetScroll);
    document.documentElement.style.scrollBehavior = previousBehavior;
  });

  window.dispatchEvent(new CustomEvent("save365:viewchange", {
    detail: { view: viewName }
  }));
  return true;
}

function showSaveView() {
  const isMobile = window.matchMedia("(max-width: 760px)").matches;
  if (isMobile) {
    showView("save");
    return;
  }
  showView("home");
  requestAnimationFrame(() => challengeCard.scrollIntoView({ behavior: "smooth", block: "start" }));
}

function syncChallengeCardLocation() {
  const isMobile = window.matchMedia("(max-width: 760px)").matches;
  const destination = isMobile ? saveChallengeSlot : homeChallengeSlot;
  if (challengeCard.parentElement !== destination) {
    destination.append(challengeCard);
  }
  if (!isMobile && activeViewName === "save") {
    showView("home", { restoreScroll: false });
  }
  document.querySelector("#home-momentum").open = !isMobile;
}

const mobileLayoutQuery = window.matchMedia("(max-width: 760px)");
syncChallengeCardLocation();
if (typeof mobileLayoutQuery.addEventListener === "function") {
  mobileLayoutQuery.addEventListener("change", syncChallengeCardLocation);
} else if (typeof mobileLayoutQuery.addListener === "function") {
  mobileLayoutQuery.addListener(syncChallengeCardLocation);
}

if ("scrollRestoration" in window.history) {
  window.history.scrollRestoration = "manual";
}

function showLocationView() {
  const viewName = window.location.hash.slice(1) || "home";
  const isKnownView = Array.from(document.querySelectorAll("[data-section]"))
    .some((section) => section.dataset.section === viewName);
  if (isKnownView) {
    showView(viewName, { updateHistory: false });
  }
}

window.addEventListener("popstate", showLocationView);
window.addEventListener("hashchange", showLocationView);

function switchSavingsView(nextView) {
  if (!["amount", "date", "monthly"].includes(nextView) || nextView === appState.gridView) {
    return;
  }

  const result = saveDataSnapshot(getAllTransactions(), getCurrentPreferences({
    gridView: nextView
  }));
  if (result.success) {
    appState.gridView = nextView;
    renderGrid();
    amountGrid.classList.remove("is-view-entering");
    void amountGrid.offsetWidth;
    amountGrid.classList.add("is-view-entering");
  }
}

function updateReminderPanelButton(isOpen) {
  notificationButton.setAttribute("aria-expanded", String(isOpen));
  notificationButton.setAttribute(
    "aria-label",
    `${isOpen ? "Close" : "Open"} daily reminder settings`
  );
}

function openReminderPanel() {
  if (reminderPanelOpen) {
    return;
  }
  reminderPanelOpen = true;
  reminderPanelSequence += 1;
  const sequence = reminderPanelSequence;
  window.clearTimeout(reminderPanelTimer);
  reminderPanel.hidden = false;
  reminderPanel.setAttribute("aria-hidden", "false");
  reminderPanel.classList.remove("is-closing");
  updateReminderPanelButton(true);
  window.requestAnimationFrame(() => {
    if (sequence === reminderPanelSequence && reminderPanelOpen) {
      reminderPanel.classList.add("is-open");
    }
  });
}

function closeReminderPanel({ restoreFocus = false } = {}) {
  if (!reminderPanelOpen) {
    if (restoreFocus) {
      notificationButton.focus();
    }
    return;
  }
  reminderPanelOpen = false;
  reminderPanelSequence += 1;
  const sequence = reminderPanelSequence;
  reminderPanel.classList.remove("is-open");
  reminderPanel.classList.add("is-closing");
  reminderPanel.setAttribute("aria-hidden", "true");
  updateReminderPanelButton(false);
  if (restoreFocus) {
    notificationButton.focus();
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.animations === "off";
  window.clearTimeout(reminderPanelTimer);
  reminderPanelTimer = window.setTimeout(() => {
    if (sequence === reminderPanelSequence && !reminderPanelOpen) {
      reminderPanel.hidden = true;
      reminderPanel.classList.remove("is-closing");
    }
  }, reducedMotion ? 0 : 180);
}

function toggleReminderPanel() {
  if (reminderPanelOpen) {
    closeReminderPanel();
  } else {
    openReminderPanel();
  }
}

document.addEventListener("pointerdown", (event) => {
  if (reminderPanelOpen
    && !reminderPanel.contains(event.target)
    && !notificationButton.contains(event.target)
    && !event.target.closest("#open-reminder-settings")) {
    closeReminderPanel();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && reminderPanelOpen) {
    event.preventDefault();
    closeReminderPanel({ restoreFocus: true });
  }
});

function setupDialog(dialog) {
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDialog(dialog);
    }
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog(dialog);
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      closeDialog(dialog);
    }
  });
}

[
  saveDialog,
  batchConfirmDialog,
  transactionDialog,
  noteEditDialog,
  removeDialog,
  document.querySelector("#achievement-details-dialog"),
  document.querySelector("#welcome-dialog"),
  document.querySelector("#backup-restore-dialog")
].forEach(setupDialog);

document.querySelector("#privacy-toggle").addEventListener("click", () => {
  const current = appState.privacyEnabled;
  updatePreferences({ privacyEnabled: !current });
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", (event) => {
    if (button.matches("a")) {
      event.preventDefault();
    }
    if (button.dataset.view === "save") {
      showSaveView();
    } else {
      showView(button.dataset.view);
    }
  });
});

const initialView = window.location.hash.slice(1);
if (initialView && initialView !== activeViewName) {
  showView(initialView, {
    updateHistory: false,
    animate: false,
    restoreScroll: false
  });
}

yearSelect.addEventListener("change", () => updateSelectedYear(Number(yearSelect.value)));

document.querySelectorAll("[data-savings-view]").forEach((button) => {
  button.addEventListener("click", () => {
    switchSavingsView(button.dataset.savingsView);
  });
});

document.querySelector("#previous-challenge-month").addEventListener("click", () => {
  const month = getMonthlyViewMonth();
  if (month > 1) {
    monthlyViewMonths.set(appState.selectedYear, month - 1);
    renderGrid();
  }
});

document.querySelector("#next-challenge-month").addEventListener("click", () => {
  const month = getMonthlyViewMonth();
  if (month < 12) {
    monthlyViewMonths.set(appState.selectedYear, month + 1);
    renderGrid();
  }
});

document.querySelector("#challenge-month-select").addEventListener("change", (event) => {
  const month = Number(event.currentTarget.value);
  if (Number.isInteger(month) && month >= 1 && month <= 12) {
    monthlyViewMonths.set(appState.selectedYear, month);
    renderGrid();
  }
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    appState.activeFilter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((filterButton) => {
      const isSelected = filterButton === button;
      filterButton.classList.toggle("is-selected", isSelected);
      filterButton.setAttribute("aria-pressed", String(isSelected));
    });
    renderGrid();
  });
});

amountSearch.addEventListener("input", () => {
  const validQuery = amountSearch.value.trim().slice(0, 64);
  if (amountSearch.value !== validQuery) {
    amountSearch.value = validQuery;
  }
  appState.searchQuery = validQuery;
  renderGrid();
});

clearSearchButton.addEventListener("click", () => {
  amountSearch.value = "";
  appState.searchQuery = "";
  renderGrid();
  amountSearch.focus();
});

amountGrid.addEventListener("click", (event) => {
  const tile = event.target.closest(".amount-tile");
  if (!tile) {
    return;
  }

  const amount = Number(tile.dataset.amount);
  const transaction = getYearTransactions().find((item) => item.amount === amount);
  if (transaction) {
    openTransactionDetails(transaction, tile);
  } else {
    openSaveConfirmation(amount, tile);
  }
});

document.querySelector("#cancel-save").addEventListener("click", () => closeDialog(saveDialog));
confirmSaveButton.addEventListener("click", confirmSavings);
document.querySelector("#cancel-batch-save").addEventListener("click", () => closeDialog(batchConfirmDialog));
document.querySelector("#confirm-batch-save").addEventListener("click", confirmBatchSavings);
document.querySelector("#close-details").addEventListener("click", () => closeDialog(transactionDialog));
document.querySelector("#edit-transaction-note").addEventListener("click", openNoteEditor);
document.querySelector("#cancel-note-edit").addEventListener("click", () => closeDialog(noteEditDialog));
saveNoteEditButton.addEventListener("click", saveTransactionNote);
transactionNoteInput.addEventListener("input", () => {
  document.querySelector("#note-character-count").textContent =
    `${transactionNoteInput.value.length}/200`;
});
document.querySelector("#start-remove").addEventListener("click", beginSavingsRemoval);
document.querySelector("#cancel-remove").addEventListener("click", () => closeDialog(removeDialog));
document.querySelector("#confirm-remove").addEventListener("click", confirmSavingsRemoval);

document.querySelector("#theme-toggle").addEventListener("click", (event) => {
  const nextTheme = appState.theme === "dark" ? "light" : "dark";
  const result = saveDataSnapshot(getAllTransactions(), getCurrentPreferences({
    theme: nextTheme
  }));
  if (result.success) {
    applyTheme(nextTheme);
    notifyStateChange();
  } else {
    applyTheme(appState.theme);
  }
});

notificationButton.addEventListener("click", toggleReminderPanel);

document.querySelector(".subtle-icon-button").addEventListener("click", () => {
  showToast("Your savings are stored on this device in this browser.", { type: "info" });
});

window.addEventListener("storage", (event) => {
  if (event.key !== storageService.STORAGE_KEY) {
    return;
  }

  const latest = storageService.loadApplicationData();
  if (!latest.success || !latest.writable) {
    appState.storageWritable = false;
    showToast("Saved data changed in another tab but could not be validated. No changes were overwritten.", {
      type: "error",
      duration: 5000
    });
    return;
  }
  if (latest.data.revision <= appState.storageRevision) {
    return;
  }

  applyStoredData(latest.data);
  updateDashboard();
  renderGrid();
  notifyStateChange();
  showToast("Savings and preferences were updated in another tab.", { type: "info" });
});

const systemColorScheme = window.matchMedia("(prefers-color-scheme: dark)");
const handleSystemThemeChange = () => {
  if (appState.themePreference === "system") {
    applyTheme("system");
    notifyStateChange({ type: "theme" });
  }
};
if (typeof systemColorScheme.addEventListener === "function") {
  systemColorScheme.addEventListener("change", handleSystemThemeChange);
} else if (typeof systemColorScheme.addListener === "function") {
  systemColorScheme.addListener(handleSystemThemeChange);
}

window.Save365App = Object.freeze({
  getSelectedYear: () => appState.selectedYear,
  getPreferences: () => getCurrentPreferences(),
  getPendingAmounts: (year = appState.selectedYear) => {
    const savedAmounts = new Set(getYearTransactions(year).map((transaction) => transaction.amount));
    return Array.from({ length: getDaysInYear(year) }, (_, index) => index + 1)
      .filter((amount) => !savedAmounts.has(amount));
  },
  getStorageSnapshot: () => ({
    schemaVersion: storageService.SCHEMA_VERSION,
    revision: appState.storageRevision,
    transactions: getAllTransactions().map((transaction) => ({ ...transaction })),
    achievementMetadata: appState.achievementMetadata.map((record) => ({ ...record })),
    preferences: getCurrentPreferences(),
    lastUpdatedAt: new Date().toISOString()
  }),
  updatePreferences,
  restoreBackup,
  createBackup(createdAt) {
    if (!appState.storageWritable) {
      return { success: false, code: "invalid" };
    }
    return storageService.createBackup(
      window.Save365App.getStorageSnapshot(),
      createdAt
    );
  },
  isLeapYear,
  getDaysInYear,
  calculateAnnualGoal,
  getDashboardStats,
  getTransactions: (year = appState.selectedYear) => (
    getYearTransactions(year).map((transaction) => ({ ...transaction }))
  ),
  getGamificationSnapshot: (year = appState.selectedYear) => (
    achievementEngine.createSnapshot(getYearTransactions(year), year)
  ),
  getAchievementViews: (year = appState.selectedYear) => (
    achievementEngine.getAchievementViews(
      getAllTransactions(),
      year,
      appState.achievementMetadata
    )
  ),
  getLevelProgress: (year = appState.selectedYear) => (
    achievementEngine.getLevelProgress(getYearTransactions(year), year)
  ),
  getAchievementMetadata: (year = appState.selectedYear) => (
    appState.achievementMetadata
      .filter((record) => record.challengeYear === year)
      .map((record) => ({ ...record }))
  ),
  getPendingCelebrations: () => (
    achievementEngine.getPendingCelebrations(
      getAllTransactions(),
      appState.achievementMetadata
    )
  ),
  acknowledgeAchievementCelebrations,
  openAppDialog: openDialog,
  closeAppDialog: closeDialog,
  toggleReminderPanel,
  getAllTransactions: () => getAllTransactions().map((transaction) => ({ ...transaction })),
  subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("A state-change listener must be a function.");
    }
    appStateListeners.add(listener);
    listener();
    return () => appStateListeners.delete(listener);
  },
  openTransactionDetails(transactionId, returnFocusElement) {
    const located = findTransactionById(transactionId);
    if (!located || located.challengeYear !== appState.selectedYear) {
      return false;
    }
    openTransactionDetails(located.transaction, returnFocusElement);
    return true;
  },
  openBatchConfirmation,
  recordSavingsBatch,
  undoSavingsBatch,
  beginNoteEdit: openNoteEditor,
  beginSavingsRemoval,
  showToast,
  showView,
  showSaveView,
  reviewQuickSave(amount) {
    const isAvailable = Number.isInteger(amount)
      && amount >= 1
      && amount <= appState.daysInYear
      && !getCompletedAmounts().has(amount);
    if (!isAvailable) {
      showToast("That amount is no longer available. Choose another suggestion.", { type: "info" });
      return false;
    }
    appState.activeFilter = "all";
    appState.searchQuery = "";
    document.querySelector("#amount-search").value = "";
    renderGrid();
    showSaveView();
    requestAnimationFrame(() => {
      const tile = document.querySelector(`#amount-${appState.selectedYear}-${amount}`);
      if (tile) {
        tile.focus({ preventScroll: true });
        tile.click();
      }
    });
    return true;
  }
});

const initialStorage = storageService.loadApplicationData();
applyStoredData(initialStorage.data, initialStorage.writable);
if (initialStorage.writable) {
  const seededAchievements = achievementEngine.seedExistingAchievementMetadata(
    getAllTransactions(),
    appState.achievementMetadata
  );
  if (seededAchievements.changed) {
    saveDataSnapshot(
      getAllTransactions(),
      getCurrentPreferences(),
      seededAchievements.metadata
    );
  }
}
updateDashboard();
renderGrid();
if (!initialStorage.success || !initialStorage.writable) {
  showToast(initialStorage.message || "Saved data could not be loaded safely. The original data was preserved.", {
    type: "error",
    duration: 5000
  });
}
