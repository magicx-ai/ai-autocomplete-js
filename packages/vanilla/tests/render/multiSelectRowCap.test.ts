import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The three-row cap is CSS only, and the rule lives in four stylesheets that
// have to agree (vanilla, React, and Angular's two copies).
const PACKAGES = path.resolve(__dirname, "../../..");
const SHEETS = [
  "vanilla/src/appearance.css",
  "react/src/appearance.css",
  "angular/src/lib/shared/appearance.css",
  "angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
];
const squash = (css: string) => css.replace(/\s+/g, " ");
// Three rows plus the consumer's peek (--aia-option-peek, default 0; max()
// keeps a negative from shrinking the list below its three rows). The
// planned cap carries no peek when every option fits, so min() still picks it
// for a list of three or fewer.
const CAP =
  "max-height: min( var(--aia-grid-max-height, 120px), calc((3 + max(0, var(--aia-option-peek, 0))) * var(--aia-option-row-height, 37px)) );";

describe.each(SHEETS)("multi-select row cap in %s", (sheet) => {
  const css = squash(fs.readFileSync(path.join(PACKAGES, sheet), "utf8"));

  it("caps a multi-select grid at three rows", () => {
    expect(css).toContain(
      `[data-aia-dropdown][aria-multiselectable="true"] .aia-grid[data-scroll] { ${CAP} }`,
    );
  });

  it("adds the peek to every three-row cap, the classic copies included", () => {
    expect(css).not.toContain("calc(3 * var(--aia-option-row-height");
    expect(css.split(CAP).length - 1).toBe(4);
  });

  it("keeps the grid its own scroll box when the panel is fitted to the viewport", () => {
    const fitted =
      '[data-aia-dropdown][data-aia-fit][aria-multiselectable="true"] .aia-grid[data-scroll] {';
    const at = css.indexOf(fitted);
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).toContain(CAP);
    expect(rule).toContain("overflow-y: auto;");
    expect(rule).toContain("flex-shrink: 1;");
    // After the general fitted rule, which it has to beat on source order too.
    expect(at).toBeGreaterThan(
      css.indexOf("[data-aia-dropdown][data-aia-fit] .aia-grid[data-scroll] {"),
    );
  });
});

// The cap's row height has to be what a checkbox row actually measures: the
// taller of the text line and the checkbox, plus the row's top and bottom
// padding. Checked as arithmetic, so scaling one number without the others
// fails here instead of clipping the third row.
const ITEM_SHEETS: [string, string, string][] = [
  ["vanilla/src/styles.css", ".magicx-aia-option {", ".magicx-aia-checkbox {"],
  ["react/src/components/SuggestionItem.module.css", ".item {", ".checkbox {"],
  [
    "angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
    ".aia-suggestion-item {",
    ".aia-checkbox {",
  ],
];
const px = (rule: string, prop: string): number => {
  const m = rule.match(new RegExp(`(?:^|[;{ ])${prop}: ([\\d.]+)px`));
  if (!m) throw new Error(`no ${prop} in ${rule.slice(0, 80)}`);
  return Number(m[1]);
};
const ruleWith = (css: string, open: string, prop: string): string => {
  let at = css.indexOf(open);
  while (at > -1) {
    const rule = css.slice(at, css.indexOf("}", at));
    if (new RegExp(`[;{ ]${prop}: (?:var\\([\\w-]+, )?[\\d.]+px`).test(rule)) return rule;
    at = css.indexOf(open, at + 1);
  }
  throw new Error(`no ${open} rule with ${prop}`);
};

describe.each(ITEM_SHEETS)("checkbox row height in %s", (sheet, item, box) => {
  const css = squash(fs.readFileSync(path.join(PACKAGES, sheet), "utf8"));
  const row = Number(CAP.match(/--aia-option-row-height, ([\d.]+)px/)?.[1]);

  it("adds up to the row height the cap assumes", () => {
    const line = px(ruleWith(css, item, "line-height"), "line-height");
    const pad = Number(
      ruleWith(css, item, "padding").match(
        /padding: var\(--aia-option-padding-block, ([\d.]+)px\)/,
      )?.[1],
    );
    const checkbox = px(ruleWith(css, box, "height"), "height");
    expect(checkbox).toBeLessThanOrEqual(line);
    expect(Math.max(line, checkbox) + 2 * pad).toBeCloseTo(row, 5);
  });
});

// The floating options box (appearance.css) sets roomier rows as a pair: the
// option padding and the row height the cap reads. They must still add up.
describe("floating options box row height", () => {
  const css = squash(fs.readFileSync(path.join(PACKAGES, "vanilla/src/appearance.css"), "utf8"));
  const items = squash(fs.readFileSync(path.join(PACKAGES, "vanilla/src/styles.css"), "utf8"));

  it("derives its row height from its padding and the option's line", () => {
    const pad = Number(css.match(/--aia-option-padding-block: ([\d.]+)px;/)?.[1]);
    const line = px(ruleWith(items, ".magicx-aia-option {", "line-height"), "line-height");
    expect(pad).toBeGreaterThan(0);
    expect(css).toContain(
      `--aia-option-row-height: calc(${line}px + 2 * var(--aia-option-padding-block));`,
    );
  });
});
