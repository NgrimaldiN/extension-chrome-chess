// A day runs from 07:00 to 07:00, so a game lost at 1 a.m. belongs to the
// evening before and a lock always lasts until the morning.
export const DAY_START_HOUR = 7;

const pad = (n) => String(n).padStart(2, "0");

const format = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function dayOf(date) {
  const shifted = new Date(date);
  shifted.setHours(date.getHours() - DAY_START_HOUR);
  return format(shifted);
}

export function startOf(day) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date, DAY_START_HOUR);
}

export function dayAfter(day) {
  const date = startOf(day);
  date.setDate(date.getDate() + 1);
  return format(date);
}

export function countdown(until, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((n) => pad(Math.floor(n)))
    .join(":");
}
