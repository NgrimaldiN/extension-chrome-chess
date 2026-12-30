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

const PAWN = `__ICON__`;

const sheet = new CSSStyleSheet();
sheet.replaceSync(`__CSS__`);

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
  <main class="lock">
    ${PAWN}
    <h1>No more chess today</h1>
    <p id="reason"></p>
    <p id="return"></p>
    <p id="clock" role="timer"></p>
  </main>`);

function showLock({ defeats, unlocksAt }) {
  const { host, $ } = lockScreen;
  $("#reason").textContent = `You lost ${defeats === 1 ? "1 game" : `${defeats} games`}.`;
  $("#return").textContent = `Back on ${formatReturn(unlocksAt)}.`;
  $("#clock").textContent = countdown(unlocksAt);
  closeSettings();
  document.documentElement.style.overflow = "hidden";
  badge.host.remove();
  showOnTop(host);
}

const settings = createHost(`
  <div class="backdrop"></div>
  <main class="sheet" role="dialog" aria-label="No Tilt Chess">
    <div class="head">
      ${PAWN}
      <h2>No Tilt Chess</h2>
      <button id="close" aria-label="Close">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <p class="row"><span>Losses today</span> <span id="count"></span></p>
    <div id="pips" aria-hidden="true"></div>
    <p class="row">Limit per day</p>
    <div id="limits"></div>
    <p id="note"></p>
    <button id="save"></button>
  </main>`);

// The number tapped but not saved yet: a slip of the thumb must not lock a day.
let picked = null;

function limitNote({ chosen, limit, nextLimit, usernames }) {
  if (usernames.length === 0) {
    return "Sign in to Chess.com to start.";
  }
  if (!chosen) {
    return "How many games can you lose in a day?";
  }
  if (picked !== (nextLimit ?? limit)) {
    return picked === limit ? "Your limit stays the same." : `Still ${formatLosses(limit)} today.`;
  }
  return nextLimit ? `${limit} today, ${nextLimit} from tomorrow.` : "If you change it, it starts tomorrow.";
}

function renderSettings() {
  const { $ } = settings;
  const state = getState();
  const { chosen, defeats, limit, nextLimit, usernames } = state;
  const saved = chosen ? (nextLimit ?? limit) : null;
  picked ??= saved;

  $("#count").textContent = chosen ? `${defeats} / ${limit}` : defeats;
  $("#pips").hidden = !chosen;
  $("#pips").replaceChildren(
    ...Array.from({ length: limit }, (_, i) => {
      const pip = document.createElement("i");
      pip.classList.toggle("lost", i < defeats);
      return pip;
    }),
  );

  const lowest = chosen ? 1 : lowestFirstLimit(defeats);
  $("#limits").replaceChildren(
    ...Array.from({ length: MAX_LIMIT }, (_, i) => {
      const button = document.createElement("button");
      button.textContent = i + 1;
      button.disabled = usernames.length === 0 || i + 1 < lowest;
      button.ariaPressed = String(i + 1 === picked);
      button.onclick = () => {
        picked = i + 1;
        renderSettings();
      };
      return button;
    }),
  );

  $("#note").textContent = limitNote(state);
  $("#save").textContent = chosen && picked !== limit ? "Start tomorrow" : "Set limit";
  $("#save").disabled = picked === null || picked === saved;
  // The first time, there is nothing to go back to.
  $("#close").hidden = !chosen && usernames.length > 0;
}

function showSettings() {
  picked = null;
  renderSettings();
  document.documentElement.style.overflow = "hidden";
  showOnTop(settings.host);
}

function closeSettings() {
  document.documentElement.style.overflow = "";
  settings.host.remove();
}

settings.$("#save").addEventListener("click", () => {
  const changed = changeLimit({ ...getState(), value: picked });
  if (changed) {
    save({ settings: changed });
  }
  closeSettings();
  render();
});
settings.$("#close").addEventListener("click", closeSettings);
settings.$(".backdrop").addEventListener("click", () => {
  if (!settings.$("#close").hidden) {
    closeSettings();
  }
});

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
