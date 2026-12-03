#!/usr/bin/env node
// Tarball sanity check for the Angular package + its vanilla dep.
//
// Builds both packages, packs them into npm tarballs, and verifies:
//   - dist/package.json's exports paths all exist inside the tarball
//   - no absolute paths (/Users/, /home/, C:\\) leaked into any bundled file
//   - tarball size is reasonable
//   - the FESM bundles parse as valid ES modules
//
// Runs in CI to catch packaging regressions before publish. Pure Node — no
// dependencies beyond what's already installed.

import { execFileSync, execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

// ===== CLI plumbing =====

const FAIL = "\x1b[31m✗\x1b[0m";
const PASS = "\x1b[32m✓\x1b[0m";
let failures = 0;
// Temp dirs created by extractTarball — cleaned up at the end on success,
// preserved on failure so a developer can inspect the extracted contents.
const extractedDirs = [];
function ok(msg) {
  console.log(`  ${PASS} ${msg}`);
}
function fail(msg) {
  console.log(`  ${FAIL} ${msg}`);
  failures++;
}
function section(name) {
  console.log(`\n${name}`);
}

// ===== Helpers =====

const TARBALL_BUDGETS = {
  // gzipped sizes — generous enough that legitimate growth fits, tight
  // enough that an accidental "ship the whole node_modules" gets caught.
  // Numbers come from measuring the current artifacts + ~30% headroom.
  //
  // Both re-baselined off fresh measurements when the datepicker landed, at the
  // ~30% headroom this table is specified against — not nudged past the number
  // that failed. Measured then: vanilla 323.8 KB, angular 335.9 KB.
  //
  // The previous pair (330 KB each) had already been squeezed to ~2% and ~-2%
  // headroom respectively, which is how a single feature tripped it. Most of
  // each tarball is sourcemap `sourcesContent` — the full source, comments
  // included, embedded once per output format — so a change ships roughly 2x
  // its source growth here while the executable output barely moves. That makes
  // a tight budget trip on documentation and comments rather than on bloat,
  // which is not what this check is for.
  //
  // When one of these fails: measure the fresh artifact and re-baseline off it
  // if the growth is legitimate. Do not nudge the number to just above whatever
  // failed — that is how the headroom got eaten twice already.
  //
  // Vanilla re-baselined again when the footer-attribution guard landed:
  // main had reached 569.5 KB of the 570 KB budget (the shared-text chip fix),
  // and the guard's +5.3 KB — nearly all sourcemap sourcesContent — tipped it.
  // Measured then: 574.8 KB; 750 KB is that plus ~30%.
  //
  // Angular re-baselined when dropdown scroll containment landed: main sat
  // right at the 440 KB budget, and the dropdown's containScroll wiring (+~1 KB,
  // nearly all comments carried into sourcesContent) tipped it. Measured then:
  // 441.1 KB; 575 KB is that plus ~30%.
  //
  // Vanilla re-baselined again when multi_select questions landed: the branch
  // measured 750.4 KB against the 750 KB budget. Most growth was sourcemap
  // sourcesContent. Measured then: 750.4 KB, 975 KB is that plus ~30%.
  //
  // Angular re-baselined again when the location search field landed: a new
  // component (field, results, focus hand-off) in all three output formats,
  // plus its sourcesContent. Measured then: 583.9 KB; 760 KB is that plus ~30%.
  //
  // Vanilla re-baselined again when the submit progress spinner landed: main
  // had already passed the 975 KB budget at 975.1 KB, and the hand-off hold
  // (the busy states, their listeners and docs, mostly carried into
  // sourcesContent) added 22 KB. Measured then: 997.1 KB; 1300 KB is that
  // plus ~30%.
  //
  // Vanilla re-baselined again when the script-tag build landed: a fourth
  // output, dist/index.global.js (399 KB), plus its sourcemap (1.2 MB, mostly
  // sourcesContent). Measured then: 1553.1 KB; 2025 KB is that plus ~30%.
  "@magicx-eng/ai-autocomplete-vanilla": 2025 * 1024,
  "@magicx-eng/ai-autocomplete-angular": 760 * 1024,
};

function packPackage(pkgName) {
  // pnpm pack respects publishConfig.directory, so the resulting tarball
  // contains the same files npm publish would upload. execFileSync (array
  // args, no shell) keeps paths with spaces — e.g. a macOS home dir — from
  // breaking the command or opening a shell-injection vector.
  const stdout = execFileSync(
    "pnpm",
    ["--filter", pkgName, "pack", "--pack-destination", REPO_ROOT],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  return resolvePackedTarball(stdout, REPO_ROOT, pkgName);
}

/**
 * Extract the produced tarball path from `pnpm pack` output.
 *
 * pnpm prints the tarball name (sometimes an absolute path) on its own line,
 * but the exact format isn't a stable contract. Rather than trust a single
 * loose regex match against the whole output, we take the *last* whitespace-
 * delimited token ending in `.tgz`, strip any directory portion with
 * `path.basename`, resolve it against the known pack-destination, and confirm
 * the file actually exists. That way a format change (extra lines, an absolute
 * path) fails loudly instead of silently resolving the wrong file.
 */
function resolvePackedTarball(stdout, destDir, pkgName) {
  const tgzTokens = stdout.split(/\s+/).filter((t) => t.endsWith(".tgz"));
  const last = tgzTokens.at(-1);
  if (!last) {
    throw new Error(`pnpm pack did not print a tarball name for ${pkgName}:\n${stdout}`);
  }
  const tarballPath = path.resolve(destDir, path.basename(last));
  if (!fs.existsSync(tarballPath)) {
    throw new Error(`pnpm pack reported "${last}" but ${tarballPath} does not exist`);
  }
  return tarballPath;
}

function extractTarball(tarballPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-tar-"));
  extractedDirs.push(dir);
  execFileSync("tar", ["-xzf", tarballPath, "-C", dir], { stdio: "inherit" });
  return path.join(dir, "package");
}

function fileSize(p) {
  return fs.statSync(p).size;
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

// ===== Per-package checks =====

function checkExportsPathsExist(rootDir, pkgJson) {
  if (!pkgJson.exports) return;
  for (const [subpath, conditions] of Object.entries(pkgJson.exports)) {
    if (typeof conditions !== "object" || conditions === null) continue;
    for (const [cond, relPath] of Object.entries(conditions)) {
      if (typeof relPath !== "string") continue;
      const abs = path.join(rootDir, relPath);
      if (fs.existsSync(abs)) {
        ok(`exports["${subpath}"].${cond} → ${relPath}`);
      } else {
        fail(`exports["${subpath}"].${cond} → ${relPath} (file missing in tarball)`);
      }
    }
  }
}

function checkLegacyEntryFields(rootDir, pkgJson) {
  for (const field of ["main", "module", "typings", "types", "fesm2020", "fesm2015", "esm2020"]) {
    const value = pkgJson[field];
    if (typeof value !== "string") continue;
    const abs = path.join(rootDir, value);
    if (fs.existsSync(abs)) ok(`${field}: ${value}`);
    else fail(`${field}: ${value} (file missing in tarball)`);
  }
}

// Binary/asset extensions that should never be scanned as text. Reading these
// as UTF-8 yields garbage (and could false-positive the path regexes). Source
// maps (.map) are intentionally NOT here — they're text and we want to catch
// absolute paths that leak into them.
const BINARY_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".bmp",
  ".avif",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".wasm",
  ".gz",
  ".br",
  ".zip",
]);

function checkNoAbsolutePaths(rootDir) {
  const offenders = [];
  for (const file of walkFiles(rootDir)) {
    if (BINARY_EXTS.has(path.extname(file).toLowerCase())) continue;
    const buf = fs.readFileSync(file);
    // Defensively skip anything binary that slipped past the extension list:
    // a NUL byte in the first 8 KB is a reliable "this isn't text" signal and
    // avoids both decode garbage and accidental false positives.
    if (buf.subarray(0, 8192).includes(0)) continue;
    const content = buf.toString("utf8");
    if (
      /\/Users\/[^/]+\//.test(content) ||
      /\/home\/[^/]+\//.test(content) ||
      /[A-Z]:\\Users\\/.test(content)
    ) {
      offenders.push(path.relative(rootDir, file));
    }
  }
  if (offenders.length === 0) {
    ok("no absolute /Users, /home, or C:\\Users\\ paths in tarball contents");
  } else {
    for (const o of offenders) fail(`absolute path leaked in ${o}`);
  }
}

function checkTarballSize(tarballPath, pkgName) {
  const size = fileSize(tarballPath);
  const budget = TARBALL_BUDGETS[pkgName];
  if (!budget) {
    ok(`tarball size: ${(size / 1024).toFixed(1)} KB (no budget defined)`);
    return;
  }
  if (size <= budget) {
    ok(`tarball size: ${(size / 1024).toFixed(1)} KB (budget: ${(budget / 1024).toFixed(0)} KB)`);
  } else {
    fail(
      `tarball size: ${(size / 1024).toFixed(1)} KB exceeds budget ${(budget / 1024).toFixed(0)} KB`,
    );
  }
}

function checkFesmParsesAsModule(rootDir, pkgJson) {
  // Dedupe — Angular's `module`/`fesm2015`/`fesm2020` often point at the
  // same physical file under different aliases.
  const rels = new Set(
    [pkgJson.fesm2020, pkgJson.fesm2015, pkgJson.module]
      .filter((v) => typeof v === "string")
      .map((v) => v.replace(/^\.\//, "")),
  );
  for (const rel of rels) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    // `node --check <file>` validates syntax only — won't follow imports.
    // Catches malformed output before we ship the bundle to a consumer.
    const result = spawnSync("node", ["--check", abs]);
    if (result.status === 0) {
      ok(`${rel} parses as a valid ES module`);
    } else {
      fail(`${rel} failed node --check:\n${result.stderr.toString()}`);
    }
  }
}

function smokeTestPackage(pkgName) {
  section(`\n=== ${pkgName} ===`);
  const tarball = packPackage(pkgName);
  checkTarballSize(tarball, pkgName);

  const rootDir = extractTarball(tarball);
  const pkgJsonPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgJsonPath)) {
    fail("package.json missing at tarball root");
    return tarball;
  }
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  ok(`package.json: ${pkgJson.name}@${pkgJson.version}`);

  checkLegacyEntryFields(rootDir, pkgJson);
  checkExportsPathsExist(rootDir, pkgJson);
  checkNoAbsolutePaths(rootDir);
  checkFesmParsesAsModule(rootDir, pkgJson);

  return tarball;
}

