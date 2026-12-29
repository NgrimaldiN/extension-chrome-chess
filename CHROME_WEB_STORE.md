# Chrome Web Store Listing Pack

## Recommended Listing Language

English

Reason: the extension UI, package title, and package description are currently in English, and the repo does not yet define Chrome `_locales`.

## Title

No Tilt Chess

## Short Description

Set a daily defeat limit on Chess.com and lock the site until tomorrow once you reach it.

## Store Description

No Tilt Chess helps you stop tilt before one bad session turns into a worse one.

Choose how many defeats you allow yourself in a day. Once you reach that limit on Chess.com, the extension locks the site until 7:00 the next morning and shows a countdown instead.

What it does:

- lets you choose your daily defeat limit from the extension popup
- counts each lost game once, from Chess.com's own game results
- counts games you lost on your phone or another computer too
- keeps the lock active across closed tabs and browser restarts
- applies a new limit from the next day, so you can't raise it in the middle of a bad session

Good to know:

- it locks Chess.com in this browser only, not the phone app
- like any extension, it can be switched off in Chrome's settings: it is a barrier, not a prison
- it does not work on Lichess

Privacy:

- no account to create, no analytics, no server of ours
- to read your results, it asks Chess.com for your public games, using your Chess.com username
- your username, limit and count stay in your browser

Free, and the code is public on GitHub. Not affiliated with Chess.com.

No Tilt Chess is designed for players who want a firm boundary after a rough result, without needing to rely on willpower in the moment.

## Recommended Category

Productivity

## Privacy Notes

- `storage`: saves your daily progress, settings, and cooldown state locally
- `alarms`: checks for new results every minute while a Chess.com tab is open
- `tabs`: redirects Chess.com tabs to the cooldown screen when the limit is reached
- `*://chess.com/*` and `*://*.chess.com/*`: reads game results and blocks pages on Chess.com only

## Privacy Practices Form

Recommended answers for the Chrome Web Store privacy form:

### Single Purpose

```text
No Tilt Chess has one clear purpose: help Chess.com players enforce a self-imposed daily defeat limit. The extension reads the results of the user's own games from Chess.com, counts the defeats of the day, and blocks Chess.com until the next day once the chosen limit is reached. It does not provide unrelated features, analytics, advertising, messaging, shopping tools, or cross-site functionality.
```

### Permission Justification: `storage`

```text
The extension uses storage only to save the user's daily defeat limit, the current day's defeat count, the Chess.com usernames seen signed in, and the temporary lock state. These values are required so the cooldown persists across tab closes and browser restarts and automatically expires at 7:00 the next morning.
```

### Permission Justification: `tabs`

```text
The extension uses the tabs permission only to update Chess.com tabs when cooldown is active. This is required to redirect the current Chess.com tab to the local blocked page after the defeat limit is reached and to enforce the block on newly opened Chess.com tabs during the cooldown period.
```

### Permission Justification: `alarms`

```text
The extension uses one alarm, every minute, to check for newly finished games while a Chess.com tab is open. Without it, a game lost by abandonment or on another device would not be counted.
```

### Permission Justification: Host Access

```text
The extension is limited to chess.com and its subdomains. It reads the signed-in username on the page, notices when a game ends, and requests that user's game results from www.chess.com and api.chess.com to count defeats. It also replaces Chess.com pages with its own lock page once the user-defined limit is reached. Host access is not requested for any other site.
```

### Remote Code

Select:

```text
No, I do not use remote code
```

Justification:

```text
All JavaScript, CSS, and assets used by No Tilt Chess are packaged inside the extension bundle. The extension does not load externally hosted scripts or WebAssembly, does not import remote modules, and does not execute fetched code via eval or similar mechanisms.
```

### Data Usage Disclosures

Check these categories:

- `Personally identifiable information` (the Chess.com username)
- `Web history`
- `Website content`

Do not check these categories:

- `Health information`
- `Financial and payment information`
- `Authentication information`
- `Personal communications`
- `Location`
- `User activity`

Rationale:

```text
The extension accesses the current Chess.com tab URL to enforce the lock, and the signed-in Chess.com username to request that user's public game results from Chess.com. The username, the limit and the count are stored in the browser only. Nothing is sold, shared with third parties, or sent to a server of the developer.
```

### Required Certifications

Check all three certifications:

- `I do not sell or transfer user data to third parties outside of the approved use cases`
- `I do not use or transfer user data for purposes unrelated to my item's core functionality`
- `I do not use or transfer user data to determine creditworthiness or for lending purposes`

### Privacy Policy URL

Use a public URL pointing to `PRIVACY_POLICY.md`. If this repository is pushed to `main`, a suitable URL is:

```text
https://github.com/NgrimaldiN/extension-chrome-chess/blob/main/PRIVACY_POLICY.md
```

## Packaging

```bash
npm run check
npm run package:extension
```

The uploadable archive is generated at:

```text
dist/no-tilt-chess-v1.1.0.zip
```
