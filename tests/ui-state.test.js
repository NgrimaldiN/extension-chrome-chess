import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBlockedPageViewModel,
  buildPopupViewModel,
} from "../src/shared/ui-state.js";

test("buildPopupViewModel shows ready state when there is no active lock", () => {
  assert.deepEqual(buildPopupViewModel(null), {
    bodyState: "active",
    chipLabel: "Monitoring",
    title: "Ready for the next game",
    copy: "No Tilt Chess will lock Chess.com once you reach 1 defeat today.",
    statusValue: "0 of 1 defeat used",
    unlockValue: "Not locked",
    accentLabel: "Daily defeat limit",
  });
});

test("buildPopupViewModel shows lock timing when the day is locked", () => {
  assert.deepEqual(
    buildPopupViewModel({
      isLocked: true,
      unlockDateKey: "2026-03-20",
      todayDefeatCount: 2,
      dailyDefeatLimit: 2,
    }),
    {
      bodyState: "locked",
      chipLabel: "Locked",
      title: "Locked until tomorrow",
      copy: "You reached today's defeat limit. Chess.com unlocks at 07:00.",
      statusValue: "2 of 2 defeats used",
      unlockValue: "March 20 at 07:00",
      accentLabel: "Limit reached",
    },
  );
});

test("buildBlockedPageViewModel shows unlocked state and shortens the source url", () => {
  assert.deepEqual(
    buildBlockedPageViewModel({
      status: {
        isLocked: false,
        todayDefeatCount: 0,
        dailyDefeatLimit: 2,
      },
      sourceUrl: "https://www.chess.com/play/online",
    }),
    {
      bodyState: "inactive",
      chipLabel: "Ready again",
      railStatus: "Access restored",
      headline: "Chess.com is unlocked",
      copy: "The daily lock has expired. Chess.com is available again.",
      coachCopy: "Your defeat count is back to zero.",
      unlockDate: "Available now",
      unlockLabel: "No active lock",
      sessionMeter: "No lock set",
      sourceLabel: "www.chess.com/play/online",
    },
  );
});

test("buildBlockedPageViewModel shows locked state copy and formatted unlock date", () => {
  assert.deepEqual(
    buildBlockedPageViewModel({
      status: {
        isLocked: true,
        unlockDateKey: "2026-03-20",
        todayDefeatCount: 2,
        dailyDefeatLimit: 2,
      },
      sourceUrl: "",
    }),
    {
      bodyState: "locked",
      chipLabel: "Locked for today",
      railStatus: "Daily limit reached",
      headline: "Chess.com is locked for today",
      copy: "You reached today's defeat limit. Chess.com unlocks at 07:00.",
      coachCopy: "Rematches straight after a loss usually cost more than they win back.",
      unlockDate: "March 20 at 07:00",
      unlockLabel: "Back on March 20 at 07:00",
      sessionMeter: "Daily limit reached",
      sourceLabel: "chess.com",
    },
  );
});

test("buildPopupViewModel asks for a limit before one is configured", () => {
  const viewModel = buildPopupViewModel({
    isLocked: false,
    isLimitConfigured: false,
    todayDefeatCount: 2,
    dailyDefeatLimit: 1,
  });

  assert.equal(viewModel.title, "Choose a daily limit");
  assert.equal(viewModel.statusValue, "2 defeats today");
});
