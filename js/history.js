"use strict";

const historyApp = window.Save365App;
const historyTransactions = document.querySelector("#history-transactions");
const historySearch = document.querySelector("#history-search");
const historySearchClear = document.querySelector("#history-search-clear");
const historyDateFilter = document.querySelector("#history-date-filter");
const historyMonthFilter = document.querySelector("#history-month-filter");
const historySort = document.querySelector("#history-sort");
const historyCustomRange = document.querySelector("#history-custom-range");
const historyStartDate = document.querySelector("#history-start-date");
const historyEndDate = document.querySelector("#history-end-date");
const historyDateError = document.querySelector("#history-date-error");
const historyEmptyState = document.querySelector("#history-empty-state");
const historyEmptyTitle = document.querySelector("#history-empty-title");
const historyEmptyDescription = document.querySelector("#history-empty-description");
const historyClearEmpty = document.querySelector("#history-clear-empty");
const historyFilterSummary = document.querySelector("#history-filter-summary");
const historyExportScope = document.querySelector("#history-export-scope");
const historyYearLabel = document.querySelector("#history-year-label");
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});
const averageFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const longDateFormatter = new Intl.DateTimeFormat("en-IN", { dateStyle: "long" });
const monthFormatter = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });

function formatHistoryRupees(amount) {
  return currencyFormatter.format(amount);
}

function parseLocalDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getSummaryStatistics(transactions) {
  const total = transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
  const highest = transactions.reduce(
    (maximum, transaction) => Math.max(maximum, transaction.amount),
    0
  );
  return {
    total,
    count: transactions.length,
    highest,
    average: transactions.length ? total / transactions.length : 0
  };
}

function getMonthKey(transaction) {
  return transaction.savingsDate.slice(0, 7);
}

function populateMonthOptions(transactions) {
  const previousMonth = historyMonthFilter.value;
  const monthKeys = [...new Set(transactions.map(getMonthKey))].sort().reverse();
  historyMonthFilter.replaceChildren(new Option("Choose month", ""));

  monthKeys.forEach((monthKey) => {
    const [year, month] = monthKey.split("-").map(Number);
    const option = new Option(
      monthFormatter.format(parseLocalDate(`${year}-${String(month).padStart(2, "0")}-01`)),
      monthKey
    );
    historyMonthFilter.append(option);
  });

  if (monthKeys.includes(previousMonth)) {
    historyMonthFilter.value = previousMonth;
  } else if (historyDateFilter.value === "specific-month" && monthKeys.length) {
    historyMonthFilter.value = monthKeys[0];
  }
}

function updateDateControlVisibility(transactions) {
  populateMonthOptions(transactions);
  historyMonthFilter.hidden = historyDateFilter.value !== "specific-month";
  historyCustomRange.hidden = historyDateFilter.value !== "custom-range";
}

function isInvalidCustomRange() {
  return historyDateFilter.value === "custom-range"
    && historyStartDate.value
    && historyEndDate.value
    && historyStartDate.value > historyEndDate.value;
}

function matchesDateFilter(transaction, today = new Date()) {
  const dateKey = transaction.savingsDate;
  const filter = historyDateFilter.value;

  if (filter === "all") {
    return true;
  }
  if (filter === "specific-month") {
    return Boolean(historyMonthFilter.value) && getMonthKey(transaction) === historyMonthFilter.value;
  }
  if (filter === "custom-range") {
    return Boolean(historyStartDate.value && historyEndDate.value)
      && dateKey >= historyStartDate.value
      && dateKey <= historyEndDate.value;
  }

  const todayKey = getLocalDateKey(today);
  if (filter === "today") {
    return dateKey === todayKey;
  }
  if (filter === "this-month") {
    return dateKey.slice(0, 7) === todayKey.slice(0, 7);
  }
  if (filter === "last-7-days" || filter === "last-30-days") {
    const days = filter === "last-7-days" ? 6 : 29;
    const firstDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
    firstDate.setDate(firstDate.getDate() - days);
    return dateKey >= getLocalDateKey(firstDate) && dateKey <= todayKey;
  }
  return true;
}

