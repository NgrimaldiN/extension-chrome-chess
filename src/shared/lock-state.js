import { addDaysToDateKey, toDayKey } from "./date.js";

export function createDailyLock({
  now = new Date(),
  reason = "loss-detected",
} = {}) {
  return {
    lockedOnDate: toDayKey(now),
    detectedAt: now.toISOString(),
    reason,
  };
}

export function isLockActive(lockState, now = new Date()) {
  if (!lockState?.lockedOnDate) {
    return false;
  }

  return lockState.lockedOnDate === toDayKey(now);
}

export function getUnlockDateKey(lockState) {
  if (!lockState?.lockedOnDate) {
    return null;
  }

  return addDaysToDateKey(lockState.lockedOnDate, 1);
}
