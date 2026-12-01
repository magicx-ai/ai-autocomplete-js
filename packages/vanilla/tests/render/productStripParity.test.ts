import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The product strip ships as three hand-maintained copies of one stylesheet:
 *
 * - `packages/vanilla/src/styles.css` — BEM classes, inlined into the bundle
 * - `packages/react/src/components/ProductStrip.module.css` — CSS module
 * - `packages/angular/.../product-strip.component.css` — prefixed globals
 *
 * They are duplicated for a real reason (React and Angular run the core in
 * headless mode, so vanilla's auto-injected stylesheet never fires on their
 * behalf — the same rationale as the layout primitives), and every one of the
 * three headers claims the copies "mirror" each other. Nothing enforced that.
 *
 * The per-package specs assert the *contract* — token chains, overflow
 * ownership, scrollbar hiding. That leaves the geometry and typography free to
 * drift: a `gap`, a `border-radius`, an `aspect-ratio`, a `line-height` or an
 * `outline-offset` changed in one package ships a visibly different strip with
 * a green suite. This compares the declarations themselves.
 *
 * When a rule genuinely must differ per package, add it to PER_PACKAGE below
 * with a reason rather than deleting this test.
 */
const ROOT = path.resolve(__dirname, "../../../..");

const VANILLA = fs.readFileSync(path.join(ROOT, "packages/vanilla/src/styles.css"), "utf8");
const REACT = fs.readFileSync(
  path.join(ROOT, "packages/react/src/components/ProductStrip.module.css"),
  "utf8",
);
const ANGULAR = fs.readFileSync(
  path.join(ROOT, "packages/angular/src/lib/internal/product-strip/product-strip.component.css"),
  "utf8",
);

/**
 * Each copy names the same rules differently. Map every selector onto a
 * package-independent key so the bodies can be compared.
 */
