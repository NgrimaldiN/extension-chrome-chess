const CHECK_THROTTLE_MS = 1000;
const LOCK_TRANSITION_MS = 2200;

// Only used as a cue that a game just ended; the result itself comes from
// Chess.com's game data in the service worker.
const GAME_OVER_SELECTOR = [
  ".game-over-modal-shell-container",
  ".game-over-modal-content",
  ".player-game-over-component",
].join(", ");

// Set on <html> by page-user.js, which runs in the page's own JS world.
function readSignedInUsername() {
  const fromPageContext = document.documentElement?.dataset.noTiltChessUser;

  if (fromPageContext) {
    return fromPageContext;
  }

  const profileLink = document.querySelector("a.sidebar-link[href*='/member/']");
  return profileLink?.pathname.split("/").filter(Boolean).pop() ?? "";
}

async function requestBlockEnforcement() {
  return chrome.runtime.sendMessage({
    type: "ENFORCE_BLOCK_IF_NEEDED",
    url: window.location.href,
  });
}

function installNavigationHooks(onRouteChange) {
  const { pushState, replaceState } = window.history;

  window.history.pushState = function patchedPushState(...args) {
    const result = pushState.apply(this, args);
    void onRouteChange();
    return result;
  };

  window.history.replaceState = function patchedReplaceState(...args) {
    const result = replaceState.apply(this, args);
    void onRouteChange();
    return result;
  };

  window.addEventListener("popstate", () => {
    void onRouteChange();
  });
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function injectTransitionStyles() {
  if (document.getElementById("no-tilt-transition-style")) {
    return;
  }

  const style = document.createElement("style");
  style.id = "no-tilt-transition-style";
  style.textContent = `
    #no-tilt-transition {
      --nt-background: #ffffff;
      --nt-foreground: #1c1917;
      --nt-foreground-soft: #44403c;
      --nt-muted-foreground: #78716c;
      --nt-border: #e7e5e4;
      --nt-track: #e7e5e4;
      --nt-lock: #b42318;

      position: fixed;
      inset: 0;
      z-index: 2147483647;
      width: auto;
      height: auto;
      max-width: none;
      max-height: none;
      margin: 0;
      border: 0;
      overflow: visible;
      display: grid;
      place-items: center;
      padding: 24px;
      background: rgba(12, 10, 9, 0.64);
      font: 400 14px/1.5 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
        Roboto, "Helvetica Neue", Arial, sans-serif;
      letter-spacing: normal;
      text-align: left;
      text-transform: none;
      -webkit-font-smoothing: antialiased;
      animation: no-tilt-fade-in 150ms ease-out both;
    }

    @media (prefers-color-scheme: dark) {
      #no-tilt-transition {
        --nt-background: #1c1917;
        --nt-foreground: #fafaf9;
        --nt-foreground-soft: #d6d3d1;
        --nt-muted-foreground: #a8a29e;
        --nt-border: #44403c;
        --nt-track: #36312e;
        --nt-lock: #c2412d;
      }
    }

    #no-tilt-transition *,
    #no-tilt-transition *::before,
    #no-tilt-transition *::after {
      box-sizing: border-box;
      margin: 0;
      font: inherit;
      letter-spacing: inherit;
      text-transform: none;
    }

    #no-tilt-transition .nt-card {
      width: min(100%, 400px);
      padding: 24px;
      border: 1px solid var(--nt-border);
      border-radius: 8px;
      background: var(--nt-background);
      color: var(--nt-foreground);
    }

    #no-tilt-transition .nt-chip {
      display: inline-flex;
      align-items: center;
      height: 22px;
      padding: 0 8px;
      border-radius: 4px;
      background: var(--nt-lock);
      color: #ffffff;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
    }

    #no-tilt-transition h2 {
      margin-top: 14px;
      color: var(--nt-foreground);
      font-size: 20px;
      font-weight: 600;
      line-height: 1.3;
      letter-spacing: -0.01em;
    }

    #no-tilt-transition p {
      margin-top: 6px;
      color: var(--nt-foreground-soft);
    }

    #no-tilt-transition .nt-progress {
      height: 4px;
      margin-top: 20px;
      border-radius: 2px;
      overflow: hidden;
      background: var(--nt-track);
    }

    #no-tilt-transition .nt-progress-bar {
      width: 100%;
      height: 100%;
      background: var(--nt-foreground);
      transform-origin: left center;
      animation: no-tilt-progress ${LOCK_TRANSITION_MS}ms linear forwards;
    }

    #no-tilt-transition .nt-footnote {
      margin-top: 10px;
      color: var(--nt-muted-foreground);
      font-size: 13px;
    }

    @keyframes no-tilt-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes no-tilt-progress {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      #no-tilt-transition,
      #no-tilt-transition .nt-progress-bar {
        animation: none !important;
      }
    }
  `;

  document.documentElement.append(style);
}

async function playLockTransition() {
  if (!document.body) {
    await wait(LOCK_TRANSITION_MS);
    return;
  }

  injectTransitionStyles();

  const existingOverlay = document.getElementById("no-tilt-transition");
  if (existingOverlay) {
    await wait(LOCK_TRANSITION_MS);
    return;
  }

  const overlay = document.createElement("div");
  overlay.id = "no-tilt-transition";
  overlay.setAttribute("role", "alert");
  overlay.setAttribute("aria-live", "assertive");
  overlay.innerHTML = `
    <section class="nt-card" aria-label="Locking Chess.com for today">
      <span class="nt-chip">Locked for today</span>
      <h2>That's it for today</h2>
      <p>You reached today's defeat limit. No Tilt Chess is locking Chess.com for the rest of the day.</p>
      <div class="nt-progress" aria-hidden="true">
        <div class="nt-progress-bar"></div>
      </div>
      <p class="nt-footnote">Redirecting to your cooldown screen.</p>
    </section>
  `;

  // Chess.com shows its game-over and bot screens as native modal dialogs,
  // which sit in the browser's top layer above any z-index. Showing the
  // overlay as a popover puts it in the top layer too, above those dialogs.
  overlay.setAttribute("popover", "manual");
  document.body.append(overlay);
  overlay.showPopover?.();
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";

  const shouldReduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  )?.matches;

  await wait(shouldReduceMotion ? 360 : LOCK_TRANSITION_MS);
}

