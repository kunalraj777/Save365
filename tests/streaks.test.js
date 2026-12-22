"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "..", "js", "streaks.js"), "utf8"),
  context
);
const streaks = context.Save365Streaks;

function transaction(savingsDate, challengeYear = 2024, amount = 1) {
  return { savingsDate, challengeYear, amount };
}

test("daily streaks count distinct actual dates and remain safe across daylight-saving changes", () => {
  const result = streaks.calculateDailyStreaks([
    transaction("2024-03-09"),
    transaction("2024-03-10", 2024, 2),
    transaction("2024-03-10", 2024, 3),
    transaction("2024-03-11")
  ], new Date(2024, 2, 11, 12));

  assert.equal(result.activeDays, 3);
  assert.equal(result.currentStreak, 3);
  assert.equal(result.longestStreak, 3);
  assert.equal(result.isTodayActive, true);
  assert.equal(result.longestStreakStart, "2024-03-09");
  assert.equal(result.longestStreakEnd, "2024-03-11");
});

test("yesterday keeps a daily streak active, but an older gap ends the current run", () => {
  const yesterday = streaks.calculateDailyStreaks(
    [transaction("2025-04-14")],
    new Date(2025, 3, 15, 12)
  );
  const ended = streaks.calculateDailyStreaks([
    transaction("2025-04-10"),
    transaction("2025-04-11")
  ], new Date(2025, 3, 15, 12));

  assert.equal(yesterday.currentStreak, 1);
  assert.equal(ended.currentStreak, 0);
  assert.equal(ended.longestStreak, 2);
  assert.equal(ended.daysToMatchLongest, 2);
});

test("future-dated records do not extend daily or weekly current streaks", () => {
  const transactions = [
    transaction("2025-04-13"),
    transaction("2025-04-14"),
    transaction("2025-04-18")
  ];
  const today = new Date(2025, 3, 15, 12);

  assert.equal(streaks.calculateDailyStreaks(transactions, today).currentStreak, 2);
  assert.equal(streaks.calculateWeeklyStreaks(transactions, today).currentWeeklyStreak, 2);
});

test("weekly streaks use Monday-to-Sunday weeks and retain the prior streak until the week ends", () => {
  const transactions = [
    transaction("2024-05-06"),
    transaction("2024-05-14"),
    transaction("2024-05-20"),
    transaction("2024-05-26"),
    transaction("2024-05-27")
  ];
  const monday = streaks.calculateWeeklyStreaks(transactions, new Date(2024, 5, 3, 12));
  const followingMonday = streaks.calculateWeeklyStreaks(
    transactions,
    new Date(2024, 5, 10, 12)
  );

  assert.equal(monday.currentWeeklyStreak, 4);
  assert.equal(monday.currentWeekHasSavings, false);
  assert.equal(monday.longestWeeklyStreak, 4);
  assert.equal(followingMonday.currentWeeklyStreak, 0);
  assert.equal(followingMonday.longestWeeklyStreak, 4);
});

test("weekly streaks and activity windows cross calendar-year boundaries", () => {
  const transactions = [
    transaction("2024-12-23"),
    transaction("2024-12-30"),
    transaction("2025-01-05")
  ];
  const result = streaks.calculateWeeklyStreaks(
    transactions,
    new Date(2025, 0, 6, 12)
  );

  assert.equal(result.currentWeeklyStreak, 2);
  assert.deepEqual(
    Array.from(streaks.getCurrentWeekDates(new Date(2025, 0, 1, 12))),
    ["2024-12-30", "2024-12-31", "2025-01-01", "2025-01-02", "2025-01-03", "2025-01-04", "2025-01-05"]
  );
});
