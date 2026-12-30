// Tells the background script when a game ends, and shows the lock screen over
// the page before it leaves Chess.com.

const GAME_OVER =
  ".game-over-modal-shell-container, .game-over-modal-content, .player-game-over-component";
const CHECK_DELAY_MS = 100;
const NOTICE_MS = 2200;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readUsername() {
  // Set by page-user.js, with the sidebar link as a fallback.
  const link = document.querySelector("a.sidebar-link[href*='/member/']");
  return document.documentElement.dataset.noTiltChessUser ?? link?.pathname.split("/")[2] ?? "";
}

// Built with Chess.com's own CSS variables, so it follows the player's theme.
// The values after the commas are the dark theme's, if those ever change.
const NOTICE_CSS = `
  #no-tilt {
    position: fixed;
    inset: 0;
    width: auto;
    height: auto;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 16px;
    border: 0;
    display: grid;
    place-items: center;
    background: var(--color-bg-overlay-subtle, rgb(0 0 0 / 50%));
    animation: no-tilt-in 150ms ease-out;
  }
  #no-tilt div {
    box-sizing: border-box;
    width: min(400px, 100%);
    padding: 24px 16px 16px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--color-bg-opaque, #262421);
    box-shadow: 0 4px 16px rgb(0 0 0 / 50%);
    color: var(--color-text-boldest, #fff);
    text-align: center;
  }
  #no-tilt h2 {
    margin: 0;
    color: inherit;
    font: 800 28px/1.1 "Chess Sans", system-ui, sans-serif;
  }
  #no-tilt p {
    margin: 8px 0 24px;
    color: var(--color-text-default, rgb(255 255 255 / 72%));
    font: 700 14px/20px system-ui, sans-serif;
  }
  #no-tilt i {
    display: block;
    height: 4px;
    border-radius: 2px;
    background: var(--color-bg-loss, #e02828);
    transform-origin: left;
    animation: no-tilt-out ${NOTICE_MS}ms linear forwards;
  }
  @keyframes no-tilt-in { from { opacity: 0; } }
  @keyframes no-tilt-out { to { transform: scaleX(0); } }
  @media (prefers-reduced-motion: reduce) {
    #no-tilt, #no-tilt i { animation: none; }
  }
`;

async function showNotice({ defeats }) {
  const notice = document.createElement("section");
  notice.id = "no-tilt";
  notice.role = "alert";
  // A popover sits above Chess.com's own dialogs, which no z-index can cover.
  notice.popover = "manual";
  notice.innerHTML = `
    <style>${NOTICE_CSS}</style>
    <div>
      <h2>No more chess today</h2>
      <p>You lost ${defeats === 1 ? "1 game" : `${defeats} games`}.</p>
      <i></i>
    </div>`;

  document.body.append(notice);
  notice.showPopover();

  // Leave once the bar has reached its end. It starts late on a busy page, and
  // never moves in a hidden tab.
  const bar = Promise.all(notice.getAnimations({ subtree: true }).map(({ finished }) => finished));
  await Promise.all([wait(NOTICE_MS), Promise.race([bar, wait(NOTICE_MS + 1000)])]);
  await wait(150);
}

let lastReport;

async function report() {
  // The extension was updated or removed: this copy of the script is orphaned.
  if (!chrome.runtime?.id) {
    observer.disconnect();
    return;
  }

  const page = {
    url: location.href,
    gameOver: Boolean(document.querySelector(GAME_OVER)),
    username: readUsername(),
  };

  if (JSON.stringify(page) === lastReport) {
    return;
  }
  lastReport = JSON.stringify(page);

  const state = await chrome.runtime.sendMessage({ type: "pageChanged", ...page });
  if (state?.locked) {
    observer.disconnect();
    // Only after a game: any other page goes straight to the lock screen.
    if (page.gameOver) {
      await showNotice(state);
    }
    await chrome.runtime.sendMessage({ type: "redirect", url: location.href });
  }
}

// Throttled, not debounced: the game clock changes the page all the time and
// would keep pushing a debounced check back.
let timer;

function scheduleReport() {
  timer ??= setTimeout(() => {
    timer = undefined;
    report().catch((error) => {
      lastReport = undefined;
      console.error(error);
    });
  }, CHECK_DELAY_MS);
}

const observer = new MutationObserver(scheduleReport);
observer.observe(document, { childList: true, subtree: true, characterData: true });
addEventListener("pageshow", scheduleReport);
scheduleReport();