const RULES = [
  { key: "SECTION", vanilla: ".magicx-aia-products", react: ".section", angular: ".aia-products" },
  {
    key: "LABEL",
    vanilla: ".magicx-aia-products-label",
    react: ".label",
    angular: ".aia-products-label",
  },
  { key: "ROW", vanilla: ".magicx-aia-products-row", react: ".row", angular: ".aia-products-row" },
  {
    key: "ROW_SCROLLBAR",
    vanilla: ".magicx-aia-products-row::-webkit-scrollbar",
    react: ".row::-webkit-scrollbar",
    angular: ".aia-products-row::-webkit-scrollbar",
  },
  { key: "CARD", vanilla: ".magicx-aia-product", react: ".card", angular: ".aia-product" },
  {
    key: "CARD_HOVER",
    vanilla: ".magicx-aia-product:hover",
    react: ".card:hover",
    angular: ".aia-product:hover",
  },
  {
    key: "CARD_FOCUS",
    vanilla: ".magicx-aia-product:focus-visible",
    react: ".card:focus-visible",
    angular: ".aia-product:focus-visible",
  },
  {
    key: "MEDIA",
    vanilla: ".magicx-aia-product-media",
    react: ".media",
    angular: ".aia-product-media",
  },
  {
    key: "MEDIA_LOADED",
    vanilla: ".magicx-aia-product-media[data-aia-image-loaded]",
    react: ".media[data-aia-image-loaded]",
    angular: ".aia-product-media[data-aia-image-loaded]",
  },
  {
    key: "MEDIA_INITIAL",
    vanilla: ".magicx-aia-product-media:where([data-aia-product-initial])",
    react: ".media:where([data-aia-product-initial])",
    angular: ".aia-product-media:where([data-aia-product-initial])",
  },
  {
    key: "MEDIA_PLACEHOLDER",
    vanilla: ".magicx-aia-product-media[data-aia-product-placeholder]::after",
    react: ".media[data-aia-product-placeholder]::after",
    angular: ".aia-product-media[data-aia-product-placeholder]::after",
  },
  {
    key: "IMAGE",
    vanilla: ".magicx-aia-product-image",
    react: ".image",
    angular: ".aia-product-image",
  },
  {
    key: "BODY",
    vanilla: ".magicx-aia-product-body",
    react: ".body",
    angular: ".aia-product-body",
  },
  {
    key: "VENDOR",
    vanilla: ".magicx-aia-product-vendor",
    react: ".vendor",
    angular: ".aia-product-vendor",
  },
  {
    key: "TITLE",
    vanilla: ".magicx-aia-product-title",
    react: ".title",
    angular: ".aia-product-title",
  },
  {
    key: "PRICE",
    vanilla: ".magicx-aia-product-price",
    react: ".price",
    angular: ".aia-product-price",
  },
  {
    key: "COMPARE_AT",
    vanilla: ".magicx-aia-product-compare-at",
    react: ".compareAt",
    angular: ".aia-product-compare-at",
  },
  {
    key: "BADGE",
    vanilla: ".magicx-aia-product-badge",
    react: ".badge",
    angular: ".aia-product-badge",
  },
  {
    key: "SOLD_OUT_IMAGE",
    vanilla: ".magicx-aia-product[data-aia-product-sold-out] .magicx-aia-product-image",
    react: ".card[data-aia-product-sold-out] .image",
    angular: ".aia-product[data-aia-product-sold-out] .aia-product-image",
  },
  // The add-to-cart button (`onProductAddToCart`), its glyph and its states.
  {
    key: "CART",
    vanilla: ".magicx-aia-product-cart",
    react: ".cart",
    angular: ".aia-product-cart",
  },
  {
    key: "CART_HOVER",
    vanilla: ".magicx-aia-product-cart:hover",
    react: ".cart:hover",
    angular: ".aia-product-cart:hover",
  },
  {
    key: "CART_FOCUS",
    vanilla: ".magicx-aia-product-cart:focus-visible",
    react: ".cart:focus-visible",
    angular: ".aia-product-cart:focus-visible",
  },
  {
    key: "CART_SVG",
    vanilla: ".magicx-aia-product-cart svg",
    react: ".cart svg",
    angular: ".aia-product-cart svg",
  },
  {
    key: "CART_SVG_PATH",
    vanilla: ".magicx-aia-product-cart svg path",
    react: ".cart svg path",
    angular: ".aia-product-cart svg path",
  },
  {
    key: "CART_SVG_CIRCLE",
    vanilla: ".magicx-aia-product-cart svg circle",
    react: ".cart svg circle",
    angular: ".aia-product-cart svg circle",
  },
  {
    key: "CART_CHECK",
    vanilla: ".magicx-aia-product-cart-check",
    react: ".cartCheck",
    angular: ".aia-product-cart-check",
  },
  {
    key: "CART_ADDED_GLYPH",
    vanilla: '.magicx-aia-product-cart[data-aia-cart-state="added"] .magicx-aia-product-cart-glyph',
    react: '.cart[data-aia-cart-state="added"] .cartGlyph',
    angular: '.aia-product-cart[data-aia-cart-state="added"] .aia-product-cart-glyph',
  },
  {
    key: "CART_ADDED_CHECK",
    vanilla: '.magicx-aia-product-cart[data-aia-cart-state="added"] .magicx-aia-product-cart-check',
    react: '.cart[data-aia-cart-state="added"] .cartCheck',
    angular: '.aia-product-cart[data-aia-cart-state="added"] .aia-product-cart-check',
  },
  {
    key: "CART_SPINNER",
    vanilla: ".magicx-aia-product-cart-spinner",
    react: ".cartSpinner",
    angular: ".aia-product-cart-spinner",
  },
  {
    key: "CART_ADDING_GLYPH",
    vanilla:
      '.magicx-aia-product-cart[data-aia-cart-state="adding"] .magicx-aia-product-cart-glyph',
    react: '.cart[data-aia-cart-state="adding"] .cartGlyph',
    angular: '.aia-product-cart[data-aia-cart-state="adding"] .aia-product-cart-glyph',
  },
  {
    key: "CART_ADDING_SPINNER",
    vanilla:
      '.magicx-aia-product-cart[data-aia-cart-state="adding"] .magicx-aia-product-cart-spinner',
    react: '.cart[data-aia-cart-state="adding"] .cartSpinner',
    angular: '.aia-product-cart[data-aia-cart-state="adding"] .aia-product-cart-spinner',
  },
  {
    key: "CART_ADDING_SVG",
    vanilla: '.magicx-aia-product-cart[data-aia-cart-state="adding"] svg',
    react: '.cart[data-aia-cart-state="adding"] svg',
    angular: '.aia-product-cart[data-aia-cart-state="adding"] svg',
  },
  // The spinner over the picture of the card whose selection is in progress.
  {
    key: "CARD_BUSY_SPINNER",
    vanilla:
      '.magicx-aia-product:where([data-aia-product-state="busy"]) .magicx-aia-product-media::before',
    react: '.card:where([data-aia-product-state="busy"]) .media::before',
    angular: '.aia-product:where([data-aia-product-state="busy"]) .aia-product-media::before',
  },
  // The list layout — the same cards as rows — is a second set of rules keyed
  // off the section's data-aia-products-layout attribute.
  {
    key: "LIST_ROW",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-products-row',
    react: '.section[data-aia-products-layout="list"] .row',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-products-row',
  },
  {
    key: "LIST_CARD",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product',
    react: '.section[data-aia-products-layout="list"] .card',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product',
  },
  {
    key: "LIST_MEDIA",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product-media',
    react: '.section[data-aia-products-layout="list"] .media',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product-media',
  },
  {
    key: "LIST_BODY",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product-body',
    react: '.section[data-aia-products-layout="list"] .body',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product-body',
  },
  {
    key: "LIST_BADGE",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product-badge',
    react: '.section[data-aia-products-layout="list"] .badge',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product-badge',
  },
  {
    key: "LIST_CART",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product-cart',
    react: '.section[data-aia-products-layout="list"] .cart',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product-cart',
  },
  {
    key: "LIST_CART_HOVER",
    vanilla: '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product-cart:hover',
    react: '.section[data-aia-products-layout="list"] .cart:hover',
    angular: '.aia-products[data-aia-products-layout="list"] .aia-product-cart:hover',
  },
  {
    key: "LIST_CARD_WITH_CART",
    vanilla:
      '.magicx-aia-products[data-aia-products-layout="list"] .magicx-aia-product[data-aia-product-has-cart]',
    react: '.section[data-aia-products-layout="list"] .card[data-aia-product-has-cart]',
    angular:
      '.aia-products[data-aia-products-layout="list"] .aia-product[data-aia-product-has-cart]',
  },
] as const;

