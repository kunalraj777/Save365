"use strict";

(function () {
  const app = window.Save365App;
  const storageVersion = 2;
  const dialog = document.querySelector("#welcome-dialog");
  const scenes = Array.from(dialog.querySelectorAll("[data-onboarding-step]"));
  const indicators = Array.from(dialog.querySelectorAll("[data-onboarding-indicator]"));
  const backButton = document.querySelector("#onboarding-back");
  const continueButton = document.querySelector("#onboarding-continue");
  const finishButton = document.querySelector("#continue-welcome");
  const nameInput = document.querySelector("#welcome-name-input");
  const feedback = document.querySelector("#welcome-feedback");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let currentStep = 0;
  let countAnimation = 0;
  let pointerStartX = null;
  let pointerStartY = null;

  function isTourComplete(onboarding) {
    return onboarding.completed && onboarding.version >= storageVersion;
  }

  function setStep(nextStep) {
    currentStep = Math.max(0, Math.min(scenes.length - 1, nextStep));
    scenes.forEach((scene, index) => {
      const isCurrent = index === currentStep;
      scene.hidden = !isCurrent;
      scene.classList.toggle("is-current", isCurrent);
    });
    dialog.setAttribute(
      "aria-describedby",
      scenes[currentStep].querySelector(".onboarding-scene-copy").id
    );
    indicators.forEach((indicator, index) => {
      indicator.classList.toggle("is-current", index === currentStep);
    });
    document.querySelector("#onboarding-step-number").textContent = String(currentStep + 1);
    document.querySelector("#onboarding-progress-fill").style.width =
      `${((currentStep + 1) / scenes.length) * 100}%`;
    backButton.disabled = currentStep === 0;
    continueButton.hidden = currentStep === scenes.length - 1;
    finishButton.hidden = currentStep !== scenes.length - 1;
    feedback.textContent = "";
    if (currentStep === 3) {
      animateAnnualGoal();
    } else {
      window.cancelAnimationFrame(countAnimation);
    }
  }

  function animateAnnualGoal() {
    const output = document.querySelector("#onboarding-count-total");
    const selectedYear = app.getSelectedYear();
    const goal = app.isLeapYear(selectedYear) ? 67161 : 66795;
    document.querySelector("#onboarding-result-copy").textContent =
      `If you save each amount once in ${selectedYear}, they add up to ₹${goal.toLocaleString("en-IN")}.`;
    if (reduceMotion.matches || app.getPreferences().animationsEnabled === false) {
      output.textContent = `₹${goal.toLocaleString("en-IN")}`;
      return;
    }

    const start = performance.now();
    const duration = 750;
    const frame = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      output.textContent = `₹${Math.round(goal * eased).toLocaleString("en-IN")}`;
      if (progress < 1 && currentStep === 3) {
        countAnimation = window.requestAnimationFrame(frame);
      }
    };
    window.cancelAnimationFrame(countAnimation);
    output.textContent = "₹0";
    countAnimation = window.requestAnimationFrame(frame);
  }

  function startTour() {
    if (!dialog.open) {
      app.openAppDialog(dialog, document.activeElement);
    }
    nameInput.value = app.getPreferences().profile.name;
    setStep(0);
  }

  function completeTour() {
    const name = window.Save365Settings
      ? window.Save365Settings.normalizeName(nameInput.value)
      : nameInput.value.trim();
    const result = app.updatePreferences({
      profile: { name, onboardingComplete: true },
      onboarding: { version: storageVersion, completed: true }
    });
    if (!result.success) {
      feedback.textContent = "Your tour could not be saved. Please try again.";
      return;
    }
    nameInput.value = name;
    app.closeAppDialog(dialog);
  }

  function showWelcome() {
    const { onboarding } = app.getPreferences();
    if (!isTourComplete(onboarding)) {
      startTour();
    }
  }

  backButton.addEventListener("click", () => setStep(currentStep - 1));
  continueButton.addEventListener("click", () => setStep(currentStep + 1));
  finishButton.addEventListener("click", completeTour);
  document.querySelector("#skip-welcome").addEventListener("click", completeTour);

  document.querySelectorAll("[data-demo-amount]").forEach((tile) => {
    tile.addEventListener("click", () => {
      const selected = tile.getAttribute("aria-pressed") !== "true";
      tile.setAttribute("aria-pressed", String(selected));
      const amount = Number(tile.dataset.demoAmount);
      const selectedAmounts = Array.from(dialog.querySelectorAll('[data-demo-amount][aria-pressed="true"]'));
      const total = selectedAmounts.reduce((sum, item) => sum + Number(item.dataset.demoAmount), 0);
      document.querySelector("#onboarding-demo-total").textContent =
        `₹${total.toLocaleString("en-IN")}`;
      document.querySelector("#onboarding-demo-feedback").textContent = selected
        ? `₹${amount} is marked saved in this demo only.`
        : `₹${amount} was cleared from this demo only.`;
    });
  });

  dialog.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button, input, label")) {
      pointerStartX = null;
      return;
    }
    pointerStartX = event.clientX;
    pointerStartY = event.clientY;
  });
  dialog.addEventListener("pointerup", (event) => {
    if (pointerStartX === null || pointerStartY === null) {
      return;
    }
    const deltaX = event.clientX - pointerStartX;
    const deltaY = event.clientY - pointerStartY;
    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY)) {
      setStep(currentStep + (deltaX < 0 ? 1 : -1));
    }
    pointerStartX = null;
    pointerStartY = null;
  });
  dialog.addEventListener("pointercancel", () => {
    pointerStartX = null;
    pointerStartY = null;
  });

  setStep(0);
  window.setTimeout(showWelcome, 0);
  window.Save365Onboarding = Object.freeze({ startTour, isTourComplete });
})();
