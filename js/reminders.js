"use strict";

(function () {
  const reminderTitle = "Save365 — Daily Reminder";
  const reminderMessage = "Ready to make another small step towards your savings goal?";
  const reminderApp = window.Save365App;

  function getLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function shouldSendReminder({ preferences, transactions, stats, daysInYear, now }) {
    const reminder = preferences.reminder;
    const today = getLocalDateKey(now);
    const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    return reminder.enabled
      && reminder.lastReminderDate !== today
      && currentTime >= reminder.time
      && !transactions.some((transaction) => transaction.savingsDate === today)
      && stats.completedCount < daysInYear;
  }

  function canUseBrowserNotifications() {
    return "Notification" in window;
  }

  function showBrowserNotification() {
    if (canUseBrowserNotifications() && window.Notification.permission === "granted") {
      try {
        new window.Notification(reminderTitle, { body: reminderMessage, tag: "save365-daily-reminder" });
      } catch (error) {
        console.warn("Save365 could not display a browser notification.", error);
      }
    }
  }

  function createScheduler({ app = reminderApp, now = () => new Date() } = {}) {
    let checking = false;

    function check() {
      if (checking || window.Save365Native?.isAvailable) {
        return;
      }
      const preferences = app.getPreferences();
      const challengeYear = app.getSelectedYear();
      const transactions = app.getAllTransactions();
      const shouldSend = shouldSendReminder({
        preferences,
        transactions,
        stats: app.getDashboardStats(challengeYear),
        daysInYear: app.getDaysInYear(challengeYear),
        now: now()
      });
      if (!shouldSend) {
        return;
      }

      checking = true;
      const reminder = {
        ...preferences.reminder,
        lastReminderDate: getLocalDateKey(now())
      };
      const result = app.updatePreferences({ reminder });
      checking = false;
      if (!result.success) {
        return;
      }
      app.showToast(reminderMessage, { type: "info", duration: 7000 });
      showBrowserNotification();
    }

    const timer = window.setInterval(check, 30000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        check();
      }
    });
    check();
    return Object.freeze({ check, stop: () => window.clearInterval(timer) });
  }

  async function requestNotificationPermission() {
    if (window.Save365Native?.isAvailable) {
      try {
        return await window.Save365Native.requestNotificationPermission();
      } catch (error) {
        console.warn("Save365 could not request Android notification permission.", error);
        return "error";
      }
    }
    if (!canUseBrowserNotifications()) {
      return "unsupported";
    }
    if (window.Notification.permission === "default"
      && typeof window.Notification.requestPermission === "function") {
      return window.Notification.requestPermission();
    }
    return window.Notification.permission;
  }

  async function testReminder(app = reminderApp) {
    app.showToast(reminderMessage, { type: "info", duration: 7000 });
    if (window.Save365Native?.isAvailable) {
      try {
        const permission = await window.Save365Native.scheduleTestReminder();
        return permission === "granted" ? "notification" : permission;
      } catch (error) {
        console.error("Save365 could not schedule an Android test reminder.", error);
        return "error";
      }
    }

    let permission;
    try {
      permission = await requestNotificationPermission();
    } catch (error) {
      console.warn("Save365 could not request browser notification permission.", error);
      return "error";
    }
    if (permission === "granted") {
      showBrowserNotification();
      return "notification";
    }
    return permission;
  }

  window.Save365Reminders = Object.freeze({
    createScheduler,
    getLocalDateKey,
    shouldSendReminder,
    requestNotificationPermission,
    testReminder
  });

  createScheduler();
})();
