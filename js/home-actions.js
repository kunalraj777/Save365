"use strict";

(function () {
  const app = window.Save365App;
  const recommendations = window.Save365Recommendations;
  const budgetInput = document.querySelector("#quick-save-budget");
  const result = document.querySelector("#quick-save-result");
  const reviewButton = document.querySelector("#quick-save-review");
  const numberFormatter = new Intl.NumberFormat("en-IN");
  let suggestedAmount = null;
  let displayedTotal = app.getDashboardStats().totalSavings;

  function getAnimationsAllowed() {
    return app.getPreferences().animationsEnabled !== false
      && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function suggestQuickSave() {
    const budget = Number(budgetInput.value);
    if (!Number.isSafeInteger(budget) || budget < 1) {
      suggestedAmount = null;
      reviewButton.hidden = true;
      result.textContent = "Enter a whole-number budget greater than zero.";
      return;
    }
    const pending = app.getPendingAmounts().filter((amount) => amount <= budget);
    suggestedAmount = recommendations.suggestSurpriseAmount(pending, budget);
    if (suggestedAmount === null) {
      reviewButton.hidden = true;
      result.textContent = "No pending amount fits this budget in the selected year.";
      return;
    }
    result.textContent = `A pending amount picked for you: ₹${numberFormatter.format(suggestedAmount)}.`;
    document.querySelector("#quick-save-suggest").textContent = "Try another";
    reviewButton.textContent = `Review ₹${numberFormatter.format(suggestedAmount)}`;
    reviewButton.hidden = false;
  }

  function animateTotal(target) {
    const totals = [
      document.querySelector("#total-saved"),
      document.querySelector("#save-total-saved")
    ];
    const startValue = displayedTotal;
    displayedTotal = target;
    if (!getAnimationsAllowed() || startValue === target) {
      totals.forEach((total) => {
        total.textContent = `₹${numberFormatter.format(target)}`;
      });
      return;
    }

    const startTime = performance.now();
    const duration = 480;
    const draw = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      const value = Math.round(startValue + (target - startValue) * eased);
      totals.forEach((total) => {
        total.textContent = `₹${numberFormatter.format(value)}`;
      });
      if (progress < 1) {
        window.requestAnimationFrame(draw);
      }
    };
    totals.forEach((total) => {
      total.textContent = `₹${numberFormatter.format(startValue)}`;
    });
    window.requestAnimationFrame(draw);
  }

  function dropCoins() {
    if (!getAnimationsAllowed()) {
      return;
    }
    const coin = document.createElement("span");
    coin.className = "coin-drop-effect";
    coin.setAttribute("aria-hidden", "true");
    coin.textContent = "₹";
    document.body.append(coin);
    coin.addEventListener("animationend", () => coin.remove(), { once: true });
  }

  document.querySelector("#start-saving").addEventListener("click", () => {
    app.showSaveView();
  });
  document.querySelector("#save-back-home").addEventListener("click", () => {
    app.showView("home");
  });
  document.querySelector("#quick-save-suggest").addEventListener("click", suggestQuickSave);
  document.querySelectorAll("[data-budget]").forEach((button) => {
    button.addEventListener("click", () => {
      budgetInput.value = button.dataset.budget;
      suggestQuickSave();
    });
  });
  reviewButton.addEventListener("click", () => {
    if (suggestedAmount !== null) {
      app.reviewQuickSave(suggestedAmount);
    }
  });
  document.querySelector("#quick-save-budget").addEventListener("input", () => {
    suggestedAmount = null;
    reviewButton.hidden = true;
  });

  window.addEventListener("save365:saved", (event) => {
    if (!event.detail.transactions.length) {
      return;
    }
    dropCoins();
    const total = app.getDashboardStats().totalSavings;
    window.requestAnimationFrame(() => animateTotal(total));
  });

  window.Save365HomeActions = Object.freeze({ suggestQuickSave });
})();
