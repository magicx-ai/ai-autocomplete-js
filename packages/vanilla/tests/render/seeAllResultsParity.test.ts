import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The "See all results" button (`seeAllResults`) is drawn by vanilla's Tier 1
 * and React's `<AIAutocomplete>`, each from its own stylesheet. This pins the
 * two copies to the same declarations, so the button cannot drift between
 * packages. Angular draws no such button yet.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

const VANILLA = read("packages/vanilla/src/styles.css");
const REACT = read("packages/react/src/AIAutocompleteDropdown.module.css");

/** The declarations of the first rule whose selector is exactly `selector`, sorted. */
function rule(css: string, selector: string): string[] {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for selector: ${selector}`);
  const open = css.indexOf("{", at);
  return css
    .slice(open + 1, css.indexOf("}", open))
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .sort();
}

/** A keyframes block's body, whitespace-normalised. */
function keyframes(css: string, name: string): string {
  const at = css.indexOf(`@keyframes ${name} {`);
  if (at < 0) throw new Error(`no keyframes: ${name}`);
  let depth = 0;
  for (let i = css.indexOf("{", at); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", at) + 1, i).trim();
  }
  throw new Error(`unclosed keyframes: ${name}`);
}

const PARTS = [
  { key: "row", vanilla: ".magicx-aia-see-all-row", react: ".seeAllRow" },
  { key: "button", vanilla: ".magicx-aia-see-all", react: ".seeAll" },
  { key: "button hover", vanilla: ".magicx-aia-see-all:hover", react: ".seeAll:hover" },
  {
    key: "Done beside it",
    vanilla:
      ".magicx-aia-dropdown:has(> .aia-stack > [data-aia-see-all]) .magicx-aia-multi-done:not(:hover)",
    react: ".dropdown:has([data-aia-see-all]) .multiDone:not(:hover)",
  },
];

describe("See all results: vanilla and React stylesheets match", () => {
  it.each(PARTS)("$key", ({ vanilla, react }) => {
    expect(rule(REACT, react)).toEqual(rule(VANILLA, vanilla));
  });

  // Vanilla shares one loading rule with the products and Done (pinned in
  // AIAutocomplete.seeAllResults.test.ts); React writes its own.
  it("fades out while the next answer loads, inert", () => {
    expect(rule(REACT, ".dropdown[data-aia-loading] [data-aia-see-all]")).toEqual([
      "animation: seeAllLoadingOut 160ms ease-in forwards",
      "pointer-events: none",
    ]);
    expect(keyframes(REACT, "seeAllLoadingOut")).toBe(keyframes(VANILLA, "magicx-aia-loading-out"));
  });

  it("fades back in when the answer arrives", () => {
    expect(rule(REACT, ".dropdown:not([data-aia-loading]) [data-aia-see-all]")).toEqual([
      "animation: seeAllFadeIn 160ms ease-out",
    ]);
    expect(keyframes(REACT, "seeAllFadeIn")).toBe(keyframes(VANILLA, "magicx-aia-fadeIn"));
  });

  // The spinner beside the label while a submit is in progress. React's copy
  // names its own keyframes (a CSS module scopes them per file).
  it("spins the same arc beside the label while a submit is in progress", () => {
    const react = rule(REACT, '.seeAll:where([data-aia-see-all-state="busy"])::after');
    const vanilla = rule(
      VANILLA,
      '.magicx-aia-see-all:where([data-aia-see-all-state="busy"])::after',
    );
    expect(react.map((d) => d.replace("seeAllSpin", "magicx-aia-product-cart-spin"))).toEqual(
      vanilla,
    );
    expect(react).toContain("animation: seeAllSpin 0.8s linear infinite");
    expect(keyframes(REACT, "seeAllSpin")).toBe(keyframes(VANILLA, "magicx-aia-product-cart-spin"));
  });

  it("turns the spinner slower under reduced motion in both", () => {
    const reduced = (css: string, selector: string) =>
      css
        .split("@media (prefers-reduced-motion: reduce) {")
        .slice(1)
        .some((block) => block.startsWith(` ${selector} { animation-duration: 2s; }`));
    expect(
      reduced(VANILLA, '.magicx-aia-see-all:where([data-aia-see-all-state="busy"])::after'),
    ).toBe(true);
    expect(reduced(REACT, '.seeAll:where([data-aia-see-all-state="busy"])::after')).toBe(true);
  });
});
