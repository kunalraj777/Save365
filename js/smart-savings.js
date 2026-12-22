"use strict";

const smartSavingsApp = window.Save365App;
const smartSavingsMath = window.Save365Recommendations;
const smartBudgetInput = document.querySelector("#smart-budget-input");
const smartStrategySelect = document.querySelector("#smart-strategy");
const smartRecommendationGrid = document.querySelector("#smart-recommendations-grid");
const smartEmptyState = document.querySelector("#smart-empty-state");
const smartBudgetError = document.querySelector("#smart-budget-error");
const smartCurrency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});
let smartRecommendationTimer = 0;
let lastRecommendationSignature = "";

function getSmartSavingsSnapshot() {
  const year = smartSavingsApp.getSelectedYear();
  const daysInYear = smartSavingsApp.getDaysInYear(year);
  const transactions = smartSavingsApp.getTransactions(year);
  const completedAmounts = new Set(transactions.map((transaction) => transaction.amount));
  const pendingAmounts = Array.from({ length: daysInYear }, (_, index) => index + 1)
    .filter((amount) => !completedAmounts.has(amount));
  const stats = smartSavingsApp.getDashboardStats(year);

  return {
    year,
    daysInYear,
    transactions,
    pendingAmounts,
    pendingValue: pendingAmounts.reduce((total, amount) => total + amount, 0),
    stats
  };
}

function setBudgetError(message) {
  smartBudgetError.textContent = message;
  smartBudgetError.hidden = !message;
  smartBudgetInput.setAttribute("aria-invalid", String(Boolean(message)));
}

function readBudget() {
  const rawBudget = smartBudgetInput.value.trim();
  if (!rawBudget) {
    setBudgetError("");
    return { status: "empty", value: null };
  }
  if (!/^\d+$/.test(rawBudget)) {
    setBudgetError("Enter a whole-number budget using digits only.");
    return { status: "invalid", value: null };
  }

  const budget = Number(rawBudget);
  if (!Number.isSafeInteger(budget) || budget < 1) {
    setBudgetError("Enter a positive whole-number budget that is not too large.");
    return { status: "invalid", value: null };
  }

  setBudgetError("");
  return { status: "valid", value: budget };
}

function createInsightCard(insight) {
  const card = document.createElement("article");
  const heading = document.createElement("h3");
  const copy = document.createElement("p");
  card.className = "smart-insight-card";
  heading.textContent = insight.label;
  copy.textContent = insight.text;
  card.append(heading, copy);
  return card;
}

function renderChallengeInsights(snapshot) {
  const insightList = document.querySelector("#smart-insights-list");
  const insights = smartSavingsMath.getChallengeInsights(
    snapshot.year,
    snapshot.transactions
  );
  const fragment = document.createDocumentFragment();
  insights.forEach((insight) => fragment.append(createInsightCard(insight)));
  insightList.replaceChildren(fragment);
}

function createRecommendationCard(recommendation, year, budget, index) {
  const card = document.createElement("article");
  const heading = document.createElement("div");
  const title = document.createElement("h3");
  const badge = document.createElement("span");
  const total = document.createElement("p");
  const meta = document.createElement("p");
  const amountList = document.createElement("ul");
  const selectButton = document.createElement("button");

  card.className = "smart-recommendation-card";
  heading.className = "smart-recommendation-topline";
  title.textContent = recommendation.strategyLabel;
  badge.className = "smart-recommendation-badge";
  badge.textContent = index === 0 ? "Suggested" : "Alternative";
  total.className = "smart-recommendation-total";
  total.textContent = smartCurrency.format(recommendation.total);
  meta.className = "smart-recommendation-meta";
  meta.textContent = `${recommendation.transactionCount} amount${recommendation.transactionCount === 1 ? "" : "s"}`
    + ` · ${smartCurrency.format(recommendation.unusedBudget)} of the budget left`;
  amountList.className = "smart-amount-list";
  amountList.setAttribute("aria-label", "Amounts in this recommendation");
  recommendation.amounts.forEach((amount) => {
    const item = document.createElement("li");
    item.textContent = smartCurrency.format(amount);
    amountList.append(item);
  });
  selectButton.className = "smart-recommendation-select";
  selectButton.type = "button";
  selectButton.textContent = "Review these amounts";
  selectButton.setAttribute(
    "aria-label",
    `Review ${recommendation.transactionCount} amount${recommendation.transactionCount === 1 ? "" : "s"} totalling ${smartCurrency.format(recommendation.total)}`
  );
  selectButton.addEventListener("click", () => {
    smartSavingsApp.openBatchConfirmation(recommendation, year, budget, selectButton);
  });

  heading.append(title, badge);
  card.append(heading, total, meta, amountList, selectButton);
  return card;
}

