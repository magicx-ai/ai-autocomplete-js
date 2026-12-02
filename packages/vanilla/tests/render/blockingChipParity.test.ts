import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A chip that empties the search (`custom_fields.blocking_filters`) looks like
 * every other chip: no editor stylesheet (vanilla, React or Angular Tier 1)
 * dims it. It keeps the `magicx-aia-segment--blocking` class and its "×".
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const STYLESHEETS = [
  "packages/vanilla/src/styles.css",
  "packages/react/src/AIAutocomplete.module.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
];

describe("no editor stylesheet greys out a blocking chip", () => {
  it.each(STYLESHEETS)("%s", (file) => {
    const css = read(file);
    expect(css).not.toContain("magicx-aia-segment--blocking");
    expect(css).not.toContain("--aia-blocking-chip-opacity");
  });
});
