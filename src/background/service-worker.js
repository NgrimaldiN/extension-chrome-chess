import {
  buildArchiveUrls,
  buildCallbackUrl,
  normalizeUsername,
  parseGameRef,
  selectLossIdsOnDate,
  summarizeArchiveGame,
  summarizeCallbackGame,
} from "../shared/chess-games.js";
import { buildBlockedPageUrl, isChessUrl } from "../shared/chess-url.js";
import { formatUnlockMomentForEnglishCopy, getDayStart } from "../shared/date.js";
import {
  DEFAULT_DAILY_DEFEAT_LIMIT,
  getCurrentDailyProgress,
  getMinimumImmediateDailyDefeatLimit,
  mergeDetectedLosses,
  resolveDailyLimitSettings,
  scheduleDailyDefeatLimit,
} from "../shared/daily-limit.js";
import { createDailyLock, getUnlockDateKey, isLockActive } from "../shared/lock-state.js";
import { hasNativeBridge } from "../shared/native-bridge.js";

const LOCK_STORAGE_KEY = "dailyLock";
const DAILY_PROGRESS_STORAGE_KEY = "dailyProgress";
const SETTINGS_STORAGE_KEY = "settings";
const USERNAMES_STORAGE_KEY = "chessUsernames";
const LAST_ARCHIVE_SYNC_STORAGE_KEY = "lastArchiveSyncAt";
const COLD_TURKEY_STORAGE_KEY = "coldTurkeyLock";

const NATIVE_HOST_NAME = "com.notiltchess.coldturkey";

const SYNC_ALARM_NAME = "no-tilt-chess-sync";
const ARCHIVE_SYNC_MIN_INTERVAL_MS = 15_000;
const MAX_TRACKED_USERNAMES = 5;
const CHESS_TAB_URL_PATTERNS = ["*://chess.com/*", "*://*.chess.com/*"];

async function readStoredLock() {
  const stored = await chrome.storage.local.get(LOCK_STORAGE_KEY);

  return stored[LOCK_STORAGE_KEY] ?? null;
}

async function readStoredProgress() {
  const stored = await chrome.storage.local.get(DAILY_PROGRESS_STORAGE_KEY);

  return stored[DAILY_PROGRESS_STORAGE_KEY] ?? null;
}

async function readStoredSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);

  return stored[SETTINGS_STORAGE_KEY] ?? null;
}

async function clearStoredLock() {
  await chrome.storage.local.remove(LOCK_STORAGE_KEY);
}

async function clearStoredProgress() {
  await chrome.storage.local.remove(DAILY_PROGRESS_STORAGE_KEY);
}

async function writeStoredProgress(progress) {
  await chrome.storage.local.set({ [DAILY_PROGRESS_STORAGE_KEY]: progress });
}

async function writeStoredSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: settings });
}

async function readActiveLock(now = new Date()) {
  const lockState = await readStoredLock();

  if (!isLockActive(lockState, now)) {
    if (lockState) {
      await clearStoredLock();
    }

    return null;
  }

  return lockState;
}

async function readCurrentProgress(now = new Date()) {
  const storedProgress = await readStoredProgress();
  const currentProgress = getCurrentDailyProgress(storedProgress, now);

  if (storedProgress && storedProgress.dateKey !== currentProgress.dateKey) {
    await clearStoredProgress();
  }

  return currentProgress;
}

async function readSettings(now = new Date()) {
  const settings = resolveDailyLimitSettings(await readStoredSettings(), now);

  if (settings.promoted) {
    await writeStoredSettings({
      dailyDefeatLimit: settings.dailyDefeatLimit,
      pendingDailyDefeatLimit: null,
    });
  }

  return settings;
}

async function readRuntimeState(now = new Date()) {
  const [lockState, progress, settings] = await Promise.all([
    readActiveLock(now),
    readCurrentProgress(now),
    readSettings(now),
  ]);

  return {
    lockState,
    progress,
    settings,
  };
}

function getBlockedPageUrl(sourceUrl = "") {
  return buildBlockedPageUrl(chrome.runtime.getURL("/"), sourceUrl);
}

