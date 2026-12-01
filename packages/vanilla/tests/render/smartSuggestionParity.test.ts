import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Smart Suggestion header and the typed-match highlight ship as three
 * hand-maintained copies (vanilla BEM classes, React CSS modules, Angular
 * prefixed globals). This compares them with each package's names mapped onto
 * vanilla's, so a declaration, keyframe stop or media block changed in one copy
 * fails here. See productStripParity.test.ts for the same check on the strip.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

const COPIES = [
  {
    name: "vanilla",
    header: read("packages/vanilla/src/styles.css"),
    match: read("packages/vanilla/src/styles.css"),
    names: [] as [string, string][],
  },
  {
    name: "React",
    header: read("packages/react/src/components/ParamPill.module.css"),
    match: read("packages/react/src/components/SuggestionItem.module.css"),
    names: [
      [":global(.aia-sparkle-large)", ".aia-sparkle-large"],
      [":global(.aia-sparkle-small)", ".aia-sparkle-small"],
      [".smartText", ".magicx-aia-smart-suggestion-text"],
      [".smartSparkle", ".magicx-aia-smart-suggestion-sparkle"],
      [".skeleton", ".magicx-aia-pill[data-aia-loading]"],
      [".pill", ".magicx-aia-pill"],
      ["smartSuggestion-", "magicx-aia-smart-suggestion-"],
      [".match", ".magicx-aia-option-match"],
    ] as [string, string][],
  },
  {
    name: "Angular",
    header: read("packages/angular/src/lib/internal/pill-list/pill-list.component.css"),
    match: read("packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css"),
    names: [
      [".aia-smart-suggestion-text", ".magicx-aia-smart-suggestion-text"],
      [".aia-smart-suggestion-sparkle", ".magicx-aia-smart-suggestion-sparkle"],
      [".aia-pill-skeleton", ".magicx-aia-pill[data-aia-loading]"],
      [".aia-pill", ".magicx-aia-pill"],
      ["aiaSmartSuggestion-", "magicx-aia-smart-suggestion-"],
      [".aia-suggestion-match", ".magicx-aia-option-match"],
    ] as [string, string][],
  },
];

/** From the header's comment to the end of its forced-colors block. */
function headerBlock(css: string): string {
  const start = css.indexOf("/* Smart Suggestion header");
  const forced = css.indexOf("@media (forced-colors: active)", start);
  if (start === -1 || forced === -1) throw new Error("no Smart Suggestion block");
  return css.slice(start, css.indexOf("\n}\n", forced) + 2);
}

/** The match rule, from its comment to its closing brace. */
function matchBlock(css: string): string {
  const start = css.indexOf("/* The part of a completion the typed text matches");
  if (start === -1) throw new Error("no match rule");
  return css.slice(start, css.indexOf("}", start) + 1);
}

/** The half-built syllable rule, from its comment to its closing brace. */
function partialMatchBlock(css: string): string {
  const start = css.indexOf("/* A half-built syllable");
  if (start === -1) throw new Error("no partial match rule");
  return css.slice(start, css.indexOf("}", start) + 1);
}

/** Comments dropped, whitespace collapsed, each package's names mapped onto vanilla's. */
function normalise(css: string, names: [string, string][]): string {
  let out = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [from, to] of names) out = out.split(from).join(`\u0000${to}\u0000`);
  return out.split("\u0000").join("").replace(/\s+/g, " ").trim();
}

describe("Smart Suggestion stylesheets stay in sync across the three packages", () => {
  const [vanilla, ...others] = COPIES;

  for (const copy of others) {
    it(`${copy.name} header rules match vanilla`, () => {
      expect(normalise(headerBlock(copy.header), copy.names)).toBe(
        normalise(headerBlock(vanilla.header), vanilla.names),
      );
    });

    it(`${copy.name} match rule matches vanilla`, () => {
      expect(normalise(matchBlock(copy.match), copy.names)).toBe(
        normalise(matchBlock(vanilla.match), vanilla.names),
      );
    });

    it(`${copy.name} partial match rule matches vanilla`, () => {
      expect(normalise(partialMatchBlock(copy.match), copy.names)).toBe(
        normalise(partialMatchBlock(vanilla.match), vanilla.names),
      );
    });
  }

  it("draws a half-built syllable in the match colour at the partial opacity", () => {
    expect(normalise(partialMatchBlock(vanilla.match), [])).toBe(
      ".magicx-aia-option-match:where([data-aia-match-partial]) { opacity: var(--aia-option-match-partial-opacity, 0.45); }",
    );
  });

  // Regression: forced colours drop the background-clip text paint, and the
  // transparent fill then hid the header's text entirely.
  it("draws the header text plainly under forced colours", () => {
    expect(normalise(headerBlock(vanilla.header), [])).toContain(
      "@media (forced-colors: active) { .magicx-aia-smart-suggestion-text { background: none; -webkit-text-fill-color: currentColor; animation: none; } }",
    );
  });
});
