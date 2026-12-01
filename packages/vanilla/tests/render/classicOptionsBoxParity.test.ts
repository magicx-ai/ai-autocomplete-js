import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `optionsStyle: "classic"` puts the pre-floating values back with a block of
 * `:where([data-aia-options-style="classic"]) …` rules at the end of each
 * stylesheet copy: about twenty for the product strip and fifteen for the
 * option rows, per package. The existing parity tests list their selectors by
 * hand and only see ones that start with a class, so these scoped rules were
 * compared by nothing.
 *
 * This reads every classic rule out of each copy, renames each package's
 * classes onto shared names, and compares the whole table: selectors and
 * declarations. A classic rule added to, dropped from or edited in one copy
 * fails here without anyone having to list it first.
 *
 * A rule that genuinely must differ per package goes in PER_PACKAGE with a
 * reason, per CLAUDE.md's rule for duplicated stylesheets.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const CLASSIC = ':where([data-aia-options-style="classic"])';

interface Copy {
  name: "vanilla" | "react" | "angular";
  file: string;
  /** This copy's class name -> the shared name. A class not listed is not part of the family. */
  classes: Record<string, string>;
}

const strip = (prefix: string, names: string[]) =>
  Object.fromEntries(names.map((n) => [`${prefix}${n}`, n]));

const STRIP_NAMES = [
  "products",
  "products-label",
  "products-row",
  "product",
  "product-media",
  "product-image",
  "product-body",
  "product-vendor",
  "product-title",
  "product-price",
  "product-badge",
  "product-cart",
];

const FAMILIES: { family: string; copies: Copy[] }[] = [
  {
    family: "product strip",
    copies: [
      {
        name: "vanilla",
        file: "packages/vanilla/src/styles.css",
        classes: strip("magicx-aia-", STRIP_NAMES),
      },
      {
        name: "react",
        file: "packages/react/src/components/ProductStrip.module.css",
        classes: {
          section: "products",
          label: "products-label",
          row: "products-row",
          card: "product",
          media: "product-media",
          image: "product-image",
          body: "product-body",
          vendor: "product-vendor",
          title: "product-title",
          price: "product-price",
          badge: "product-badge",
          cart: "product-cart",
        },
      },
      {
        name: "angular",
        file: "packages/angular/src/lib/internal/product-strip/product-strip.component.css",
        classes: strip("aia-", STRIP_NAMES),
      },
    ],
  },
  {
    family: "option rows",
    copies: [
      {
        name: "vanilla",
        file: "packages/vanilla/src/styles.css",
        classes: {
          "magicx-aia-option": "item",
          "magicx-aia-option-tag": "tag",
          "magicx-aia-option-parameter": "parameter",
          "magicx-aia-option-icon": "icon",
          "magicx-aia-option-content": "content",
          "magicx-aia-option-count": "count",
          "magicx-aia-option-image": "image",
          "magicx-aia-checkbox": "checkbox",
        },
      },
      {
        name: "react",
        file: "packages/react/src/components/SuggestionItem.module.css",
        classes: {
          item: "item",
          tag: "tag",
          parameter: "parameter",
          icon: "icon",
          content: "content",
          count: "count",
          image: "image",
          checkbox: "checkbox",
        },
      },
      {
        name: "angular",
        file: "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
        classes: {
          "aia-suggestion-item": "item",
          "aia-suggestion-tag": "tag",
          "aia-suggestion-parameter": "parameter",
          "aia-suggestion-icon": "icon",
          "aia-suggestion-content": "content",
          "aia-suggestion-count": "count",
          "aia-suggestion-image": "image",
          "aia-checkbox": "checkbox",
        },
      },
    ],
  },
  {
    family: "options grid",
    copies: [
      {
        name: "vanilla",
        file: "packages/vanilla/src/layout/Grid.css",
        classes: { "aia-grid": "grid" },
      },
      {
        name: "react",
        file: "packages/react/src/layout/Grid.css",
        classes: { "aia-grid": "grid" },
      },
      {
        name: "angular",
        file: "packages/angular/src/lib/internal/layout/grid.component.css",
        classes: { "aia-grid": "grid" },
      },
    ],
  },
];

/** `family / shared selector` -> why the copies may differ. Empty today. */
const PER_PACKAGE: Record<string, string> = {};

/**
 * The copy's classic rules for this family: shared selector -> sorted
 * declarations. A rule belongs to the family when every class it names is in
 * the copy's table, which is what keeps vanilla's single stylesheet (strip,
 * rows and panel all in one file) apart.
 */
function classicRules(family: string, copy: Copy): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  // The lookbehind leaves the previous rule's closing brace unconsumed, so a
  // rule directly after another is still matched.
  for (const m of read(copy.file).matchAll(/(?<=^|[{}])\s*([^{}@]+?)\s*\{([^{}]*)\}/g)) {
    const selector = m[1].replace(/\s+/g, " ").trim();
    const scope = [`:global(${CLASSIC}) `, `${CLASSIC} `].find((s) => selector.startsWith(s));
    if (!scope) continue;
    const rest = selector.slice(scope.length);
    const classes = [...rest.matchAll(/\.([\w-]+)/g)].map((c) => c[1]);
    if (classes.length === 0 || !classes.every((c) => c in copy.classes)) continue;
    const shared = rest.replace(/\.([\w-]+)/g, (_, c: string) => `.${copy.classes[c]}`);
    if (`${family} / ${shared}` in PER_PACKAGE) continue;
    expect(out, `${copy.name} declares ${shared} twice`).not.toHaveProperty([shared]);
    out[shared] = m[2]
      .split(";")
      .map((d) => d.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .sort();
  }
  return out;
}

describe.each(FAMILIES)("classic options box: $family stays in sync", ({ family, copies }) => {
  const [vanilla, ...wrappers] = copies;
  const expected = classicRules(family, vanilla);

  it("vanilla declares classic rules for this family", () => {
    expect(Object.keys(expected).length).toBeGreaterThan(0);
  });

  it.each(wrappers)("$name declares the same classic rules as vanilla", (copy) => {
    expect(Object.keys(classicRules(family, copy)).sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(wrappers)("$name gives them the same declarations as vanilla", (copy) => {
    expect(classicRules(family, copy)).toEqual(expected);
  });
});
