"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadReminderModule(native = null) {
  const app = {
    getPreferences: () => ({ reminder: { enabled: false, time: "09:00", lastReminderDate: null } }),
    getSelectedYear: () => 2026,
    getAllTransactions: () => [],
    getDashboardStats: () => ({ completedCount: 0 }),
    getDaysInYear: () => 365,
    updatePreferences: () => ({ success: true }),
    showToast: () => {}
  };
  const window = {
    Save365App: app,
    Save365Native: native,
    setInterval: () => 1,
    clearInterval: () => {}
  };
  const document = { addEventListener: () => {}, hidden: false };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "..", "js", "reminders.js"), "utf8"),
    { window, document, console }
  );
  return window.Save365Reminders;
}

test("daily reminders only become due after their local time and once each day", () => {
  const reminders = loadReminderModule();
  const now = new Date(2026, 5, 15, 9, 15, 0);
  const input = {
    preferences: { reminder: { enabled: true, time: "09:00", lastReminderDate: null } },
    transactions: [],
    stats: { completedCount: 10 },
    daysInYear: 365,
    now
  };

  assert.equal(reminders.shouldSendReminder(input), true);
  assert.equal(reminders.shouldSendReminder({
    ...input,
    preferences: { reminder: { ...input.preferences.reminder, lastReminderDate: "2026-06-15" } }
  }), false);
  assert.equal(reminders.shouldSendReminder({
    ...input,
    transactions: [{ savingsDate: "2026-06-15" }]
  }), false);
  assert.equal(reminders.shouldSendReminder({
    ...input,
    stats: { completedCount: 365 }
  }), false);
  assert.equal(reminders.shouldSendReminder({
    ...input,
    now: new Date(2026, 5, 15, 8, 59, 0)
  }), false);
});

test("the scheduler persists a reminder date before showing one in-app message", () => {
  const reminders = loadReminderModule();
  const preferences = {
    reminder: { enabled: true, time: "09:00", lastReminderDate: null }
  };
  let updateCount = 0;
  let toastCount = 0;
  const app = {
    getPreferences: () => preferences,
    getSelectedYear: () => 2026,
    getAllTransactions: () => [],
    getDashboardStats: () => ({ completedCount: 0 }),
    getDaysInYear: () => 365,
    updatePreferences({ reminder }) {
      updateCount += 1;
      preferences.reminder = reminder;
      return { success: true };
    },
    showToast() {
      toastCount += 1;
    }
  };
  const scheduler = reminders.createScheduler({
    app,
    now: () => new Date(2026, 5, 15, 9, 15, 0)
  });

  scheduler.check();
  scheduler.check();
  scheduler.stop();

  assert.equal(updateCount, 1);
  assert.equal(toastCount, 1);
  assert.equal(preferences.reminder.lastReminderDate, "2026-06-15");
});

test("the browser scheduler does not duplicate reminders on Android", () => {
  const reminders = loadReminderModule({ isAvailable: true });
  let updateCount = 0;
  const app = {
    getPreferences: () => ({ reminder: { enabled: true, time: "09:00", lastReminderDate: null } }),
    updatePreferences() {
      updateCount += 1;
      return { success: true };
    }
  };
  const scheduler = reminders.createScheduler({ app });

  scheduler.check();
  scheduler.stop();

  assert.equal(updateCount, 0);
});

test("Test reminder delegates notification delivery to the Android bridge", async () => {
  let scheduleCount = 0;
  const reminders = loadReminderModule({
    isAvailable: true,
    async scheduleTestReminder() {
      scheduleCount += 1;
      return "granted";
    }
  });

  const result = await reminders.testReminder({ showToast: () => {} });

  assert.equal(result, "notification");
  assert.equal(scheduleCount, 1);
});
