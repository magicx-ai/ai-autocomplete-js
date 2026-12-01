import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The SDK isolates its own subtree from a consumer's stylesheet with one rule
 * per appearance copy: everything under the input wrapper and the dropdown
 * rolls back to browser defaults (`all: revert`) at specificity (0,0,5), so a
 * page's `button { … }` / `* { … }` / reset never reaches the widget while the
 * SDK's class rules and the consumer's `data-aia-*` overrides still win.
 *
 * That contract has two consequences every stylesheet in the repo must
 * honour, neither of which any compiler or runtime check catches:
 *
 * 1. Every SDK rule needs at least one class, attribute, id or pseudo-class in
 *    its selector. A type-only or `:where()`-only rule sits at (0,0,n) and
 *    loses to the reset — silently, since `revert` just leaves the browser's
 *    default in place.
 * 2. No SDK rule may live in a cascade layer. Layered declarations lose to
 *    every unlayered one whatever their specificity, and the reset is
 *    unlayered.
 *
 * It also pins the four copies of the reset to one text (CLAUDE.md's
 * duplicated-stylesheet rule) and the DOM markers the reset scopes to. jsdom
 * can't evaluate `revert`, so the cascade itself is verified in a real
 * browser during development; this test is what keeps it from regressing.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

const APPEARANCE_COPIES = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/shared/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "dist") walk(full, out);
    } else if (entry.name.endsWith(".css")) out.push(full);
  }
  return out;
}
const STYLESHEETS = ["packages/vanilla/src", "packages/react/src", "packages/angular/src"]
  .flatMap((d) => walk(path.join(ROOT, d)))
  .map((f) => path.relative(ROOT, f));

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** `{ selector, body }` for every style rule, at-rule preludes excluded. */
function rulesIn(css: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  const src = stripComments(css);
  // Lookbehind, so the `}` that ends one rule still delimits the next.
  const re = /(?:^|(?<=[{};]))([^{};@]*)\{([^{}]*)\}/g;
  let m = re.exec(src);
  while (m !== null) {
    // Biome wraps long selectors inside parentheses; fold that back.
    const selector = m[1].replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
    if (selector) out.push({ selector, body: m[2] });
    m = re.exec(src);
  }
  return out;
}

/** Drop balanced `:where(...)` groups — they contribute no specificity. */
function withoutWhere(sel: string): string {
  let s = sel;
  for (;;) {
    const i = s.indexOf(":where(");
    if (i === -1) return s;
    let depth = 0;
    let j = i + ":where(".length;
    for (; j < s.length; j++) {
      if (s[j] === "(") depth++;
      else if (s[j] === ")") {
        if (depth === 0) break;
        depth--;
      }
    }
    s = s.slice(0, i) + s.slice(j + 1);
  }
}

/**
 * Whether a single selector carries at least one class-level unit (0,1,0)
 * outside `:where()`. `:not(x)` and `:is(x)` take their arguments'
 * specificity, so they are unwrapped rather than counted as pseudo-classes.
 */
