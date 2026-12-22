"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
[
  "calendar-utils.js",
  "streaks.js",
  "levels.js",
  "achievement-definitions.js",
  "achievements.js"
].forEach((filename) => {
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "..", "js", filename), "utf8"),
    context
  );
});
const achievements = context.Save365AchievementEngine;

function transaction(amount, savingsDate, challengeYear = 2026, source) {
  const result = {
    id: `${challengeYear}-${amount}`,
    amount,
    challengeYear,
    savingsDate,
    createdAt: `${savingsDate}T12:00:00.000Z`,
    note: ""
  };
  if (source) {
    result.source = source;
  }
  return result;
}

test("achievement progress is isolated by challenge year and uses actual savings dates for streaks", () => {
  const records = [
    transaction(1, "2026-06-01", 2026),
    transaction(2, "2026-06-02", 2026),
    transaction(3, "2026-06-03", 2026),
    transaction(4, "2026-06-01", 2027)
  ];
  const { snapshot, achievements: evaluated } = achievements.evaluateAchievements(
    records,
    2026,
    new Date(2026, 5, 3, 12)
  );
  const threeDay = evaluated.find((item) => item.id === "daily-streak-3");

  assert.equal(snapshot.totalSaved, 6);
  assert.equal(snapshot.dailyStreaks.currentStreak, 3);
  assert.equal(threeDay.eligible, true);
  assert.equal(snapshot.completedCount, 3);
});

test("annual contribution thresholds compare exact rupee totals without rounded percentages", () => {
  const goal = 66795;
  const amountCount = 50;
  const values = Array.from({ length: amountCount }, (_, index) => index + 1);
  const total = values.reduce((sum, amount) => sum + amount, 0);
  const transactions = values.map((amount) => transaction(amount, "2026-04-01"));
  const { achievements: evaluated } = achievements.evaluateAchievements(
    transactions,
    2026,
    new Date(2026, 3, 1, 12)
  );

  assert.equal(total, 1275);
  assert.equal(goal * 5 > total * 100, true);
  assert.equal(evaluated.find((item) => item.id === "annual-5").eligible, false);
  assert.match(evaluated.find((item) => item.id === "annual-5").requirements, /₹66,795/);
});

test("month and quarter milestones use selected-year challenge amount mapping", () => {
  const januaryAmounts = Array.from({ length: 31 }, (_, index) => index + 1);
  const januaryRecords = januaryAmounts.map((amount) => (
    transaction(amount, `2026-03-${String((amount - 1) % 28 + 1).padStart(2, "0")}`, 2028)
  ));
  const january = achievements.evaluateAchievements(
    januaryRecords,
    2028,
    new Date(2026, 2, 31, 12)
  );
  const allQuarterAmounts = Array.from({ length: 91 }, (_, index) => index + 1);
  const quarterRecords = allQuarterAmounts.map((amount) => (
    transaction(amount, "2026-03-31", 2028)
  ));
  const quarter = achievements.evaluateAchievements(
    quarterRecords,
    2028,
    new Date(2026, 2, 31, 12)
  );

  assert.equal(january.achievements.find((item) => item.id === "month-master").eligible, true);
  assert.equal(january.achievements.find((item) => item.id === "quarter-conqueror").eligible, false);
  assert.equal(quarter.achievements.find((item) => item.id === "quarter-conqueror").eligible, true);
  assert.equal(quarter.snapshot.completedMonths, 3);
});

test("Smart Saver depends only on a tagged Smart Savings batch", () => {
  const manual = achievements.evaluateAchievements(
    [transaction(1, "2026-06-01")],
    2026,
    new Date(2026, 5, 1, 12)
  );
  const batch = achievements.evaluateAchievements(
    [transaction(1, "2026-06-01", 2026, "smart-batch")],
    2026,
    new Date(2026, 5, 1, 12)
  );

  assert.equal(manual.achievements.find((item) => item.id === "smart-saver").eligible, false);
  assert.equal(batch.achievements.find((item) => item.id === "smart-saver").eligible, true);
});

test("Comeback Saver requires at least seven complete calendar days between savings dates", () => {
  const sevenDaysApart = achievements.evaluateAchievements([
    transaction(1, "2026-06-01"),
    transaction(2, "2026-06-08")
  ], 2026, new Date(2026, 5, 8, 12));
  const eightDaysApart = achievements.evaluateAchievements([
    transaction(1, "2026-06-01"),
    transaction(2, "2026-06-09")
  ], 2026, new Date(2026, 5, 9, 12));

  assert.equal(sevenDaysApart.achievements.find((item) => item.id === "comeback").eligible, false);
  assert.equal(eightDaysApart.achievements.find((item) => item.id === "comeback").eligible, true);
});

test("historical unlocks are seeded without invented dates and stay recorded when eligibility is revoked", () => {
  const earlier = Array.from({ length: 44 }, (_, index) => (
    transaction(index + 1, "2026-04-01")
  ));
  const complete = [...earlier, transaction(45, "2026-04-10")];
  const seeded = achievements.seedExistingAchievementMetadata(earlier, []);
  const updated = achievements.reconcileTransactions(
    earlier,
    complete,
    seeded.metadata,
    new Date("2026-04-10T12:00:00.000Z")
  );
  const milestoneRecord = updated.metadata.find((record) => (
    record.achievementId === "saved-1000" && record.challengeYear === 2026
  ));

  assert.equal(milestoneRecord.firstObservedAt, "2026-04-10T12:00:00.000Z");
  assert.equal(milestoneRecord.celebrationAcknowledged, false);
  assert.ok(updated.newlyUnlocked.some((item) => item.id === "saved-1000"));

  const removed = achievements.reconcileTransactions(
    complete,
    earlier,
    updated.metadata,
    new Date("2026-04-11T12:00:00.000Z")
  );
  const view = achievements.getAchievementViews(earlier, 2026, removed.metadata);
  const locked = view.achievements.find((item) => item.id === "saved-1000");

  assert.equal(locked.eligible, false);
  assert.equal(locked.previouslyEarned, true);
  assert.equal(locked.firstObservedAt, "2026-04-10T12:00:00.000Z");
  assert.equal(achievements.getPendingCelebrations(earlier, removed.metadata).length, 0);
});

test("a completed leap-year challenge uses all 366 unique amounts", () => {
  const records = Array.from({ length: 366 }, (_, index) => (
    transaction(index + 1, "2028-12-31", 2028)
  ));
  const result = achievements.evaluateAchievements(
    records,
    2028,
    new Date(2028, 11, 31, 12)
  );

  assert.equal(result.snapshot.totalSaved, 67161);
  assert.equal(result.achievements.find((item) => item.id === "year-champion").eligible, true);
  assert.equal(result.achievements.find((item) => item.id === "big-saver").eligible, true);
});
