// ==UserScript==
// @name         No Tilt Chess
// @description  Set a limit on the number of losses per day. Once you reach it, Chess.com is locked until 7:00.
// @version      1.0.0
// @match        https://www.chess.com/*
// @updateURL    https://raw.githubusercontent.com/NgrimaldiN/extension-chrome-chess/main/safari/no-tilt-chess.meta.js
// @downloadURL  https://raw.githubusercontent.com/NgrimaldiN/extension-chrome-chess/main/safari/no-tilt-chess.user.js
// @run-at       document-end
// @noframes
// ==/UserScript==

// Built by scripts/userscript.mjs from src/ and safari/main.js: edit those.
(() => {
"use strict";

// A day runs from 07:00 to 07:00, so a game lost at 1 a.m. belongs to the
// evening before and a lock always lasts until the morning.
const DAY_START_HOUR = 7;

const pad = (n) => String(n).padStart(2, "0");

const format = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function dayOf(date) {
  const shifted = new Date(date);
  shifted.setHours(date.getHours() - DAY_START_HOUR);
  return format(shifted);
}

function startOf(day) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date, DAY_START_HOUR);
}

function dayAfter(day) {
  const date = startOf(day);
  date.setDate(date.getDate() + 1);
  return format(date);
}

function countdown(until, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((n) => pad(Math.floor(n)))
    .join(":");
}

function formatLosses(n) {
  return n === 1 ? "1 loss" : `${n} losses`;
}

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// "Thursday, December 31 at 7:00"
function formatReturn(ms) {
  const date = new Date(ms).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return `${date} at ${formatTime(ms)}`;
}

// "Thursday 7:00"
function formatShortReturn(ms) {
  return `${new Date(ms).toLocaleDateString("en-US", { weekday: "long" })} ${formatTime(ms)}`;
}


// Any other result than these or "win" is a defeat: checkmated, resigned,
// timeout, abandoned...
const DRAWS = new Set([
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "50move",
  "timevsinsufficient",
]);

function isChessUrl(url) {
  if (!URL.canParse(url)) {
    return false;
  }

  const { protocol, hostname } = new URL(url);
  return /^https?:$/.test(protocol) && /(^|\.)chess\.com$/.test(hostname);
}

// "/game/live/123", "/live/game/123" or "/game/123" -> { kind, id }
function parseGameUrl(url) {
  if (!isChessUrl(url)) {
    return null;
  }

  const match = new URL(url).pathname.match(
    /^\/(?:game\/(?:(live|daily)\/)?|(live|daily)\/game\/)(\d+)(?:\/|$)/,
  );
  return match && { kind: match[1] ?? match[2] ?? "live", id: match[3] };
}

function gameApiUrl({ kind, id }) {
  return `https://www.chess.com/callback/${kind}/game/${id}`;
}

// Chess.com files games by month in what looks like US Pacific time, so on the
// 1st a European morning is still in last month's archive.
function archiveUrls(username, now) {
  const months = new Set();

  for (const date of [startOf(dayOf(now)), now]) {
    for (const timeZone of ["America/Los_Angeles", "UTC"]) {
      const [year, month] = date.toLocaleDateString("en-CA", { timeZone }).split("-");
      months.add(`${year}/${month}`);
    }
  }

  const player = encodeURIComponent(username.toLowerCase());
  return [...months].sort().map((month) => `https://api.chess.com/pub/player/${player}/games/${month}`);
}

function recentGamesUrl(username) {
  const query = new URLSearchParams({ locale: "en", username, page: 1, gameResult: "", timeSort: "desc" });
  return `https://www.chess.com/callback/games/extended-archive?${query}`;
}

function findPlayer(players, usernames) {
  const mine = usernames.map((name) => name.toLowerCase());
  return players.find((player) => mine.includes(player?.username?.toLowerCase()));
}

// The two readers below return { id, endTime, lost }, or null when the game is
// unfinished or someone else's.
function readArchivedGame(game, usernames) {
  const ref = parseGameUrl(game.url);
  const me = findPlayer([game.white, game.black], usernames);

  if (!ref || !me || !game.end_time) {
    return null;
  }

  return { id: ref.id, endTime: game.end_time, lost: me.result !== "win" && !DRAWS.has(me.result) };
}

