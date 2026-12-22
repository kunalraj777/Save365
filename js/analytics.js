"use strict";

const analyticsApp = window.Save365App;
const analyticsMath = window.Save365AnalyticsCalculations;
const analyticsSection = document.querySelector("#analytics-section");
const analyticsCurrencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});
const analyticsPreciseCurrencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2
});
const analyticsMonthFormatter = new Intl.DateTimeFormat("en-IN", { month: "long" });
const analyticsShortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric"
});
const analyticsChartInstances = new Map();
let analyticsData = null;
let comparisonYears = null;
let cumulativeInterval = "weekly";
let chartErrorShown = false;
let analyticsDirty = true;

function formatAnalyticsRupees(amount) {
  return analyticsCurrencyFormatter.format(Number.isFinite(amount) ? Math.max(amount, 0) : 0);
}

function formatAnalyticsPreciseRupees(amount) {
  return analyticsPreciseCurrencyFormatter.format(Number.isFinite(amount) ? Math.max(amount, 0) : 0);
}

function formatAnalyticsPercent(value, digits = 2) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0%";
  }
  if (value < 0.01) {
    return "<0.01%";
  }
  return `${Number(value.toFixed(digits))}%`;
}

function formatChartAmount(value) {
  if (!Number.isFinite(value)) {
    return "₹0";
  }
  if (Math.abs(value) >= 100000) {
    return `₹${(value / 100000).toFixed(value % 100000 === 0 ? 0 : 1)}L`;
  }
  if (Math.abs(value) >= 1000) {
    return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  }
  return formatAnalyticsRupees(value);
}

function setAnalyticsText(selector, value) {
  document.querySelector(selector).textContent = String(value);
}

function getAnalyticsChartColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    green: styles.getPropertyValue("--color-green").trim(),
    greenDark: styles.getPropertyValue("--color-green-dark").trim(),
    greenSoft: styles.getPropertyValue("--color-green-soft").trim(),
    muted: styles.getPropertyValue("--color-text-muted").trim(),
    faint: styles.getPropertyValue("--color-text-faint").trim(),
    border: styles.getPropertyValue("--color-border").trim(),
    surface: styles.getPropertyValue("--color-surface").trim()
  };
}

function getAnalyticsMonthName(month) {
  return analyticsMonthFormatter.format(new Date(Date.UTC(2026, month - 1, 1, 12)));
}

function createAnalyticsElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function renderAnalyticsSummary(data) {
  setAnalyticsText("#analytics-year-label", data.year);
  setAnalyticsText("#analytics-total-saved", formatAnalyticsRupees(data.totalSaved));
  setAnalyticsText("#analytics-annual-target", formatAnalyticsRupees(data.goal));
  setAnalyticsText("#analytics-remaining", formatAnalyticsRupees(data.remainingSavings));
  setAnalyticsText("#analytics-completion", formatAnalyticsPercent(data.completionPercent));
  setAnalyticsText("#analytics-goal-days", `Across ${data.daysInYear} unique amounts`);
  setAnalyticsText(
    "#analytics-completed-amounts",
    `${data.completedAmounts} ${data.completedAmounts === 1 ? "amount" : "amounts"} completed`
  );
  setAnalyticsText("#analytics-average-transaction", formatAnalyticsPreciseRupees(data.averagePerTransaction));
  setAnalyticsText(
    "#analytics-transaction-count",
    `${data.transactionCount} ${data.transactionCount === 1 ? "transaction" : "transactions"}`
  );
  setAnalyticsText("#analytics-average-calendar-day", formatAnalyticsPreciseRupees(data.averagePerCalendarDay));
  setAnalyticsText("#analytics-average-active-day", formatAnalyticsPreciseRupees(data.averagePerActiveDay));
  setAnalyticsText(
    "#analytics-active-days",
    `${data.activeDays} unique ${data.activeDays === 1 ? "saving day" : "saving days"}`
  );
  setAnalyticsText("#analytics-highest-amount", formatAnalyticsRupees(data.highestTransaction));
  setAnalyticsText(
    "#analytics-required-daily",
    formatAnalyticsPreciseRupees(data.requiredAveragePerChallengeDay)
  );

  if (data.bestMonth) {
    setAnalyticsText("#analytics-best-month", getAnalyticsMonthName(data.bestMonth.month));
    setAnalyticsText("#analytics-best-month-total", formatAnalyticsRupees(data.bestMonth.total));
    setAnalyticsText("#analytics-best-month-badge", `Best: ${getAnalyticsMonthName(data.bestMonth.month)}`);
  } else {
    setAnalyticsText("#analytics-best-month", "Not yet available");
    setAnalyticsText("#analytics-best-month-total", "No monthly activity yet");
    setAnalyticsText("#analytics-best-month-badge", "12 months");
  }

  const noChallengeSavings = data.challengeTransactions.length === 0;
  const emptyState = document.querySelector("#analytics-empty-state");
  emptyState.hidden = !noChallengeSavings;
  if (noChallengeSavings) {
    emptyState.querySelector("h2").textContent = analyticsApp.getAllTransactions().length
      ? "No savings in this challenge year yet."
      : "Your savings story is just beginning.";
    emptyState.querySelector("p").textContent = analyticsApp.getAllTransactions().length
      ? "Choose another challenge year or record your first amount to see its analytics."
      : "Record your first savings amount to unlock meaningful insights.";
  }

  const outOfYearNote = document.querySelector("#analytics-out-of-year");
  outOfYearNote.replaceChildren();
  outOfYearNote.hidden = data.outOfYearBreakdown.length === 0;
  if (data.outOfYearBreakdown.length) {
    const outOfYearCount = data.outOfYearBreakdown.reduce((count, item) => count + item.count, 0);
    const text = createAnalyticsElement(
      "span",
      "",
      `${formatAnalyticsRupees(data.outOfYearTotal)} in ${outOfYearCount} ${outOfYearCount === 1 ? "entry was" : "entries were"} saved outside the ${data.year} calendar year. These records count toward the challenge goal but are not assigned to this year's monthly charts.`
    );
    const groups = createAnalyticsElement("span", "analytics-out-of-year-groups");
    data.outOfYearBreakdown.forEach((group) => {
      groups.append(createAnalyticsElement(
        "span",
        "analytics-out-of-year-chip",
        `${group.year}: ${formatAnalyticsRupees(group.total)} · ${group.count} ${group.count === 1 ? "entry" : "entries"}`
      ));
    });
    outOfYearNote.append(text, groups);
  }
}

function getMonthGrowthLabel(month) {
  if (month.status === "future") {
    return { label: "Upcoming", className: "is-neutral" };
  }
  if (month.growthType === "new-savings") {
    return {
      label: month.isIncomplete ? "New savings · month to date" : "New savings",
      className: "is-positive"
    };
  }
  if (month.growthType === "percentage") {
    const prefix = month.growthPercent > 0 ? "+" : "";
    const incompleteLabel = month.isIncomplete ? " · MTD vs full month" : "";
    return {
      label: `${prefix}${month.growthPercent.toFixed(1)}%${incompleteLabel}`,
      className: month.growthPercent > 0 ? "is-positive" : month.growthPercent < 0 ? "is-negative" : "is-neutral"
    };
  }
  return { label: "Not applicable", className: "is-neutral" };
}

function renderMonthlyPerformance(data) {
  const tableBody = document.querySelector("#analytics-monthly-rows");
  const emptyMessage = document.querySelector("#analytics-monthly-table-empty");
  const growthNote = document.querySelector("#analytics-monthly-growth-note");
  tableBody.replaceChildren();
  emptyMessage.hidden = data.inYearTransactions.length > 0;
  growthNote.textContent = data.year === data.todayYear
    ? "Current month totals are month-to-date; their change is compared with the previous full month."
    : "Month-over-month growth compares each calendar month with the previous month.";

  data.monthlyPerformance.forEach((month) => {
    const row = document.createElement("tr");
    if (month.status === "future") {
      row.classList.add("is-future-month");
    }

    const monthCell = createAnalyticsElement("th", "analytics-month-name", month.label);
    monthCell.scope = "row";
    if (month.status === "future") {
      monthCell.append(createAnalyticsElement("span", "analytics-month-status", "Upcoming"));
    } else if (month.isIncomplete) {
      monthCell.append(createAnalyticsElement("span", "analytics-month-status", "Month to date"));
    }

    const growth = getMonthGrowthLabel(month);
    const values = [
      formatAnalyticsRupees(month.total),
      String(month.transactionCount),
      String(month.activeDays),
      formatAnalyticsPreciseRupees(month.averagePerActiveDay),
      formatAnalyticsPercent(month.contributionPercent, 2)
    ];
    row.append(monthCell);
    values.forEach((value, index) => {
      const cell = createAnalyticsElement("td", index === 4 ? "analytics-percent-cell" : "", value);
      cell.dataset.label = [
        "Saved",
        "Transactions",
        "Active days",
        "Average per active day",
        "Annual goal share"
      ][index];
      row.append(cell);
    });
    const growthCell = createAnalyticsElement("td", `analytics-growth ${growth.className}`, growth.label);
    growthCell.dataset.label = "Monthly change";
    row.append(growthCell);
    tableBody.append(row);
  });
}

