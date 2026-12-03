#!/usr/bin/env node
// Checks the script-tag build after tsup: the file the CDN fields name exists,
// and loading it in a DOM puts the SDK on window.MagicxAIAutocomplete.
// Runs as part of `build`, so a broken browser build fails CI before publish.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, "package.json"), "utf8"));

const failures = [];
for (const field of ["unpkg", "jsdelivr"]) {
  const target = manifest[field];
  if (!target) {
    failures.push(`package.json has no "${field}" field`);
    continue;
  }
  if (!fs.existsSync(path.join(packageDir, target))) {
    failures.push(`"${field}" names ${target}, which the build did not write`);
  }
}

const browserFile = manifest.jsdelivr && path.join(packageDir, manifest.jsdelivr);
if (browserFile && fs.existsSync(browserFile)) {
  // Load it as a <script> tag, the way a page does: a strict-mode eval would keep its top-level var local.
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { runScripts: "dangerously" });
  const script = dom.window.document.createElement("script");
  script.textContent = fs.readFileSync(browserFile, "utf8");
  dom.window.document.body.appendChild(script);
  const sdk = dom.window.MagicxAIAutocomplete;
  if (!sdk) {
    failures.push("loading the browser build sets no window.MagicxAIAutocomplete");
  } else if (typeof sdk.AIAutocomplete !== "function") {
    failures.push("window.MagicxAIAutocomplete.AIAutocomplete is not a class");
  }
}

if (failures.length > 0) {
  for (const failure of failures) process.stderr.write(`browser build: ${failure}\n`);
  process.exit(1);
}
process.stdout.write(
  `browser build: ${manifest.jsdelivr} exposes window.MagicxAIAutocomplete.AIAutocomplete\n`,
);