/** Rules that are allowed to differ, with the reason. Empty today. */
const PER_PACKAGE: Record<string, string> = {};

/**
 * Declarations of one rule, normalised: comments dropped, whitespace collapsed
 * (the formatter wraps long `var()` chains differently per file), sorted so
 * declaration order isn't treated as a difference.
 */
function declarations(css: string, selector: string): string[] {
  // The formatter wraps a long selector onto two lines, so match any run of
  // whitespace wherever the selector has a space.
  const pattern = new RegExp(
    `${selector
      .split(" ")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+")}\\s*\\{`,
  );
  const start = css.search(pattern);
  if (start === -1) throw new Error(`no rule for selector: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css
    .slice(open + 1, close)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .map((d) => d.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .sort();
}

describe("product strip stylesheets stay in sync across the three packages", () => {
  for (const rule of RULES) {
    const skip = PER_PACKAGE[rule.key];
    const run = skip ? it.skip : it;

    run(`${rule.key} — React matches vanilla`, () => {
      expect(declarations(REACT, rule.react)).toEqual(declarations(VANILLA, rule.vanilla));
    });

    run(`${rule.key} — Angular matches vanilla`, () => {
      expect(declarations(ANGULAR, rule.angular)).toEqual(declarations(VANILLA, rule.vanilla));
    });
  }

  // While an add is in flight the cart gives way to a turning arc; the parity
  // checks above carry it to React and Angular.
  it("the cart button spins while adding", () => {
    expect(
      declarations(
        VANILLA,
        '.magicx-aia-product-cart[data-aia-cart-state="adding"] .magicx-aia-product-cart-glyph',
      ),
    ).toEqual(["display: none"]);
    expect(
      declarations(VANILLA, '.magicx-aia-product-cart[data-aia-cart-state="adding"] svg'),
    ).toEqual(["animation: magicx-aia-product-cart-spin 0.8s linear infinite"]);
  });

  // Regression: `cover` cropped tall product photos to the square tile. The
  // parity checks above carry this to React and Angular.
  it("IMAGE scales to fit the tile rather than cropping", () => {
    expect(declarations(VANILLA, ".magicx-aia-product-image")).toContain("object-fit: contain");
  });

  // Regression: a contained photo that didn't fill its tile sat on a grey box,
  // and a tall one's corners stayed square because the radius rounded the
  // tile, not the photo. The fill stays the placeholder until the photo loads.
  it("a loaded photo sits on a transparent tile, rounded on its own corners", () => {
    expect(declarations(VANILLA, ".magicx-aia-product-media")).toContain(
      "background: var(--aia-product-media-bg, var(--aia-skeleton-bg, rgba(189, 189, 189, 0.25)))",
    );
    expect(declarations(VANILLA, ".magicx-aia-product-media[data-aia-image-loaded]")).toEqual([
      "background: transparent",
    ]);
    expect(declarations(VANILLA, ".magicx-aia-product-image")).toEqual(
      expect.arrayContaining([
        "width: auto",
        "max-width: 100%",
        "height: 100%",
        "margin: 0 auto",
        "border-radius: var(--aia-product-image-radius, 8px)",
      ]),
    );
  });

  // A rule added to one copy and forgotten in the others is the likeliest way
  // to drift, and comparing only the known rules above would miss it — as
  // would a rule added to all three but never listed in RULES, which would
  // then go uncompared forever.
  // The loading fade is the one pair of rules with no vanilla twin under this
  // prefix: vanilla fades the strip from the dropdown's own data-aia-loading
  // (styles.css, beside the See all and Done rows), while React and Angular
  // mark the strip section itself. skeletonFadeTiming.test.ts holds all three
  // to the same 160ms.
  it.each([
    ["vanilla", VANILLA, /^\.magicx-aia-product/, RULES.map((r) => r.vanilla)],
    [
      "React",
      REACT,
      /^\./,
      [
        ...RULES.map((r) => r.react),
        ".section[data-aia-loading]",
        ".section:not([data-aia-loading])",
      ],
    ],
    [
      "Angular",
      ANGULAR,
      /^\.aia-product/,
      [
        ...RULES.map((r) => r.angular),
        ".aia-products[data-aia-loading]",
        ".aia-products:not([data-aia-loading])",
      ],
    ],
  ] as const)("%s declares exactly the strip rules this test compares", (_label, css, keep, known) => {
    expect(
      selectorsIn(css)
        .filter((sel) => keep.test(sel))
        .sort(),
    ).toEqual([...known].sort());
  });
});

/**
 * Every top-level class selector a stylesheet declares, in source order — a
 * whole selector, so the list layout's descendant rules
 * (`.section[data-aia-products-layout="list"] .row`) are listed as well.
 */
function selectorsIn(css: string): string[] {
  const out: string[] = [];
  const re = /^(\.[^{}]+?)\s*\{/gm;
  let match = re.exec(css);
  while (match !== null) {
    out.push(match[1].replace(/\s+/g, " "));
    match = re.exec(css);
  }
  return out;
}
