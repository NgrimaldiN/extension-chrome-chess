# No Tilt Chess Privacy Policy

Last updated: December 29, 2026

## Overview

No Tilt Chess is a Chrome extension that helps users enforce a daily defeat limit on Chess.com. Once the configured limit is reached, the extension blocks Chess.com until 7:00 the next morning.

## Data the extension accesses

No Tilt Chess only operates on `chess.com` and its subdomains.

To provide its core functionality, the extension may access:

- the username signed in on Chess.com, in order to know which side of a game is yours
- your game results, requested from Chess.com itself (`www.chess.com` and `api.chess.com`), in order to count defeats
- the end-of-game panel of the page, only to notice that a game has just finished
- the current Chess.com tab URL, in order to redirect the tab to the local cooldown page and optionally return the user to the original Chess.com page after the cooldown expires
- locally stored extension settings and state, including:
  - the configured daily defeat limit
  - the Chess.com usernames seen signed in (five at most)
  - the number of defeats counted for the current day (7:00 to 7:00)
  - the current cooldown lock state and unlock date

## How data is used

The extension uses this information only to:

- read the result of your own games on Chess.com
- count defeats toward the user's configured daily limit
- block Chess.com after the limit is reached
- display the current status, countdown, and unlock date in the popup and blocked page
- automatically restore access at 7:00 the next morning

## What the extension does not do

No Tilt Chess does not:

- collect data from sites other than `chess.com`
- require an account of its own
- send user data to the developer or to any server other than Chess.com's own
- use analytics, advertising, or tracking SDKs
- sell or transfer user data to third parties
- use user data for advertising, profiling, creditworthiness, or lending

## Storage and retention

All extension data is stored locally in the browser using Chrome extension storage.

The extension stores:

- the daily defeat limit and the Chess.com usernames until the extension is removed
- the current-day defeat counter until the day changes, at 7:00
- the cooldown lock state until 7:00 the next morning

No Tilt Chess does not maintain a remote database of user activity or page content.

## User control

Users can stop data access by:

- disabling or uninstalling the extension
- clearing the extension's stored data through Chrome's extension tools
- avoiding Chess.com pages while the extension is installed

## Cold Turkey bridge

The version installed by hand from GitHub can also ask Cold Turkey Blocker, on the same computer, to lock Chess.com. It sends the time the lock ends, nothing else. The Chrome Web Store version does not have this feature.

## Contact

Project page:

- https://github.com/NgrimaldiN/extension-chrome-chess
