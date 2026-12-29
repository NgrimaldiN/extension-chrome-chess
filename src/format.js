export function formatDefeats(n) {
  return n === 1 ? "1 defeat" : `${n} defeats`;
}

export function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
