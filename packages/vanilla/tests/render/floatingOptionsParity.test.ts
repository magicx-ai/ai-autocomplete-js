import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The "Floating options box" block (no footer, one-label header with "skip" at
 * its trailing edge, roomier rows) ships in all four appearance copies
 * CLAUDE.md lists: vanilla, React, Angular shared and Angular Tier 1. They
 * must stay identical, so this compares the block itself, from its opening
 * comment to its end marker.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const COPIES = {
  vanilla: "packages/vanilla/src/appearance.css",
  react: "packages/react/src/appearance.css",
  angularShared: "packages/angular/src/lib/shared/appearance.css",
  angularTier1: "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
} as const;

const START = "/* Floating options box (2026-11).";
const END = "/* End floating options box. */";

function block(file: string): string {
  const css = fs.readFileSync(path.join(ROOT, file), "utf8");
  const start = css.indexOf(START);
  const end = css.indexOf(END);
  expect(start, `${file} is missing the floating options block`).toBeGreaterThanOrEqual(0);
  expect(end, `${file} is missing the floating options end marker`).toBeGreaterThan(start);
  return css.slice(start, end).replace(/\s+/g, " ").trim();
}

/** The body of the rule whose selector (whitespace-normalized) is `selector`. */
function rule(css: string, selector: string): string | undefined {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1]
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (sel === selector) return m[2].replace(/\s+/g, " ").trim();
  }
  return undefined;
}

const VANILLA = block(COPIES.vanilla);

describe("floating options box parity", () => {
  for (const [name, file] of Object.entries(COPIES)) {
    it(`${name} carries the same block as vanilla`, () => {
      expect(block(file)).toBe(VANILLA);
    });
  }

  it("leaves a Smart Suggestion header in its flex layout", () => {
    const active = "[data-aia-dropdown] [data-aia-pillbar] [data-aia-pill][data-aia-pill-active]";
    // The shared active-pill rule sets type only, never display.
    expect(rule(VANILLA, active)).not.toMatch(/display/);
    expect(rule(VANILLA, `${active}:not([data-aia-smart-suggestion])`)).toBe(
      "display: inline-block;",
    );
    expect(rule(VANILLA, `${active}:not([data-aia-smart-suggestion])::first-letter`)).toBe(
      "text-transform: uppercase;",
    );
    expect(rule(VANILLA, `${active}::first-letter`)).toBeUndefined();
  });

  it("reads the live label at full strength without outranking the pill's fades", () => {
    const active = "[data-aia-dropdown] [data-aia-pillbar] [data-aia-pill][data-aia-pill-active]";
    // A plain declaration, winning by specificity: an !important opacity would
    // outrank the pill's entrance fade and a loading chip's skeleton fades.
    expect(rule(VANILLA, active)).toMatch(/(^|; )opacity: 1;/);
    expect(rule(VANILLA, `${active}:not([data-aia-loading])`)).toBeUndefined();
    expect(VANILLA).not.toMatch(/opacity:[^;]*!important/);
  });

  it("sets the positional opacity ramp as a custom property in every package", () => {
    // The pill's own rule reads the ramp, so the active-pill rule above can
    // override it by specificity alone.
    const pillRules = {
      vanilla: ["packages/vanilla/src/styles.css", ".magicx-aia-pill"],
      react: ["packages/react/src/components/ParamPill.module.css", ".pill"],
      angular: ["packages/angular/src/lib/internal/pill-list/pill-list.component.css", ".aia-pill"],
    } as const;
    for (const [name, [file, selector]] of Object.entries(pillRules)) {
      const css = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(rule(css, selector), name).toMatch(/opacity: var\(--aia-pill-opacity, 1\);/);
    }
    const inline = {
      vanilla: [
        "packages/vanilla/src/render/renderPills.ts",
        'style.setProperty("--aia-pill-opacity"',
      ],
      react: [
        "packages/react/src/components/ParamPill.tsx",
        '"--aia-pill-opacity": PARAM_PILL_OPACITY',
      ],
      angular: [
        "packages/angular/src/lib/internal/pill-list/pill-list.component.html",
        '[style.--aia-pill-opacity]="pillOpacity(i)"',
      ],
    } as const;
    for (const [name, [file, needle]] of Object.entries(inline)) {
      const src = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(src, name).toContain(needle);
      expect(src, name).not.toMatch(/style\.opacity|\[style\.opacity\]|\{ opacity:/);
    }
  });

  it("shows one loading placeholder for the one header label", () => {
    expect(
      rule(
        VANILLA,
        "[data-aia-dropdown] [data-aia-pillbar] [data-aia-pill-skeleton] ~ [data-aia-pill-skeleton]",
      ),
    ).toBe("display: none;");
  });
});

describe("dropdown parameter label padding", () => {
  it.each(
    Object.entries(COPIES),
  )("%s gives the header label the scaled block padding", (_, file) => {
    const css = fs.readFileSync(path.join(ROOT, file), "utf8");
    // Each copy names the label its own way: .magicx-aia-pill (vanilla),
    // [data-aia-pill] (React, whose class is hashed), .aia-pill (Angular).
    const body = [".magicx-aia-pill", "[data-aia-pill]", ".aia-pill"]
      .map((label) => rule(css, `[data-aia-dropdown] [data-aia-pillbar] ${label}`))
      .find((b) => b !== undefined);
    expect(body, `${file} has no dropdown pillbar label rule`).toBeDefined();
    expect(body).toContain("padding-block: 5px;");
  });
});
