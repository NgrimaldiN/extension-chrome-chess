// Builds the Chrome Web Store zip in dist/.
import { execFileSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const zip = `no-tilt-chess-v${manifest.version}.zip`;

// Cold Turkey needs a script installed by hand, so the store version drops it.
manifest.permissions = manifest.permissions.filter((name) => name !== "nativeMessaging");

rmSync("dist", { recursive: true, force: true });
cpSync("src", "dist/src", { recursive: true });
cpSync("assets/fonts", "dist/assets/fonts", { recursive: true });
for (const size of [16, 32, 48, 128]) {
  cpSync(`assets/icons/icon-${size}.png`, `dist/assets/icons/icon-${size}.png`);
}
writeFileSync("dist/manifest.json", JSON.stringify(manifest, null, 2));

execFileSync("python3", ["-m", "zipfile", "-c", zip, "manifest.json", "src", "assets"], { cwd: "dist" });
console.log(`dist/${zip}`);
