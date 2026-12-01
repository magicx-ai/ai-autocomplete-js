import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every published package carries the repository's MIT license. npm always
 * packs a `LICENSE` that sits beside a package's `package.json`, whatever its
 * `files` list says, so vanilla and React only need the copy to exist. Angular
 * publishes from ng-packagr's `dist/`, which gets the file only through the
 * `assets` list in `ng-package.json`.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const PACKAGES = ["vanilla", "react", "angular"];

describe("the license ships with every package", () => {
  const license = read("LICENSE");

  it("the root license is MIT", () => {
    expect(license.startsWith("MIT License")).toBe(true);
  });

  it.each(PACKAGES)("packages/%s/LICENSE matches the root license", (pkg) => {
    expect(read(`packages/${pkg}/LICENSE`)).toBe(license);
  });

  it.each(PACKAGES)("packages/%s/package.json says MIT", (pkg) => {
    expect(JSON.parse(read(`packages/${pkg}/package.json`)).license).toBe("MIT");
  });

  it("ng-packagr copies LICENSE into the Angular package's dist", () => {
    const ngPackage = JSON.parse(read("packages/angular/ng-package.json"));
    expect(ngPackage.assets).toContain("LICENSE");
  });
});
