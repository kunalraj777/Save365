"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "..", "js", "levels.js"), "utf8"),
  context
);
const levels = context.Save365Levels;

test("level boundaries use exact annual goal thresholds", () => {
  const normalGoal = 66795;
  const firstThreshold = Math.ceil(normalGoal * 5 / 100);
  const atThreshold = levels.getLevelProgress(firstThreshold, normalGoal);
  const beforeThreshold = levels.getLevelProgress(firstThreshold - 1, normalGoal);

  assert.equal(beforeThreshold.level.name, "Beginner");
  assert.equal(atThreshold.level.name, "Starter");
  assert.equal(atThreshold.amountToNextLevel, Math.ceil(normalGoal * 10 / 100) - firstThreshold);
});

test("leap-year progress reaches the champion level at the complete annual target", () => {
  const result = levels.getLevelProgress(67161, 67161);

  assert.equal(result.level.name, "Save365 Champion");
  assert.equal(result.levelIndex, 8);
  assert.equal(result.nextLevel, null);
  assert.equal(result.progressPercent, 100);
  assert.equal(result.amountToNextLevel, 0);
});

test("invalid saved totals and goals are rejected", () => {
  assert.throws(() => levels.getLevelProgress(-1, 66795), (error) => error.name === "RangeError");
  assert.throws(() => levels.getLevelProgress(1, 0), (error) => error.name === "RangeError");
});
