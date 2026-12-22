"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "js", "calendar-utils.js"),
  "utf8"
);
const context = { window: {} };
vm.runInNewContext(source, context);
const calendar = context.window.Save365CalendarUtils;

function getLocalParts(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()];
}

test("uses Gregorian leap-year rules and validates years", () => {
  assert.equal(calendar.isLeapYear(2028), true);
  assert.equal(calendar.isLeapYear(2027), false);
  assert.equal(calendar.isLeapYear(2000), true);
  assert.equal(calendar.isLeapYear(2100), false);
  assert.equal(calendar.getDaysInYear(2028), 366);
  assert.equal(calendar.getDaysInYear(2027), 365);
  assert.throws(() => calendar.getDaysInYear(0), /Year must be an integer/);
});

test("maps challenge numbers to local calendar dates in normal and leap years", () => {
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 1)), [2027, 1, 1]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 31)), [2027, 1, 31]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 32)), [2027, 2, 1]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 59)), [2027, 2, 28]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 60)), [2027, 3, 1]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 253)), [2027, 9, 10]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2027, 365)), [2027, 12, 31]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2028, 59)), [2028, 2, 28]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2028, 60)), [2028, 2, 29]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2028, 61)), [2028, 3, 1]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2028, 253)), [2028, 9, 9]);
  assert.deepEqual(getLocalParts(calendar.getDateFromDayNumber(2028, 366)), [2028, 12, 31]);
  assert.throws(() => calendar.getDateFromDayNumber(2027, 366), /Day number must be/);
  assert.throws(() => calendar.getDaysInMonth(2027, 13), /Month must be/);
  assert.equal(calendar.getDayNumberFromDate(calendar.getDateFromDayNumber(2028, 366)), 366);
  assert.equal(calendar.formatChallengeDate(2027, 253), "10 Sep");
  assert.equal(calendar.formatChallengeDate(2028, 253), "9 Sep");
});

test("calculates month lengths, amount ranges, and yearly target totals", () => {
  assert.equal(calendar.getDaysInMonth(2027, 2), 28);
  assert.equal(calendar.getDaysInMonth(2028, 2), 29);
  assert.deepEqual(
    Array.from(calendar.getMonthlyChallengeAmounts(2027, 9)),
    Array.from({ length: 30 }, (_, index) => index + 244)
  );
  assert.equal(calendar.calculateMonthlyChallengeTarget(2027, 9), 7755);

  [2027, 2028].forEach((year) => {
    const monthlyTotal = Array.from({ length: 12 }, (_, index) => (
      calendar.calculateMonthlyChallengeTarget(year, index + 1)
    )).reduce((total, target) => total + target, 0);
    const days = calendar.getDaysInYear(year);
    assert.equal(monthlyTotal, days * (days + 1) / 2);
  });
});

test("separates monthly monetary progress from completed-tile progress", () => {
  const progress = calendar.calculateMonthlyChallengeProgress(
    2027,
    9,
    new Set([1, 251, 253, 300])
  );
  assert.equal(progress.completedValue, 504);
  assert.equal(progress.remainingValue, 7251);
  assert.equal(progress.completedTileCount, 2);
  assert.equal(progress.totalTileCount, 30);
  assert.equal(Number(progress.financialCompletionPercent.toFixed(2)), 6.5);
  assert.equal(Number(progress.tileCompletionPercent.toFixed(2)), 6.67);
});
