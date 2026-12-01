import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `optionsStyle: "classic"` restores two tokens (the panel's stroke and the
 * option text size) and the full row height. The floating values live on
 * `:where(.magicx-aia)`, and a standalone dropdown given `mode` carries
 * `.magicx-aia` on its own root, below the ancestor the consumer marks
 * classic. A classic rule that only matched the attribute on the
 * `.magicx-aia` element itself left that dropdown with no stroke and the
 * small text. jsdom does not resolve this cascade, so this pins the selectors
 * and their order in all four appearance copies.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const COPIES = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/shared/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
] as const;

const CLASSIC = '[data-aia-options-style="classic"]';

function read(file: string): string {
  return fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");
}

/** Every top-level rule as [selector list, body, offset], in source order. */
function rules(css: string): { selectors: string[]; body: string; at: number }[] {
  return [...css.matchAll(/(?<=^|[{}])\s*([^{}@]+?)\s*\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(",").map((s) => s.trim()),
    body: m[2].trim(),
    at: m.index ?? 0,
  }));
}

describe.each(COPIES)("classic options box tokens (%s)", (file) => {
  const all = rules(read(file));
  const ruleWith = (selector: string) => {
    const found = all.filter((r) => r.selectors.includes(selector));
    expect(found, `rules for ${selector}`).toHaveLength(1);
    return found[0];
  };

  it.each([
    ["light", ""],
    ["dark", '[data-mode="dark"]'],
  ])("restores the %s tokens with the attribute on the root or on an ancestor", (_, mode) => {
    const onRoot = ruleWith(`:where(.magicx-aia${CLASSIC}${mode})`);
    const onAncestor = ruleWith(`:where(${CLASSIC} .magicx-aia${mode})`);
    expect(onAncestor).toBe(onRoot);
    expect(onRoot.body).toContain("--aia-dropdown-border:");
    expect(onRoot.body).toContain("--aia-option-font-size: 16px;");
  });

  it("declares them after the floating tokens they replace, dark after light", () => {
    const floating = all.filter(
      (r) =>
        r.body.includes("--aia-option-font-size:") &&
        r.selectors.every((s) => !s.includes(CLASSIC)),
    );
    expect(floating.length).toBeGreaterThan(0);
    const light = ruleWith(`:where(${CLASSIC} .magicx-aia)`);
    const dark = ruleWith(`:where(${CLASSIC} .magicx-aia[data-mode="dark"])`);
    for (const rule of floating) expect(light.at).toBeGreaterThan(rule.at);
    expect(dark.at).toBeGreaterThan(light.at);
  });

  it("restores the full row height on the themed root, after the floating rows", () => {
    // The floating rows sit on the same element at the same (zero)
    // specificity, so classic must come after them to win, in either mode.
    const onRoot = ruleWith(`:where(.magicx-aia${CLASSIC})`);
    expect(onRoot.body).toContain("--aia-option-padding-block: 8px;");
    expect(onRoot.body).toContain("--aia-option-row-height: 37px;");
    const floatingRows = all.filter(
      (r) =>
        r.body.includes("--aia-option-row-height:") &&
        !r.selectors.some((s) => s.includes(CLASSIC)),
    );
    expect(floatingRows.map((r) => r.selectors)).toContainEqual([":where(.magicx-aia)"]);
    for (const rule of floatingRows) expect(onRoot.at).toBeGreaterThan(rule.at);
  });
});