function serializeRuntimeState({ lockState, progress, settings }) {
  const normalizedProgress = getCurrentDailyProgress(progress);
  const { dailyDefeatLimit, pendingDailyDefeatLimit, isConfigured } = settings;
  const todayDefeatCount = normalizedProgress.defeatCount;
  // Only the first choice applies immediately, so only it is bounded by
  // today's defeats; scheduled changes start from a fresh day.
  const minimumEditableDailyDefeatLimit = isConfigured
    ? DEFAULT_DAILY_DEFEAT_LIMIT
    : getMinimumImmediateDailyDefeatLimit(todayDefeatCount);
  const limitSettings = {
    dailyDefeatLimit,
    pendingDailyDefeatLimit,
    isLimitConfigured: isConfigured,
    canEditDailyDefeatLimit: true,
    minimumEditableDailyDefeatLimit,
  };

  if (!lockState) {
    return {
      isLocked: false,
      lockState: null,
      unlockDateKey: null,
      unlockDateLabel: null,
      todayDefeatCount,
      remainingDefeats: Math.max(0, dailyDefeatLimit - todayDefeatCount),
      ...limitSettings,
    };
  }

  const unlockDateKey = getUnlockDateKey(lockState);

  return {
    isLocked: true,
    lockState,
    unlockDateKey,
    unlockDateLabel: unlockDateKey
      ? formatUnlockMomentForEnglishCopy(unlockDateKey)
      : null,
    todayDefeatCount: Math.max(todayDefeatCount, dailyDefeatLimit),
    remainingDefeats: 0,
    ...limitSettings,
  };
}

async function resolveBlockStatus(url = "") {
  const runtimeState = await readRuntimeState();
  const { lockState } = runtimeState;

  if (!lockState || !isChessUrl(url)) {
    return {
      shouldBlock: false,
      blockedUrl: null,
      ...serializeRuntimeState(runtimeState),
    };
  }

  return {
    shouldBlock: true,
    blockedUrl: getBlockedPageUrl(url),
    ...serializeRuntimeState(runtimeState),
  };
}

async function readUsernames() {
  const stored = await chrome.storage.local.get(USERNAMES_STORAGE_KEY);
  const usernames = stored[USERNAMES_STORAGE_KEY];

  return Array.isArray(usernames) ? usernames : [];
}

// Every account seen signed in on this browser is tracked, so switching to a
// second account does not reset the counter.
async function rememberUsername(username) {
  const normalizedUsername = normalizeUsername(username);

  if (!normalizedUsername) {
    return;
  }

  const usernames = await readUsernames();

  if (usernames.some((knownUsername) => normalizeUsername(knownUsername) === normalizedUsername)) {
    return;
  }

  await chrome.storage.local.set({
    [USERNAMES_STORAGE_KEY]: [username.trim(), ...usernames].slice(0, MAX_TRACKED_USERNAMES),
  });
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store", credentials: "omit" });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }

  return response.json();
}

async function isArchiveSyncDue(now) {
  const stored = await chrome.storage.session.get(LAST_ARCHIVE_SYNC_STORAGE_KEY);
  const lastSyncAt = stored[LAST_ARCHIVE_SYNC_STORAGE_KEY] ?? 0;

  return now.getTime() - lastSyncAt >= ARCHIVE_SYNC_MIN_INTERVAL_MS;
}

async function fetchArchiveSummaries(usernames, now) {
  const summaries = [];

  for (const username of usernames) {
    for (const archiveUrl of buildArchiveUrls(username, now)) {
      try {
        const archive = await fetchJson(archiveUrl);
        summaries.push(
          ...(archive.games ?? []).map((game) => summarizeArchiveGame(game, usernames)),
        );
      } catch (error) {
        console.warn("[No Tilt Chess] archive fetch failed", error);
      }
    }
  }

  await chrome.storage.session.set({ [LAST_ARCHIVE_SYNC_STORAGE_KEY]: now.getTime() });

  return summaries;
}

async function fetchCallbackSummary(gameRef, usernames) {
  try {
    return summarizeCallbackGame(await fetchJson(buildCallbackUrl(gameRef)), usernames);
  } catch (error) {
    console.warn("[No Tilt Chess] game fetch failed", error);
    return null;
  }
}

