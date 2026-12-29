import { buildPopupViewModel } from "../shared/ui-state.js";
import { hasNativeBridge } from "../shared/native-bridge.js";

const DAILY_DEFEAT_LIMIT_SELECT_ID = "daily-defeat-limit";
const LIMIT_NOTE_ID = "limit-note";
const MAX_DAILY_DEFEAT_LIMIT = 10;

function applyViewModel(viewModel) {
  document.body.dataset.state = viewModel.bodyState;

  document.getElementById("status-chip").textContent = viewModel.chipLabel;
  document.getElementById("hero-accent").textContent = viewModel.accentLabel;
  document.getElementById("status-title").textContent = viewModel.title;
  document.getElementById("status-copy").textContent = viewModel.copy;
  document.getElementById("status-value").textContent = viewModel.statusValue;
  document.getElementById("unlock-value").textContent = viewModel.unlockValue;
}

function formatDefeatOptionLabel(value) {
  return value === 1 ? "1 defeat" : `${value} defeats`;
}

function buildLimitNote(status) {
  const todayDefeatCount = status?.todayDefeatCount ?? 0;
  const dailyDefeatLimit = status?.dailyDefeatLimit ?? 1;
  const pending = status?.pendingDailyDefeatLimit;

  if (!status?.isLimitConfigured) {
    const lossNote = todayDefeatCount > 0
      ? ` You already have ${formatDefeatOptionLabel(todayDefeatCount)} today, so it starts at ${todayDefeatCount + 1}.`
      : "";

    return `Your first choice applies now. Later changes wait until the next day.${lossNote}`;
  }

  if (pending) {
    return `Today stays at ${formatDefeatOptionLabel(dailyDefeatLimit)}. ${formatDefeatOptionLabel(pending.value)} from tomorrow.`;
  }

  return "Changes apply from tomorrow.";
}

function applyLimitControl(status) {
  const select = document.getElementById(DAILY_DEFEAT_LIMIT_SELECT_ID);
  const note = document.getElementById(LIMIT_NOTE_ID);
  const minimumEditableDailyDefeatLimit =
    status?.minimumEditableDailyDefeatLimit ?? 1;
  const selectedLimit = Math.max(
    minimumEditableDailyDefeatLimit,
    status?.pendingDailyDefeatLimit?.value ?? status?.dailyDefeatLimit ?? 1,
  );

  select.replaceChildren();

  // Nothing is saved until a change event fires, so an unconfigured install
  // must not look like it already has a limit.
  if (!status?.isLimitConfigured) {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a limit";
    placeholder.disabled = true;
    select.append(placeholder);
  }

  for (
    let optionValue = minimumEditableDailyDefeatLimit;
    optionValue <= MAX_DAILY_DEFEAT_LIMIT;
    optionValue += 1
  ) {
    const option = document.createElement("option");
    option.value = String(optionValue);
    option.textContent = formatDefeatOptionLabel(optionValue);
    select.append(option);
  }

  select.value = status?.isLimitConfigured ? String(selectedLimit) : "";
  select.disabled = !status?.canEditDailyDefeatLimit;
  note.textContent = buildLimitNote(status);
}

function applyTrackedAccounts(status) {
  const usernames = status?.trackedUsernames ?? [];

  document.getElementById("account-value").textContent = usernames.length
    ? usernames.join(", ")
    : "Open Chess.com while signed in";
}

async function renderColdTurkeyStatus() {
  if (!hasNativeBridge(chrome.runtime.getManifest())) {
    return;
  }

  document.getElementById("cold-turkey-row").hidden = false;

  // Asking Cold Turkey takes a few seconds, so this fills in after the rest.
  const response = await chrome.runtime.sendMessage({ type: "GET_COLD_TURKEY_STATUS" });

  document.getElementById("cold-turkey-value").textContent =
    response?.label ?? "Not connected";
}

async function renderPopup() {
  const status = await chrome.runtime.sendMessage({ type: "GET_LOCK_STATUS" });
  applyViewModel(buildPopupViewModel(status));
  applyLimitControl(status);
  applyTrackedAccounts(status);
  void renderColdTurkeyStatus();
}

document.getElementById(DAILY_DEFEAT_LIMIT_SELECT_ID).addEventListener("change", async (event) => {
  const response = await chrome.runtime.sendMessage({
    type: "SET_DAILY_DEFEAT_LIMIT",
    dailyDefeatLimit: Number(event.currentTarget.value),
  });

  applyViewModel(buildPopupViewModel(response));
  applyLimitControl(response);
});

void renderPopup();
