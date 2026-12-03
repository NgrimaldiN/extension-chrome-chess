import { addDaysToDateKey, toDayKey } from "./date.js";

export const DEFAULT_DAILY_DEFEAT_LIMIT = 1;
export const MAX_DAILY_DEFEAT_LIMIT = 10;

function normalizeLossGameIds(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(value.map(String))];
}

export function normalizeDailyDefeatLimit(value) {
  const parsedValue = Number.parseInt(value ?? DEFAULT_DAILY_DEFEAT_LIMIT, 10);

  if (!Number.isFinite(parsedValue) || parsedValue < DEFAULT_DAILY_DEFEAT_LIMIT) {
    return DEFAULT_DAILY_DEFEAT_LIMIT;
  }

  return Math.min(parsedValue, MAX_DAILY_DEFEAT_LIMIT);
}

export function getCurrentDailyProgress(progress, now = new Date()) {
  const dateKey = toDayKey(now);
  const lossGameIds = progress?.dateKey === dateKey
    ? normalizeLossGameIds(progress.lossGameIds)
    : [];

  return {
    dateKey,
    lossGameIds,
    defeatCount: lossGameIds.length,
  };
}

// Defeats are keyed by Chess.com game id, so seeing the same game from the
// archive, the live callback or a reload never counts it twice.
export function mergeDetectedLosses({
  progress,
  lossGameIds = [],
  dailyDefeatLimit = DEFAULT_DAILY_DEFEAT_LIMIT,
  now = new Date(),
} = {}) {
  const currentProgress = getCurrentDailyProgress(progress, now);
  const mergedLossGameIds = normalizeLossGameIds([
    ...currentProgress.lossGameIds,
    ...lossGameIds,
  ]);
  const defeatCount = mergedLossGameIds.length;
  const normalizedLimit = normalizeDailyDefeatLimit(dailyDefeatLimit);

  return {
    progress: {
      dateKey: currentProgress.dateKey,
      lossGameIds: mergedLossGameIds,
    },
    defeatCount,
    newDefeatCount: defeatCount - currentProgress.defeatCount,
    dailyDefeatLimit: normalizedLimit,
    reachedLimit: defeatCount >= normalizedLimit,
    remainingDefeats: Math.max(0, normalizedLimit - defeatCount),
  };
}

function isConfiguredLimit(settings) {
  return Number.isFinite(Number.parseInt(settings?.dailyDefeatLimit, 10));
}

function normalizePendingLimit(pending) {
  if (!pending?.effectiveDateKey || !isConfiguredLimit({ dailyDefeatLimit: pending.value })) {
    return null;
  }

  return {
    value: normalizeDailyDefeatLimit(pending.value),
    effectiveDateKey: String(pending.effectiveDateKey),
  };
}

// The limit in force today, after promoting a scheduled change whose day has
// come. `promoted` tells the caller to persist the result.
export function resolveDailyLimitSettings(settings, now = new Date()) {
  const todayKey = toDayKey(now);
  let dailyDefeatLimit = normalizeDailyDefeatLimit(settings?.dailyDefeatLimit);
  let pendingDailyDefeatLimit = normalizePendingLimit(settings?.pendingDailyDefeatLimit);
  let promoted = false;

  if (pendingDailyDefeatLimit && pendingDailyDefeatLimit.effectiveDateKey <= todayKey) {
    dailyDefeatLimit = pendingDailyDefeatLimit.value;
    pendingDailyDefeatLimit = null;
    promoted = true;
  }

  return {
    isConfigured: isConfiguredLimit(settings),
    dailyDefeatLimit,
    pendingDailyDefeatLimit,
    promoted,
  };
}

export function getMinimumImmediateDailyDefeatLimit(todayDefeatCount = 0) {
  return Math.min(
    MAX_DAILY_DEFEAT_LIMIT,
    Math.max(DEFAULT_DAILY_DEFEAT_LIMIT, todayDefeatCount + 1),
  );
}

// The very first choice applies right away so a fresh install is not stuck on
// the default. Every later change only takes effect the next local day, so the
// limit can't be raised in the middle of a tilted session.
export function scheduleDailyDefeatLimit({
  settings,
  requestedLimit,
  todayDefeatCount = 0,
  now = new Date(),
} = {}) {
  const current = resolveDailyLimitSettings(settings, now);
  const limit = normalizeDailyDefeatLimit(requestedLimit);

  if (!current.isConfigured) {
    if (limit < getMinimumImmediateDailyDefeatLimit(todayDefeatCount)) {
      return { ok: false, error: "limit-too-low" };
    }

    return {
      ok: true,
      appliesNow: true,
      settings: { dailyDefeatLimit: limit, pendingDailyDefeatLimit: null },
    };
  }

  const pendingDailyDefeatLimit = limit === current.dailyDefeatLimit
    ? null
    : { value: limit, effectiveDateKey: addDaysToDateKey(toDayKey(now), 1) };

  return {
    ok: true,
    appliesNow: false,
    settings: {
      dailyDefeatLimit: current.dailyDefeatLimit,
      pendingDailyDefeatLimit,
    },
  };
}
