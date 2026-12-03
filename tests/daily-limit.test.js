import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_DAILY_DEFEAT_LIMIT,
  getCurrentDailyProgress,
  mergeDetectedLosses,
  normalizeDailyDefeatLimit,
  resolveDailyLimitSettings,
  scheduleDailyDefeatLimit,
} from "../src/shared/daily-limit.js";

test("normalizeDailyDefeatLimit falls back to the default for invalid values", () => {
  assert.equal(normalizeDailyDefeatLimit(undefined), DEFAULT_DAILY_DEFEAT_LIMIT);
  assert.equal(normalizeDailyDefeatLimit("wat"), DEFAULT_DAILY_DEFEAT_LIMIT);
  assert.equal(normalizeDailyDefeatLimit(0), DEFAULT_DAILY_DEFEAT_LIMIT);
});

test("getCurrentDailyProgress resets stale progress on a new day", () => {
  assert.deepEqual(
    getCurrentDailyProgress(
      {
        dateKey: "2026-03-19",
        lossGameIds: ["1", "2"],
      },
      new Date(2026, 2, 20, 9, 30, 0),
    ),
    {
      dateKey: "2026-03-20",
      lossGameIds: [],
      defeatCount: 0,
    },
  );
});

test("getCurrentDailyProgress ignores progress stored by the old counter format", () => {
  assert.equal(
    getCurrentDailyProgress(
      { dateKey: "2026-03-19", defeatCount: 3 },
      new Date(2026, 2, 19, 9, 30, 0),
    ).defeatCount,
    0,
  );
});

test("mergeDetectedLosses counts new games without locking before the limit", () => {
  assert.deepEqual(
    mergeDetectedLosses({
      progress: {
        dateKey: "2026-03-19",
        lossGameIds: [],
      },
      lossGameIds: ["111"],
      dailyDefeatLimit: 2,
      now: new Date(2026, 2, 19, 18, 0, 0),
    }),
    {
      progress: {
        dateKey: "2026-03-19",
        lossGameIds: ["111"],
      },
      defeatCount: 1,
      newDefeatCount: 1,
      dailyDefeatLimit: 2,
      reachedLimit: false,
      remainingDefeats: 1,
    },
  );
});

test("mergeDetectedLosses never counts the same game twice", () => {
  const outcome = mergeDetectedLosses({
    progress: {
      dateKey: "2026-03-19",
      lossGameIds: ["111"],
    },
    lossGameIds: ["111", "111"],
    dailyDefeatLimit: 2,
    now: new Date(2026, 2, 19, 18, 5, 0),
  });

  assert.equal(outcome.defeatCount, 1);
  assert.equal(outcome.newDefeatCount, 0);
  assert.equal(outcome.reachedLimit, false);
});

test("mergeDetectedLosses reaches the limit on the configured defeat count", () => {
  const outcome = mergeDetectedLosses({
    progress: {
      dateKey: "2026-03-19",
      lossGameIds: ["111"],
    },
    lossGameIds: ["222"],
    dailyDefeatLimit: 2,
    now: new Date(2026, 2, 19, 21, 0, 0),
  });

  assert.deepEqual(outcome.progress.lossGameIds, ["111", "222"]);
  assert.equal(outcome.reachedLimit, true);
  assert.equal(outcome.remainingDefeats, 0);
});

test("scheduleDailyDefeatLimit applies the very first choice immediately", () => {
  assert.deepEqual(
    scheduleDailyDefeatLimit({
      settings: null,
      requestedLimit: 3,
      todayDefeatCount: 2,
      now: new Date(2026, 9, 16, 19, 0, 0),
    }),
    {
      ok: true,
      appliesNow: true,
      settings: { dailyDefeatLimit: 3, pendingDailyDefeatLimit: null },
    },
  );
});

test("scheduleDailyDefeatLimit refuses a first choice already used up today", () => {
  assert.deepEqual(
    scheduleDailyDefeatLimit({
      settings: null,
      requestedLimit: 2,
      todayDefeatCount: 2,
      now: new Date(2026, 9, 16, 19, 0, 0),
    }),
    { ok: false, error: "limit-too-low" },
  );
});

test("scheduleDailyDefeatLimit defers later changes to the next local day", () => {
  const outcome = scheduleDailyDefeatLimit({
    settings: { dailyDefeatLimit: 3 },
    requestedLimit: 5,
    now: new Date(2026, 9, 16, 23, 30, 0),
  });

  assert.deepEqual(outcome, {
    ok: true,
    appliesNow: false,
    settings: {
      dailyDefeatLimit: 3,
      pendingDailyDefeatLimit: { value: 5, effectiveDateKey: "2026-10-17" },
    },
  });
});

test("scheduleDailyDefeatLimit cancels a pending change when the current limit is picked again", () => {
  const outcome = scheduleDailyDefeatLimit({
    settings: {
      dailyDefeatLimit: 3,
      pendingDailyDefeatLimit: { value: 5, effectiveDateKey: "2026-10-17" },
    },
    requestedLimit: 3,
    now: new Date(2026, 9, 16, 20, 0, 0),
  });

  assert.equal(outcome.settings.pendingDailyDefeatLimit, null);
  assert.equal(outcome.settings.dailyDefeatLimit, 3);
});

test("resolveDailyLimitSettings keeps today's limit until the scheduled day", () => {
  const settings = {
    dailyDefeatLimit: 3,
    pendingDailyDefeatLimit: { value: 5, effectiveDateKey: "2026-10-17" },
  };

  const tonight = resolveDailyLimitSettings(settings, new Date(2026, 9, 16, 23, 59, 0));
  assert.equal(tonight.dailyDefeatLimit, 3);
  assert.equal(tonight.promoted, false);

  const lateNight = resolveDailyLimitSettings(settings, new Date(2026, 9, 17, 6, 59, 0));
  assert.equal(lateNight.dailyDefeatLimit, 3);

  const tomorrow = resolveDailyLimitSettings(settings, new Date(2026, 9, 17, 7, 1, 0));
  assert.equal(tomorrow.dailyDefeatLimit, 5);
  assert.equal(tomorrow.pendingDailyDefeatLimit, null);
  assert.equal(tomorrow.promoted, true);
});

test("resolveDailyLimitSettings reports an unconfigured install", () => {
  const resolved = resolveDailyLimitSettings(null, new Date(2026, 9, 16, 12, 0, 0));

  assert.equal(resolved.isConfigured, false);
  assert.equal(resolved.dailyDefeatLimit, DEFAULT_DAILY_DEFEAT_LIMIT);
});
