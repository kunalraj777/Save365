import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Share } from "@capacitor/share";
import { StatusBar, Style } from "@capacitor/status-bar";

const app = window.Save365App;
const isAndroid = Capacitor.getPlatform() === "android";
const reminderNotificationId = 365001;
const testNotificationId = 365002;
const notificationChannelId = "save365-reminders";
let lastReminderSignature = "";
let reminderQueue = Promise.resolve();

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getReminderState() {
  const preferences = app.getPreferences();
  const reminder = preferences.reminder;
  const challengeYear = app.getSelectedYear();
  const today = new Date();
  const todayKey = getLocalDateKey(today);
  const stats = app.getDashboardStats(challengeYear);
  const transactions = app.getAllTransactions();
  const hasSavedToday = transactions.some((transaction) => transaction.savingsDate === todayKey);
  const challengeComplete = stats.completedCount >= app.getDaysInYear(challengeYear);

  return {
    reminder,
    challengeYear,
    today,
    todayKey,
    hasSavedToday,
    challengeComplete,
    signature: JSON.stringify([
      reminder.enabled,
      reminder.time,
      reminder.lastReminderDate,
      challengeYear,
      challengeComplete,
      hasSavedToday,
      todayKey
    ])
  };
}

async function requestNotificationPermission() {
  const current = await LocalNotifications.checkPermissions();
  if (current.display === "granted") {
    return "granted";
  }
  const requested = await LocalNotifications.requestPermissions();
  return requested.display;
}

async function cancelNotification(id) {
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.some((notification) => notification.id === id)) {
    await LocalNotifications.cancel({ notifications: [{ id }] });
  }
}

async function reconcileReminder(state) {
  await cancelNotification(reminderNotificationId);
  if (!state.reminder.enabled || state.challengeComplete) {
    return;
  }

  const permission = await requestNotificationPermission();
  if (permission !== "granted") {
    app.showToast(
      "Android notifications are disabled. Allow notifications in Android Settings to receive reminders.",
      { type: "info", duration: 5000 }
    );
    return;
  }

  await LocalNotifications.createChannel({
    id: notificationChannelId,
    name: "Daily savings reminders",
    description: "Your optional Save365 daily reminder.",
    importance: 3
  });

  const [hours, minutes] = state.reminder.time.split(":").map(Number);
  const firstReminder = new Date(state.today);
  firstReminder.setHours(hours, minutes, 0, 0);
  if (firstReminder <= state.today
    || state.hasSavedToday
    || state.reminder.lastReminderDate === state.todayKey) {
    firstReminder.setDate(firstReminder.getDate() + 1);
  }

  await LocalNotifications.schedule({
    notifications: [{
      id: reminderNotificationId,
      title: "Save365 — Daily Reminder",
      body: "Ready to make another small step towards your savings goal?",
      channelId: notificationChannelId,
      schedule: { at: firstReminder, repeats: true },
      isExactNotification: false
    }]
  });
}

function syncReminder({ force = false } = {}) {
  if (!isAndroid || !app) {
    return reminderQueue;
  }
  const state = getReminderState();
  if (!force && state.signature === lastReminderSignature) {
    return reminderQueue;
  }
  lastReminderSignature = state.signature;
  reminderQueue = reminderQueue
    .then(() => reconcileReminder(state))
    .catch((error) => {
      lastReminderSignature = "";
      console.error("Save365 could not synchronize its Android reminder.", error);
      app.showToast("The Android reminder could not be updated. Please try again.", {
        type: "error"
      });
    });
  return reminderQueue;
}

async function scheduleTestReminder() {
  const permission = await requestNotificationPermission();
  if (permission !== "granted") {
    return permission;
  }

  await cancelNotification(testNotificationId);
  await LocalNotifications.schedule({
    notifications: [{
      id: testNotificationId,
      title: "Save365 — Daily Reminder",
      body: "Ready to make another small step towards your savings goal?",
      schedule: { at: new Date(Date.now() + 5000) },
      isExactNotification: false
    }]
  });
  return "granted";
}

async function hapticImpact() {
  if (!isAndroid) return;
  await Haptics.impact({ style: ImpactStyle.Light });
}

async function hapticSuccess() {
  if (!isAndroid) return;
  await Haptics.notification({ type: NotificationType.Success });
}

async function shareTextFile({ filename, contents, title }) {
  const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]/g, "_");
  const file = await Filesystem.writeFile({
    path: safeFilename,
    data: contents,
    directory: Directory.Cache
  });
  await Share.share({
    title,
    text: `${title} from Save365`,
    dialogTitle: "Share Save365 export",
    files: file.uri ? [file.uri] : undefined
  });
}

async function syncStatusBar() {
  if (!isAndroid) {
    return;
  }
  try {
    await StatusBar.setStyle({
      style: document.documentElement.dataset.theme === "dark" ? Style.Light : Style.Dark
    });
  } catch (error) {
    console.warn("Save365 could not update the Android status bar style.", error);
  }
}

if (isAndroid && app) {
  app.subscribe(() => {
    void syncReminder();
    void syncStatusBar();
  });

  void LocalNotifications.addListener("localNotificationActionPerformed", () => {
    app.showView("home");
  }).catch((error) => {
    console.error("Save365 could not listen for Android notification taps.", error);
  });

  void App.addListener("appStateChange", ({ isActive }) => {
    if (isActive) {
      lastReminderSignature = "";
      void syncReminder({ force: true });
      void syncStatusBar();
    }
  }).catch((error) => {
    console.error("Save365 could not listen for Android app state changes.", error);
  });

  void App.addListener("backButton", ({ canGoBack }) => {
    const openDialog = Array.from(document.querySelectorAll("dialog[open]")).pop();
    if (openDialog) {
      app.closeAppDialog(openDialog);
      return;
    }

    if (document.querySelector("#notification-button")?.getAttribute("aria-expanded") === "true") {
      app.toggleReminderPanel();
      return;
    }

    if (canGoBack) {
      window.history.back();
      return;
    }

    const activeSection = document.querySelector("[data-section]:not([hidden])");
    if (activeSection?.dataset.section !== "home") {
      app.showView("home");
      return;
    }

    void App.exitApp().catch((error) => {
      console.error("Save365 could not exit after the Android Back button.", error);
    });
  }).catch((error) => {
    console.error("Save365 could not handle the Android Back button.", error);
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      lastReminderSignature = "";
      void syncReminder({ force: true });
    }
  });
}

window.Save365Native = Object.freeze({
  isAvailable: isAndroid,
  requestNotificationPermission,
  scheduleTestReminder,
  shareTextFile,
  hapticImpact,
  hapticSuccess
});