let syncQueue = Promise.resolve();

function runExclusive(task) {
  const run = syncQueue.then(task, task);
  syncQueue = run.catch(() => {});
  return run;
}

// Counts today's defeats from Chess.com's own game data: the per-game callback
// gives an instant answer when a game ends, and the public monthly archive
// catches everything else (abandoned games, games played on another device).
function syncLosses({ gameRef = null, forceArchive = false } = {}) {
  return runExclusive(async () => {
    const now = new Date();
    const [runtimeState, usernames] = await Promise.all([
      readRuntimeState(now),
      readUsernames(),
    ]);

    if (runtimeState.lockState || usernames.length === 0) {
      return { lockedNow: false };
    }

    const summaries = [];

    if (gameRef) {
      summaries.push(await fetchCallbackSummary(gameRef, usernames));
    }

    if (forceArchive || (await isArchiveSyncDue(now))) {
      summaries.push(...(await fetchArchiveSummaries(usernames, now)));
    }

    const outcome = mergeDetectedLosses({
      progress: runtimeState.progress,
      lossGameIds: selectLossIdsOnDate(summaries, runtimeState.progress.dateKey),
      dailyDefeatLimit: runtimeState.settings.dailyDefeatLimit,
      now,
    });

    if (outcome.newDefeatCount > 0) {
      await writeStoredProgress(outcome.progress);
      console.info(
        `[No Tilt Chess] ${outcome.defeatCount}/${outcome.dailyDefeatLimit} defeats today`,
        outcome.progress.lossGameIds,
      );
    }

    if (!outcome.reachedLimit) {
      return { lockedNow: false };
    }

    await chrome.storage.local.set({
      [LOCK_STORAGE_KEY]: createDailyLock({ now, reason: "defeat-limit-reached" }),
    });
    console.info("[No Tilt Chess] daily defeat limit reached, locking Chess.com");

    return { lockedNow: true };
  });
}

async function queryChessTabs() {
  return chrome.tabs.query({ url: CHESS_TAB_URL_PATTERNS });
}

async function enforceLockOnChessTabs({ exceptTabId } = {}) {
  const tabs = await queryChessTabs();

  await Promise.all(
    tabs
      .filter((tab) => tab.id !== exceptTabId && tab.url)
      .map((tab) => redirectTabIfNeeded(tab.id, tab.url)),
  );
}

async function sendToColdTurkey(message) {
  try {
    return await chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, message);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function readColdTurkeyLock() {
  const stored = await chrome.storage.local.get(COLD_TURKEY_STORAGE_KEY);

  return stored[COLD_TURKEY_STORAGE_KEY] ?? null;
}

let coldTurkeyLockInFlight = null;

// Mirrors today's lock into a locked Cold Turkey block (see native-host/), so
// disabling this extension doesn't lift it. Retried every minute until Cold
// Turkey confirms it.
function ensureColdTurkeyLock() {
  if (!hasNativeBridge(chrome.runtime.getManifest())) {
    return Promise.resolve();
  }

  coldTurkeyLockInFlight ??= (async () => {
    const lockState = await readActiveLock();

    if (!lockState) {
      return;
    }

    const mirrored = await readColdTurkeyLock();

    if (mirrored?.ok && mirrored.lockedOnDate === lockState.lockedOnDate) {
      return;
    }

    const until = getDayStart(getUnlockDateKey(lockState)).getTime();
    const result = await sendToColdTurkey({ type: "lock", until });

    await chrome.storage.local.set({
      [COLD_TURKEY_STORAGE_KEY]: {
        lockedOnDate: lockState.lockedOnDate,
        ok: Boolean(result?.ok),
        until,
        error: result?.ok ? null : (result?.error ?? result?.output ?? "unknown error"),
      },
    });

    if (result?.ok) {
      console.info(`[No Tilt Chess] Cold Turkey "Chess" locked for ${result.minutes} min`);
    } else {
      console.warn("[No Tilt Chess] Cold Turkey lock failed", result);
    }
  })().finally(() => {
    coldTurkeyLockInFlight = null;
  });

  return coldTurkeyLockInFlight;
}

async function describeColdTurkey() {
  const [lockState, mirrored] = await Promise.all([readActiveLock(), readColdTurkeyLock()]);

  if (lockState && mirrored?.lockedOnDate === lockState.lockedOnDate) {
    return mirrored.ok
      ? `Locked until ${formatUnlockMomentForEnglishCopy(getUnlockDateKey(lockState))}`
      : "Lock failed, retrying every minute";
  }

  const status = await sendToColdTurkey({ type: "status" });

  return status?.ok ? "Connected" : "Not connected";
}

async function ensureSyncAlarm() {
  if (!(await chrome.alarms.get(SYNC_ALARM_NAME))) {
    await chrome.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: 1 });
  }
}