function renderEmptyState(snapshot, budgetState) {
  const title = document.querySelector("#smart-empty-title");
  const description = document.querySelector("#smart-empty-description");

  if (snapshot.pendingAmounts.length === 0) {
    title.textContent = "All challenge amounts are saved";
    description.textContent = "There are no pending amounts to include in another recommendation for this challenge year.";
  } else if (budgetState.status === "empty") {
    title.textContent = "Enter a budget to begin";
    description.textContent = "Your suggestions will be calculated on this device from the amounts still available in this challenge.";
  } else if (budgetState.status === "invalid") {
    title.textContent = "Check your budget";
    description.textContent = "Enter a positive whole-number amount to see suitable combinations.";
  } else {
    title.textContent = "No amounts fit this budget yet";
    description.textContent = "Try a larger budget, or choose another amount when it feels comfortable.";
  }
}

function renderCalculatingState() {
  document.querySelector("#smart-recommendations-description").textContent =
    "Comparing available challenge amounts with your budget.";
  document.querySelector("#smart-empty-title").textContent = "Updating suggestions";
  document.querySelector("#smart-empty-description").textContent =
    "Comparing the available challenge amounts with your budget.";
}

function getRecommendationSignature(snapshot, budgetState) {
  return [
    snapshot.year,
    budgetState.status,
    budgetState.value ?? "",
    smartStrategySelect.value,
    snapshot.transactions.map((transaction) => `${transaction.id}:${transaction.amount}`).join(",")
  ].join("|");
}

function renderRecommendations(snapshot, budgetState) {
  const description = document.querySelector("#smart-recommendations-description");
  const canRecommend = budgetState.status === "valid" && snapshot.pendingAmounts.length > 0;
  let recommendations = [];

  if (canRecommend) {
    recommendations = smartSavingsMath.generateRecommendations(
      snapshot.pendingAmounts,
      budgetState.value,
      smartStrategySelect.value
    );
  }

  const fragment = document.createDocumentFragment();
  recommendations.forEach((recommendation, index) => {
    fragment.append(createRecommendationCard(
      recommendation,
      snapshot.year,
      budgetState.value,
      index
    ));
  });
  smartRecommendationGrid.replaceChildren(fragment);
  smartRecommendationGrid.hidden = recommendations.length === 0;
  smartEmptyState.hidden = recommendations.length > 0;
  if (recommendations.length > 1) {
    description.textContent =
      `${recommendations.length} distinct combinations fit within ${smartCurrency.format(budgetState.value)}. Choose one to review before adding records.`;
  } else if (recommendations.length === 1) {
    description.textContent =
      `One combination fits within ${smartCurrency.format(budgetState.value)}. Choose it to review before adding records.`;
  } else if (budgetState.status === "empty") {
    description.textContent = "Enter a positive whole-rupee budget to calculate recommendations.";
  } else if (budgetState.status === "invalid") {
    description.textContent = "Correct the budget above to calculate recommendations.";
  } else {
    description.textContent = "No recommendations are currently available for this challenge and budget.";
  }
  if (!recommendations.length) {
    renderEmptyState(snapshot, budgetState);
  }
}

function renderSmartSavings({ immediate = true } = {}) {
  const snapshot = getSmartSavingsSnapshot();
  document.querySelector("#smart-year-label").textContent = String(snapshot.year);
  document.querySelector("#smart-summary-year").textContent = String(snapshot.year);
  document.querySelector("#smart-pending-count").textContent =
    snapshot.pendingAmounts.length.toLocaleString("en-IN");
  document.querySelector("#smart-pending-value").textContent =
    smartCurrency.format(snapshot.pendingValue);
  document.querySelector("#smart-saved-value").textContent =
    smartCurrency.format(snapshot.stats.totalSavings);
  renderChallengeInsights(snapshot);

  const budgetState = readBudget();
  const signature = getRecommendationSignature(snapshot, budgetState);
  if (signature === lastRecommendationSignature) {
    return;
  }
  lastRecommendationSignature = signature;
  if (smartRecommendationTimer) {
    window.clearTimeout(smartRecommendationTimer);
    smartRecommendationTimer = 0;
  }

  if (immediate || budgetState.status !== "valid" || snapshot.pendingAmounts.length === 0) {
    renderRecommendations(snapshot, budgetState);
  } else {
    smartRecommendationGrid.hidden = true;
    smartEmptyState.hidden = false;
    renderCalculatingState();
    smartRecommendationTimer = window.setTimeout(() => {
      smartRecommendationTimer = 0;
      const currentSnapshot = getSmartSavingsSnapshot();
      const currentBudget = readBudget();
      const currentSignature = getRecommendationSignature(currentSnapshot, currentBudget);
      if (currentSignature === lastRecommendationSignature) {
        renderRecommendations(currentSnapshot, currentBudget);
      }
    }, 180);
  }
}

smartBudgetInput.addEventListener("input", () => {
  renderSmartSavings({ immediate: false });
});

smartStrategySelect.addEventListener("change", () => {
  lastRecommendationSignature = "";
  renderSmartSavings();
});

document.querySelectorAll("[data-budget-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    smartBudgetInput.value = button.dataset.budgetPreset;
    lastRecommendationSignature = "";
    renderSmartSavings();
    smartBudgetInput.focus({ preventScroll: true });
  });
});

smartSavingsApp.subscribe(() => {
  renderSmartSavings();
});

window.addEventListener("save365:viewchange", (event) => {
  if (event.detail.view === "smart-savings") {
    renderSmartSavings();
  }
});
