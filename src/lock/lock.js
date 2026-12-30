import { countdown } from "../day.js";
import { formatReturn } from "../format.js";
import { isChessUrl } from "../games.js";

const $ = (id) => document.getElementById(id);
const from = new URLSearchParams(location.search).get("from");
const chessUrl = isChessUrl(from) ? from : "https://www.chess.com/";

function render({ defeats, unlocksAt }) {
  $("reason").textContent = `You lost ${defeats === 1 ? "1 game" : `${defeats} games`}.`;
  $("return").textContent = `Back on ${formatReturn(unlocksAt)}.`;
  $("close").onclick = async () => chrome.tabs.remove((await chrome.tabs.getCurrent()).id);

  const tick = () => {
    $("clock").textContent = countdown(unlocksAt);
    if (Date.now() >= unlocksAt) {
      location.replace(chessUrl);
    }
  };
  tick();
  document.querySelector("main").hidden = false;
  setInterval(tick, 1000);
}

const state = await chrome.runtime.sendMessage({ type: "getState" });
if (state.locked) {
  render(state);
} else {
  location.replace(chessUrl);
}
