import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

test("the store version only drops the Cold Turkey permission", () => {
  execFileSync("node", ["scripts/package.mjs"]);
  const local = readJson("manifest.json");
  const store = readJson("dist/manifest.json");

  assert.ok(local.permissions.includes("nativeMessaging"));
  assert.deepEqual(store, { ...local, permissions: ["storage", "tabs", "alarms"] });
});
