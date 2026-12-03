import { getDayStart, toDayKey } from "./date.js";

// Chess.com reports one result per side. Anything that is not a win or a draw
// (checkmated, resigned, timeout, abandoned, ...) is a defeat for that side.
const DRAW_RESULTS = new Set([
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "50move",
  "timevsinsufficient",
]);

const GAME_PATH_PATTERN = /^\/game\/(?:(live|daily)\/)?(\d+)(?:\/|$)/;

// Monthly archives appear to be bucketed in US Pacific time, so the start of a
// European day can live in the previous month's archive.
const ARCHIVE_TIME_ZONES = ["America/Los_Angeles", "UTC"];

export function normalizeUsername(username) {
  return typeof username === "string" ? username.trim().toLowerCase() : "";
}

function findTrackedSide(sides, usernames) {
  const trackedUsernames = new Set(usernames.map(normalizeUsername).filter(Boolean));

  return sides.find((side) => trackedUsernames.has(normalizeUsername(side?.username))) ?? null;
}

export function parseGameRef(url) {
  try {
    const parsedUrl = new URL(url);
    const match = parsedUrl.pathname.match(GAME_PATH_PATTERN);

    if (!match) {
      return null;
    }

    return {
      kind: match[1] ?? "live",
      id: match[2],
    };
  } catch {
    return null;
  }
}

export function buildCallbackUrl(gameRef) {
  return `https://www.chess.com/callback/${gameRef.kind}/game/${gameRef.id}`;
}

function formatArchiveMonth(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );

  return `${parts.year}/${parts.month}`;
}

export function buildArchiveUrls(username, now = new Date()) {
  const dayStart = getDayStart(toDayKey(now));
  const months = new Set();

  for (const timeZone of ARCHIVE_TIME_ZONES) {
    months.add(formatArchiveMonth(dayStart, timeZone));
    months.add(formatArchiveMonth(now, timeZone));
  }

  const safeUsername = encodeURIComponent(normalizeUsername(username));

  return [...months]
    .sort()
    .map((month) => `https://api.chess.com/pub/player/${safeUsername}/games/${month}`);
}

function outcomeFromResult(result) {
  if (result === "win") {
    return "win";
  }

  if (DRAW_RESULTS.has(result)) {
    return "draw";
  }

  return "loss";
}

// Game object from https://api.chess.com/pub/player/{user}/games/{yyyy}/{mm}
export function summarizeArchiveGame(game, usernames = []) {
  const gameRef = parseGameRef(game?.url ?? "");
  const side = findTrackedSide([game?.white, game?.black], usernames);

  if (!gameRef || !side || !Number.isFinite(game?.end_time)) {
    return null;
  }

  return {
    id: gameRef.id,
    endTime: game.end_time,
    outcome: outcomeFromResult(side.result),
  };
}

// Payload from https://www.chess.com/callback/{live|daily}/game/{id}
export function summarizeCallbackGame(payload, usernames = []) {
  const game = payload?.game;
  const side = findTrackedSide(Object.values(payload?.players ?? {}), usernames);

  if (!game?.isFinished || !side || !Number.isFinite(game.endTime)) {
    return null;
  }

  let outcome = "draw";

  if (game.colorOfWinner) {
    outcome = game.colorOfWinner === side.color ? "win" : "loss";
  }

  return {
    id: String(game.id),
    endTime: game.endTime,
    outcome,
  };
}

export function selectLossIdsOnDate(summaries = [], dateKey) {
  const lossIds = summaries
    .filter(Boolean)
    .filter((summary) => summary.outcome === "loss")
    .filter((summary) => toDayKey(new Date(summary.endTime * 1000)) === dateKey)
    .map((summary) => summary.id);

  return [...new Set(lossIds)];
}
