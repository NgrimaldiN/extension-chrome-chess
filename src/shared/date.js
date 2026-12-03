// A day runs from 07:00 to 07:00 local time: late-night games count toward
// the evening they belong to, and a lock lasts until the next morning.
export const DAY_START_HOUR = 7;

function pad(value) {
  return String(value).padStart(2, "0");
}

function parseDateKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function getDayStart(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);

  return new Date(year, month - 1, day, DAY_START_HOUR, 0, 0, 0);
}

export function toLocalDateKey(date = new Date()) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-");
}

// Local date fields (not a fixed millisecond offset) keep this right across
// daylight saving changes.
export function toDayKey(date = new Date()) {
  return toLocalDateKey(
    new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours() - DAY_START_HOUR,
      date.getMinutes(),
      date.getSeconds(),
    ),
  );
}

export function addDaysToDateKey(dateKey, days) {
  const date = parseDateKey(dateKey);

  date.setUTCDate(date.getUTCDate() + days);

  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
  ].join("-");
}

export function formatDateKeyForFrenchCopy(dateKey) {
  const date = parseDateKey(dateKey);

  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDateKeyForEnglishCopy(dateKey) {
  const date = parseDateKey(dateKey);

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatUnlockMomentForEnglishCopy(dateKey) {
  const day = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(parseDateKey(dateKey));

  return `${day} at ${pad(DAY_START_HOUR)}:00`;
}

export function formatCountdownUntilDateKey(dateKey, now = new Date()) {
  const unlockAt = getDayStart(dateKey);
  const remainingMs = Math.max(0, unlockAt.getTime() - now.getTime());
  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map(pad).join(":");
}
