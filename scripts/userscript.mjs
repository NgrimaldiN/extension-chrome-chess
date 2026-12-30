// Builds safari/no-tilt-chess.user.js, the single file the iPhone installs.
import { readFileSync, writeFileSync } from "node:fs";

const VERSION = "1.1.0";
const RAW = "https://raw.githubusercontent.com/NgrimaldiN/extension-chrome-chess/main/safari";
const read = (path) => readFileSync(path, "utf8").trim();

const header = `// ==UserScript==
// @name         No Tilt Chess
// @description  Set a limit on the number of losses per day. Once you reach it, Chess.com is locked until 7:00.
// @version      ${VERSION}
// @match        https://www.chess.com/*
// @updateURL    ${RAW}/no-tilt-chess.meta.js
// @downloadURL  ${RAW}/no-tilt-chess.user.js
// @run-at       document-end
// @noframes
// ==/UserScript==
`;

// The shared modules have no names in common, so they can live side by side.
const shared = ["day", "format", "games", "limit"]
  .map((name) => read(`src/${name}.js`))
  .join("\n\n")
  .replace(/^import [\s\S]*?;\n/gm, "")
  .replace(/^export /gm, "");

const main = read("safari/main.js")
  .replace("__ICON__", () => read("assets/icons/icon.svg"))
  .replace("__CSS__", () => read("safari/style.css"));

writeFileSync("safari/no-tilt-chess.meta.js", header);
writeFileSync(
  "safari/no-tilt-chess.user.js",
  `${header}
// Built by scripts/userscript.mjs from src/ and safari/main.js: edit those.
(() => {
"use strict";

${shared}

${main}
})();
`,
);
