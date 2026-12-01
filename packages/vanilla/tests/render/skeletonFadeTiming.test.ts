import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The core holds the faded loading rows mounted for what is left of the
 * fade (SKELETON_FADE_MS in AIAutocomplete.ts) before the response's options
 * replace them. A shorter hold than the stylesheets' fade swaps the rows out
 * while their text is still visible, so the numbers must match.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

const SHEETS = [
  "packages/vanilla/src/styles.css",
  "packages/react/src/components/SuggestionItem.module.css",
  "packages/react/src/components/ParamPill.module.css",
  "packages/react/src/components/ProductStrip.module.css",
  "packages/react/src/AIAutocompleteDropdown.module.css",
  "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
  "packages/angular/src/lib/internal/pill-list/pill-list.component.css",
  "packages/angular/src/lib/internal/product-strip/product-strip.component.css",
  "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
];

describe("loading fade timing", () => {
  const hold = Number(
    read("packages/vanilla/src/AIAutocomplete.ts").match(/const SKELETON_FADE_MS = (\d+);/)?.[1],
  );

  it.each(SHEETS)("%s fades loading rows over SKELETON_FADE_MS", (file) => {
    const fades = [...read(file).matchAll(/animation:\s*[\w-]*[lL]oading-?[oO]ut (\d+)ms/g)].map(
      (m) => Number(m[1]),
    );
    expect(fades.length).toBeGreaterThan(0);
    for (const ms of fades) expect(ms).toBe(hold);
  });

  it.each([
    "packages/vanilla/src/styles.css",
    "packages/react/src/AIAutocompleteDropdown.module.css",
    "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
  ])("%s fades the disabled skip button over SKELETON_FADE_MS", (file) => {
    // The skip button's transition list ends with its opacity fade.
    const fade = read(file).match(/background-color 150ms ease-out,\s*opacity (\d+)ms ease-out;/);
    expect(fade).not.toBeNull();
    expect(Number(fade?.[1])).toBe(hold);
  });
});