function getYearStatus(year, currentYear) {
  if (year < currentYear) {
    return "Completed calendar year";
  }
  if (year > currentYear) {
    return "Upcoming calendar year";
  }
  return "Current calendar year · in progress";
}

function prepareComparisonYears(availableYears, selectedYear) {
  if (comparisonYears === null) {
    if (!availableYears.length) {
      return [];
    }
    comparisonYears = [];
    if (availableYears.includes(selectedYear)) {
      comparisonYears.push(selectedYear);
    }
    availableYears.forEach((year) => {
      if (comparisonYears.length < 3 && !comparisonYears.includes(year)) {
        comparisonYears.push(year);
      }
    });
  }
  comparisonYears = comparisonYears.filter((year) => availableYears.includes(year));
  return comparisonYears;
}

function renderComparison(data, allTransactions) {
  const availableYears = analyticsMath.getAvailableChallengeYears(allTransactions);
  const selected = prepareComparisonYears(availableYears, data.year);
  const options = document.querySelector("#analytics-year-options");
  const comparisonList = document.querySelector("#analytics-comparison-list");
  const emptyState = document.querySelector("#analytics-comparison-empty");
  options.replaceChildren();
  comparisonList.replaceChildren();
  emptyState.hidden = true;

  if (!availableYears.length) {
    emptyState.textContent = "Your saved challenge years will appear here after your first savings entry.";
    emptyState.hidden = false;
    return;
  }

  availableYears.forEach((year) => {
    const button = createAnalyticsElement("button", "analytics-year-option", String(year));
    const isSelected = selected.includes(year);
    button.type = "button";
    button.setAttribute("aria-pressed", String(isSelected));
    button.setAttribute("aria-label", `${isSelected ? "Remove" : "Compare"} challenge year ${year}`);
    button.disabled = !isSelected && selected.length >= 3;
    button.addEventListener("click", () => {
      if (comparisonYears.includes(year)) {
        comparisonYears = comparisonYears.filter((item) => item !== year);
      } else if (comparisonYears.length < 3) {
        comparisonYears = [...comparisonYears, year];
      } else {
        analyticsApp.showToast("Choose up to three challenge years.", { type: "info" });
      }
      renderComparison(analyticsData, analyticsApp.getAllTransactions());
    });
    if (button.disabled) {
      button.setAttribute("aria-disabled", "true");
    }
    options.append(button);
  });

  if (availableYears.length < 2) {
    emptyState.textContent = availableYears.length === 1
      ? "Add savings in another challenge year to compare progress. Each year has its own target."
      : "No challenge-year records are available to compare yet.";
    emptyState.hidden = false;
    return;
  }
  if (!selected.length) {
    emptyState.textContent = "Select one or more years above to compare their savings progress.";
    emptyState.hidden = false;
    return;
  }

  const yearsToShow = analyticsMath.getYearlyComparisonData(allTransactions, selected);
  yearsToShow.forEach((yearData) => {
    const card = createAnalyticsElement("article", "analytics-comparison-year");
    const heading = createAnalyticsElement("div", "analytics-comparison-heading");
    const title = createAnalyticsElement("h3", "", String(yearData.year));
    const status = createAnalyticsElement("span", "analytics-year-status", getYearStatus(yearData.year, data.todayYear));
    const totals = createAnalyticsElement("div", "analytics-comparison-totals");
    const saved = createAnalyticsElement("strong", "", formatAnalyticsRupees(yearData.total));
    const target = createAnalyticsElement("span", "", `of ${formatAnalyticsRupees(yearData.goal)}`);
    const track = createAnalyticsElement("div", "analytics-comparison-track");
    const fill = createAnalyticsElement("span", "analytics-comparison-fill");
    const details = createAnalyticsElement(
      "p",
      "analytics-comparison-details",
      `${formatAnalyticsPercent(yearData.completionPercent)} complete · ${yearData.completedAmounts} amounts saved · ${formatAnalyticsRupees(yearData.remainingSavings)} remaining`
    );
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${yearData.year} challenge completion`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(yearData.completionPercent));
    fill.style.width = `${yearData.completionPercent}%`;
    totals.append(saved, target);
    track.append(fill);
    heading.append(title, status);
    card.append(heading, totals, track, details);
    comparisonList.append(card);
  });
}

function setForecastValue(selector, value) {
  setAnalyticsText(selector, value === null ? "—" : value);
}

function renderForecast(data) {
  const forecast = data.forecast;
  setAnalyticsText("#analytics-forecast-elapsed", forecast.elapsedDays);
  setAnalyticsText("#analytics-forecast-remaining-days", forecast.remainingDays);
  setForecastValue(
    "#analytics-forecast-average",
    forecast.averagePerElapsedDay === null
      ? null
      : formatAnalyticsPreciseRupees(forecast.averagePerElapsedDay)
  );
  setForecastValue(
    "#analytics-forecast-required",
    forecast.requiredPerRemainingDay === null
      ? null
      : formatAnalyticsPreciseRupees(forecast.requiredPerRemainingDay)
  );
  setForecastValue(
    "#analytics-forecast-projected",
    forecast.projectedYearEndSavings === null
      ? null
      : formatAnalyticsRupees(forecast.projectedYearEndSavings)
  );
  setForecastValue(
    "#analytics-forecast-shortfall",
    forecast.estimatedShortfall === null
      ? null
      : formatAnalyticsRupees(forecast.estimatedShortfall)
  );

  const messages = {
    "future-year": "This challenge year has not started on the calendar. A pace estimate will be available once it begins.",
    "past-year": "This calendar year has ended. The record is shown for reference; no forward estimate is available.",
    "year-ended": `The calendar year has ended. The final challenge total is ${formatAnalyticsRupees(forecast.totalSaved)}; no future days remain.`,
    complete: "The annual savings target has been reached. Any estimate is capped at the challenge goal.",
    "insufficient-data": forecast.elapsedDays < 7
      ? "A forecast will appear after at least 7 calendar days and 3 active saving days, so a very early estimate is not misleading."
      : "A forecast will appear after at least 3 active saving days. Keep recording progress at your own pace.",
    "estimate-available": `Estimate uses only savings dated within ${forecast.year} through today to measure pace. All confirmed challenge savings, including entries outside the calendar year, count toward the remaining goal. The projection is capped at ${formatAnalyticsRupees(forecast.goal)}.`
  };
  setAnalyticsText("#analytics-forecast-message", messages[forecast.status]);
}

function renderInsights(data) {
  const list = document.querySelector("#analytics-insights-list");
  const emptyState = document.querySelector("#analytics-insights-empty");
  list.replaceChildren();
  const insights = analyticsMath.generateFinancialInsights(data);
  emptyState.hidden = insights.length > 0;
  insights.forEach((insight) => {
    const item = createAnalyticsElement("li", "analytics-insight");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    icon.classList.add("icon");
    icon.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#icon-sparkle");
    icon.append(use);
    item.append(icon, createAnalyticsElement("span", "", insight));
    list.append(item);
  });
}

function getHeatmapDateLabel(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return analyticsShortDateFormatter.format(date);
}

function getHeatmapLevel(amount) {
  if (amount <= 0) {
    return 0;
  }
  if (amount <= 100) {
    return 1;
  }
  if (amount <= 200) {
    return 2;
  }
  if (amount <= 300) {
    return 3;
  }
  if (amount <= 500) {
    return 4;
  }
  return 5;
}

function updateHeatmapTooltip(cell) {
  const tooltip = document.querySelector("#analytics-heatmap-tooltip");
  if (!cell || !cell.dataset.date) {
    tooltip.textContent = "Select a date to see its savings.";
    return;
  }
  const date = getHeatmapDateLabel(cell.dataset.date);
  const amount = Number(cell.dataset.total);
  const count = Number(cell.dataset.count);
  tooltip.textContent = count
    ? `${date}: ${formatAnalyticsRupees(amount)} saved across ${count} ${count === 1 ? "transaction" : "transactions"}.`
    : `${date}: ₹0 saved across 0 transactions. No savings recorded.`;
}

function renderHeatmap(data) {
  const grid = document.querySelector("#analytics-heatmap-grid");
  const monthLabels = document.querySelector("#analytics-heatmap-months");
  grid.replaceChildren();
  monthLabels.replaceChildren();
  const heatmap = data.heatmap;
  grid.style.gridTemplateColumns = `repeat(${heatmap.weekCount}, 44px)`;
  monthLabels.style.gridTemplateColumns = `repeat(${heatmap.weekCount}, 44px)`;

  heatmap.months.forEach((month) => {
    const label = createAnalyticsElement("span", "", month.label);
    label.style.gridColumnStart = String(month.week + 1);
    monthLabels.append(label);
  });

  heatmap.cells.forEach((cell) => {
    if (cell.isPlaceholder) {
      const placeholder = createAnalyticsElement("span", "analytics-heatmap-placeholder");
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.style.gridColumnStart = String(cell.week + 1);
      placeholder.style.gridRowStart = String(cell.weekday + 1);
      grid.append(placeholder);
      return;
    }

    const dateLabel = getHeatmapDateLabel(cell.dateKey);
    const button = createAnalyticsElement("button", `analytics-heatmap-cell heatmap-level-${getHeatmapLevel(cell.total)}`);
    const indicator = createAnalyticsElement("span", "analytics-heatmap-indicator");
    button.type = "button";
    button.dataset.date = cell.dateKey;
    button.dataset.total = String(cell.total);
    button.dataset.count = String(cell.transactionCount);
    button.style.gridColumnStart = String(cell.week + 1);
    button.style.gridRowStart = String(cell.weekday + 1);
    button.tabIndex = cell.dayOfYear === 1 ? 0 : -1;
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", cell.transactionCount
      ? `${dateLabel}: ${formatAnalyticsRupees(cell.total)} saved across ${cell.transactionCount} ${cell.transactionCount === 1 ? "transaction" : "transactions"}`
      : `${dateLabel}: ₹0 saved across 0 transactions, no savings${cell.isFuture ? ", future date" : ""}`);
    button.title = button.getAttribute("aria-label");
    if (cell.isFuture) {
      button.classList.add("is-future");
    }
    if (cell.isToday) {
      button.classList.add("is-today");
    }
    indicator.setAttribute("aria-hidden", "true");
    button.append(indicator);
    grid.append(button);
  });

  setAnalyticsText(
    "#analytics-heatmap-total",
    `${data.activeDays} active ${data.activeDays === 1 ? "day" : "days"}`
  );
  updateHeatmapTooltip(null);
}

function getChartMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? false
    : { duration: 250 };
}

function getChartBaseOptions(colors) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: getChartMotion(),
    layout: { padding: { top: 4, right: 6, bottom: 0, left: 0 } },
    plugins: {
      legend: {
        labels: {
          color: colors.muted,
          usePointStyle: true,
          boxWidth: 8,
          boxHeight: 8,
          padding: 14,
          font: { family: "system-ui, sans-serif", size: 10 }
        }
      },
      tooltip: {
        backgroundColor: colors.surface,
        titleColor: colors.muted,
        bodyColor: colors.greenDark,
        borderColor: colors.border,
        borderWidth: 1,
        padding: 10,
        displayColors: true,
        titleFont: { family: "system-ui, sans-serif", size: 11 },
        bodyFont: { family: "system-ui, sans-serif", size: 11 }
      }
    }
  };
}

function getAxisOptions(colors, amountAxis = false) {
  return {
    color: colors.muted,
    border: { display: false },
    grid: { color: colors.border, drawTicks: false },
    ticks: {
      color: colors.muted,
      maxRotation: 0,
      font: { family: "system-ui, sans-serif", size: 9 },
      callback: amountAxis ? (value) => formatChartAmount(Number(value)) : undefined
    }
  };
}

function updateChartInstance(key, canvas, configuration) {
  if (!canvas.getBoundingClientRect().width || !canvas.getBoundingClientRect().height) {
    return false;
  }
  const current = analyticsChartInstances.get(key);
  if (!current) {
    analyticsChartInstances.set(key, new Chart(canvas, configuration));
    return true;
  }
  current.data = configuration.data;
  current.options = configuration.options;
  current.update("none");
  current.resize();
  return true;
}

function destroyChartInstance(key) {
  const chart = analyticsChartInstances.get(key);
  if (chart) {
    chart.destroy();
    analyticsChartInstances.delete(key);
  }
}

const goalCenterPlugin = {
  id: "save365GoalCenter",
  afterDraw(chart) {
    if (chart.config.type !== "doughnut") {
      return;
    }
    const label = chart.$save365CenterLabel || "0%";
    const { ctx, chartArea } = chart;
    if (!chartArea) {
      return;
    }
    const centerX = (chartArea.left + chartArea.right) / 2;
    const centerY = (chartArea.top + chartArea.bottom) / 2;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--color-text").trim();
    ctx.save();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.fillText(label, centerX, centerY);
    ctx.restore();
  }
};

if (window.Chart) {
  Chart.register(goalCenterPlugin);
}

function showChartEmpty(canvasSelector, emptySelector, message) {
  const canvas = document.querySelector(canvasSelector);
  const empty = document.querySelector(emptySelector);
  canvas.hidden = true;
  empty.hidden = false;
  empty.textContent = message;
}

function hideChartEmpty(canvasSelector, emptySelector) {
  document.querySelector(canvasSelector).hidden = false;
  document.querySelector(emptySelector).hidden = true;
}

function updateMonthlyChart(data, colors) {
  const canvasSelector = "#analytics-monthly-chart";
  const emptySelector = "#analytics-monthly-empty";
  const monthlyNote = document.querySelector("#analytics-monthly-note");
  monthlyNote.textContent = data.year > data.todayYear
    ? "All months are upcoming for this challenge year. Neutral bars indicate months that have not begun."
    : data.year < data.todayYear
      ? "All months in this calendar year have elapsed. Out-of-year challenge entries are summarized separately."
      : "Neutral bars are upcoming months. The current month is month-to-date; out-of-year challenge entries are summarized separately.";
  if (!data.inYearTransactions.length) {
    destroyChartInstance("monthly");
    showChartEmpty(canvasSelector, emptySelector, "Your savings by month will appear here after an in-year savings date is recorded.");
    return;
  }
  hideChartEmpty(canvasSelector, emptySelector);
  const highest = data.bestMonth ? data.bestMonth.month - 1 : -1;
  const values = data.monthlyTotals;
  const monthColors = values.map((value, index) => {
    const month = index + 1;
    const future = data.year > data.todayYear
      || (data.year === data.todayYear && month > Number(data.todayKey.slice(5, 7)));
    if (index === highest) {
      return colors.greenDark;
    }
    return future ? colors.border : colors.green;
  });
  const options = {
    ...getChartBaseOptions(colors),
    plugins: {
      ...getChartBaseOptions(colors).plugins,
      legend: { display: false },
      tooltip: {
        ...getChartBaseOptions(colors).plugins.tooltip,
        callbacks: { label: (context) => `Saved: ${formatAnalyticsRupees(context.parsed.y)}` }
      }
    },
    scales: {
      x: {
        ...getAxisOptions(colors),
        grid: { display: false },
        ticks: { ...getAxisOptions(colors).ticks, autoSkip: false, maxRotation: 0, minRotation: 0 }
      },
      y: {
        ...getAxisOptions(colors, true),
        beginAtZero: true,
        ticks: { ...getAxisOptions(colors, true).ticks, maxTicksLimit: 5 }
      }
    }
  };
  updateChartInstance("monthly", document.querySelector(canvasSelector), {
    type: "bar",
    data: {
      labels: data.monthlyPerformance.map((month) => month.label.slice(0, 3)),
      datasets: [{
        label: "Savings",
        data: values,
        backgroundColor: monthColors,
        borderColor: monthColors,
        borderWidth: 1,
        borderRadius: 5,
        maxBarThickness: 34
      }]
    },
    options
  });
}

function updateCumulativeChart(data, colors) {
  const canvasSelector = "#analytics-cumulative-chart";
  const emptySelector = "#analytics-cumulative-empty";
  if (!data.inYearTransactions.length) {
    destroyChartInstance("cumulative");
    showChartEmpty(canvasSelector, emptySelector, "Cumulative progress will appear after your first in-year savings date.");
    return;
  }
  hideChartEmpty(canvasSelector, emptySelector);
  const seriesByInterval = {
    daily: data.dailyCumulative,
    weekly: data.weeklyCumulative,
    monthly: data.monthlyCumulative
  };
  const series = seriesByInterval[cumulativeInterval];
  const optionsBase = getChartBaseOptions(colors);
  const options = {
    ...optionsBase,
    interaction: { mode: "index", intersect: false },
    plugins: {
      ...optionsBase.plugins,
      tooltip: {
        ...optionsBase.plugins.tooltip,
        callbacks: {
          title: (items) => items.length
            ? getHeatmapDateLabel(series.dateLabels[items[0].dataIndex])
            : "",
          label: (context) => context.raw === null
            ? `${context.dataset.label}: not yet elapsed`
            : `${context.dataset.label}: ${formatAnalyticsRupees(context.parsed.y)}`
        }
      }
    },
    scales: {
      x: {
        ...getAxisOptions(colors),
        grid: { display: false },
        ticks: {
          ...getAxisOptions(colors).ticks,
          maxTicksLimit: cumulativeInterval === "daily" ? 9 : 8,
          callback(value, index) {
            if (cumulativeInterval === "daily") {
              const day = Number(data.dailyCumulative.dateLabels[index].slice(8));
              return day === 1 || index === 0 ? series.labels[index] : "";
            }
            return series.labels[index];
          }
        }
      },
      y: {
        ...getAxisOptions(colors, true),
        beginAtZero: true,
        ticks: { ...getAxisOptions(colors, true).ticks, maxTicksLimit: 5 }
      }
    }
  };
  updateChartInstance("cumulative", document.querySelector(canvasSelector), {
    type: "line",
    data: {
      labels: series.labels,
      datasets: [
        {
          label: "Actual savings",
          data: series.actual,
          borderColor: colors.green,
          backgroundColor: colors.greenSoft,
          borderWidth: 2,
          pointRadius: cumulativeInterval === "daily" ? 0 : 2,
          pointHoverRadius: 5,
          tension: 0.22,
          spanGaps: false
        },
        {
          label: "Expected goal pace",
          data: series.expected,
          borderColor: colors.muted,
          backgroundColor: "transparent",
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0,
          spanGaps: true
        }
      ]
    },
    options
  });
  document.querySelector(canvasSelector).setAttribute(
    "aria-label",
    "Cumulative savings chart. Actual and expected yearly progress."
  );
}

function updateGoalChart(data, colors) {
  const canvas = document.querySelector("#analytics-goal-chart");
  const percentLabel = formatAnalyticsPercent(data.completionPercent);
  canvas.setAttribute(
    "aria-label",
    `Savings goal: ${percentLabel} complete, ${formatAnalyticsRupees(data.totalSaved)} saved and ${formatAnalyticsRupees(data.remainingSavings)} remaining.`
  );
  setAnalyticsText("#analytics-goal-saved-legend", formatAnalyticsRupees(data.totalSaved));
  setAnalyticsText("#analytics-goal-remaining-legend", formatAnalyticsRupees(data.remainingSavings));
  const options = {
    ...getChartBaseOptions(colors),
    cutout: "76%",
    plugins: {
      ...getChartBaseOptions(colors).plugins,
      legend: { display: false },
      tooltip: {
        ...getChartBaseOptions(colors).plugins.tooltip,
        callbacks: {
          label: (context) => `${context.label}: ${formatAnalyticsRupees(context.parsed)}`
        }
      }
    }
  };
  const chart = analyticsChartInstances.get("goal");
  if (chart) {
    chart.$save365CenterLabel = percentLabel;
  }
  const configured = updateChartInstance("goal", canvas, {
    type: "doughnut",
    data: {
      labels: ["Saved", "Remaining"],
      datasets: [{
        data: data.remainingSavings === 0
          ? [data.goal, 0]
          : [data.totalSaved, data.remainingSavings],
        backgroundColor: [colors.green, colors.border],
        borderColor: [colors.surface, colors.surface],
        borderWidth: 3,
        hoverOffset: 4
      }]
    },
    options
  });
  if (configured) {
    const updatedChart = analyticsChartInstances.get("goal");
    updatedChart.$save365CenterLabel = percentLabel;
    updatedChart.update("none");
  }
}

function renderCharts(data) {
  if (!window.Chart) {
    document.querySelectorAll(".analytics-chart-wrap canvas").forEach((canvas) => {
      canvas.hidden = true;
    });
    document.querySelectorAll(".analytics-chart-empty").forEach((empty) => {
      empty.hidden = false;
      empty.textContent = "Charts could not load. Check that the local Chart.js file is available.";
    });
    if (!chartErrorShown) {
      chartErrorShown = true;
      console.error("Save365 could not load its local Chart.js asset.");
      analyticsApp.showToast("Analytics charts could not load. The local chart file may be missing.", { type: "error", duration: 5000 });
    }
    return;
  }
  if (analyticsSection.hidden) {
    return;
  }
  const colors = getAnalyticsChartColors();
  updateMonthlyChart(data, colors);
  updateCumulativeChart(data, colors);
  updateGoalChart(data, colors);
}

function renderAnalytics() {
  if (analyticsSection.hidden) {
    analyticsDirty = true;
    return;
  }
  const selectedYear = analyticsApp.getSelectedYear();
  const allTransactions = analyticsApp.getAllTransactions();
  analyticsData = analyticsMath.calculateAnalytics(allTransactions, selectedYear);
  renderAnalyticsSummary(analyticsData);
  renderMonthlyPerformance(analyticsData);
  renderHeatmap(analyticsData);
  renderComparison(analyticsData, allTransactions);
  renderForecast(analyticsData);
  renderInsights(analyticsData);
  analyticsDirty = false;
  renderCharts(analyticsData);
}

document.querySelectorAll("[data-cumulative-view]").forEach((button) => {
  button.addEventListener("click", () => {
    cumulativeInterval = button.dataset.cumulativeView;
    document.querySelectorAll("[data-cumulative-view]").forEach((viewButton) => {
      const active = viewButton === button;
      viewButton.setAttribute("aria-pressed", String(active));
      viewButton.classList.toggle("is-selected", active);
    });
    if (analyticsData) {
      renderCharts(analyticsData);
    }
  });
});

const heatmapGrid = document.querySelector("#analytics-heatmap-grid");
heatmapGrid.addEventListener("click", (event) => {
  const cell = event.target.closest(".analytics-heatmap-cell");
  if (cell) {
    updateHeatmapTooltip(cell);
  }
});
heatmapGrid.addEventListener("focusin", (event) => {
  const cell = event.target.closest(".analytics-heatmap-cell");
  if (cell) {
    updateHeatmapTooltip(cell);
  }
});
heatmapGrid.addEventListener("pointerover", (event) => {
  const cell = event.target.closest(".analytics-heatmap-cell");
  if (cell && event.pointerType !== "touch") {
    updateHeatmapTooltip(cell);
  }
});
heatmapGrid.addEventListener("keydown", (event) => {
  const current = event.target.closest(".analytics-heatmap-cell");
  if (!current || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
    return;
  }
  const offset = event.key === "ArrowLeft"
    ? -1
    : event.key === "ArrowRight"
      ? 1
      : event.key === "ArrowUp"
        ? -7
        : 7;
  const targetDate = new Date(`${current.dataset.date}T12:00:00`);
  targetDate.setDate(targetDate.getDate() + offset);
  const targetKey = analyticsMath.getLocalDateKey(targetDate);
  const target = heatmapGrid.querySelector(`[data-date="${targetKey}"]`);
  if (target) {
    event.preventDefault();
    current.tabIndex = -1;
    target.tabIndex = 0;
    target.focus();
  }
});

analyticsApp.subscribe(renderAnalytics);

window.addEventListener("save365:viewchange", (event) => {
  if (event.detail.view === "analytics") {
    requestAnimationFrame(() => {
      if (analyticsDirty || !analyticsData) {
        renderAnalytics();
      } else {
        renderCharts(analyticsData);
      }
    });
  }
});

window.addEventListener("pagehide", () => {
  analyticsChartInstances.forEach((chart) => chart.destroy());
  analyticsChartInstances.clear();
});

window.addEventListener("pageshow", () => {
  if (!analyticsSection.hidden) {
    if (analyticsDirty || !analyticsData) {
      renderAnalytics();
    } else {
      renderCharts(analyticsData);
    }
  }
});