export async function bootstrapContentScript() {
  if (window.__NO_TILT_CHESS_BOOTSTRAPPED__) {
    return;
  }

  window.__NO_TILT_CHESS_BOOTSTRAPPED__ = true;

  let checkTimer = null;
  let lastReportedState = null;

  async function enforceBlockIfNeeded() {
    const status = await requestBlockEnforcement();
    return Boolean(status?.shouldBlock);
  }

  async function reportPageState() {
    const pageState = {
      url: window.location.href,
      gameOver: Boolean(document.querySelector(GAME_OVER_SELECTOR)),
      username: readSignedInUsername(),
    };

    if (
      lastReportedState &&
      lastReportedState.url === pageState.url &&
      lastReportedState.gameOver === pageState.gameOver &&
      lastReportedState.username === pageState.username
    ) {
      return;
    }

    lastReportedState = pageState;

    const response = await chrome.runtime.sendMessage({
      type: "PAGE_STATE",
      ...pageState,
    });

    if (!response?.shouldBlock) {
      return;
    }

    await playLockTransition();
    await requestBlockEnforcement();
  }

  // Throttled rather than debounced: the game clock mutates the DOM every
  // tick, which would keep postponing a debounced check forever.
  function scheduleCheck() {
    if (checkTimer) {
      return;
    }

    checkTimer = window.setTimeout(() => {
      checkTimer = null;
      void reportPageState().catch((error) => {
        console.error("[No Tilt Chess] page state failure", error);
      });
    }, CHECK_THROTTLE_MS);
  }

  async function handleRouteChange() {
    if (await enforceBlockIfNeeded()) {
      return;
    }

    scheduleCheck();
  }

  if (await enforceBlockIfNeeded()) {
    return;
  }

  installNavigationHooks(handleRouteChange);

  const observer = new MutationObserver(() => {
    scheduleCheck();
  });

  const rootNode = document.documentElement ?? document;

  observer.observe(rootNode, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  window.addEventListener("pageshow", () => {
    void handleRouteChange();
  });

  scheduleCheck();
}