async function redirectTabIfNeeded(tabId, url) {
  const status = await resolveBlockStatus(url);

  if (!status.shouldBlock) {
    return status;
  }

  await chrome.tabs.update(tabId, { url: status.blockedUrl });

  return status;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void (async () => {
    switch (message?.type) {
      case "PAGE_STATE": {
        if (message.username) {
          await rememberUsername(message.username);
        }

        const gameRef = message.gameOver ? parseGameRef(message.url) : null;
        const syncResult = await syncLosses({
          gameRef,
          forceArchive: Boolean(message.gameOver),
        });

        if (syncResult.lockedNow) {
          void ensureColdTurkeyLock();
          await enforceLockOnChessTabs({ exceptTabId: sender.tab?.id });
        }

        sendResponse(await resolveBlockStatus(message.url));
        return;
      }

      case "SHOULD_BLOCK": {
        sendResponse(await resolveBlockStatus(message.url));
        return;
      }

      case "ENFORCE_BLOCK_IF_NEEDED": {
        if (sender.tab?.id) {
          sendResponse(await redirectTabIfNeeded(sender.tab.id, message.url));
          return;
        }

        sendResponse(await resolveBlockStatus(message.url));
        return;
      }

      case "GET_COLD_TURKEY_STATUS": {
        sendResponse({ ok: true, label: await describeColdTurkey() });
        return;
      }

      case "GET_LOCK_STATUS": {
        sendResponse({
          ...serializeRuntimeState(await readRuntimeState()),
          trackedUsernames: await readUsernames(),
        });
        return;
      }

      case "SET_DAILY_DEFEAT_LIMIT": {
        const now = new Date();
        const runtimeState = await readRuntimeState(now);
        const outcome = scheduleDailyDefeatLimit({
          settings: await readStoredSettings(),
          requestedLimit: message.dailyDefeatLimit,
          todayDefeatCount: runtimeState.progress.defeatCount,
          now,
        });

        if (!outcome.ok) {
          sendResponse({
            ok: false,
            error: outcome.error,
            ...serializeRuntimeState(runtimeState),
          });
          return;
        }

        await writeStoredSettings(outcome.settings);

        sendResponse({
          ok: true,
          appliesNow: outcome.appliesNow,
          ...serializeRuntimeState({
            ...runtimeState,
            settings: resolveDailyLimitSettings(outcome.settings, now),
          }),
        });
        return;
      }

      default:
        sendResponse({ ok: false, error: "unknown-message" });
    }
  })().catch((error) => {
    console.error("[No Tilt Chess] service worker failure", error);
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  });

  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const targetUrl = changeInfo.url ?? tab.url;

  if (!targetUrl || !isChessUrl(targetUrl)) {
    return;
  }

  void redirectTabIfNeeded(tabId, targetUrl).catch((error) => {
    console.error("[No Tilt Chess] redirect failure", error);
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM_NAME) {
    return;
  }

  void (async () => {
    await ensureColdTurkeyLock();

    if ((await queryChessTabs()).length === 0) {
      return;
    }

    const syncResult = await syncLosses();

    if (syncResult.lockedNow) {
      void ensureColdTurkeyLock();
      await enforceLockOnChessTabs();
    }
  })().catch((error) => {
    console.error("[No Tilt Chess] background sync failure", error);
  });
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureSyncAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureSyncAlarm();
  void ensureColdTurkeyLock();
});

void ensureSyncAlarm();
