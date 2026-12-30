import { formatDefeats, formatTime } from "../format.js";
import { lowestFirstLimit, MAX_LIMIT } from "../limit.js";

const $ = (id) => document.getElementById(id);

function statusText({ locked, unlocksAt, usernames }) {
  if (locked) {
    return `Locked until ${formatTime(unlocksAt)}`;
  }
  return usernames.length ? "Defeats today" : "Sign in to Chess.com to start";
}

function noteText({ chosen, limit, nextLimit }) {
  if (!chosen) {
    return `Until you choose, ${formatDefeats(limit)} locks Chess.com.`;
  }
  return nextLimit ? `${limit} today, ${nextLimit} from tomorrow.` : "Changes apply tomorrow.";
}

function render(state) {
  const { chosen, defeats, limit, nextLimit, usernames } = state;

  $("account").textContent = usernames.join(", ");
  $("status").textContent = statusText(state);
  $("count").textContent = `${defeats} / ${limit}`;
  $("note").textContent = noteText(state);

  $("pips").replaceChildren(
    ...Array.from({ length: limit }, (_, i) => {
      const pip = document.createElement("i");
      pip.classList.toggle("lost", i < defeats);
      return pip;
    }),
  );

  const select = $("limit");
  select.classList.toggle("primary", !chosen);
  select.replaceChildren();
  if (!chosen) {
    select.add(new Option("Choose a limit", ""));
    select.options[0].disabled = true;
  }
  for (let n = chosen ? 1 : lowestFirstLimit(defeats); n <= MAX_LIMIT; n += 1) {
    select.add(new Option(formatDefeats(n), n));
  }
  select.value = chosen ? (nextLimit ?? limit) : "";
}

$("limit").addEventListener("change", async ({ target }) => {
  render(await chrome.runtime.sendMessage({ type: "setLimit", value: Number(target.value) }));
});

const state = await chrome.runtime.sendMessage({ type: "getState" });
render(state);

if (state.hasColdTurkey) {
  const row = $("cold-turkey");
  row.hidden = false;
  // Cold Turkey takes a few seconds to answer.
  const connected = await chrome.runtime.sendMessage({ type: "getColdTurkey" });
  row.lastElementChild.textContent = connected ? "Connected" : "Not connected";
}
