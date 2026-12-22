"use strict";

(function () {
  const app = window.Save365App;
  const storage = window.Save365Storage;
  const reminders = window.Save365Reminders;
  const restoreDialog = document.querySelector("#backup-restore-dialog");
  const backupInput = document.querySelector("#backup-file-input");
  const exportBeforeRestore = document.querySelector("#export-before-restore");
  let pendingBackup = null;
  let isRestoring = false;

  function normalizeName(value) {
    return Array.from(String(value || "").normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "")
      .trim().replace(/\s+/gu, " ")).slice(0, 80).join("");
  }

  function getInitials(name) {
    const words = normalizeName(name).split(" ").filter(Boolean);
    if (!words.length) {
      return "G";
    }
    return words.slice(0, 2).map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();
  }

  function getGreeting(name, date = new Date()) {
    const hour = date.getHours();
    const salutation = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    return name ? `${salutation}, ${name.split(" ")[0]}!` : `${salutation}!`;
  }

  function setText(selector, value) {
    document.querySelector(selector).textContent = value;
  }

  function syncProfile() {
    const { profile } = app.getPreferences();
    const name = normalizeName(profile.name);
    const visibleName = name || "Guest";
    setText("#header-profile-name", visibleName);
    setText("#profile-avatar", getInitials(name));
    document.querySelector("#profile-control").setAttribute(
      "aria-label",
      `${visibleName} profile. Open Settings`
    );
    setText("#home-title", getGreeting(name));
    const messages = [
      "Small steps today, bigger dreams tomorrow.",
      "Progress matters more than perfection.",
      "Save at your own pace.",
      "A little today can make a difference tomorrow.",
      "Consistency is more important than speed."
    ];
    const dateKey = new Date();
    const dayNumber = Math.floor(Date.UTC(dateKey.getFullYear(), dateKey.getMonth(), dateKey.getDate()) / 86400000);
    const message = messages[Math.abs(dayNumber) % messages.length];
    setText("#home-motivational-copy", message);
    document.querySelector("#profile-name-input").value = name;
  }

  function syncSettings() {
    const preferences = app.getPreferences();
    document.querySelector("#settings-theme").value = preferences.theme;
    document.querySelector("#settings-grid-view").value = preferences.gridView;
    document.querySelector("#settings-animations").checked = preferences.animationsEnabled;
    document.querySelector("#settings-privacy").checked = preferences.privacyEnabled;
    document.querySelector("#settings-haptics").checked = preferences.hapticsEnabled;
    document.querySelector("#settings-reminder-enabled").checked = preferences.reminder.enabled;
    document.querySelector("#settings-reminder-time").value = preferences.reminder.time;
    syncProfile();
  }

  function savePreferences(updates) {
    const result = app.updatePreferences(updates);
    if (!result.success) {
      syncSettings();
    }
    return result;
  }

  function generateBackupJson() {
    const result = app.createBackup();
    if (!result.success) {
      throw new Error("Save365 could not safely prepare the backup.");
    }
    return JSON.stringify(result.backup, null, 2);
  }

  function downloadBackup(json = generateBackupJson()) {
    if (!window.Blob || !window.URL || typeof window.URL.createObjectURL !== "function") {
      return false;
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `save365-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    return true;
  }

  async function handleExport() {
    try {
      const json = generateBackupJson();
      if (window.Save365Native?.isAvailable) {
        await window.Save365Native.shareTextFile({
          filename: `save365-backup-${new Date().toISOString().slice(0, 10)}.json`,
          contents: json,
          title: "Save365 backup"
        });
      } else if (!downloadBackup(json)) {
        app.showToast("Backup downloads are not supported in this browser.", { type: "error" });
        return;
      }
      app.showToast("Your Save365 backup is ready to download.", { type: "success" });
    } catch (error) {
      console.error("Save365 could not export a backup.", error);
      app.showToast("Unable to create a backup. Your saved data is unchanged.", { type: "error" });
    }
  }

  function formatBackupSummary(backup) {
    const data = backup.appData;
    const years = Array.from(new Set(data.transactions.map((transaction) => transaction.challengeYear)))
      .sort((first, second) => first - second);
    const date = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(backup.backupCreatedAt));
    const yearText = years.length ? years.join(", ") : "No saved challenge years";
    return `Created ${date}. Contains ${data.transactions.length} savings entries across ${yearText}, plus preferences and achievement metadata.`;
  }

  async function handleBackupFile() {
    const file = backupInput.files && backupInput.files[0];
    if (!file) {
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      app.showToast("This backup is larger than the 10 MB import limit.", { type: "error" });
      backupInput.value = "";
      return;
    }
    try {
      const imported = JSON.parse(await file.text());
      const validation = storage.validateBackup(imported);
      if (!validation.success) {
        throw new Error(validation.message || "The backup is invalid or incompatible.");
      }
      pendingBackup = imported;
      setText("#restore-summary", formatBackupSummary(imported));
      app.openAppDialog(restoreDialog, document.querySelector("#choose-backup"));
    } catch (error) {
      app.showToast(error instanceof SyntaxError
        ? "This file is not valid JSON. Your existing data is unchanged."
        : error.message || "Unable to read this backup. Your existing data is unchanged.", { type: "error" });
    } finally {
      backupInput.value = "";
    }
  }

  async function confirmRestore() {
    if (!pendingBackup || isRestoring) {
      return;
    }
    isRestoring = true;
    const button = document.querySelector("#confirm-restore");
    button.disabled = true;
    try {
      if (exportBeforeRestore.checked) {
        const currentBackup = generateBackupJson();
        if (window.Save365Native?.isAvailable) {
          await window.Save365Native.shareTextFile({
            filename: `save365-backup-before-restore-${new Date().toISOString().slice(0, 10)}.json`,
            contents: currentBackup,
            title: "Save365 backup before restore"
          });
        } else if (!downloadBackup(currentBackup)) {
          app.showToast("The current backup could not be downloaded, so restore was cancelled.", { type: "error" });
          return;
        }
      }
      const result = app.restoreBackup(pendingBackup);
      if (!result.success) {
        app.showToast(result.code === "conflict"
          ? "Data changed in another tab. Reload and review the current data before restoring."
          : "Restore failed. Your existing data was not replaced.", { type: "error", duration: 5000 });
        return;
      }
      pendingBackup = null;
      syncSettings();
      app.closeAppDialog(restoreDialog);
    } catch (error) {
      console.error("Save365 could not restore a backup.", error);
      app.showToast("Restore failed. Your existing data was not replaced.", { type: "error" });
    } finally {
      isRestoring = false;
      button.disabled = false;
    }
  }

  document.querySelector("#profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = normalizeName(document.querySelector("#profile-name-input").value);
    const result = savePreferences({
      profile: { name, onboardingComplete: true }
    });
    setText("#profile-feedback", result.success
      ? "Profile updated."
      : "Your profile could not be saved. Please try again.");
  });
  document.querySelector("#replay-app-tour").addEventListener("click", () => {
    window.Save365Onboarding.startTour();
  });

  document.querySelector("#settings-theme").addEventListener("change", (event) => {
    savePreferences({ theme: event.currentTarget.value });
  });
  document.querySelector("#settings-grid-view").addEventListener("change", (event) => {
    savePreferences({ gridView: event.currentTarget.value });
  });
  document.querySelector("#settings-animations").addEventListener("change", (event) => {
    savePreferences({ animationsEnabled: event.currentTarget.checked });
  });
  document.querySelector("#settings-privacy").addEventListener("change", (event) => {
    savePreferences({ privacyEnabled: event.currentTarget.checked });
  });
  document.querySelector("#settings-haptics").addEventListener("change", (event) => {
    savePreferences({ hapticsEnabled: event.currentTarget.checked });
  });
  document.querySelector("#settings-reminder-enabled").addEventListener("change", (event) => {
    const current = app.getPreferences().reminder;
    savePreferences({ reminder: { ...current, enabled: event.currentTarget.checked } });
  });
  document.querySelector("#settings-reminder-time").addEventListener("change", (event) => {
    const current = app.getPreferences().reminder;
    savePreferences({ reminder: { ...current, time: event.currentTarget.value } });
  });
  document.querySelector("#open-reminder-settings").addEventListener("click", () => {
    app.toggleReminderPanel();
  });
  document.querySelector("#test-reminder").addEventListener("click", async () => {
    const permission = await reminders.testReminder();
    if (permission === "denied") {
      app.showToast(window.Save365Native?.isAvailable
        ? "Android notifications are blocked. Allow notifications in Android Settings to receive reminders."
        : "Browser notifications are blocked. In-app reminders still work while Save365 is open.", { type: "info" });
    } else if (permission === "unsupported") {
      app.showToast("Browser notifications are unavailable; the in-app reminder was shown.", { type: "info" });
    } else if (permission === "error") {
      app.showToast(window.Save365Native?.isAvailable
        ? "Save365 could not schedule the Android test notification. Please try again."
        : "The browser could not request notification permission. In-app reminders still work while Save365 is open.", { type: "info" });
    }
  });
  document.querySelector("#export-backup").addEventListener("click", handleExport);
  document.querySelector("#choose-backup").addEventListener("click", () => backupInput.click());
  backupInput.addEventListener("change", handleBackupFile);
  document.querySelector("#cancel-restore").addEventListener("click", () => {
    pendingBackup = null;
    app.closeAppDialog(restoreDialog);
  });
  document.querySelector("#confirm-restore").addEventListener("click", confirmRestore);
  restoreDialog.addEventListener("close", () => {
    pendingBackup = null;
  });
  app.subscribe(() => {
    syncSettings();
  });
  syncSettings();

  window.Save365Settings = Object.freeze({
    normalizeName,
    getInitials,
    getGreeting,
    generateBackupJson,
    downloadBackup
  });
})();
