import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Everything the dropdown shows — the parameter label, the option text, the
 * product strip's label and its first card — starts on one left line, and
 * that line is the typed text's left edge in the input above. One token,
 * `--aia-content-inset-left`, positions both: the input wrapper reads it for
 * its left padding, and the dropdown derives its own left padding from it so a
 * host that pads the field to clear a leading icon of its own (the Shopify
 * storefront embed does) keeps the panel's content under the text.
 *
 * The parity tests pin that the three copies of each rule agree with each
 * other; this pins the arithmetic between the rules, which they can't see: a
 * section whose text sits a different distance inside the dropdown's padding
 * edge breaks the line without any copy disagreeing.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

/** Body of the first rule for `selector` (comments stripped). */
function rule(css: string, selector: string): string {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = flat.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule for selector: ${selector}`);
  return flat.slice(start, flat.indexOf("}", start));
}

const TOKEN = "var(--aia-content-inset-left, 16px)";

const COPIES = [
  {
    name: "vanilla",
    wrapper: {
      css: read("packages/vanilla/src/styles.css"),
      selector: ".magicx-aia-input-wrapper",
    },
    dropdown: { css: read("packages/vanilla/src/styles.css"), selector: ".magicx-aia-dropdown" },
    option: { css: read("packages/vanilla/src/styles.css"), selector: ".magicx-aia-option" },
    strip: { css: read("packages/vanilla/src/styles.css"), selector: ".magicx-aia-products" },
    row: { css: read("packages/vanilla/src/styles.css"), selector: ".magicx-aia-products-row" },
    card: { css: read("packages/vanilla/src/styles.css"), selector: ".magicx-aia-product" },
    appearance: read("packages/vanilla/src/appearance.css"),
  },
  {
    name: "react",
    wrapper: {
      css: read("packages/react/src/AIAutocomplete.module.css"),
      selector: ".inputWrapper",
    },
    dropdown: {
      css: read("packages/react/src/AIAutocompleteDropdown.module.css"),
      selector: ".dropdown",
    },
    option: {
      css: read("packages/react/src/components/SuggestionItem.module.css"),
      selector: ".item",
    },
    strip: {
      css: read("packages/react/src/components/ProductStrip.module.css"),
      selector: ".section",
    },
    row: { css: read("packages/react/src/components/ProductStrip.module.css"), selector: ".row" },
    card: { css: read("packages/react/src/components/ProductStrip.module.css"), selector: ".card" },
    appearance: read("packages/react/src/appearance.css"),
  },
  {
    name: "angular",
    wrapper: {
      css: read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
      selector: ".magicx-aia-input-wrapper",
    },
    dropdown: {
      css: read(
        "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
      ),
      selector: ".magicx-aia-dropdown",
    },
    option: {
      css: read("packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css"),
      selector: ".aia-suggestion-item",
    },
    strip: {
      css: read("packages/angular/src/lib/internal/product-strip/product-strip.component.css"),
      selector: ".aia-products",
    },
    row: {
      css: read("packages/angular/src/lib/internal/product-strip/product-strip.component.css"),
      selector: ".aia-products-row",
    },
    card: {
      css: read("packages/angular/src/lib/internal/product-strip/product-strip.component.css"),
      selector: ".aia-product",
    },
    appearance: read("packages/angular/src/lib/shared/appearance.css"),
  },
];

describe.each(COPIES)("$name: the dropdown's content starts under the typed text", (copy) => {
  // Both sides floor the token at the 10px the dropdown's sections inset their
  // text by: the dropdown's padding cannot go below zero, so an unfloored
  // wrapper would pull the typed text left of the options for a token under
  // 10px — the misalignment this token exists to prevent.
  it("the input wrapper's left padding is the content inset token, floored at 10px", () => {
    expect(rule(copy.wrapper.css, copy.wrapper.selector)).toContain(
      `padding: 12px 16px 12px max(10px, ${TOKEN});`,
    );
  });

  it("the dropdown's left padding is the token less that 10px, floored at zero", () => {
    expect(rule(copy.dropdown.css, copy.dropdown.selector)).toContain(
      `padding: 10px 8px 10px max(0px, calc(${TOKEN} - 10px));`,
    );
  });

  it("the option text sits 10px inside the dropdown's padding edge", () => {
    expect(rule(copy.option.css, copy.option.selector)).toContain(
      "padding: var(--aia-option-padding-block, 8px) 10px;",
    );
  });

  it("the parameter label's list wrapper carries the same 10px", () => {
    // Selector shape differs per copy (React matches the wrapper span
    // structurally); the declaration is what matters.
    expect(copy.appearance).toMatch(
      /\[data-aia-dropdown\] \[data-aia-pillbar\][^{]*\{[^}]*padding-inline: 10px;/,
    );
  });

  it("the product strip's label sits on that line, and its first card's tile with it", () => {
    expect(rule(copy.strip.css, copy.strip.selector)).toContain("padding: 0 10px;");
    // The row hangs out by the card's own padding, so the card's *content*
    // (not its hover fill) starts on the label's edge.
    expect(rule(copy.card.css, copy.card.selector)).toContain("padding: 6px;");
    expect(rule(copy.row.css, copy.row.selector)).toContain("margin-inline: -6px;");
  });
});