function hasClassLevelSpecificity(selector: string): boolean {
  const s = withoutWhere(selector)
    .replace(/::?[a-z-]+\(/g, (m) =>
      m.startsWith("::") ? m : /^:(not|is|has)\($/.test(m) ? "(" : m,
    )
    .replace(/::[a-z-]+/g, "");
  return /[.#[]|:[a-z-]+/.test(s);
}

const KEYFRAME_STEP = /^(from|to|\d+(\.\d+)?%)(\s*,\s*(from|to|\d+(\.\d+)?%))*$/;
const onlyCustomProps = (body: string) =>
  body
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .every((d) => d.startsWith("--"));
const allImportant = (body: string) =>
  body
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .every((d) => d.endsWith("!important"));

const RESET_SCOPE =
  ":where([data-aia-input-wrapper], [data-aia-input-wrapper] *, [data-aia-dropdown], [data-aia-dropdown] *):not(:where(svg, svg *, [data-aia-submit-slot], [data-aia-submit-slot] *)):not(html):not(html):not(html):not(html):not(html)";
const RESET_SELECTOR = [RESET_SCOPE, `${RESET_SCOPE}::before`, `${RESET_SCOPE}::after`].join(", ");
const ROOTS_SELECTOR =
  ":where([data-aia-input-wrapper], [data-aia-dropdown]):not(html):not(html):not(html):not(html):not(html)";
/** Inherited typography pinned at the roots; family, size, weight and colour stay inherited. */
const ROOT_PINS = [
  "line-height: normal",
  "letter-spacing: normal",
  "word-spacing: normal",
  "text-transform: none",
  "text-indent: 0",
  "text-align: start",
  "text-shadow: none",
  "font-style: normal",
  "font-variant: normal",
  "white-space: normal",
  "visibility: visible",
  "cursor: auto",
];
/** Inline SVG roots: the box properties a page puts on `svg`, reverted by name. */
const SVG_ROOTS_SELECTOR =
  ":where([data-aia-input-wrapper] svg, [data-aia-dropdown] svg):not(:where([data-aia-submit-slot] *)):not(html):not(html):not(html):not(html):not(html)";
const SVG_ROOT_REVERTS = [
  "display",
  "vertical-align",
  "position",
  "inset",
  "float",
  "margin",
  "padding",
  "border",
  "border-radius",
  "outline",
  "background",
  "box-shadow",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "flex",
  "transition",
  "animation",
  "rotate",
  "scale",
  "translate",
].map((p) => `${p}: revert`);
/** ...and the paths inside, for a `* { transition }`. */
const SVG_PATHS_SELECTOR =
  ":where([data-aia-input-wrapper] svg *, [data-aia-dropdown] svg *):not(:where([data-aia-submit-slot] *)):not(html):not(html):not(html):not(html):not(html)";
const SVG_PATH_REVERTS = ["transition: revert", "animation: revert"];
/**
 * Never reverted on an icon: what it carries as presentation attributes. A
 * `revert` here would discard the attribute and blank or resize the icon.
 */
const PRESENTATION_ATTRIBUTES = ["width", "height", "fill", "stroke", "opacity", "transform", "d"];
const declarations = (body: string) =>
  body
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);

describe("consumer isolation", () => {
  it.each(APPEARANCE_COPIES)("%s carries the reset, verbatim", (copy) => {
    const rules = rulesIn(read(copy));
    const reset = rules.findIndex((r) => r.body.includes("all: revert"));
    expect(reset).toBeGreaterThan(-1);
    expect(rules[reset].selector).toBe(RESET_SELECTOR);
    expect(declarations(rules[reset].body)).toEqual(["all: revert", "box-sizing: border-box"]);
    // The root pins tie the reset on specificity, so they must follow it.
    const pins = rules[reset + 1];
    expect(pins.selector).toBe(ROOTS_SELECTOR);
    expect(declarations(pins.body)).toEqual(ROOT_PINS);
    // Inline SVG is outside the reset; its roots and paths get the by-name rules.
    const svgRoots = rules[reset + 2];
    expect(svgRoots.selector).toBe(SVG_ROOTS_SELECTOR);
    expect(declarations(svgRoots.body)).toEqual(SVG_ROOT_REVERTS);
    const svgPaths = rules[reset + 3];
    expect(svgPaths.selector).toBe(SVG_PATHS_SELECTOR);
    expect(declarations(svgPaths.body)).toEqual(SVG_PATH_REVERTS);
    for (const attr of PRESENTATION_ATTRIBUTES) {
      expect(SVG_ROOT_REVERTS).not.toContain(`${attr}: revert`);
      expect(SVG_PATH_REVERTS).not.toContain(`${attr}: revert`);
    }
  });

  it("pins the size and paint of the icons each package draws itself by class", () => {
    // A presentation attribute has no specificity, so a page's `svg { width:
    // 100%; fill: currentColor }` beats it; the class rule does not lose.
    const expectIconRules = (sheet: string, icon: string) => {
      const rules = rulesIn(read(sheet));
      const root = rules.find((r) => r.selector === `${icon} svg`);
      const path = rules.find((r) => r.selector === `${icon} svg path`);
      expect(root, `${sheet}: ${icon} svg`).toBeDefined();
      expect(path, `${sheet}: ${icon} svg path`).toBeDefined();
      expect(declarations(root?.body ?? "")).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^width: \d+(\.\d+)?px$/),
          expect.stringMatching(/^height: \d+(\.\d+)?px$/),
          "fill: none",
          // The root's own stroke is pinned too — `none` when the path
          // carries it, `currentColor` when the root does.
          expect.stringMatching(/^stroke: (none|currentColor)$/),
        ]),
      );
      expect(declarations(path?.body ?? "")).toEqual(["fill: none", "stroke: currentColor"]);
    };
    expectIconRules("packages/vanilla/src/styles.css", ".magicx-aia-submit");
    expectIconRules("packages/vanilla/src/styles.css", ".magicx-aia-scroll-arrow");
    expectIconRules("packages/vanilla/src/styles.css", ".magicx-aia-product-cart");
    expectIconRules("packages/react/src/components/SubmitButton.module.css", ".submitButton");
    expectIconRules("packages/react/src/AIAutocompleteDropdown.module.css", ".scrollArrow");
    expectIconRules("packages/react/src/components/ProductStrip.module.css", ".cart");
    expectIconRules(
      "packages/angular/src/lib/internal/submit-button/submit-button.component.css",
      ".magicx-aia-submit-button",
    );
    expectIconRules(
      "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
      ".magicx-aia-scroll-arrow",
    );
    expectIconRules(
      "packages/angular/src/lib/internal/product-strip/product-strip.component.css",
      ".aia-product-cart",
    );
  });

  it("scopes the reset to roots every package marks, and to nothing the consumer owns", () => {
    // The two roots.
    expect(read("packages/vanilla/src/render/renderInput.ts")).toContain(
      'setAttribute("data-aia-input-wrapper", "")',
    );
    expect(read("packages/react/src/AIAutocomplete.tsx")).toContain('data-aia-input-wrapper=""');
    expect(
      read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.html"),
    ).toContain('data-aia-input-wrapper=""');
    // The consumer's submit button is excluded: vanilla marks the element
    // itself (it is appended unwrapped), React and Angular mark the slot that
    // wraps the consumer's markup.
    expect(read("packages/vanilla/src/render/renderInput.ts")).toContain(
      'submitTarget.setAttribute("data-aia-submit-slot", "")',
    );
    expect(read("packages/react/src/AIAutocomplete.tsx")).toContain('data-aia-submit-slot=""');
    expect(
      read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.html"),
    ).toContain('data-aia-submit-slot=""');
  });

  it("uses no cascade layers anywhere — a layered rule would lose to the reset", () => {
    for (const sheet of STYLESHEETS) {
      expect(stripComments(read(sheet)), sheet).not.toMatch(/@layer\b/);
    }
  });

  // Rules that legitimately sit at (0,0,0): they target the SDK root, which is
  // the consumer's own container and outside the reset's scope.
  const ROOT_ONLY = new Set([":where(.magicx-aia)", ':where(.magicx-aia[data-mode="light"])']);

  it.each(STYLESHEETS)("%s declares no rule the reset would beat", (sheet) => {
    const offenders: string[] = [];
    for (const { selector, body } of rulesIn(read(sheet))) {
      if (
        selector === RESET_SELECTOR ||
        selector === ROOTS_SELECTOR ||
        selector === SVG_ROOTS_SELECTOR ||
        selector === SVG_PATHS_SELECTOR
      )
        continue;
      if (KEYFRAME_STEP.test(selector)) continue;
      // Custom properties are outside `all`, and `!important` beats a normal
      // declaration regardless of specificity.
      if (onlyCustomProps(body) || allImportant(body)) continue;
      for (const single of selector.split(/\s*,\s*/)) {
        if (ROOT_ONLY.has(single)) continue;
        if (!hasClassLevelSpecificity(single)) offenders.push(single);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the specificity check itself tells a type-only rule from a class rule", () => {
    expect(hasClassLevelSpecificity("button")).toBe(false);
    expect(hasClassLevelSpecificity("aia-grid")).toBe(false);
    expect(hasClassLevelSpecificity(":where(.magicx-aia) *")).toBe(false);
    expect(hasClassLevelSpecificity(":where(.magicx-aia) *::before")).toBe(false);
    expect(hasClassLevelSpecificity(":where(.magicx-aia-input) strong")).toBe(false);
    expect(hasClassLevelSpecificity(":not(html):not(html)")).toBe(false);
    expect(hasClassLevelSpecificity(".aia-grid-host")).toBe(true);
    expect(hasClassLevelSpecificity(":where(.magicx-aia-input) strong.magicx-aia-x")).toBe(true);
    expect(hasClassLevelSpecificity("[data-aia-dropdown] .aia-grid[data-scroll]")).toBe(true);
    expect(hasClassLevelSpecificity(".magicx-aia-submit:hover")).toBe(true);
    expect(hasClassLevelSpecificity(".icon svg")).toBe(true);
    expect(hasClassLevelSpecificity("aia-grid:not(.x)")).toBe(true);
  });
});
