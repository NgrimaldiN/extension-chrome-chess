import test from "node:test";
import assert from "node:assert/strict";

import {
  addDaysToDateKey,
  formatCountdownUntilDateKey,
  formatUnlockMomentForEnglishCopy,
  formatDateKeyForEnglishCopy,
  formatDateKeyForFrenchCopy,
  toDayKey,
  toLocalDateKey,
} from "../src/shared/date.js";

test("toLocalDateKey returns a zero-padded local date key", () => {
  const date = new Date(2026, 2, 19, 8, 5, 0);

  assert.equal(toLocalDateKey(date), "2026-03-19");
});

test("addDaysToDateKey advances across month boundaries", () => {
  assert.equal(addDaysToDateKey("2026-03-31", 1), "2026-04-01");
});

test("formatDateKeyForFrenchCopy produces a friendly label", () => {
  assert.equal(
    formatDateKeyForFrenchCopy("2026-03-20"),
    "20 mars 2026",
  );
});

test("formatDateKeyForEnglishCopy produces an English label", () => {
  assert.equal(
    formatDateKeyForEnglishCopy("2026-03-20"),
    "March 20, 2026",
  );
});

test("formatCountdownUntilDateKey counts down to 07:00 on the unlock day", () => {
  assert.equal(
    formatCountdownUntilDateKey("2026-03-20", new Date(2026, 2, 19, 22, 5, 9)),
    "08:54:51",
  );
});

test("formatCountdownUntilDateKey floors at zero once the unlock day starts", () => {
  assert.equal(
    formatCountdownUntilDateKey("2026-03-20", new Date(2026, 2, 20, 7, 0, 0)),
    "00:00:00",
  );
});

test("toDayKey keeps the night before 07:00 on the previous day", () => {
  assert.equal(toDayKey(new Date(2026, 9, 17, 6, 59, 59)), "2026-10-16");
  assert.equal(toDayKey(new Date(2026, 9, 17, 7, 0, 0)), "2026-10-17");
  assert.equal(toDayKey(new Date(2026, 0, 1, 2, 0, 0)), "2025-12-31");
});

test("formatUnlockMomentForEnglishCopy names the day and the 07:00 unlock", () => {
  assert.equal(formatUnlockMomentForEnglishCopy("2026-10-17"), "October 17 at 07:00");
});
