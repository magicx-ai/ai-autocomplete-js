import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The fitted layout (`data-aia-fit`, set by the core's viewportFit controller
 * when the open panel would run past the visible viewport — a phone's
 * keyboard) is CSS in each appearance copy. React and Angular run the core
 * headless, so every package ships its own copy and the four must agree: a
 * copy without it would cap the panel's height and leave the options grid
 * and the product strip each to clip on their own, with the strip cut off
 * below the cap — the bug this layout exists to fix.
 *
 * jsdom lays nothing out; the geometry (one scroll box, the strip reached by
 * scrolling past the last option, the pill bar keeping its height) was
 * checked in Chromium against the built bundle.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const APPEARANCE = {
  vanilla: "packages/vanilla/src/appearance.css",
  react: "packages/react/src/appearance.css",
  "angular shared": "packages/angular/src/lib/shared/appearance.css",
  "angular tier 1": "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
};

const FIT_SELECTORS = [
  "[data-aia-dropdown][data-aia-fit]",
  "[data-aia-dropdown][data-aia-fit] > .aia-stack",
  "[data-aia-dropdown][data-aia-fit] > .aia-stack::-webkit-scrollbar",
  "[data-aia-dropdown][data-aia-fit] > .aia-stack > *",
  "[data-aia-dropdown][data-aia-fit] .aia-grid[data-scroll]",
  "[data-aia-dropdown][data-aia-fit] [data-aia-datepicker]",
  "[data-aia-dropdown][data-aia-fit]:has([data-aia-datepicker]) [data-aia-footer]",
];

/** Declarations of the top-level rule whose selector is exactly `selector`, normalised. */
function rule(css: string, selector: string): string[] | null {
  const escaped = selector.replace(/[.[\]*>:()]/g, "\\$&");
  const m = css.match(new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^{}]*)\\}`));
  if (!m) return null;
  return m[1]
    .split(";")
    .map((d) => d.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .sort();
}

const fitRules = (file: string) =>
  Object.fromEntries(FIT_SELECTORS.map((s) => [s, rule(read(file), s)]));

describe("the fitted dropdown layout", () => {
  const vanilla = fitRules(APPEARANCE.vanilla);

  it("caps the panel, makes the stack the one scroll box and lifts the grid's own cap", () => {
    expect(vanilla["[data-aia-dropdown][data-aia-fit]"]).toContain(
      "max-height: var(--aia-dropdown-fit-height, none)",
    );
    expect(vanilla["[data-aia-dropdown][data-aia-fit] > .aia-stack"]).toEqual(
      expect.arrayContaining(["min-height: 0", "overflow-y: auto", "flex: 1 1 auto"]),
    );
    expect(vanilla["[data-aia-dropdown][data-aia-fit] .aia-grid[data-scroll]"]).toEqual(
      expect.arrayContaining(["max-height: none", "overflow: visible"]),
    );
  });

  it("keeps every section at its own height (a clipping pill bar would shrink to nothing)", () => {
    expect(vanilla["[data-aia-dropdown][data-aia-fit] > .aia-stack > *"]).toEqual([
      "flex-shrink: 0",
    ]);
  });

  // 2026-11-14: a rental-car date question in a short window showed the month
  // with its last week sliced by the panel's edge and no bottom padding. The
  // squeeze itself (rows sharing the space, 15px kept under the last week) was
  // checked in Chromium against the built bundle.
  it("lets a calendar give height back, and drops the footer while it does", () => {
    expect(vanilla["[data-aia-dropdown][data-aia-fit] [data-aia-datepicker]"]).toEqual([
      "flex-shrink: 1",
      "min-height: 0",
    ]);
    expect(
      vanilla["[data-aia-dropdown][data-aia-fit]:has([data-aia-datepicker]) [data-aia-footer]"],
    ).toEqual(["display: none"]);
  });

  it("drops the footer band, which only exists for rows sliding under the footer", () => {
    expect(vanilla["[data-aia-dropdown][data-aia-fit]"]).toEqual(
      expect.arrayContaining([
        "--aia-grid-scroll-bottom: 0px",
        "--aia-grid-overlap-bottom: 0px",
        "--aia-grid-scroll-top: 0px",
        "--aia-grid-overlap-top: 0px",
      ]),
    );
  });

  it.each(Object.entries(APPEARANCE))("is declared identically in the %s copy", (_copy, file) => {
    expect(fitRules(file)).toEqual(vanilla);
  });

  // The two-attribute selector ties the unwrapped
  // `[data-aia-dropdown][data-options-position="above"]` rule that React's and
  // Angular's shared copies carry (0,2,0), so its band overrides must come
  // after it to win — see the lessons.md entry on duplicated appearance layers.
  it.each(
    Object.entries(APPEARANCE),
  )("comes after the above-position rules in the %s copy", (_copy, file) => {
    // The classic options box's own above rules only set its unfold origin.
    const css = read(file).replace(/[^{}]*data-aia-options-style="classic"[^{}]*\{[^}]*\}/g, "");
    const fit = css.indexOf("[data-aia-dropdown][data-aia-fit] {");
    const above = css.lastIndexOf('[data-options-position="above"]');
    expect(fit).toBeGreaterThan(above);
  });
});

describe("the option scroll hint in a fitted panel", () => {
  // A fitted grid shows every row, so the "last visible row" fade would sit
  // mid-list. Each option stylesheet turns it off under data-aia-fit.
  const HINTS = {
    vanilla: [
      "packages/vanilla/src/styles.css",
      "[data-aia-fit] .magicx-aia-option--scroll-hint .magicx-aia-option-content",
    ],
    react: [
      "packages/react/src/components/SuggestionItem.module.css",
      "[data-aia-fit] .scrollHint .content",
    ],
    angular: [
      "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
      "[data-aia-fit] .aia-suggestion-item-scroll-hint .aia-suggestion-content",
    ],
  } as const;

  it.each(Object.entries(HINTS))("is cleared in the %s copy", (_pkg, [file, selector]) => {
    expect(rule(read(file), selector)).toEqual(["-webkit-mask-image: none", "mask-image: none"]);
  });
});