function readGame({ game, players }, usernames) {
  const me = findPlayer(Object.values(players ?? {}), usernames);

  if (!game?.isFinished || !me || !game.endTime) {
    return null;
  }

  const winner = game.colorOfWinner;
  return { id: String(game.id), endTime: game.endTime, lost: Boolean(winner) && winner !== me.color };
}

function defeatsOn(day, games) {
  return games
    .filter((game) => game?.lost && dayOf(new Date(game.endTime * 1000)) === day)
    .map((game) => game.id);
}

// The recent list only gives the date a game ended, not the hour: enough to
// know which games to read, not to count them.
function recentLosses({ data }, username, now) {
  const oldest = now.getTime() - 48 * 60 * 60 * 1000;

  return data
    .filter((game) => {
      const first = game.user1.username.toLowerCase() === username.toLowerCase();
      const result = first ? game.user1Result : game.user2Result;
      const isBot = game.isVsComputer || game.isVsCoach;
      return result === 0 && !isBot && Date.parse(game.gameEndTime) >= oldest;
    })
    .map((game) => ({ kind: game.isLive ? "live" : "daily", id: String(game.id) }));
}

const MAX_LIMIT = 10;

// The limit in force today. A change waits for its day, so nobody can raise
// their limit halfway through a bad evening.
function resolveLimit(settings, today) {
  const { dailyDefeatLimit: current, pendingDailyDefeatLimit: pending } = settings ?? {};

  if (pending && pending.effectiveDateKey <= today) {
    return { chosen: true, limit: pending.value, nextLimit: null };
  }

  return { chosen: current != null, limit: current ?? 1, nextLimit: pending?.value ?? null };
}

// The first choice applies at once, so it has to leave at least one game.
function lowestFirstLimit(defeats) {
  return Math.min(defeats + 1, MAX_LIMIT);
}

function changeLimit({ settings, value, defeats, today, tomorrow }) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    return null;
  }

  const { chosen, limit } = resolveLimit(settings, today);

  if (!chosen) {
    return value < lowestFirstLimit(defeats)
      ? null
      : { dailyDefeatLimit: value, pendingDailyDefeatLimit: null };
  }

  return {
    dailyDefeatLimit: limit,
    pendingDailyDefeatLimit:
      value === limit ? null : { value, effectiveDateKey: tomorrow },
  };
}

// The iPhone version: one script on Chess.com, run in Safari by the Userscripts
// app. It counts with the same code as the Chrome extension (see
// scripts/userscript.mjs) but keeps its own limit, in the page's storage.

const STORE = "no-tilt-chess";
const GAME_OVER =
  ".game-over-modal-shell-container, .game-over-modal-content, .player-game-over-component";
const CHECK_INTERVAL_MS = 60_000;
const FETCH_TIMEOUT_MS = 8_000;
const FINISH_TRIES = 5;
const WATCH_MS = 24 * 60 * 60 * 1000;

const load = () => JSON.parse(localStorage.getItem(STORE) ?? "{}");
const save = (changes) => localStorage.setItem(STORE, JSON.stringify({ ...load(), ...changes }));

function getState() {
  const { settings, usernames = [], progress, lockedOn } = load();
  const today = dayOf(new Date());
  const tomorrow = dayAfter(today);
  const lossIds = (progress?.day === today && progress.lossIds) || [];

  return {
    today,
    tomorrow,
    settings,
    usernames,
    lossIds,
    defeats: lossIds.length,
    locked: lockedOn === today,
    unlocksAt: startOf(tomorrow).getTime(),
    ...resolveLimit(settings, today),
  };
}

// Counting

