import { formatUnlockMomentForEnglishCopy } from "./date.js";
import { DEFAULT_DAILY_DEFEAT_LIMIT, normalizeDailyDefeatLimit } from "./daily-limit.js";

function hasActiveLock(status) {
  return Boolean(status?.isLocked && status.unlockDateKey);
}

function getDailyDefeatLimit(status) {
  return normalizeDailyDefeatLimit(status?.dailyDefeatLimit ?? DEFAULT_DAILY_DEFEAT_LIMIT);
}

function getTodayDefeatCount(status) {
  const count = Number.parseInt(status?.todayDefeatCount ?? 0, 10);

  if (!Number.isFinite(count) || count < 0) {
    return 0;
  }

  return count;
}

function formatDefeatWord(count) {
  return count === 1 ? "defeat" : "defeats";
}

function formatDefeatUsage(count, limit) {
  return `${count} of ${limit} ${formatDefeatWord(limit)} used`;
}

function shortenSourceUrl(sourceUrl) {
  if (!sourceUrl) {
    return "chess.com";
  }

  try {
    const parsedUrl = new URL(sourceUrl);
    const safePath = parsedUrl.pathname === "/" ? "" : parsedUrl.pathname;
    return `${parsedUrl.hostname}${safePath}`;
  } catch {
    return "chess.com";
  }
}

export function buildPopupViewModel(status) {
  const dailyDefeatLimit = getDailyDefeatLimit(status);
  const todayDefeatCount = getTodayDefeatCount(status);

  if (!hasActiveLock(status) && status && status.isLimitConfigured === false) {
    return {
      bodyState: "active",
      chipLabel: "Monitoring",
      title: "Choose a daily limit",
      copy: `Pick how many defeats you allow per day. Until then, ${dailyDefeatLimit} ${formatDefeatWord(dailyDefeatLimit)} locks Chess.com.`,
      statusValue: `${todayDefeatCount} ${formatDefeatWord(todayDefeatCount)} today`,
      unlockValue: "Not locked",
      accentLabel: "Daily defeat limit",
    };
  }

  if (!hasActiveLock(status)) {
    return {
      bodyState: "active",
      chipLabel: "Monitoring",
      title: "Ready for the next game",
      copy: `No Tilt Chess will lock Chess.com once you reach ${dailyDefeatLimit} ${formatDefeatWord(dailyDefeatLimit)} today.`,
      statusValue: formatDefeatUsage(todayDefeatCount, dailyDefeatLimit),
      unlockValue: "Not locked",
      accentLabel: "Daily defeat limit",
    };
  }

  return {
    bodyState: "locked",
    chipLabel: "Locked",
    title: "Locked until tomorrow",
    copy: "You reached today's defeat limit. Chess.com unlocks at 07:00.",
    statusValue: formatDefeatUsage(Math.max(todayDefeatCount, dailyDefeatLimit), dailyDefeatLimit),
    unlockValue: formatUnlockMomentForEnglishCopy(status.unlockDateKey),
    accentLabel: "Limit reached",
  };
}

export function buildBlockedPageViewModel({ status, sourceUrl }) {
  const sourceLabel = shortenSourceUrl(sourceUrl);

  if (!hasActiveLock(status)) {
    return {
      bodyState: "inactive",
      chipLabel: "Ready again",
      railStatus: "Access restored",
      headline: "Chess.com is unlocked",
      copy: "The daily lock has expired. Chess.com is available again.",
      coachCopy: "Your defeat count is back to zero.",
      unlockDate: "Available now",
      unlockLabel: "No active lock",
      sessionMeter: "No lock set",
      sourceLabel,
    };
  }

  const unlockDate = formatUnlockMomentForEnglishCopy(status.unlockDateKey);

  return {
    bodyState: "locked",
    chipLabel: "Locked for today",
    railStatus: "Daily limit reached",
    headline: "Chess.com is locked for today",
    copy: "You reached today's defeat limit. Chess.com unlocks at 07:00.",
    coachCopy: "Rematches straight after a loss usually cost more than they win back.",
    unlockDate,
    unlockLabel: `Back on ${unlockDate}`,
    sessionMeter: "Daily limit reached",
    sourceLabel,
  };
}
