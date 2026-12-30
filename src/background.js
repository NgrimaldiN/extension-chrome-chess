import { dayAfter, dayOf, startOf } from "./day.js";
import {
  archiveUrls,
  defeatsOn,
  gameApiUrl,
  isChessUrl,
  parseGameUrl,
  readArchivedGame,
  readGame,
  recentGamesUrl,
  recentLosses,
} from "./games.js";
import { changeLimit, resolveLimit } from "./limit.js";

const CHESS_TABS = ["*://chess.com/*", "*://*.chess.com/*"];
const LIST_INTERVAL_MS = 15_000;
const FETCH_TIMEOUT_MS = 8_000;
const FINISH_TRIES = 5;
const WATCH_MS = 24 * 60 * 60 * 1000;
const MAX_WATCHED = 60;
const MAX_ACCOUNTS = 5;
const COLD_TURKEY_HOST = "com.notiltchess.coldturkey";

// Only the unpacked install has this permission, see scripts/package.mjs.
const hasColdTurkey = chrome.runtime.getManifest().permissions.includes("nativeMessaging");

async function getState() {
  const { dailyLock, dailyProgress, settings, chessUsernames } = await chrome.storage.local.get();
  const today = dayOf(new Date());
  const tomorrow = dayAfter(today);
  const defeatIds = (dailyProgress?.dateKey === today && dailyProgress.lossGameIds) || [];

  return {
    today,
    tomorrow,
    settings,
    defeatIds,
    defeats: defeatIds.length,
    usernames: chessUsernames ?? [],
    locked: dailyLock?.lockedOnDate === today,
    unlocksAt: startOf(tomorrow).getTime(),
    ...resolveLimit(settings, today),
  };
}

// Counting

async function fetchJson(url) {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const response = await fetch(url, { cache: "no-store", credentials: "omit", signal });
  if (!response.ok) {
    throw new Error(`${response.status} for ${url}`);
  }
  return response.json();
}

async function fetchArchive(usernames, now) {
  const urls = usernames.flatMap((username) => archiveUrls(username, now));
  const months = await Promise.allSettled(urls.map(fetchJson));

  return months.flatMap(({ value, reason }) => {
    if (reason) {
      console.warn("Archive not read:", reason);
    }
    return (value?.games ?? []).map((game) => readArchivedGame(game, usernames));
  });
}

// Finds the games lost on another device. The public archive says the same, but
// it is heavier and can be many minutes late, so it is only the backup.
async function fetchLosses(usernames) {
  const now = new Date();
  const { listReadAt = 0 } = await chrome.storage.session.get("listReadAt");
  if (now - listReadAt < LIST_INTERVAL_MS) {
    return { refs: [], games: [] };
  }
  await chrome.storage.session.set({ listReadAt: now.getTime() });

  try {
    const lists = await Promise.all(
      usernames.map(async (name) => recentLosses(await fetchJson(recentGamesUrl(name)), name, now)),
    );
    return { refs: lists.flat(), games: [] };
  } catch (error) {
    console.warn("Recent games not read:", error);
    return { refs: [], games: await fetchArchive(usernames, now) };
  }
}

