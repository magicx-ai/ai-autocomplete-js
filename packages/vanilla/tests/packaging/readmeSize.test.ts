import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guards what each package shows on its npm page.
 *
 * The npm registry keeps the first 65,536 characters of a README and drops
 * the rest without an error. All three READMEs were 68,000 to 73,000
 * characters, so their last sections never reached npm, and every check
 * stayed green. The fix moved the product strip and datepicker guides into a
 * `REFERENCE.md` per package, which the README links to on unpkg.
 *
 * That fix has two ways to come undone silently:
 *
 * 1. A README grows back past the cut-off. The budget is in UTF-8 bytes,
 *    which are never fewer than the characters the registry counts, and it
 *    sits below 65,536 so the test fails while there is still room to move
 *    another section out.
 * 2. `REFERENCE.md` stops shipping. vanilla and react publish only what their
 *    `files` array lists; angular publishes ng-packagr's `dist/`, which holds
 *    only the `assets` that `ng-package.json` names. Drop either entry and
 *    every README link to `REFERENCE.md` is dead on npm.
 *
 * Fitting whole also put text on npm that the cut-off used to hide: the
 * vanilla and react READMEs ended "Private package. All rights reserved."
 * beside the MIT license npm reads from `package.json`. The last block keeps
 * each README's License section in line with its manifest: it must open by
 * naming that license.
 *
 * Like its siblings, this reads the source tree rather than `dist/` or a
 * tarball, because CI builds after it tests.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

const PACKAGES = ["vanilla", "react", "angular"] as const;

/** Where the npm registry cuts a README off, in characters. */
const REGISTRY_README_LIMIT = 65_536;
/** The most a README may weigh here, in UTF-8 bytes. */
const README_BUDGET_BYTES = 60_000;

describe("each package's README fits on npm", () => {
  it("keeps the budget under the registry's cut-off", () => {
    expect(README_BUDGET_BYTES).toBeLessThan(REGISTRY_README_LIMIT);
  });

  for (const pkg of PACKAGES) {
    it(`packages/${pkg}/README.md stays within ${README_BUDGET_BYTES} bytes`, () => {
      const bytes = Buffer.byteLength(read(`packages/${pkg}/README.md`), "utf8");
      expect(bytes).toBeLessThanOrEqual(README_BUDGET_BYTES);
    });
  }
});

describe("each package ships the REFERENCE.md its README links to", () => {
  for (const pkg of PACKAGES) {
    it(`packages/${pkg}/REFERENCE.md exists and is not empty`, () => {
      expect(read(`packages/${pkg}/REFERENCE.md`).trim()).not.toBe("");
    });

    it(`packages/${pkg}/README.md links its own package's REFERENCE.md`, () => {
      const links =
        read(`packages/${pkg}/README.md`).match(/https:\/\/unpkg\.com\/[^)\s]*REFERENCE\.md/g) ??
        [];
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(link).toBe(`https://unpkg.com/@magicx-eng/ai-autocomplete-${pkg}/REFERENCE.md`);
      }
    });
  }

  for (const pkg of ["vanilla", "react"] as const) {
    it(`packages/${pkg}/package.json lists REFERENCE.md in "files"`, () => {
      const manifest = JSON.parse(read(`packages/${pkg}/package.json`));
      expect(manifest.files).toContain("REFERENCE.md");
    });
  }

  it('packages/angular/ng-package.json lists REFERENCE.md in "assets"', () => {
    const config = JSON.parse(read("packages/angular/ng-package.json"));
    expect(config.assets).toContain("REFERENCE.md");
  });
});

describe("each package's README states the license its package.json declares", () => {
  for (const pkg of PACKAGES) {
    it(`packages/${pkg}/README.md's License section names the manifest's license`, () => {
      const { license } = JSON.parse(read(`packages/${pkg}/package.json`));
      const after = read(`packages/${pkg}/README.md`).split(/^## License$/m)[1];
      expect(after).toBeDefined();
      const section = (after ?? "").split(/^#/m)[0];
      // The section opens by naming the manifest's license, and grants nothing
      // that contradicts it.
      expect(section).toMatch(
        new RegExp(
          `^\\s*The SDK in this repository is licensed under the \\[${license} License\\]`,
        ),
      );
      expect(section).not.toMatch(/all rights reserved/i);
    });
  }
});
