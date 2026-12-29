import { countdown } from "../day.js";
import { formatDefeats, formatTime } from "../format.js";
import { isChessUrl } from "../games.js";

const $ = (id) => document.getElementById(id);
const from = new URLSearchParams(location.search).get("from");
const chessUrl = isChessUrl(from) ? from : "https://www.chess.com/";

function renderLocked({ defeats, unlocksAt }) {
  $("title").textContent = "Locked for today";
  $("reason").textContent = `${formatDefeats(defeats)}. Back at ${formatTime(unlocksAt)}.`;
  $("action").textContent = "Close tab";
  $("action").onclick = async () => chrome.tabs.remove((await chrome.tabs.getCurrent()).id);

  const tick = () => {
    $("clock").textContent = countdown(unlocksAt);
    if (Date.now() >= unlocksAt) {
      location.replace(chessUrl);
    }
  };
  tick();
  setInterval(tick, 1000);
}

function renderUnlocked() {
  $("title").textContent = "Unlocked";
  $("reason").textContent = "New day, back to zero.";
  $("clock").hidden = true;
  $("action").textContent = "Play";
  $("action").classList.add("primary");
  $("action").onclick = () => location.replace(chessUrl);
}

const state = await chrome.runtime.sendMessage({ type: "getState" });
if (state.locked) {
  renderLocked(state);
} else {
  renderUnlocked();
}