function rememberAccount() {
  // Chess.com writes the signed-in player in a script of the page. It is read as
  // text when Safari keeps this script apart from the page's own.
  const user = window.context?.user;
  const link = document.querySelector("a.sidebar-link[href*='/member/']");
  const name =
    (user?.id && user.username) ||
    [...document.scripts]
      .map(({ textContent }) => textContent.match(/"user":\{.{0,3000}?"username":"([^"]+)"/)?.[1])
      .find(Boolean) ||
    link?.pathname.split("/")[2];
  const { usernames } = getState();

  if (name && !usernames.some((known) => known.toLowerCase() === name.toLowerCase())) {
    save({ usernames: [name, ...usernames].slice(0, 5) });
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${response.status} for ${url}`);
  }
  return response.json();
}

async function fetchLosses(usernames) {
  const lists = usernames.map(async (name) =>
    recentLosses(await fetchJson(recentGamesUrl(name)), name, new Date()),
  );
  return (await Promise.all(lists)).flat();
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

async function countLosses(gameOver) {
  const { usernames, locked, chosen } = getState();
  if (locked || usernames.length === 0) {
    return;
  }

  const here = parseGameUrl(location.href);
  const now = Date.now();
  const watched = Object.fromEntries(
    Object.entries(load().watched ?? {}).filter(([, { since }]) => now - since < WATCH_MS),
  );
  const lost = gameOver
    ? []
    : await fetchLosses(usernames).catch((error) => {
        console.warn("No Tilt Chess: recent games not read:", error);
        return [];
      });
  for (const ref of [...lost, here]) {
    if (ref) {
      watched[ref.id] ??= { kind: ref.kind, since: now, over: false };
    }
  }

  const games = await Promise.all(
    Object.entries(watched)
      .filter(([, game]) => !game.over)
      .map(async ([id, game]) => {
        try {
          const data = await fetchGame({ kind: game.kind, id }, gameOver && id === here?.id);
          game.over = Boolean(data.game?.isFinished);
          return readGame(data, usernames);
        } catch (error) {
          console.warn("No Tilt Chess: game not read:", error);
          return null;
        }
      }),
  );

  const { today, lossIds } = getState();
  const ids = [...new Set([...lossIds, ...defeatsOn(today, games)])];
  save({ watched, progress: { day: today, lossIds: ids } });

  if (chosen && ids.length >= getState().limit) {
    save({ lockedOn: today });
  }
}

// Screens

const PAWN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.4" flood-color="#3d0505" flood-opacity=".45"/></filter></defs><g transform="translate(64 64) rotate(16)"><g transform="scale(.355) translate(-145 -200)"><path d="M225 273.7c-55.7-42.6-49.5-79.5-50.2-94.7h34c4-7.4 6-14.2 6-22.8l-38.5-25.4c13.4-9.7 22.1-25.5 22.1-43.3 0-22.4-13.8-41.7-33.4-49.6-6.2-2.5-49.8 141.1-49.8 141.1-.2 3.3-.2 7.6-.2 12.8 0 14.3 35 12.1 33.1 24.7-2.8 18.8-3.4 33.2-19.6 78.4-10.9 30.6-83.8 0-89 15-3.6 10.4-5.5 22.1-5.5 34.7 0 1.3 2.9 21.5 111 21.5s111-20.2 111-21.5c0-30.7-11.4-56-31-70.9z" fill="#5d9948"/><path d="M143 292.8c6-27.4 11.3-56.6 14.6-74.1 4-21.8-29-25.7-42.6-27.7-.6 18.6-5.8 48.9-50.1 82.7-11.9 9.1-20.8 22.1-26 37.9 12 5.8 27.9 9.3 52.5 9.3 15.8 0 45 1.9 51.6-28.1zM166.2 178.9c5.2-13.6 4.6-22.8 4.6-22.8L149 130.7c23.2-9.9 37.2-28.6 37.2-50.3 0-17.3-8.3-32.8-21-42.5-6.2-2.5-13-4-20.1-4-29.5 0-53.4 23.9-53.4 53.5 0 17.8 8.7 33.6 22.1 43.3l-38.5 25.4c0 8.5 2 15.4 6 22.8h84.9z" fill="#81b64c"/><path d="M142 44.9c30.8 4.8-14.2 40.6-28.4 38.9-13.5-1.7-.5-43.4 28.4-38.9z" fill="#b2e068"/></g><path d="M-22 -23L22 35M22 -23L-22 35" transform="rotate(0 0 6)" fill="none" stroke="#ff2c2c" stroke-width="8.5" stroke-linecap="round" filter="url(#s)"/></g></svg>`;

const sheet = new CSSStyleSheet();
sheet.replaceSync(`:host {
  all: initial;
  position: fixed;
  z-index: 2147483647;
}

:host(:popover-open) {
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  border: 0;
  padding: 0;
  background: none;
}

* {
  box-sizing: border-box;
  margin: 0;
}

[hidden] {
  display: none !important;
}

.cover {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgb(0 0 0 / 60%);
  color: rgb(255 255 255 / 72%);
  font: 15px/21px system-ui, sans-serif;
}

.cover.solid {
  background: #302e2b;
}

main {
  width: min(400px, 100%);
  padding: 24px 16px 16px;
  border-radius: 10px;
  background: #262421;
  box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
  text-align: center;
}

main svg {
  width: 80px;
  height: 80px;
}

h1,
h2,
.button {
  font-family: "Chess Sans", system-ui, sans-serif;
  font-weight: 800;
}

h1 {
  margin: 12px 0 8px;
  color: #fff;
  font-size: 28px;
  line-height: 1.1;
}

#reason,
#return {
  font-weight: 700;
  text-wrap: balance;
}

#clock {
  margin-top: 24px;
  padding: 12px;
  border-radius: 5px;
  background: rgb(0 0 0 / 20%);
  color: #fff;
  font-size: 48px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.settings {
  text-align: left;
}

h2 {
  margin-bottom: 20px;
  color: #fff;
  font-size: 20px;
  text-align: center;
}

.row {
  display: flex;
  justify-content: space-between;
}

.row,
label {
  color: #fff;
  font-weight: 700;
}

#pips {
  display: flex;
  gap: 4px;
  margin: 8px 0 20px;
}

#pips i {
  flex: 1;
  height: 8px;
  border-radius: 3px;
  background: rgb(255 255 255 / 10%);
}

#pips .lost {
  background: #e02828;
}

.button {
  display: block;
  width: 100%;
  height: 48px;
  margin-top: 8px;
  border: 0;
  border-radius: 10px;
  background: linear-gradient(rgb(255 255 255 / 10%), rgb(255 255 255 / 5%));
  color: rgb(255 255 255 / 85%);
  font-size: 17px;
  text-align: center;
  text-align-last: center;
  appearance: none;
}

.button.primary {
  background: linear-gradient(#81b64c, #5d9948);
  color: #fff;
}

#note {
  min-height: 21px;
  margin: 8px 0 12px;
  font-size: 13px;
  text-align: center;
}

.badge {
  position: fixed;
  right: 12px;
  bottom: calc(84px + env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 14px 0 10px;
  border: 0;
  border-radius: 22px;
  background: #262421;
  box-shadow: 0 2px 10px rgb(0 0 0 / 45%);
  color: #fff;
  font: 700 15px system-ui, sans-serif;
}

.badge svg {
  width: 24px;
  height: 24px;
}`);

function createHost(html) {
  const host = document.createElement("no-tilt-chess");
  const root = host.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = html;
  return { host, $: (selector) => root.querySelector(selector) };
}

// A popover sits above Chess.com's own windows, which no z-index can cover.
function showOnTop(host) {
  if (!host.isConnected) {
    document.body.append(host);
  }
  if (host.showPopover && !host.matches(":popover-open")) {
    host.popover = "manual";
    host.showPopover();
  }
}

const lockScreen = createHost(`
  <div class="cover solid">
    <main>
      ${PAWN}
      <h1>No more chess today</h1>
      <p id="reason"></p>
      <p id="return"></p>
      <p id="clock" role="timer"></p>
    </main>
  </div>`);

function showLock({ defeats, unlocksAt }) {
  const { host, $ } = lockScreen;
  $("#reason").textContent = `You lost ${defeats === 1 ? "1 game" : `${defeats} games`}.`;
  $("#return").textContent = `Back on ${formatReturn(unlocksAt)}.`;
  $("#clock").textContent = countdown(unlocksAt);
  document.documentElement.style.overflow = "hidden";
  settings.host.remove();
  badge.host.remove();
  showOnTop(host);
}

const settings = createHost(`
  <div class="cover">
    <main class="settings">
      <h2>No Tilt Chess</h2>
      <p class="row"><span>Losses today</span> <strong id="count"></strong></p>
      <div id="pips" aria-hidden="true"></div>
      <label for="limit">Limit per day</label>
      <select class="button" id="limit"></select>
      <p id="note"></p>
      <button class="button" id="close">Close</button>
    </main>
  </div>`);

function showSettings() {
  const { host, $ } = settings;
  const { chosen, defeats, limit, nextLimit, usernames } = getState();

  $("#count").textContent = chosen ? `${defeats} / ${limit}` : defeats;
  $("#pips").replaceChildren(
    ...Array.from({ length: chosen ? limit : 0 }, (_, i) => {
      const pip = document.createElement("i");
      pip.classList.toggle("lost", i < defeats);
      return pip;
    }),
  );

  const select = $("#limit");
  select.classList.toggle("primary", !chosen);
  select.replaceChildren();
  if (!chosen) {
    select.add(new Option("Choose a limit", ""));
    select.options[0].disabled = true;
  }
  for (let n = chosen ? 1 : lowestFirstLimit(defeats); n <= MAX_LIMIT; n += 1) {
    select.add(new Option(formatLosses(n), n));
  }
  select.value = chosen ? (nextLimit ?? limit) : "";

  $("#note").textContent = nextLimit
    ? `${limit} today, ${nextLimit} from tomorrow.`
    : chosen
      ? "If you change it, it starts tomorrow."
      : usernames.length
        ? ""
        : "Sign in to Chess.com to start.";
  $("#close").hidden = !chosen && usernames.length > 0;
  showOnTop(host);
}

settings.$("#limit").addEventListener("change", ({ target }) => {
  const changed = changeLimit({ ...getState(), value: Number(target.value) });
  if (changed) {
    save({ settings: changed });
  }
  showSettings();
  render();
});
settings.$("#close").addEventListener("click", () => settings.host.remove());

const badge = createHost(`<button class="badge" aria-label="No Tilt Chess">${PAWN}<span></span></button>`);
badge.$("button").addEventListener("click", showSettings);

function render() {
  const state = getState();

  if (state.locked) {
    showLock(state);
    return;
  }
  // It is 7:00: the page under the lock screen is a day old.
  if (lockScreen.host.isConnected) {
    location.reload();
    return;
  }

  // Nothing over the board while playing.
  const playing = /^\/(game|live|play|daily)\b/.test(location.pathname);
  if (playing) {
    badge.host.remove();
  } else if (state.chosen || state.usernames.length === 0) {
    badge.$("span").textContent = state.chosen ? `${state.defeats} / ${state.limit}` : "Sign in";
    if (!badge.host.isConnected) {
      document.body.append(badge.host);
    }
  } else if (!settings.host.isConnected) {
    showSettings();
  }
}

// Checks when the page changes, when a game ends, and once a minute.

let checking = false;
let lastCheck = 0;
let lastPage;

async function tick() {
  const gameOver = Boolean(document.querySelector(GAME_OVER));
  const page = `${location.pathname} ${gameOver}`;

  if (!checking && (page !== lastPage || Date.now() - lastCheck > CHECK_INTERVAL_MS)) {
    const justEnded = gameOver && page !== lastPage;
    checking = true;
    lastPage = page;
    lastCheck = Date.now();
    try {
      rememberAccount();
      await countLosses(justEnded);
    } catch (error) {
      console.error("No Tilt Chess:", error);
    } finally {
      checking = false;
    }
  }
  if (!checking) {
    render();
  }
}

if (getState().locked) {
  render();
}
tick();
setInterval(tick, 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    lastCheck = 0;
    tick();
  }
});
})();
