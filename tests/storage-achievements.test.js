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

function validLegacyRecord() {
  return {
    schemaVersion: 1,
    revision: 0,
    transactions: [{
      id: "legacy-1",
      amount: 1,
      challengeYear: 2026,
      savingsDate: "2026-01-01",
      createdAt: "2026-01-01T12:00:00.000Z",
      note: ""
    }],
    preferences: { selectedYear: 2026, theme: "light", gridView: "amount" },
    lastUpdatedAt: "2026-01-01T12:00:00.000Z"
  };
}

test("existing schema-version-one data without achievement metadata remains writable", () => {
  const { storage, localStorage } = createStorageService();
  localStorage.setItem(storage.STORAGE_KEY, JSON.stringify(validLegacyRecord()));
  const result = storage.loadApplicationData();

  assert.equal(result.success, true);
  assert.equal(result.writable, true);
  assert.deepEqual(Array.from(result.data.achievementMetadata), []);
  assert.equal(result.data.transactions[0].source, undefined);
});

test("optional transaction provenance and achievement metadata round-trip safely", () => {
  const { storage } = createStorageService();
  const saved = storage.saveApplicationData({
    transactions: [{
      id: "batch-1",
      amount: 1,
      challengeYear: 2026,
      savingsDate: "2026-01-01",
      createdAt: "2026-01-01T12:00:00.000Z",
      note: "",
      source: "smart-batch"
    }],
    achievementMetadata: [{
      challengeYear: 2026,
      achievementId: "first-save",
      firstObservedAt: "2026-01-01T12:00:00.000Z",
      celebrationAcknowledged: false
    }],
    preferences: { selectedYear: 2026, theme: "light", gridView: "amount" },
    revision: 0
  });
  const loaded = storage.loadApplicationData();

  assert.equal(saved.success, true);
  assert.equal(loaded.success, true);
  assert.equal(loaded.data.transactions[0].source, "smart-batch");
  assert.equal(loaded.data.achievementMetadata[0].achievementId, "first-save");
  assert.equal(loaded.data.achievementMetadata[0].celebrationAcknowledged, false);
});

test("invalid achievement metadata is rejected without replacing the stored snapshot", () => {
  const { storage, localStorage } = createStorageService();
  const initial = storage.saveApplicationData({
    transactions: [],
    achievementMetadata: [],
    preferences: { selectedYear: 2026, theme: "light", gridView: "amount" },
    revision: 0
  });
  const before = localStorage.getItem(storage.STORAGE_KEY);
  const invalid = storage.saveApplicationData({
    transactions: [],
    achievementMetadata: [{
      challengeYear: 2026,
      achievementId: "bad id",
      firstObservedAt: null,
      celebrationAcknowledged: true
    }],
    preferences: { selectedYear: 2026, theme: "light", gridView: "amount" },
    revision: initial.data.revision
  });

  assert.equal(invalid.success, false);
  assert.equal(invalid.code, "invalid");
  assert.equal(localStorage.getItem(storage.STORAGE_KEY), before);
});
