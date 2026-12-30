import assert from "node:assert/strict";
import test from "node:test";

import { countdown, dayAfter, dayOf, startOf } from "../src/day.js";

process.env.TZ = "Europe/Paris";

test("a day runs from 07:00 to 07:00", () => {
  assert.equal(dayOf(new Date(2026, 2, 20, 6, 59, 59)), "2026-03-19");
  assert.equal(dayOf(new Date(2026, 2, 20, 7, 0, 0)), "2026-03-20");
  assert.equal(dayOf(new Date(2026, 0, 1, 1, 30)), "2025-12-31");
});

test("a day starts at 07:00 even when the clocks change", () => {
  // 29 March and 25 October 2026 in Europe, 8 March and 1 November in the US.
  for (const [month, date] of [[2, 29], [9, 25], [2, 8], [10, 1]]) {
    const day = dayOf(new Date(2026, month, date, 12));
    assert.equal(startOf(day).getHours(), 7);
    assert.equal(dayOf(startOf(day)), day);
    assert.equal(dayOf(new Date(2026, month, date, 6, 59)) < day, true);
  }
});

test("dayAfter crosses months and years", () => {
  assert.equal(dayAfter("2026-02-28"), "2026-03-01");
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
});

test("a lock taken at any hour ends at the next 07:00", () => {
  const unlock = (date) => startOf(dayAfter(dayOf(date)));
  assert.deepEqual(unlock(new Date(2026, 2, 19, 14)), new Date(2026, 2, 20, 7));
  assert.deepEqual(unlock(new Date(2026, 2, 20, 1, 30)), new Date(2026, 2, 20, 7));
});

test("countdown shows hours, minutes and seconds, and stops at zero", () => {
  assert.equal(countdown(9 * 3600_000 + 30 * 60_000 + 7_000, 0), "09:30:07");
  assert.equal(countdown(1, 0), "00:00:01");
  assert.equal(countdown(0, 5_000), "00:00:00");
});
