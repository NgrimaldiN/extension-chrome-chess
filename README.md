# No Tilt Chess

A Chrome extension for Chess.com players who tilt: set a daily defeat limit, and once you reach it Chess.com is locked until tomorrow morning.

![Block page with the extension popup open](assets/store-popup-overlay-screenshot-1280x800.png)

## What it does

- You pick a daily defeat limit in the popup. A new limit applies from the next day, so it can't be raised mid-session (the very first choice after install applies immediately).
- Results are read from Chess.com's own game data, not guessed from page text. Each lost game is counted once, by its Chess.com game id.
- The day runs from 07:00 to 07:00: games after midnight count toward the evening before, and a lock lasts until 07:00.
- Once the limit is reached, every Chess.com visit is redirected to a local block page with a countdown.
- Optionally, the lock is mirrored into a locked [Cold Turkey Blocker](https://getcoldturkey.com) block, so disabling the extension doesn't lift it (macOS, see below).
- Everything stays in `chrome.storage.local`. No account, no analytics, no server.

![The popup during the day and once the limit is reached](assets/readme-popup-states.png)

## Install

From the [Chrome Web Store](https://chromewebstore.google.com/detail/eefaeffhlgjoooofebfoclcnochlpenc).

Or load it unpacked:

1. Clone the repo: `git clone https://github.com/NgrimaldiN/extension-chrome-chess.git`
2. Open `chrome://extensions` and enable Developer mode.
3. Click "Load unpacked" and select the cloned folder.
4. Open a Chess.com page while signed in, so the extension learns your username.

The Cold Turkey bridge below only exists in the unpacked install: the store version does not ask for the native messaging permission.

There is no build step. Node is only needed for the checks and the packaging script.

## How defeats are detected

- `page-user.js` runs in the page and reads the signed-in username from `window.context.user`. Every account seen signed in is tracked.
- When the game-over panel appears, the service worker fetches `https://www.chess.com/callback/live/game/<id>` and compares `colorOfWinner` with your color. This gives an instant answer.
- Every minute while a Chess.com tab is open, and on page visits (at most every 15 s), it also reads the public archive `https://api.chess.com/pub/player/<user>/games/<yyyy>/<mm>`. That catches abandoned games and games played on another device.
- A game counts as a defeat when your side's result is anything other than a win or a draw (`checkmated`, `resigned`, `timeout`, `abandoned`, ...) and it ended today.
- Watching someone else's game never counts, and neither does reviewing an older one.

## Cold Turkey bridge (macOS, optional)

A Chrome extension can be switched off in two clicks. If Cold Turkey Blocker (Pro) is installed, the extension also starts a Cold Turkey block called `Chess`, locked until 07:00, through a native messaging host:

```bash
native-host/install.sh            # for the unpacked extension in this folder
native-host/install.sh <ext-id>   # or for another unpacked extension id
```

The script registers the host in `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` and creates the `Chess` block (chess.com) if it is missing. The host (`native-host/no_tilt_chess_host.py`) only handles two messages: start `Chess` locked until a given time, and report its status. Cold Turkey refuses to stop a locked block from the command line. The popup shows the bridge state under "Cold Turkey".

## Development

```bash
npm run check               # lint + tests
npm test                    # Node test suite
npm run package:extension   # clean upload zip in dist/
```

Code layout:

- `manifest.json`: Chrome MV3 manifest
- `src/background/`: service worker, owner of the counter and the lock
- `src/content/`: Chess.com gatekeeper and username reader
- `src/shared/`: pure helpers (game parsing, daily limit, dates, lock state)
- `src/pages/`: block page
- `src/popup/`: popup
- `native-host/`: optional Cold Turkey bridge
- `tests/`: Node test suite

Store listing copy and the privacy policy are in `CHROME_WEB_STORE.md` and `PRIVACY_POLICY.md`.
