import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `packages/vanilla/src/utils/endpoints.ts` is the one place that names the
 * hosts the SDK sends requests to and derives URLs from the suggestion
 * endpoint, so every endpoint stays replaceable through `apiConfig`. This scans
 * the source of all three packages for anything that would bypass it:
 *
 * - a hosted-service hostname (`*.ai-autocomplete.com`) — the hosts the SDK
 *   contacts. Other URLs in the source are not requests the SDK makes (SVG
 *   namespaces, documentation links, the footer's attribution link);
 * - a URL built by rewriting the `/suggest` path segment with a regular
 *   expression. String-based handling (`.replace("/suggest", …)`,
 *   `endsWith("/suggest")`) is not caught: matching quoted `/suggest` would flag
 *   the many doc comments that name the route; review keeps those out.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const SOURCE_DIRS = ["packages/vanilla/src", "packages/react/src", "packages/angular/src"];
const ENDPOINTS_FILE = "packages/vanilla/src/utils/endpoints.ts";

const HOSTED_HOST = /\b[a-z0-9.-]*ai-autocomplete\.com\b/;
const SUGGEST_REWRITE = /replace\(\s*\/[^/\n]*suggest|\\\/suggest/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx|css|html)$/.test(entry.name) ? [rel] : [];
  });
}

function offendingLines(pattern: RegExp): string[] {
  return SOURCE_DIRS.flatMap(sourceFiles)
    .filter((file) => file !== ENDPOINTS_FILE)
    .flatMap((file) =>
      fs
        .readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
    );
}

describe("endpoints live in one file", () => {
  it("finds the file it guards", () => {
    expect(fs.existsSync(path.join(ROOT, ENDPOINTS_FILE))).toBe(true);
    expect(fs.readFileSync(path.join(ROOT, ENDPOINTS_FILE), "utf8")).toMatch(HOSTED_HOST);
  });

  it("names no hosted-service host anywhere else", () => {
    expect(offendingLines(HOSTED_HOST)).toEqual([]);
  });

  it("derives no URL from the /suggest segment anywhere else", () => {
    expect(offendingLines(SUGGEST_REWRITE)).toEqual([]);
  });
});
