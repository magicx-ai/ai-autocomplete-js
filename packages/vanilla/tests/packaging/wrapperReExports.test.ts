import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guards a packaging trap that is invisible to every other check.
 *
 * ng-packagr's flat bundles drop a bare `export { x } from "<external package>"`.
 * The name still lands in the generated `.d.ts`, so consumer code typechecks and
 * editors autocomplete it — but the symbol is absent from `fesm2020`, which is
 * what the Angular package's `exports` map resolves by default, and is
 * `undefined` at runtime. `buildSubmitResult` and `withSkippedParams` shipped
 * that way and were documented in the README the whole time.
 *
 * Binding through a local `const` forces the symbol into the bundle.
 *
 * This lives in vanilla's suite because Angular's test tsconfig has no Node
 * types (it is a browser library) so it cannot read files — the same reason the
 * cross-package stylesheet parity tests live here. It asserts on the source
 * rather than on `dist/`, because CI builds *after* it tests, so a
 * bundle-reading check would pass against a stale or missing build.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const ANGULAR_PUBLIC_API = fs.readFileSync(
  path.join(ROOT, "packages/angular/src/public-api.ts"),
  "utf8",
);

/** Values the Angular package re-exports from vanilla, and its README documents. */
const RE_EXPORTED_VALUES = [
  "buildSubmitResult",
  "withSkippedParams",
  "cellDay",
  "cellIso",
  "formatDate",
  "isoDate",
  "monthLabel",
  "parseDate",
  "parseLooseDate",
  "WEEKDAY_LABELS",
  "DATE_RANGE_META_END",
  "DATE_RANGE_META_START",
  "dateCellMarks",
  "formatDateRange",
  "parseLooseDateRange",
  "selectedRangeFor",
  "visibleDateRange",
  "PRODUCT_PATH_PREFIX",
  "productFromMatchedItem",
  "productsFromCustomFields",
];

describe("Angular's re-exports survive ng-packagr's flat bundle", () => {
  it("never re-exports a value straight from the vanilla package", () => {
    const reExports =
      ANGULAR_PUBLIC_API.match(
        /export\s+(?:type\s+)?\{[^}]*\}\s*from\s*["']@magicx-eng\/ai-autocomplete-vanilla["']/g,
      ) ?? [];
    // `export type { … } from` is fine — types are erased and the .d.ts keeps them.
    const valueReExports = reExports.filter((m) => !/^export\s+type/.test(m));
    expect(valueReExports).toEqual([]);
  });

  it("binds every re-exported value through a local const", () => {
    for (const name of RE_EXPORTED_VALUES) {
      expect(ANGULAR_PUBLIC_API).toContain(`export const ${name} = _${name};`);
    }
  });
});
