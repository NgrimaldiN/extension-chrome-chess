import test from "node:test";
import assert from "node:assert/strict";

import {
  buildArchiveUrls,
  buildCallbackUrl,
  parseGameRef,
  selectLossIdsOnDate,
  summarizeArchiveGame,
  summarizeCallbackGame,
} from "../src/shared/chess-games.js";

// Shapes copied from real api.chess.com and /callback responses, trimmed.
function archiveGame({ id, endTime, white, black }) {
  return {
    url: `https://www.chess.com/game/live/${id}`,
    end_time: endTime,
    time_class: "bullet",
    rated: true,
    white,
    black,
  };
}

function callbackGame({ id, endTime, colorOfWinner, top, bottom }) {
  return {
    game: {
      id: Number(id),
      isFinished: true,
      colorOfWinner,
      endTime,
      isRated: true,
    },
    players: { top, bottom },
  };
}

// 2026-10-16 15:19:05 in Paris.
const AFTERNOON = 1792156745;

test("parseGameRef reads live and daily game ids", () => {
  assert.deepEqual(parseGameRef("https://www.chess.com/game/live/185422195566"), {
    kind: "live",
    id: "185422195566",
  });
  assert.deepEqual(parseGameRef("https://www.chess.com/game/daily/123?tab=review"), {
    kind: "daily",
    id: "123",
  });
  assert.deepEqual(parseGameRef("https://www.chess.com/game/987"), { kind: "live", id: "987" });
  assert.equal(parseGameRef("https://www.chess.com/play/online"), null);
  assert.equal(parseGameRef("https://www.chess.com/analysis/game/live/1"), null);
  assert.equal(parseGameRef("not a url"), null);
});

test("buildCallbackUrl targets the per-game endpoint", () => {
  assert.equal(
    buildCallbackUrl({ kind: "live", id: "42" }),
    "https://www.chess.com/callback/live/game/42",
  );
});

test("summarizeArchiveGame treats checkmated, timeout and abandoned as defeats", () => {
  for (const result of ["checkmated", "timeout", "resigned", "abandoned"]) {
    assert.equal(
      summarizeArchiveGame(
        archiveGame({
          id: "1",
          endTime: AFTERNOON,
          white: { username: "MyAccount", result },
          black: { username: "rival", result: "win" },
        }),
        ["myaccount"],
      ).outcome,
      "loss",
      result,
    );
  }
});

test("summarizeArchiveGame finds the tracked account on either side", () => {
  assert.deepEqual(
    summarizeArchiveGame(
      archiveGame({
        id: "7",
        endTime: AFTERNOON,
        white: { username: "rival", result: "win" },
        black: { username: "MyAccount", result: "checkmated" },
      }),
      ["MYACCOUNT"],
    ),
    { id: "7", endTime: AFTERNOON, outcome: "loss" },
  );
});

test("summarizeArchiveGame keeps wins and draws out of the defeat count", () => {
  const win = archiveGame({
    id: "1",
    endTime: AFTERNOON,
    white: { username: "MyAccount", result: "win" },
    black: { username: "rival", result: "abandoned" },
  });
  const draw = archiveGame({
    id: "2",
    endTime: AFTERNOON,
    white: { username: "MyAccount", result: "repetition" },
    black: { username: "rival", result: "repetition" },
  });

  assert.equal(summarizeArchiveGame(win, ["myaccount"]).outcome, "win");
  assert.equal(summarizeArchiveGame(draw, ["myaccount"]).outcome, "draw");
});

test("summarizeArchiveGame ignores games of other players", () => {
  assert.equal(
    summarizeArchiveGame(
      archiveGame({
        id: "1",
        endTime: AFTERNOON,
        white: { username: "a", result: "checkmated" },
        black: { username: "b", result: "win" },
      }),
      ["myaccount"],
    ),
    null,
  );
});

test("summarizeCallbackGame uses the winner color, not the board side", () => {
  const top = { username: "rival", color: "white" };
  const bottom = { username: "MyAccount", color: "black" };

  assert.equal(
    summarizeCallbackGame(
      callbackGame({ id: "9", endTime: AFTERNOON, colorOfWinner: "white", top, bottom }),
      ["myaccount"],
    ).outcome,
    "loss",
  );
  assert.equal(
    summarizeCallbackGame(
      callbackGame({ id: "9", endTime: AFTERNOON, colorOfWinner: "black", top, bottom }),
      ["myaccount"],
    ).outcome,
    "win",
  );
  assert.equal(
    summarizeCallbackGame(
      callbackGame({ id: "9", endTime: AFTERNOON, colorOfWinner: null, top, bottom }),
      ["myaccount"],
    ).outcome,
    "draw",
  );
});

test("summarizeCallbackGame ignores unfinished games and spectated games", () => {
  const unfinished = callbackGame({
    id: "9",
    endTime: AFTERNOON,
    colorOfWinner: null,
    top: { username: "rival", color: "white" },
    bottom: { username: "MyAccount", color: "black" },
  });
  unfinished.game.isFinished = false;

  const spectated = callbackGame({
    id: "9",
    endTime: AFTERNOON,
    colorOfWinner: "white",
    top: { username: "a", color: "white" },
    bottom: { username: "b", color: "black" },
  });

  assert.equal(summarizeCallbackGame(unfinished, ["myaccount"]), null);
  assert.equal(summarizeCallbackGame(spectated, ["myaccount"]), null);
});

test("selectLossIdsOnDate keeps today's defeats only, once each", () => {
  const yesterday = AFTERNOON - 24 * 60 * 60;

  assert.deepEqual(
    selectLossIdsOnDate(
      [
        { id: "1", endTime: AFTERNOON, outcome: "loss" },
        { id: "1", endTime: AFTERNOON, outcome: "loss" },
        { id: "2", endTime: AFTERNOON, outcome: "win" },
        { id: "3", endTime: yesterday, outcome: "loss" },
        null,
      ],
      "2026-10-16",
    ),
    ["1"],
  );
});

test("buildArchiveUrls also fetches the previous month at the start of a month", () => {
  // Chess.com filed a game that ended on Oct 1 at 08:55 in Paris in the
  // September archive, so the first hours of a month need both archives.
  assert.deepEqual(buildArchiveUrls("MyAccount", new Date(2026, 9, 1, 9, 0, 0)), [
    "https://api.chess.com/pub/player/myaccount/games/2026/09",
    "https://api.chess.com/pub/player/myaccount/games/2026/10",
  ]);
  assert.deepEqual(buildArchiveUrls("MyAccount", new Date(2026, 9, 16, 19, 0, 0)), [
    "https://api.chess.com/pub/player/myaccount/games/2026/10",
  ]);
});
