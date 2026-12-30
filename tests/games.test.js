import assert from "node:assert/strict";
import test from "node:test";

import {
  archiveUrls,
  defeatsOn,
  gameApiUrl,
  isChessUrl,
  parseGameUrl,
  readArchivedGame,
  readGame,
  recentLosses,
} from "../src/games.js";

process.env.TZ = "Europe/Paris";

// Shapes copied from real Chess.com answers, trimmed.
const endTime = 1792156745; // 2026-10-16 15:19:05 in Paris
const archived = (white, black) => ({
  url: "https://www.chess.com/game/live/7",
  end_time: endTime,
  white,
  black,
});
const live = (game, top = "rival", bottom = "MyAccount") => ({
  game: { id: 9, isFinished: true, endTime, ...game },
  players: { top: { username: top, color: "white" }, bottom: { username: bottom, color: "black" } },
});

test("isChessUrl accepts chess.com and its subdomains only", () => {
  assert.equal(isChessUrl("https://chess.com"), true);
  assert.equal(isChessUrl("https://www.chess.com/play"), true);
  assert.equal(isChessUrl("https://support.chess.com/article"), true);
  assert.equal(isChessUrl("https://lichess.org"), false);
  assert.equal(isChessUrl("https://notchess.com"), false);
  assert.equal(isChessUrl("https://chess.com.evil.org"), false);
  assert.equal(isChessUrl("https://evil.org/?chess.com"), false);
  assert.equal(isChessUrl("chrome-extension://abc/src/lock/lock.html"), false);
  assert.equal(isChessUrl(undefined), false);
});

test("parseGameUrl reads live and daily games", () => {
  assert.deepEqual(parseGameUrl("https://www.chess.com/game/live/185422195566"), {
    kind: "live",
    id: "185422195566",
  });
  assert.deepEqual(parseGameUrl("https://www.chess.com/game/daily/123?tab=review"), {
    kind: "daily",
    id: "123",
  });
  assert.deepEqual(parseGameUrl("https://www.chess.com/game/987"), { kind: "live", id: "987" });
  assert.deepEqual(parseGameUrl("https://www.chess.com/live/game/987"), { kind: "live", id: "987" });
  assert.deepEqual(parseGameUrl("https://www.chess.com/daily/game/5"), { kind: "daily", id: "5" });
  assert.equal(parseGameUrl("https://www.chess.com/play/online"), null);
  assert.equal(parseGameUrl("https://www.chess.com/analysis/game/live/1"), null);
  assert.equal(parseGameUrl("not a url"), null);
  assert.equal(parseGameUrl(null), null);
});

test("gameApiUrl points to one game", () => {
  assert.equal(
    gameApiUrl({ kind: "live", id: "42" }),
    "https://www.chess.com/callback/live/game/42",
  );
});

test("archived games: every way to lose is a defeat", () => {
  for (const result of ["checkmated", "timeout", "resigned", "abandoned"]) {
    const game = archived({ username: "MyAccount", result }, { username: "rival", result: "win" });
    assert.deepEqual(readArchivedGame(game, ["myaccount"]), { id: "7", endTime, lost: true }, result);
  }
});

test("archived games: wins and draws are not", () => {
  for (const [mine, theirs] of [["win", "abandoned"], ["repetition", "repetition"]]) {
    const game = archived(
      { username: "rival", result: theirs },
      { username: "MyAccount", result: mine },
    );
    assert.equal(readArchivedGame(game, ["MYACCOUNT"]).lost, false);
  }
});

test("archived games of other players are ignored", () => {
  const game = archived({ username: "a", result: "checkmated" }, { username: "b", result: "win" });
  assert.equal(readArchivedGame(game, ["myaccount"]), null);
});

test("live games: the winner's colour decides", () => {
  assert.deepEqual(readGame(live({ colorOfWinner: "white" }), ["myaccount"]), {
    id: "9",
    endTime,
    lost: true,
  });
  assert.equal(readGame(live({ colorOfWinner: "black" }), ["myaccount"]).lost, false);
  assert.equal(readGame(live({ colorOfWinner: null }), ["myaccount"]).lost, false);
});

test("live games: unfinished and watched games are ignored", () => {
  assert.equal(readGame(live({ isFinished: false }), ["myaccount"]), null);
  assert.equal(readGame(live({ colorOfWinner: "white" }, "a", "b"), ["myaccount"]), null);
});

test("defeatsOn keeps that day's defeats", () => {
  const games = [
    { id: "1", endTime, lost: true },
    { id: "2", endTime, lost: false },
    { id: "3", endTime: endTime - 24 * 3600, lost: true },
    null,
  ];
  assert.deepEqual(defeatsOn("2026-10-16", games), ["1"]);
});

test("archiveUrls adds last month on the first morning of a month", () => {
  // A game that ended on 1 October at 08:55 in Paris was in the September archive.
  assert.deepEqual(archiveUrls("MyAccount", new Date(2026, 9, 1, 9)), [
    "https://api.chess.com/pub/player/myaccount/games/2026/09",
    "https://api.chess.com/pub/player/myaccount/games/2026/10",
  ]);
  assert.deepEqual(archiveUrls("MyAccount", new Date(2026, 9, 16, 19)), [
    "https://api.chess.com/pub/player/myaccount/games/2026/10",
  ]);
});

test("recentLosses keeps my recent defeats against people", () => {
  const now = new Date("2026-12-30T16:00:00+01:00");
  const game = (id, extra) => ({
    id,
    isLive: true,
    gameEndTime: "Dec 30, 2026",
    user1: { username: "rival" },
    user2: { username: "MyAccount" },
    user1Result: 1,
    user2Result: 0,
    ...extra,
  });
  const data = [
    game(1),
    game(2, { isLive: false }),
    game(3, { user1Result: 0, user2Result: 1 }),
    game(4, { user1Result: 0.5, user2Result: 0.5 }),
    game(5, { isVsComputer: true }),
    game(6, { gameEndTime: "Dec 27, 2026" }),
  ];

  assert.deepEqual(recentLosses({ data }, "myaccount", now), [
    { kind: "live", id: "1" },
    { kind: "daily", id: "2" },
  ]);
});
