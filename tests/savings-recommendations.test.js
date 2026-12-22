"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = { window: {} };
[
  "calendar-utils.js",
  "savings-recommendations.js"
].forEach((filename) => {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "js", filename),
    "utf8"
  );
  vm.runInNewContext(source, context);
});
const recommendations = context.window.Save365Recommendations;

test("best match maximizes budget use and then minimizes transaction count", () => {
  const result = recommendations.optimizeCombination([3, 4, 6, 7], 10);
  assert.equal(result.total, 10);
  assert.equal(result.transactionCount, 2);
  assert.equal(result.amounts.reduce((total, amount) => total + amount, 0), 10);
});

test("larger amounts and more completed amounts use deterministic tie-breaks", () => {
  const amounts = [7, 8, 9, 10];
  const best = recommendations.optimizeCombination(amounts, 17, "best-match");
  const larger = recommendations.optimizeCombination(amounts, 17, "larger-amounts");
  assert.deepEqual(Array.from(best.amounts), [8, 9]);
  assert.deepEqual(Array.from(larger.amounts), [7, 10]);

  const manyAmounts = recommendations.optimizeCombination(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    15,
    "complete-more-days"
  );
  assert.deepEqual(Array.from(manyAmounts.amounts), [1, 2, 3, 4, 5]);
});

test("recommendation sets are unique, within budget, and limited to three", () => {
  const result = recommendations.generateRecommendations(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    15
  );
  const keys = result.map((item) => item.amounts.join(","));
  assert.ok(result.length <= 3);
  assert.equal(new Set(keys).size, keys.length);
  result.forEach((item) => {
    assert.ok(item.total <= 15);
    assert.equal(item.total, item.amounts.reduce((total, amount) => total + amount, 0));
    assert.equal(new Set(item.amounts).size, item.amounts.length);
  });
});

test("reconstructs combinations across multiple dynamic-programming checkpoints", () => {
  const pending = Array.from({ length: 80 }, (_, index) => index + 1);
  const result = recommendations.optimizeCombination(pending, 2000);
  assert.equal(result.total, 2000);
  assert.equal(result.amounts.reduce((total, amount) => total + amount, 0), 2000);
  assert.equal(new Set(result.amounts).size, result.amounts.length);
});

test("matches exhaustive optima for all three recommendation strategies", () => {
  const cases = [
    { amounts: [1, 4, 6, 9, 10], budgets: [7, 13, 17, 24] },
    { amounts: [2, 5, 8, 11, 13, 16], budgets: [9, 19, 27, 38] }
  ];

  cases.forEach(({ amounts, budgets }) => {
    budgets.forEach((budget) => {
      recommendations.STRATEGIES.forEach((strategy) => {
        let expected = null;
        for (let selection = 1; selection < 2 ** amounts.length; selection += 1) {
          const chosen = amounts.filter((_, index) => selection & (1 << index));
          const total = chosen.reduce((sum, amount) => sum + amount, 0);
          if (total > budget) {
            continue;
          }
          const priority = chosen.reduce((sum, amount) => sum + amount ** 2, 0);
          const candidate = { total, count: chosen.length, priority };
          const isBetter = !expected
            || candidate.total > expected.total
            || (candidate.total === expected.total && strategy === "complete-more-days"
              && candidate.count > expected.count)
            || (candidate.total === expected.total && strategy === "larger-amounts"
              && (candidate.priority > expected.priority
                || (candidate.priority === expected.priority && candidate.count < expected.count)))
            || (candidate.total === expected.total && strategy === "best-match"
              && candidate.count < expected.count);
          if (isBetter) {
            expected = candidate;
          }
        }

        const actual = recommendations.optimizeCombination(amounts, budget, strategy);
        assert.ok(actual);
        assert.equal(actual.total, expected.total);
        assert.equal(actual.transactionCount, expected.count);
        if (strategy === "larger-amounts") {
          assert.equal(actual.amounts.reduce((sum, amount) => sum + amount ** 2, 0), expected.priority);
        }
      });
    });
  });
});

test("rejects invalid budgets and reports no fit when every amount is too large", () => {
  assert.equal(recommendations.optimizeCombination([3, 4], 0), null);
  assert.equal(recommendations.optimizeCombination([3, 4], 2), null);
  assert.equal(recommendations.generateRecommendations([1, 2], 0).length, 0);
});

test("Surprise Me only suggests unique pending amounts within budget", () => {
  const pending = [1, 5, 10, 5, 30];
  assert.equal(recommendations.suggestSurpriseAmount(pending, 10, () => 0), 1);
  assert.equal(recommendations.suggestSurpriseAmount(pending, 10, () => 0.99), 10);
  assert.equal(recommendations.suggestSurpriseAmount([1, 1, 5], 5, () => 0.75), 5);
  assert.equal(recommendations.suggestSurpriseAmount([11, 12], 10), null);
  assert.equal(recommendations.suggestSurpriseAmount(pending, 0), null);
});

test("challenge insights use the selected year's calendar mapping", () => {
  const insights = recommendations.getChallengeInsights(
    2028,
    [
      { amount: 366, savingsDate: "2026-12-20" },
      { amount: 32, savingsDate: "2026-12-20" }
    ],
    new Date(2026, 1, 28, 12)
  );
  assert.match(insights[0].text, /2 of 366/);
  assert.match(insights[1].text, /Amounts 32–60/);
  assert.match(insights[1].text, /₹1,334/);
  assert.match(insights[1].text, /Completed tiles in this range represent ₹32/);
  assert.match(insights[2].text, /₹1,770/);
  assert.match(insights[2].text, /reference only/);
});