function matchesSearch(transaction, query) {
  if (!query) {
    return true;
  }

  const formattedDate = longDateFormatter.format(parseLocalDate(transaction.savingsDate));
  const searchableText = [
    String(transaction.amount),
    formatHistoryRupees(transaction.amount),
    transaction.note || "",
    transaction.savingsDate,
    formattedDate
  ].join(" ").toLocaleLowerCase();
  return searchableText.includes(query.toLocaleLowerCase());
}

function compareTransactionIds(first, second, direction = 1) {
  return first.id.localeCompare(second.id) * direction;
}

function sortTransactions(transactions, sortOrder) {
  const direction = sortOrder === "oldest" ? 1 : -1;
  return [...transactions].sort((first, second) => {
    if (sortOrder === "highest" || sortOrder === "lowest") {
      const amountDifference = sortOrder === "highest"
        ? second.amount - first.amount
        : first.amount - second.amount;
      return amountDifference
        || second.savingsDate.localeCompare(first.savingsDate)
        || second.createdAt.localeCompare(first.createdAt)
        || compareTransactionIds(first, second, -1);
    }

    return first.savingsDate.localeCompare(second.savingsDate) * direction
      || first.createdAt.localeCompare(second.createdAt) * direction
      || compareTransactionIds(first, second, direction);
  });
}

function groupTransactionsByMonth(transactions) {
  const groups = new Map();
  transactions.forEach((transaction) => {
    const monthKey = getMonthKey(transaction);
    if (!groups.has(monthKey)) {
      const [year, month] = monthKey.split("-").map(Number);
      groups.set(monthKey, {
        label: monthFormatter.format(parseLocalDate(`${year}-${String(month).padStart(2, "0")}-01`)),
        transactions: []
      });
    }

    const group = groups.get(monthKey);
    group.transactions.push(transaction);
  });
  return [...groups.values()];
}

function createIcon(symbolName, className = "icon") {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  icon.classList.add(className);
  icon.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `#${symbolName}`);
  icon.append(use);
  return icon;
}

function createTransactionRow(transaction) {
  const row = document.createElement("article");
  const icon = document.createElement("span");
  const copy = document.createElement("div");
  const topline = document.createElement("div");
  const amount = document.createElement("strong");
  const status = document.createElement("span");
  const date = document.createElement("p");
  const note = document.createElement("p");
  const actions = document.createElement("details");
  const menuToggle = document.createElement("summary");
  const menu = document.createElement("div");

  row.className = "history-transaction";
  icon.className = "history-transaction-icon";
  icon.append(createIcon("icon-wallet"));
  copy.className = "history-transaction-copy";
  topline.className = "history-transaction-topline";
  amount.className = "history-transaction-amount";
  amount.textContent = `+${formatHistoryRupees(transaction.amount)}`;
  status.className = "status-badge history-completed-status";
  status.append(createIcon("icon-check"), document.createTextNode("Completed"));
  date.className = "history-transaction-date";
  date.textContent = `${longDateFormatter.format(parseLocalDate(transaction.savingsDate))} · Challenge ${transaction.challengeYear}`;
  note.className = "history-transaction-note";
  note.textContent = transaction.note || "Daily savings";
  topline.append(amount, status);
  copy.append(topline, date, note);

  actions.className = "history-actions-menu";
  menuToggle.setAttribute("aria-label", `Actions for ${formatHistoryRupees(transaction.amount)}`);
  menuToggle.title = "Transaction actions";
  menuToggle.append(createIcon("icon-more"));
  menu.className = "history-actions-popover";
  menu.setAttribute("role", "group");
  menu.append(
    createActionButton("details", transaction, "View details"),
    createActionButton("edit-note", transaction, "Edit note"),
    createActionButton("remove", transaction, "Remove savings")
  );
  actions.append(menuToggle, menu);
  row.append(icon, copy, actions);
  return row;
}

