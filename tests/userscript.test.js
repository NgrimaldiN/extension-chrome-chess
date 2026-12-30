import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const PATH = "safari/no-tilt-chess.user.js";

test("the iPhone script is up to date with its sources", () => {
  const committed = readFileSync(PATH, "utf8");
  execFileSync("node", ["scripts/userscript.mjs"]);
  const built = readFileSync(PATH, "utf8");

  assert.equal(built, committed, "run npm run userscript");
  assert.doesNotMatch(built, /^(import|export) |__ICON__|__CSS__/m);
});
