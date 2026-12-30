export function formatLosses(n) {
  return n === 1 ? "1 loss" : `${n} losses`;
}

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// "Thursday, December 31 at 7:00"
export function formatReturn(ms) {
  const date = new Date(ms).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return `${date} at ${formatTime(ms)}`;
}

// "Thursday 7:00"
export function formatShortReturn(ms) {
  return `${new Date(ms).toLocaleDateString("en-US", { weekday: "long" })} ${formatTime(ms)}`;
}