function createActionButton(action, transaction, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "history-menu-action";
  button.dataset.historyAction = action;
  button.dataset.transactionId = transaction.id;
  button.textContent = label;
  return button;
}

function createMonthGroup(group) {
  const section = document.createElement("section");
  const heading = document.createElement("div");
  const title = document.createElement("h3");
  const summary = document.createElement("p");
  const list = document.createElement("div");
  const monthlyTotal = group.transactions.reduce(
    (total, transaction) => total + transaction.amount,
    0
  );

  section.className = "history-month-group";
  heading.className = "history-month-heading";
  title.textContent = group.label;
  summary.textContent =
    `${group.transactions.length} ${group.transactions.length === 1 ? "transaction" : "transactions"} · ${formatHistoryRupees(monthlyTotal)}`;
  list.className = "history-month-list";
  group.transactions.forEach((transaction) => list.append(createTransactionRow(transaction)));
  heading.append(title, summary);
  section.append(heading, list);
  return section;
}

function clearHistoryFilters() {
  historySearch.value = "";
  historyDateFilter.value = "all";
  historyMonthFilter.value = "";
  historyStartDate.value = "";
  historyEndDate.value = "";
  historySort.value = "newest";
  updateDateControlVisibility(historyApp.getTransactions());
  renderHistory();
}

function updateHistorySummary(transactions) {
  const summary = getSummaryStatistics(transactions);
  document.querySelector("#history-total-saved").textContent = formatHistoryRupees(summary.total);
  document.querySelector("#history-transaction-count").textContent = String(summary.count);
  document.querySelector("#history-highest-amount").textContent = formatHistoryRupees(summary.highest);
  document.querySelector("#history-average-amount").textContent = averageFormatter.format(summary.average);
}

function renderHistory() {
  const challengeYear = historyApp.getSelectedYear();
  const allTransactions = historyApp.getTransactions();
  updateDateControlVisibility(allTransactions);
  const normalizedQuery = historySearch.value.trim();
  const customRangeInvalid = isInvalidCustomRange();
  const filteredTransactions = customRangeInvalid
    ? []
    : allTransactions.filter((transaction) => (
      matchesDateFilter(transaction) && matchesSearch(transaction, normalizedQuery)
    ));
  const sortedFilteredTransactions = sortTransactions(filteredTransactions, historySort.value);

  historyYearLabel.textContent = String(challengeYear);
  updateHistorySummary(allTransactions);
  historySearchClear.hidden = !historySearch.value;
  historyDateError.hidden = !customRangeInvalid;
  historyFilterSummary.textContent =
    `${sortedFilteredTransactions.length} matching ${sortedFilteredTransactions.length === 1 ? "transaction" : "transactions"} · ${formatHistoryRupees(getSummaryStatistics(sortedFilteredTransactions).total)}`;
  historyTransactions.replaceChildren();

  const hasTransactions = allTransactions.length > 0;
  const hasResults = sortedFilteredTransactions.length > 0;
  historyEmptyState.hidden = hasResults;
  historyTransactions.hidden = !hasResults;
  if (!hasResults) {
    historyEmptyTitle.textContent = hasTransactions ? "No matching transactions." : "Your savings journey starts here.";
    historyEmptyDescription.textContent = hasTransactions
      ? customRangeInvalid
        ? "Choose a start date that is on or before the end date."
        : historyDateFilter.value === "custom-range" && (!historyStartDate.value || !historyEndDate.value)
          ? "Choose both dates to see savings in this range."
          : "Try changing your search or filters to find a savings record."
      : "Record your first savings amount to see it in your history.";
    document.querySelector("#history-start-saving").hidden = hasTransactions;
    historyClearEmpty.hidden = !hasTransactions;
    return;
  }

  document.querySelector("#history-start-saving").hidden = true;
  historyClearEmpty.hidden = true;
  if (historySort.value === "highest" || historySort.value === "lowest") {
    sortedFilteredTransactions.forEach((transaction) => {
      historyTransactions.append(createTransactionRow(transaction));
    });
    return;
  }

  groupTransactionsByMonth(sortedFilteredTransactions).forEach((group) => {
    historyTransactions.append(createMonthGroup(group));
  });

}

