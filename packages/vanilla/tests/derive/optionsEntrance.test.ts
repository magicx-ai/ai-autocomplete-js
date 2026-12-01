import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  OPTION_ENTER_FADE_MS,
  OPTION_ENTER_RISE_MS,
  OPTION_ENTER_RISE_PX,
  OPTION_ENTER_STAGGER_MS,
  optionEnterDelayMs,
  optionsEntranceDurationMs,
} from "../../src/derive/optionsEntrance";

describe("optionEnterDelayMs", () => {
  it("staggers one column by row, nearest the input first (below)", () => {
    expect([0, 1, 2, 3].map((i) => optionEnterDelayMs(i, 1, 4, "below"))).toEqual([
      0,
      OPTION_ENTER_STAGGER_MS,
      OPTION_ENTER_STAGGER_MS * 2,
      OPTION_ENTER_STAGGER_MS * 3,
    ]);
  });

  it("gives the cells of one row the same start in a two-column layout", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => optionEnterDelayMs(i, 2, 6, "below"))).toEqual([
      0,
      0,
      OPTION_ENTER_STAGGER_MS,
      OPTION_ENTER_STAGGER_MS,
      OPTION_ENTER_STAGGER_MS * 2,
      OPTION_ENTER_STAGGER_MS * 2,
    ]);
  });

  it("reverses the order when the dropdown opens above the input", () => {
    // The stack is reversed there, so the last row is the one against the input.
    expect([0, 1, 2].map((i) => optionEnterDelayMs(i, 1, 3, "above"))).toEqual([
      OPTION_ENTER_STAGGER_MS * 2,
      OPTION_ENTER_STAGGER_MS,
      0,
    ]);
    // Two columns, five options → rows of 2/2/1: the lone last cell is row 2.
    expect([0, 2, 4].map((i) => optionEnterDelayMs(i, 2, 5, "above"))).toEqual([
      OPTION_ENTER_STAGGER_MS * 2,
      OPTION_ENTER_STAGGER_MS,
      0,
    ]);
  });

  it("defaults to below and tolerates degenerate inputs", () => {
    expect(optionEnterDelayMs(2, 1, 3)).toBe(OPTION_ENTER_STAGGER_MS * 2);
    expect(optionEnterDelayMs(0, 0, 0)).toBe(0);
    expect(optionEnterDelayMs(-1, 1, 3, "above")).toBe(OPTION_ENTER_STAGGER_MS * 2);
  });
});

describe("optionsEntranceDurationMs", () => {
  it("is the last row's delay plus the rise", () => {
    expect(optionsEntranceDurationMs(1, 1)).toBe(OPTION_ENTER_RISE_MS);
    expect(optionsEntranceDurationMs(4, 1)).toBe(
      3 * OPTION_ENTER_STAGGER_MS + OPTION_ENTER_RISE_MS,
    );
    expect(optionsEntranceDurationMs(6, 2)).toBe(
      2 * OPTION_ENTER_STAGGER_MS + OPTION_ENTER_RISE_MS,
    );
    expect(optionsEntranceDurationMs(0, 1)).toBe(OPTION_ENTER_RISE_MS);
  });
});

/**
 * The numbers the stylesheets animate with must be the numbers the core
 * reasons about (the scroll arrow waits `optionsEntranceDurationMs` before it
 * trusts the grid's geometry). Read the three option rules and check.
 */
describe("the entrance constants match every stylesheet's option rule", () => {
  const ROOT = path.resolve(__dirname, "../../../..");
  // Each copy's option keyframes by name — the pill has a fade of its own.
  const copies = [
    [
      "vanilla",
      "packages/vanilla/src/styles.css",
      "magicx-aia-optionFadeIn",
      "magicx-aia-optionRiseIn",
    ],
    ["react", "packages/react/src/components/SuggestionItem.module.css", "fadeIn", "riseIn"],
    [
      "angular",
      "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
      "aiaSuggestionFadeIn",
      "aiaSuggestionRiseIn",
    ],
  ] as const;

  it.each(
    copies,
  )("%s declares the fade, rise and distance the core expects", (_label, file, fadeName, riseName) => {
    // Comments stripped first: prose about the animation must not be mistaken
    // for a declaration.
    const css = fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Both the fade and the rise run on the option's inner content, never on
    // the cell (a transformed cell would extend the grid's scrollable area,
    // and iOS drops a tap on a row whose own opacity is animating) — one
    // declaration with two layers; tests/render/optionEntranceOverflow.test.ts
    // pins the split.
    const declaration = (name: string) =>
      new RegExp(`animation:\\s*([^;]*\\b${name}\\b[^;]*);`).exec(css)?.[1] ?? "";
    const fade = declaration(fadeName);
    const rise = declaration(riseName);
    expect(fade).toContain(`${OPTION_ENTER_FADE_MS}ms`);
    expect(rise).toContain(`${OPTION_ENTER_RISE_MS}ms`);
    expect(css).toMatch(new RegExp(`translateY\\(${OPTION_ENTER_RISE_PX}px\\)`));
    expect(css).toContain("animation-delay: var(--aia-option-enter-delay, 0ms)");
  });
});
