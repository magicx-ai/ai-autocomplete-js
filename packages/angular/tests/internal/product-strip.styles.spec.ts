/**
 * `@types/node` is deliberately absent from this package (it ships to
 * browsers), so `node:fs` / `node:path` are declared locally rather than
 * imported — the same rule the vanilla package follows for `process.env`.
 */
interface NodeFsLike {
  readFileSync(file: string, encoding: string): string;
}
interface NodePathLike {
  resolve(...parts: string[]): string;
  join(...parts: string[]): string;
}
declare const require: {
  (id: "node:fs"): NodeFsLike;
  (id: "node:path"): NodePathLike;
};
declare const __dirname: string;

const fs = require("node:fs");
const path = require("node:path");

/**
 * The strip's theming and overflow guarantees are cascade properties — they
 * hold because of which tokens the rules read and which box owns the scroll,
 * neither of which jsdom evaluates. These read the shipped stylesheets instead.
 *
 * This layer is a *third* copy (vanilla ships its own, React ships a CSS
 * module, and this component uses ViewEncapsulation.None with prefixed class
 * names). Duplication drifts, so this file asserts the contract all three have
 * to satisfy.
 */
const SRC = path.resolve(__dirname, "../../src/lib");
const styles = fs.readFileSync(
  path.join(SRC, "internal/product-strip/product-strip.component.css"),
  "utf8",
);
const sharedAppearance = fs.readFileSync(path.join(SRC, "shared/appearance.css"), "utf8");
const tier1Appearance = fs.readFileSync(
  path.join(SRC, "ai-autocomplete/ai-autocomplete.component.css"),
  "utf8",
);
// The formatter wraps long fallback chains across lines, which would otherwise
// hide `var(--token` from a substring search.
const flatStyles = styles.replace(/var\(\s+/g, "var(");

function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule found for selector: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

function colorDeclarations(body: string): string[] {
  const out: string[] = [];
  const re = /(?:^|[;{\s])color:\s*([^;]+);/g;
  let match = re.exec(body);
  while (match !== null) {
    out.push(match[1].trim());
    match = re.exec(body);
  }
  return out;
}

/** Every class selector the stylesheet declares, e.g. ".aia-product" → "aia-product". */
function declaredClassNames(css: string): string[] {
  const out: string[] = [];
  const re = /^\.([a-z][\w-]*)/gm;
  let match = re.exec(css);
  while (match !== null) {
    out.push(match[1]);
    match = re.exec(css);
  }
  return out;
}

const TEXT_RULES = [
  ".aia-products-label",
  ".aia-product",
  ".aia-product-vendor",
  ".aia-product-title",
  ".aia-product-price",
];

describe("product strip stylesheet — theming", () => {
  // The dropdown sets a background but never a `color`. Anything inheriting
  // would pick up the HOST PAGE's text colour — black text on a dark panel.
  it("never lets card text inherit the host page's colour", () => {
    for (const selector of TEXT_RULES) {
      const declarations = colorDeclarations(ruleBody(styles, selector));
      expect(declarations.length).toBeGreaterThan(0);
      for (const value of declarations) {
        expect(value).not.toBe("inherit");
        expect(value).toContain("var(--aia-");
      }
    }
  });

  it("resolves card text through the same token chain the options use", () => {
    expect(ruleBody(styles, ".aia-product-title")).toContain("var(--aia-option-color-selected");
    expect(ruleBody(styles, ".aia-product-price")).toContain("var(--aia-option-color-selected");
    expect(ruleBody(styles, ".aia-product-vendor")).toContain("var(--aia-option-color");
    expect(ruleBody(styles, ".aia-products-label")).toContain("var(--aia-option-color");
  });

  // Same token names as the vanilla and React copies — a consumer theming one
  // package must see the same result in the others.
  it("honours every documented --aia-product-* override token", () => {
    for (const token of [
      "--aia-product-card-width",
      "--aia-product-gap",
      "--aia-product-bg",
      "--aia-product-bg-active",
      "--aia-product-media-bg",
      "--aia-product-placeholder-image",
      "--aia-product-title-color",
      "--aia-product-price-color",
      "--aia-product-vendor-color",
      "--aia-product-focus-ring",
      "--aia-products-label-color",
    ]) {
      expect(flatStyles).toContain(`var(${token}`);
    }
  });

  // A card with no image draws the storefront pictogram, inlined as a data
  // URI so it needs no network and no asset pipeline, behind a token a
  // consumer can point at their own image.
  it("draws the inlined storefront pictogram on the no-image placeholder tile", () => {
    const body = ruleBody(
      styles,
      ".aia-product-media[data-aia-product-placeholder]::after",
    ).replace(/\s+/g, " ");
    expect(body).toContain('var( --aia-product-placeholder-image, url("data:image/svg+xml,');
    expect(body).toContain("center / contain no-repeat");
    // The old frame's declarations are gone, not merely covered up.
    expect(body).not.toContain("border:");
  });

  it("keys nothing off prefers-color-scheme", () => {
    expect(styles).not.toMatch(/@media[^{]*prefers-color-scheme/);
  });

  // ViewEncapsulation.None makes these selectors global, so every class the
  // component emits must be namespaced or it collides with consumer styles.
  it("prefixes every class it emits", () => {
    const classNames = declaredClassNames(styles);
    expect(classNames.length).toBeGreaterThan(0);
    for (const name of classNames) {
      expect(name.startsWith("aia-")).toBe(true);
    }
  });

  it("draws a visible focus ring on the cards", () => {
    expect(ruleBody(styles, ".aia-product:focus-visible")).toContain("outline:");
  });
});

describe("product strip stylesheet — overflow", () => {
  it("scrolls horizontally inside its own container", () => {
    const row = ruleBody(styles, ".aia-products-row");
    expect(row).toContain("overflow-x: auto");
    expect(row).toContain("overscroll-behavior-x: contain");
    expect(row).toContain("min-width: 0");
    expect(ruleBody(styles, ".aia-product")).toContain("flex: 0 0 auto");
  });

  it("hides the scrollbar chrome in all three engines", () => {
    const row = ruleBody(styles, ".aia-products-row");
    expect(row).toContain("scrollbar-width: none"); // Firefox
    expect(row).toContain("-ms-overflow-style: none"); // legacy Edge / IE
    expect(ruleBody(styles, ".aia-products-row::-webkit-scrollbar")).toContain("display: none");
  });

  it("leaves the box scrollable — it hides the bar, it does not disable scrolling", () => {
    const row = ruleBody(styles, ".aia-products-row");
    expect(row).not.toContain("overflow-x: hidden");
    expect(row).not.toContain("touch-action: none");
  });
});

describe("appearance layer — options-grid overlap band", () => {
  // Both copies matter: the dropdown component loads shared/appearance.css and
  // Tier 1 carries its own duplicate of the same layer.
  for (const [label, css] of [
    ["shared/appearance.css", sharedAppearance],
    ["ai-autocomplete.component.css", tier1Appearance],
  ] as const) {
    it(`zeroes the band at its source in ${label}`, () => {
      const body = ruleBody(css, "[data-aia-dropdown][data-aia-has-products]");
      expect(body).toContain("--aia-grid-overlap-bottom: 0px");
      expect(body).toContain("--aia-grid-scroll-bottom: 0px");
      expect(body).toContain("--aia-grid-overlap-top: 0px");
      expect(body).toContain("--aia-grid-scroll-top: 0px");
      expect(body).toContain("--aia-footer-fade-lead: 0px");
    });
  }

  // Tier 1's copy has only the `:where()`-wrapped ancestor form, so it wins on
  // specificity and its position doesn't matter — that assumption is what
  // needs pinning. If someone adds the unwrapped two-attribute selector here
  // to match shared/appearance.css, the band silently re-arms.
  it("Tier 1's copy relies on :where() — no two-attribute above-rule", () => {
    expect(tier1Appearance).not.toContain('[data-aia-dropdown][data-options-position="above"] {');
  });

  // shared/appearance.css carries the standalone-dropdown "above" form with the
  // SAME two-attribute specificity, so source order is what decides there.
  it("is declared after the optionsPosition=above rule that re-arms the band", () => {
    const aboveIdx = sharedAppearance.indexOf(
      '[data-aia-dropdown][data-options-position="above"] {',
    );
    const stripIdx = sharedAppearance.indexOf("[data-aia-dropdown][data-aia-has-products] {");
    expect(aboveIdx).toBeGreaterThan(-1);
    expect(stripIdx).toBeGreaterThan(aboveIdx);
  });
});