function protectSpreadsheetFormula(value) {
  const text = String(value ?? "");
  return /^[\s\uFEFF]*[=+\-@]/u.test(text) ? `'${text}` : text;
}

function escapeCsvCell(value) {
  const safeValue = protectSpreadsheetFormula(value);
  return /[",\r\n]/.test(safeValue)
    ? `"${safeValue.replace(/"/g, '""')}"`
    : safeValue;
}

function buildHistoryCsv(transactions) {
  const headers = [
    "Transaction ID",
    "Amount (INR)",
    "Challenge year",
    "Savings date",
    "Creation timestamp",
    "Note"
  ];
  const rows = transactions.map((transaction) => [
    transaction.id,
    transaction.amount,
    transaction.challengeYear,
    transaction.savingsDate,
    transaction.createdAt,
    transaction.note || ""
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

async function downloadHistoryCsv(transactions, challengeYear) {
  if (!transactions.length) {
    historyApp.showToast("There are no transactions to export.", { type: "info" });
    return;
  }

  try {
    const csv = buildHistoryCsv(transactions);
    if (window.Save365Native?.isAvailable) {
      await window.Save365Native.shareTextFile({
        filename: `Save365_Transaction_History_${challengeYear}.csv`,
        contents: `\uFEFF${csv}`,
        title: "Save365 transaction history"
      });
      historyApp.showToast("Transaction history is ready to share.", { type: "success" });
      return;
    }
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `Save365_Transaction_History_${challengeYear}.csv`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    historyApp.showToast("Transaction history exported.", { type: "success" });
  } catch (error) {
    console.error("Save365 could not export transaction history.", error);
    historyApp.showToast("Unable to export history. Please try again.", { type: "error" });
  }
}

historySearch.addEventListener("input", renderHistory);
historySearchClear.addEventListener("click", () => {
  historySearch.value = "";
  historySearch.focus();
  renderHistory();
});
historyDateFilter.addEventListener("change", () => {
  updateDateControlVisibility(historyApp.getTransactions());
  renderHistory();
});
historyMonthFilter.addEventListener("change", renderHistory);
historyStartDate.addEventListener("input", renderHistory);
historyEndDate.addEventListener("input", renderHistory);
historySort.addEventListener("change", renderHistory);
document.querySelector("#history-clear-filters").addEventListener("click", clearHistoryFilters);
historyClearEmpty.addEventListener("click", clearHistoryFilters);
document.querySelector("#history-export-button").addEventListener("click", () => {
  const allTransactions = historyApp.getTransactions();
  const selectedTransactions = historyExportScope.value === "all"
    ? sortTransactions(allTransactions, historySort.value)
    : sortTransactions(
      allTransactions.filter((transaction) => (
        !isInvalidCustomRange()
        && matchesDateFilter(transaction)
        && matchesSearch(transaction, historySearch.value.trim())
      )),
      historySort.value
    );
  downloadHistoryCsv(selectedTransactions, historyApp.getSelectedYear());
});

historyTransactions.addEventListener("click", (event) => {
  const actionButton = event.target.closest("[data-history-action]");
  if (!actionButton) {
    return;
  }

  const menu = actionButton.closest(".history-actions-menu");
  if (menu) {
    menu.open = false;
  }

  const returnFocusElement = menu?.querySelector("summary");
  const opened = historyApp.openTransactionDetails(
    actionButton.dataset.transactionId,
    returnFocusElement
  );
  if (!opened) {
    historyApp.showToast("This transaction is no longer available.", { type: "error" });
    return;
  }

  if (actionButton.dataset.historyAction === "edit-note") {
    historyApp.beginNoteEdit();
  } else if (actionButton.dataset.historyAction === "remove") {
    historyApp.beginSavingsRemoval();
  }
});

historyApp.subscribe(renderHistory);
