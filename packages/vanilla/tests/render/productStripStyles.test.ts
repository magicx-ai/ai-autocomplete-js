import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The product strip's theming and overflow guarantees are cascade properties:
 * they hold because of which tokens the rules read and which box owns the
 * scroll, not because of anything the renderer does at runtime. jsdom has no
 * layout engine and does not resolve `var()`, so asserting them through the
 * DOM would prove nothing — these read the shipped stylesheets instead.
 *
 * Both files are inlined verbatim into `__MAGICX_AC_STYLES__` at build time
 * (see tsup.config.ts), so what is asserted here is what consumers get.
 */
const SRC = path.resolve(__dirname, "../../src");
const styles = fs.readFileSync(path.join(SRC, "styles.css"), "utf8");
const appearance = fs.readFileSync(path.join(SRC, "appearance.css"), "utf8");
// The formatter wraps long fallback chains across lines, which would otherwise
// hide `var(--token` from a substring search.
const flatStyles = styles.replace(/var\(\s+/g, "var(");

/** The declaration body of a rule, by exact selector. */
function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule found for selector: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

/** Every `color:` (not `background-color`, not `outline-color`) in a body. */
function colorDeclarations(body: string): string[] {
  return [...body.matchAll(/(?:^|[;{\s])color:\s*([^;]+);/g)].map((m) => m[1].trim());
}

const TEXT_RULES = [
  ".magicx-aia-products-label",
  ".magicx-aia-product",
  ".magicx-aia-product-vendor",
  ".magicx-aia-product-title",
  ".magicx-aia-product-price",
];

describe("product strip stylesheet — list layout", () => {
  const LIST = '.magicx-aia-products[data-aia-products-layout="list"]';

  // The row scrolls sideways; the list scrolls down, inside its own cap, so a
  // long result set can't push the footer off the panel or the panel off the
  // page. Both axes are restated because the row rule sets both.
  it("scrolls the column vertically inside a capped height", () => {
    const row = ruleBody(styles, `${LIST} .magicx-aia-products-row`);
    expect(row).toContain("flex-direction: column");
    expect(row).toContain("overflow-y: auto");
    expect(row).toContain("overflow-x: hidden");
    expect(row).toContain("max-height: var(--aia-product-list-max-height");
    expect(row).toContain("overscroll-behavior-y: contain");
  });

  // A list row is the thumbnail's height, not the card width's: the media tile
  // gets both dimensions, and the card gives up its fixed width.
  it("turns each card into a full-width row with a fixed thumbnail", () => {
    expect(ruleBody(styles, `${LIST} .magicx-aia-product`)).toContain("flex-direction: row");
    expect(ruleBody(styles, `${LIST} .magicx-aia-product`)).toContain("width: auto");
    const media = ruleBody(styles, `${LIST} .magicx-aia-product-media`);
    expect(media).toContain("width: var(--aia-product-list-media-size");
    expect(media).toContain("height: var(--aia-product-list-media-size");
  });
});

describe("product strip stylesheet — theming", () => {
  // The dropdown sets a background but never a `color`. Anything inheriting
  // would pick up the HOST PAGE's text colour and render, e.g., black text on
  // a dark panel — one of the two bugs this feature inherited from the
  // prototype.
  it("never lets card text inherit the host page's colour", () => {
    for (const selector of TEXT_RULES) {
      const declarations = colorDeclarations(ruleBody(styles, selector));
      expect(declarations.length, `${selector} sets no color`).toBeGreaterThan(0);
      for (const value of declarations) {
        expect(value, `${selector} → color: ${value}`).not.toBe("inherit");
        expect(value, `${selector} → color: ${value}`).toContain("var(--aia-");
      }
    }
  });

  // One control restyles the whole panel: the strip's text resolves through
  // the same --aia-option-* tokens the suggestion options use, so setting the
  // option colours (or --aia-surface, which those defaults are tuned against)
  // moves suggestions and products together.
  it("resolves card text through the same token chain the options use", () => {
    expect(ruleBody(styles, ".magicx-aia-product-title")).toContain(
      "var(--aia-option-color-selected",
    );
    expect(ruleBody(styles, ".magicx-aia-product-price")).toContain(
      "var(--aia-option-color-selected",
    );
    expect(ruleBody(styles, ".magicx-aia-product-vendor")).toContain("var(--aia-option-color");
    expect(ruleBody(styles, ".magicx-aia-products-label")).toContain("var(--aia-option-color");
  });

  it("offers card-specific override tokens under the --aia- namespace", () => {
    for (const token of [
      "--aia-product-card-width",
      "--aia-product-gap",
      "--aia-product-bg",
      "--aia-product-bg-active",
      "--aia-product-media-bg",
      "--aia-product-title-color",
      "--aia-product-price-color",
      "--aia-product-vendor-color",
      "--aia-product-placeholder-image",
      "--aia-product-focus-ring",
      "--aia-products-label-color",
    ]) {
      expect(flatStyles, `missing token: ${token}`).toContain(`var(${token}`);
    }
  });

  // The panel's darkness comes from --aia-surface, which has nothing to do
  // with the OS setting — keying off the media query would make a dark panel
  // render light text on a light-mode machine.
  it("keys nothing off prefers-color-scheme", () => {
    expect(styles).not.toMatch(/@media[^{]*prefers-color-scheme/);
    expect(appearance).not.toMatch(/@media[^{]*prefers-color-scheme/);
  });

  // A card with no image draws the storefront pictogram, inlined as a data
  // URI so it needs no network and no asset pipeline, behind a token a
  // consumer can point at their own image.
  it("draws the inlined storefront pictogram on the no-image placeholder tile", () => {
    const body = ruleBody(
      styles,
      ".magicx-aia-product-media[data-aia-product-placeholder]::after",
    ).replace(/\s+/g, " ");
    expect(body).toContain('var( --aia-product-placeholder-image, url("data:image/svg+xml,');
    expect(body).toContain("center / contain no-repeat");
    // The old frame's declarations are gone, not merely covered up.
    expect(body).not.toContain("border:");
  });

  it("draws a visible focus ring on the cards", () => {
    expect(styles).toContain(".magicx-aia-product:focus-visible");
    expect(ruleBody(styles, ".magicx-aia-product:focus-visible")).toContain("outline:");
  });
});

describe("product strip stylesheet — overflow", () => {
  it("scrolls horizontally inside its own container", () => {
    const row = ruleBody(styles, ".magicx-aia-products-row");
    expect(row).toContain("overflow-x: auto");
    // Contained, so a trackpad fling at either end can't chain out to the page.
    expect(row).toContain("overscroll-behavior-x: contain");
  });

  it("cannot widen the panel however many cards there are", () => {
    // Cards never shrink or grow the row's content box beyond its own scroll
    // area, and the dropdown clips anything that would reach the page.
    expect(ruleBody(styles, ".magicx-aia-product")).toContain("flex: 0 0 auto");
    expect(ruleBody(styles, ".magicx-aia-products-row")).toContain("min-width: 0");
    expect(ruleBody(styles, ".magicx-aia-dropdown")).toContain("overflow: hidden");
  });

  it("hides the scrollbar chrome in all three engines", () => {
    const row = ruleBody(styles, ".magicx-aia-products-row");
    expect(row).toContain("scrollbar-width: none"); // Firefox
    expect(row).toContain("-ms-overflow-style: none"); // legacy Edge / IE
    expect(ruleBody(styles, ".magicx-aia-products-row::-webkit-scrollbar")).toContain(
      "display: none",
    ); // WebKit / Blink
  });

  it("leaves the box scrollable — it hides the bar, it does not disable scrolling", () => {
    const row = ruleBody(styles, ".magicx-aia-products-row");
    expect(row).not.toContain("overflow-x: hidden");
    expect(row).not.toContain("touch-action: none");
  });
});

describe("product strip stylesheet — options-grid overlap band", () => {
  // The grid carries a negative bottom margin so the footer rides up over its
  // reserved band. Whatever renders immediately after the grid inherits that
  // pull and would land on top of the last option row. Fixed where the band is
  // defined, not by cancelling the margin from the strip's own rules.
  it("zeroes the band at its source when a strip is present", () => {
    const body = ruleBody(appearance, "[data-aia-dropdown][data-aia-has-products]");
    expect(body).toContain("--aia-grid-overlap-bottom: 0px");
    expect(body).toContain("--aia-grid-scroll-bottom: 0px");
    // optionsPosition="above" flips which edge is in play.
    expect(body).toContain("--aia-grid-overlap-top: 0px");
    expect(body).toContain("--aia-grid-scroll-top: 0px");
    // The footer's fade exists to dissolve rows sliding under it; with the
    // strip in between it would just wash over the cards.
    expect(body).toContain("--aia-footer-fade-lead: 0px");
  });

  // This copy wins on SPECIFICITY: its above-rule is `:where()`-wrapped, which
  // contributes nothing, so two attributes beat one regardless of source
  // order. React's and Angular's shared copies carry a second, unwrapped
  // two-attribute form of the same rule and are a tie decided by order — so
  // what needs pinning here is the assumption, not the presence of the rule
  // (which the test above already proves by parsing its body). If someone
  // adds the unwrapped selector to this file to match a sibling package, the
  // band silently re-arms and this fires.
  it("relies on :where() — the above-rule must never gain a two-attribute form", () => {
    expect(appearance).not.toContain('[data-aia-dropdown][data-options-position="above"] {');
    expect(appearance).toContain("[data-aia-dropdown][data-aia-has-products] {");
  });

  it("does not touch the band when no strip is present", () => {
    // The base declaration is untouched, so an unconfigured SDK renders
    // byte-for-byte what it did before.
    const base = ruleBody(appearance, "[data-aia-dropdown]");
    expect(base).toContain("--aia-grid-overlap-bottom: calc(");
  });
});