// The game-over window can open just before Chess.com marks the game as over.
async function fetchGame(ref, justEnded) {
  for (let tries = 1; ; tries += 1) {
    const data = await fetchJson(gameApiUrl(ref));
    if (data.game?.isFinished || !justEnded || tries === FINISH_TRIES) {
      return data;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

// Every live game opened in a tab is followed until it ends, even if the player
// leaves the page first. Games lost elsewhere are read here too, for their hour.
async function readWatchedGames(usernames, finishedGameUrl, lostRefs) {
  const { watchedGames = {} } = await chrome.storage.local.get("watchedGames");
  const now = Date.now();
  const watched = new Map(
    Object.entries(watchedGames).filter(([, { since }]) => now - since < WATCH_MS),
  );

  const finished = parseGameUrl(finishedGameUrl);
  const tabs = await chrome.tabs.query({ url: CHESS_TABS });
  for (const ref of [...lostRefs, ...tabs.map((tab) => parseGameUrl(tab.url)), finished]) {
    if (ref && !watched.has(ref.id)) {
      watched.set(ref.id, { kind: ref.kind, since: now, over: false });
    }
  }

  const running = [...watched].filter(([, game]) => !game.over);
  const games = await Promise.all(
    running.map(async ([id, game]) => {
      try {
        const data = await fetchGame({ kind: game.kind, id }, id === finished?.id);
        game.over = Boolean(data.game?.isFinished);
        return readGame(data, usernames);
      } catch (error) {
        console.warn("Game not read:", error);
        return null;
      }
    }),
  );

  await chrome.storage.local.set({
    watchedGames: Object.fromEntries([...watched].slice(-MAX_WATCHED)),
  });
  return games;
}

async function countDefeats(finishedGameUrl) {
  const { today, defeatIds, locked, usernames } = await getState();
  if (locked || usernames.length === 0) {
    return;
  }

  // A game just ended here: read it alone, for an instant answer.
  const lost = finishedGameUrl ? { refs: [], games: [] } : await fetchLosses(usernames);
  const games = [
    ...lost.games,
    ...(await readWatchedGames(usernames, finishedGameUrl, lost.refs)),
  ];

  // Keyed by game id: the same defeat seen twice still counts once.
  const ids = [...new Set([...defeatIds, ...defeatsOn(today, games)])];
  if (ids.length > defeatIds.length) {
    await chrome.storage.local.set({ dailyProgress: { dateKey: today, lossGameIds: ids } });
  }

  // Read again: the player may have picked a limit in the meantime.
  if (ids.length >= (await getState()).limit) {
    await chrome.storage.local.set({ dailyLock: { lockedOnDate: today } });
    void lockColdTurkey();
  }
}

// One count at a time, so two tabs can't overwrite each other's result.
let counting = Promise.resolve();

function queueCount(finishedGameUrl) {
  counting = counting.then(() => countDefeats(finishedGameUrl)).catch(console.error);
  return counting;
}

async function rememberAccount(username) {
  const { usernames } = await getState();
  if (!usernames.some((known) => known.toLowerCase() === username.toLowerCase())) {
    await chrome.storage.local.set({
      chessUsernames: [username, ...usernames].slice(0, MAX_ACCOUNTS),
    });
  }
}

// Locking

// Tabs showing the notice leave by themselves once it is over.
const noticeUntil = new Map();

async function redirectIfLocked(tabId, url) {
  if (Date.now() < (noticeUntil.get(tabId) ?? 0)) {
    return;
  }
  if (isChessUrl(url) && (await getState()).locked) {
    const from = encodeURIComponent(url);
    await chrome.tabs.update(tabId, { url: chrome.runtime.getURL(`src/lock/lock.html?from=${from}`) });
  }
}

async function redirectAllTabs(exceptTabId) {
  for (const tab of await chrome.tabs.query({ url: CHESS_TABS })) {
    if (tab.id !== exceptTabId) {
      await redirectIfLocked(tab.id, tab.url);
    }
  }
}

function askColdTurkey(message) {
  return chrome.runtime
    .sendNativeMessage(COLD_TURKEY_HOST, message)
    .catch((error) => ({ ok: false, error: error.message }));
}

// Mirrors the lock into Cold Turkey, so that disabling the extension doesn't
// lift it. Called every minute until Cold Turkey confirms.
async function lockColdTurkey() {
  const { locked, today, unlocksAt } = await getState();
  const { coldTurkeyLock } = await chrome.storage.local.get("coldTurkeyLock");
  const done = coldTurkeyLock?.ok && coldTurkeyLock.lockedOnDate === today;

  if (hasColdTurkey && locked && !done) {
    const { ok, error } = await askColdTurkey({ type: "lock", until: unlocksAt });
    await chrome.storage.local.set({ coldTurkeyLock: { lockedOnDate: today, ok, error } });
  }
}

// Events

const handlers = {
  async getState() {
    return { ...(await getState()), hasColdTurkey };
  },

  async setLimit({ value }) {
    const settings = changeLimit({ ...(await getState()), value });
    if (settings) {
      await chrome.storage.local.set({ settings });
    }
    return handlers.getState();
  },

  async getColdTurkey() {
    return (await askColdTurkey({ type: "status" })).ok;
  },

  async pageChanged({ url, gameOver, username }, tab) {
    if (username) {
      await rememberAccount(username);
    }
    if (gameOver) {
      noticeUntil.set(tab.id, Date.now() + 30_000);
    }
    await queueCount(gameOver ? url : null);
    await redirectAllTabs(tab.id);

    const state = await getState();
    if (gameOver && state.locked) {
      noticeUntil.set(tab.id, Date.now() + 5_000);
    } else {
      noticeUntil.delete(tab.id);
    }
    return state;
  },

  redirect({ url }, tab) {
    noticeUntil.delete(tab.id);
    return redirectIfLocked(tab.id, url);
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handlers[message.type](message, sender.tab).then(sendResponse, (error) => {
    console.error(error);
    sendResponse(null);
  });
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.url || change.status === "loading") {
    void redirectIfLocked(tabId, tab.url);
  }
});

chrome.alarms.onAlarm.addListener(async () => {
  await lockColdTurkey();
  if ((await chrome.tabs.query({ url: CHESS_TABS })).length > 0) {
    await queueCount();
    await redirectAllTabs();
  }
});

// Creating it again would restart the minute each time the worker wakes up.
chrome.alarms.get("count").then((alarm) => {
  if (!alarm) {
    void chrome.alarms.create("count", { periodInMinutes: 1 });
  }
});
