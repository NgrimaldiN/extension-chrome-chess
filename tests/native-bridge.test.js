import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { hasNativeBridge, withoutNativeBridge } from "../src/shared/native-bridge.js";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("the local install keeps the Cold Turkey bridge", () => {
  assert.equal(hasNativeBridge(manifest), true);
});

test("the store build drops only the native messaging permission", () => {
  const store = withoutNativeBridge(manifest);

  assert.equal(hasNativeBridge(store), false);
  assert.deepEqual(store.permissions, ["storage", "tabs", "alarms"]);
  assert.equal(store.version, manifest.version);
  assert.deepEqual(store.host_permissions, manifest.host_permissions);
});
