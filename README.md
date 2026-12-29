# No Tilt Chess

A Chrome extension for Chess.com players who tilt. You pick how many defeats you allow yourself per day. Once you reach it, Chess.com is locked until 7:00 the next morning.

![The lock screen, with the popup open](assets/screenshot-lock.png)

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/eefaeffhlgjoooofebfoclcnochlpenc)**

## Good to know

- Results come from Chess.com's own game data, so games lost on your phone count too.
- You can change the limit whenever you like, but it applies the next day.
- The day runs from 7:00 to 7:00. A game lost at 1 a.m. counts for the evening before.
- It locks Chess.com in Chrome, not in the phone app.
- You can still switch the extension off in Chrome's settings. On a Mac, [Cold Turkey](#cold-turkey) can prevent that.
- Nothing leaves your browser except the requests to Chess.com. [Privacy policy](PRIVACY_POLICY.md).

## Run it from source

There is no build step. Clone the repo, open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick the folder. Then open Chess.com signed in, so the extension learns your username.

```bash
npm run check     # syntax and tests
npm run package   # zip for the Chrome Web Store, in dist/
```

## How it works

`src/content.js` watches the page for the game-over window and tells `src/background.js`, which asks Chess.com who won. Once a minute, the background script also reads your public game archive, to catch abandoned games and games played elsewhere. Each game is counted once, by its id.

At the limit, every Chess.com tab is sent to `src/lock/lock.html`.

## Cold Turkey

If you have [Cold Turkey Blocker](https://getcoldturkey.com) Pro on a Mac, the extension can start a locked block there too, so that switching the extension off changes nothing. This only works from source:

```bash
native-host/install.sh
```

It creates a block named `Chess` in Cold Turkey and lets the extension start it. The code is in `native-host/`.

## Credits

The heading font is [Montserrat](https://github.com/JulietaUla/Montserrat), under the [SIL Open Font License](assets/fonts/OFL.txt).

Not affiliated with Chess.com.
