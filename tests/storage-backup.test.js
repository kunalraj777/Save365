"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createStorageService() {
  const values = new Map();
  const localStorage = {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, value);
    }
  };
  const window = { localStorage };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "..", "js", "storage.js"), "utf8"),
    { window }
  );
  return { storage: window.Save365Storage, localStorage };
}

function record(id, amount) {
  return {
    id,
    amount,
    challengeYear: 2026,
    savingsDate: "2026-03-01",
    createdAt: "2026-03-01T10:00:00.000Z",
    note: ""
  };
}

function appData(transactions = []) {
  return {
    schemaVersion: 1,
    revision: 1,
    transactions,
    achievementMetadata: [],
    preferences: {
      selectedYear: 2026,
      theme: "system",
      gridView: "monthly",
      animationsEnabled: false,
      reminder: { enabled: true, time: "08:30", lastReminderDate: null },
      profile: { name: "Kunal Raj", onboardingComplete: true },
      onboarding: { version: 1, completed: true }
    },
    lastUpdatedAt: "2026-03-01T10:00:00.000Z"
  };
}

test("preferences for profile, reminder, system theme, and motion validate and normalize", () => {
  const { storage } = createStorageService();
  const result = storage.createBackup(appData([record("entry-1", 1)]));

  assert.equal(result.success, true);
  const validation = storage.validateBackup(result.backup);
  assert.equal(validation.success, true);
  assert.equal(validation.data.preferences.profile.name, "Kunal Raj");
  assert.equal(validation.data.preferences.reminder.time, "08:30");
  assert.equal(validation.data.preferences.theme, "system");
  assert.equal(validation.data.preferences.animationsEnabled, false);
  assert.deepEqual(
    { ...validation.data.preferences.onboarding },
    { version: 1, completed: true }
  );
});

test("upgrading onboarding preferences preserves the user's savings snapshot", () => {
  const { storage, localStorage } = createStorageService();
  const saved = storage.saveApplicationData({
    transactions: [record("existing-entry", 42)],
    achievementMetadata: [],
    preferences: {
      ...appData().preferences,
      onboarding: { version: 0, completed: false }
    },
    revision: 0
  });
  assert.equal(saved.success, true);

  const tourComplete = storage.saveUserPreferences(
    {
      ...saved.data.preferences,
      profile: { name: "Kunal Raj", onboardingComplete: true },
      onboarding: { version: 1, completed: true }
    },
    { transactions: saved.data.transactions, revision: saved.data.revision }
  );
  assert.equal(tourComplete.success, true);
  const loaded = storage.loadApplicationData();
  assert.deepEqual(
    Array.from(loaded.data.transactions, (transaction) => [transaction.id, transaction.amount]),
    [["existing-entry", 42]]
  );
  assert.deepEqual(
    { ...loaded.data.preferences.onboarding },
    { version: 1, completed: true }
  );
  assert.ok(localStorage.getItem(storage.STORAGE_KEY));
});

test("backup restore replaces the complete snapshot only after validation", () => {
  const { storage, localStorage } = createStorageService();
  const current = storage.saveApplicationData({
    transactions: [record("old-entry", 1)],
    achievementMetadata: [],
    preferences: appData().preferences,
    revision: 0
  });
  assert.equal(current.success, true);

  const backup = storage.createBackup(appData([record("new-entry", 2)]));
  const restored = storage.replaceApplicationData(backup.backup, current.data.revision);
  assert.equal(restored.success, true);
  assert.deepEqual(
    Array.from(storage.loadApplicationData().data.transactions, (transaction) => transaction.id),
    ["new-entry"]
  );

  const beforeInvalidRestore = localStorage.getItem(storage.STORAGE_KEY);
  const invalidBackup = JSON.parse(JSON.stringify(backup.backup));
  invalidBackup.appData.transactions[0].amount = 999;
  const rejected = storage.replaceApplicationData(invalidBackup, restored.data.revision);

  assert.equal(rejected.success, false);
  assert.equal(localStorage.getItem(storage.STORAGE_KEY), beforeInvalidRestore);
});

test("backup envelope rejects incompatible versions and revision conflicts", () => {
  const { storage } = createStorageService();
  const backup = storage.createBackup(appData());
  const incompatible = { ...backup.backup, backupVersion: 2 };
  assert.equal(storage.validateBackup(incompatible).success, false);

  const current = storage.saveApplicationData({
    transactions: [],
    achievementMetadata: [],
    preferences: appData().preferences,
    revision: 0
  });
  assert.equal(current.success, true);
  const conflict = storage.replaceApplicationData(backup.backup, 0);
  assert.equal(conflict.success, false);
  assert.equal(conflict.code, "conflict");
});
