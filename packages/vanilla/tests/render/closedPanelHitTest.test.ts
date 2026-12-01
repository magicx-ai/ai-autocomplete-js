import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The floating options box keeps the closed panel at full size, so
 * pointer-events: none on the panel alone would leave an invisible box over
 * the page that a pointer-events: auto descendant (the pill row, the scroll
 * arrow) still catches taps through, and that stays in the tab order. Closed,
 * the panel must also be visibility: hidden, flipped only once the 220ms
 * close beat and the 280ms fade have run, and visible again the moment it
 * opens. jsdom cannot evaluate transitions, so this pins the rules in all
 * three dropdown copies, and the delay overrides that keep reduced motion and
 * animations=off instant.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const DROPDOWNS = [
  {
    name: "vanilla",
    file: "packages/vanilla/src/styles.css",
    closed: ".magicx-aia-dropdown",
    open: ".magicx-aia-dropdown--visible",
  },
  {
    name: "react",
    file: "packages/react/src/AIAutocompleteDropdown.module.css",
    closed: ".dropdown",
    open: ".visible",
  },
  {
    name: "angular",
    file: "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
    closed: ".magicx-aia-dropdown",
    open: ".magicx-aia-dropdown-visible",
  },
] as const;

const APPEARANCE = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
] as const;

function read(file: string): string {
  return fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");
}

/**
 * The body of the top-level rule whose selector is exactly `selector`. The
 * lookbehind leaves the previous rule's closing brace unconsumed, so a rule
 * that directly follows another is still found.
 */
function rule(css: string, selector: string): string {
  for (const m of css.matchAll(/(?<=^|[{}])\s*([^{}@]+?)\s*\{([^{}]*)\}/g)) {
    if (m[1].trim() === selector) return m[2].trim();
  }
  throw new Error(`no rule for ${selector}`);
}

describe.each(DROPDOWNS)("closed panel hit testing ($name)", ({ file, closed, open }) => {
  const css = read(file);

  it("hides the closed panel only after its fade", () => {
    const body = rule(css, closed);
    expect(body).toContain("visibility: hidden;");
    expect(body).toMatch(/transition:[^;]*visibility 0s linear 500ms;/);
  });

  it("shows the panel at once when it opens", () => {
    const body = rule(css, open);
    expect(body).toContain("visibility: visible;");
    expect(body).toMatch(/transition:[^;]*visibility 0s;/);
  });

  it("drops the delay under reduced motion", () => {
    const blocks = css.split("@media (prefers-reduced-motion: reduce)").slice(1);
    const dropdownBlock = blocks.find(
      (b) =>
        b.slice(0, b.indexOf("} }")).includes(`${closed} {`) ||
        b.slice(0, b.indexOf("} }")).includes(`${closed},`),
    );
    expect(dropdownBlock, "reduced-motion block for the panel").toBeDefined();
    expect(dropdownBlock?.slice(0, dropdownBlock.indexOf("} }"))).toContain(
      "transition-delay: 0s;",
    );
  });
});

/**
 * The classic options box restores the old unfold, whose closed state is only
 * squashed (scaleY) and so stays in hit testing and the tab order. It keeps
 * the fix: hidden once its own 400ms fade has run, visible at once on open.
 */
describe.each(DROPDOWNS)("closed panel hit testing, classic ($name)", ({ file, closed, open }) => {
  const css = read(file);
  const classic = ':where([data-aia-options-style="classic"])';
  const scope = closed === ".dropdown" ? `:global(${classic})` : classic;

  it("hides the closed panel only after its fade", () => {
    const body = rule(css, `${scope} ${closed}`);
    expect(body).toContain("visibility: hidden;");
    expect(body).not.toContain("visibility: visible;");
    expect(body).toMatch(/transition:[^;]*visibility 0s linear 400ms;/);
  });

  it("shows the panel at once when it opens", () => {
    const body = rule(css, `${scope} ${open}`);
    expect(body).toContain("visibility: visible;");
    expect(body).toMatch(/transition:[^;]*visibility 0s;/);
  });
});

describe.each(APPEARANCE)("animations=off drops the close delay (%s)", (file) => {
  it("zeroes transition-delay", () => {
    const css = read(file);
    const at = css.indexOf(':where(.magicx-aia[data-animations="off"]) *::after {');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(css.slice(at, css.indexOf("}", at))).toContain("transition-delay: 0s !important;");
  });
});
