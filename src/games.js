import { dayOf, startOf } from "./day.js";

// Any other result than these or "win" is a defeat: checkmated, resigned,
// timeout, abandoned...
const DRAWS = new Set([
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "50move",
  "timevsinsufficient",
]);

export function isChessUrl(url) {
  if (!URL.canParse(url)) {
    return false;
  }

  const { protocol, hostname } = new URL(url);
  return /^https?:$/.test(protocol) && /(^|\.)chess\.com$/.test(hostname);
}

// "/game/live/123", "/live/game/123" or "/game/123" -> { kind, id }
export function parseGameUrl(url) {
  if (!isChessUrl(url)) {
    return null;
  }

  const match = new URL(url).pathname.match(
    /^\/(?:game\/(?:(live|daily)\/)?|(live|daily)\/game\/)(\d+)(?:\/|$)/,
  );
  return match && { kind: match[1] ?? match[2] ?? "live", id: match[3] };
}

export function gameApiUrl({ kind, id }) {
  return `https://www.chess.com/callback/${kind}/game/${id}`;
}

// Chess.com files games by month in what looks like US Pacific time, so on the
// 1st a European morning is still in last month's archive.
export function archiveUrls(username, now) {
  const months = new Set();

  for (const date of [startOf(dayOf(now)), now]) {
    for (const timeZone of ["America/Los_Angeles", "UTC"]) {
      const [year, month] = date.toLocaleDateString("en-CA", { timeZone }).split("-");
      months.add(`${year}/${month}`);
    }
  }

  const player = encodeURIComponent(username.toLowerCase());
  return [...months].sort().map((month) => `https://api.chess.com/pub/player/${player}/games/${month}`);
}

export function recentGamesUrl(username) {
  const query = new URLSearchParams({ locale: "en", username, page: 1, gameResult: "", timeSort: "desc" });
  return `https://www.chess.com/callback/games/extended-archive?${query}`;
}

function findPlayer(players, usernames) {
  const mine = usernames.map((name) => name.toLowerCase());
  return players.find((player) => mine.includes(player?.username?.toLowerCase()));
}

// The two readers below return { id, endTime, lost }, or null when the game is
// unfinished or someone else's.
export function readArchivedGame(game, usernames) {
  const ref = parseGameUrl(game.url);
  const me = findPlayer([game.white, game.black], usernames);

  if (!ref || !me || !game.end_time) {
    return null;
  }

  return { id: ref.id, endTime: game.end_time, lost: me.result !== "win" && !DRAWS.has(me.result) };
}

export function readGame({ game, players }, usernames) {
  const me = findPlayer(Object.values(players ?? {}), usernames);

  if (!game?.isFinished || !me || !game.endTime) {
    return null;
  }

  const winner = game.colorOfWinner;
  return { id: String(game.id), endTime: game.endTime, lost: Boolean(winner) && winner !== me.color };
}

export function defeatsOn(day, games) {
  return games
    .filter((game) => game?.lost && dayOf(new Date(game.endTime * 1000)) === day)
    .map((game) => game.id);
}

// The recent list only gives the date a game ended, not the hour: enough to
// know which games to read, not to count them.
export function recentLosses({ data }, username, now) {
  const oldest = now.getTime() - 48 * 60 * 60 * 1000;

  return data
    .filter((game) => {
      const first = game.user1.username.toLowerCase() === username.toLowerCase();
      const result = first ? game.user1Result : game.user2Result;
      const isBot = game.isVsComputer || game.isVsCoach;
      return result === 0 && !isBot && Date.parse(game.gameEndTime) >= oldest;
    })
    .map((game) => ({ kind: game.isLive ? "live" : "daily", id: String(game.id) }));
}
