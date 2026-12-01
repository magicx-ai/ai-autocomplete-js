import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The token endpoint returns `expires_at` in Unix seconds, and
 * `AccessTokenResult.expiresAt` is Unix milliseconds. A README sample that
 * passes `expires_at` straight through makes every token look expired, so the
 * SDK fetches a new one before each request. All three READMEs did that until
 * they multiplied by 1000; this keeps any of them from going back.
 *
 * It lives in vanilla's suite because Angular's test tsconfig has no Node
 * types, the same reason the other packaging tests do.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const PACKAGES = ["vanilla", "react", "angular"];

/** `expiresAt: expires_at` with no unit conversion after it. */
const RAW_SECONDS = /expiresAt:\s*expires_at\b(?!\s*\*\s*1000)/;

describe("README token samples", () => {
  for (const pkg of PACKAGES) {
    const readme = fs.readFileSync(path.join(ROOT, "packages", pkg, "README.md"), "utf8");

    it(`${pkg} converts expires_at from seconds to milliseconds`, () => {
      const offending = readme.split("\n").filter((line) => RAW_SECONDS.test(line));
      expect(offending).toEqual([]);
      expect(readme).toContain("expiresAt: expires_at * 1000");
    });
  }
});