// ===== Main =====

console.log("== Tarball sanity check ==");

// Skip the build when the caller already built both packages (the combined
// `pnpm smoke:angular` script does this once, then sets SMOKE_SKIP_BUILD so
// this script and the consumer script don't each re-run the slow ng-packagr
// build). Running this script on its own still builds.
if (process.env.SMOKE_SKIP_BUILD) {
  console.log("\nSkipping build (SMOKE_SKIP_BUILD set) — using existing dist/.");
} else {
  console.log("\nBuilding packages…");
  execSync("pnpm --filter @magicx-eng/ai-autocomplete-vanilla build", {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  execSync("pnpm --filter @magicx-eng/ai-autocomplete-angular build", {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
}

const producedTarballs = [];
for (const pkg of ["@magicx-eng/ai-autocomplete-vanilla", "@magicx-eng/ai-autocomplete-angular"]) {
  producedTarballs.push(smokeTestPackage(pkg));
}

// Clean up the tarballs we created at repo root (always).
for (const t of producedTarballs) {
  try {
    fs.unlinkSync(t);
  } catch {
    /* best-effort */
  }
}

// Clean up the temp extraction dirs only on success — on failure, leave them
// in place so a developer can inspect the extracted tarball contents. (`tar`
// extracts under os.tmpdir(); the OS won't reliably reap these on macOS or a
// long-running dev box, so we remove them ourselves.)
if (failures === 0) {
  for (const dir of extractedDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }
} else if (extractedDirs.length > 0) {
  console.log(`\nExtracted tarballs left for inspection:\n  ${extractedDirs.join("\n  ")}`);
}

console.log(
  `\n${failures === 0 ? "\x1b[32m✔ All sanity checks passed\x1b[0m" : `\x1b[31m✗ ${failures} check(s) failed\x1b[0m`}`,
);
process.exit(failures === 0 ? 0 : 1);
