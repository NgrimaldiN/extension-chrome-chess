import assert from "node:assert/strict";
import test from "node:test";

import { changeLimit, lowestFirstLimit, resolveLimit } from "../src/limit.js";

const today = "2026-10-16";
const tomorrow = "2026-10-17";
const pending = {
  dailyDefeatLimit: 3,
  pendingDailyDefeatLimit: { value: 5, effectiveDateKey: tomorrow },
};
const change = (options) => changeLimit({ defeats: 0, today, tomorrow, ...options });

test("without a choice, one defeat is the limit", () => {
  assert.deepEqual(resolveLimit(undefined, today), { chosen: false, limit: 1, nextLimit: null });
});

test("a scheduled change waits for its day", () => {
  assert.deepEqual(resolveLimit(pending, today), { chosen: true, limit: 3, nextLimit: 5 });
  assert.deepEqual(resolveLimit(pending, tomorrow), { chosen: true, limit: 5, nextLimit: null });
  assert.equal(resolveLimit(pending, "2026-10-20").limit, 5);
});

test("the first choice applies at once", () => {
  assert.deepEqual(change({ value: 3, defeats: 2 }), {
    dailyDefeatLimit: 3,
    pendingDailyDefeatLimit: null,
  });
});

test("the first choice must leave a game to play", () => {
  assert.equal(change({ value: 2, defeats: 2 }), null);
  assert.equal(lowestFirstLimit(2), 3);
  assert.equal(lowestFirstLimit(12), 10);
});

test("later choices apply the next day", () => {
  assert.deepEqual(change({ settings: { dailyDefeatLimit: 3 }, value: 5 }), pending);
});

test("picking today's limit again cancels the change", () => {
  assert.equal(change({ settings: pending, value: 3 }).pendingDailyDefeatLimit, null);
});

test("a change made after a scheduled one took effect starts from the new limit", () => {
  const settings = change({ settings: pending, value: 2, today: tomorrow, tomorrow: "2026-10-18" });
  assert.equal(settings.dailyDefeatLimit, 5);
  assert.deepEqual(settings.pendingDailyDefeatLimit, { value: 2, effectiveDateKey: "2026-10-18" });
});

test("anything but a whole number from 1 to 10 is refused", () => {
  for (const value of [0, 11, 2.5, NaN, "3"]) {
    assert.equal(change({ value }), null);
  }
});
