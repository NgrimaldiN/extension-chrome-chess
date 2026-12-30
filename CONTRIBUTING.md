# Working on No Tilt Chess

## Run it from source

There is no build step. Clone the repo, open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick the folder. Then open Chess.com signed in, so the extension learns your username.

```bash
npm run check     # syntax and tests
npm run package   # zip for the Chrome Web Store, in dist/
npm run userscript   # iPhone version, in safari/
```

## How it works

`src/content.js` watches the page for the game-over window and tells `src/background.js`, which asks Chess.com who won. Once a minute, the background script also checks the games you opened, until they end, and your list of recent games, for those played elsewhere. If that list can't be read, it falls back to the public archive, which can be many minutes late. Each game is counted once, by its id.

The day runs from 7:00 to 7:00: a game lost at 1 a.m. counts for the evening before. At the limit, every Chess.com tab is sent to `src/lock/lock.html`.

## iPhone

`safari/no-tilt-chess.user.js` is built from `src/` and `safari/main.js`, so both versions count the same way. It keeps its own limit. Raise `VERSION` in `scripts/userscript.mjs` when it changes, or phones won't update.

## Cold Turkey

If you have [Cold Turkey Blocker](https://getcoldturkey.com) Pro on a Mac, the extension can start a locked block there too, so that switching the extension off changes nothing. This only works from source:

```bash
native-host/install.sh
```

It creates a block named `Chess` in Cold Turkey and lets the extension start it. The code is in `native-host/`.

## Credits

The heading font is [Montserrat](https://github.com/JulietaUla/Montserrat), under the [SIL Open Font License](assets/fonts/OFL.txt).

The [MIT License](LICENSE) covers the code, not the font or the icon.
