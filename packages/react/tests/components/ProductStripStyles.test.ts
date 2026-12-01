import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The strip's theming and overflow guarantees are cascade properties — they
 * hold because of which tokens the rules read and which box owns the scroll,
 * neither of which jsdom evaluates (no layout engine, no `var()` resolution).
 * These read the shipped stylesheet instead.
 *
 * This layer is also a *duplicate*: the React package renders the core in
 * headless mode, so vanilla's auto-injected stylesheet never fires on its
 * behalf and React ships its own copy (same rationale as the layout
 * primitives). Duplication drifts, so this file asserts the contract both
 * copies have to satisfy.
 */
const styles = fs.readFileSync(
  path.resolve(__dirname, "../../src/components/ProductStrip.module.css"),
  "utf8",
);
const appearance = fs.readFileSync(path.resolve(__dirname, "../../src/appearance.css"), "utf8");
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
  return [...body.matchAll(/(?:^|[;{\s])color:\s*([^;]+);/g)].map((m) => m[1].trim());
}

const TEXT_RULES = [".label", ".card", ".vendor", ".title", ".price"];

describe("ProductStrip stylesheet — theming", () => {
  // The dropdown sets a background but never a `color`. Anything inheriting
  // would pick up the HOST PAGE's text colour — black text on a dark panel.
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

  it("resolves card text through the same token chain the options use", () => {
    expect(ruleBody(styles, ".title")).toContain("var(--aia-option-color-selected");
    expect(ruleBody(styles, ".price")).toContain("var(--aia-option-color-selected");
    expect(ruleBody(styles, ".vendor")).toContain("var(--aia-option-color");
    expect(ruleBody(styles, ".label")).toContain("var(--aia-option-color");
  });

  // Same token names as the vanilla copy — a consumer theming one package must
  // see the same result in the other.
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
      expect(flatStyles, `missing token: ${token}`).toContain(`var(${token}`);
    }
  });

  it("keys nothing off prefers-color-scheme", () => {
    expect(styles).not.toMatch(/@media[^{]*prefers-color-scheme/);
  });

  // A card with no image draws the storefront pictogram, inlined as a data
  // URI so it needs no network and no asset pipeline, behind a token a
  // consumer can point at their own image.
  it("draws the inlined storefront pictogram on the no-image placeholder tile", () => {
    const body = ruleBody(styles, ".media[data-aia-product-placeholder]::after").replace(
      /\s+/g,
      " ",
    );
    expect(body).toContain('var( --aia-product-placeholder-image, url("data:image/svg+xml,');
    expect(body).toContain("center / contain no-repeat");
    // The old frame's declarations are gone, not merely covered up.
    expect(body).not.toContain("border:");
  });

  it("draws a visible focus ring on the cards", () => {
    expect(ruleBody(styles, ".card:focus-visible")).toContain("outline:");
  });
});

describe("ProductStrip stylesheet — overflow", () => {
  it("scrolls horizontally inside its own container", () => {
    const row = ruleBody(styles, ".row");
    expect(row).toContain("overflow-x: auto");
    expect(row).toContain("overscroll-behavior-x: contain");
    expect(row).toContain("min-width: 0");
    expect(ruleBody(styles, ".card")).toContain("flex: 0 0 auto");
  });

  it("hides the scrollbar chrome in all three engines", () => {
    const row = ruleBody(styles, ".row");
    expect(row).toContain("scrollbar-width: none"); // Firefox
    expect(row).toContain("-ms-overflow-style: none"); // legacy Edge / IE
    expect(ruleBody(styles, ".row::-webkit-scrollbar")).toContain("display: none"); // WebKit/Blink
  });

  it("leaves the box scrollable — it hides the bar, it does not disable scrolling", () => {
    const row = ruleBody(styles, ".row");
    expect(row).not.toContain("overflow-x: hidden");
    expect(row).not.toContain("touch-action: none");
  });
});

describe("appearance layer — options-grid overlap band", () => {
  it("zeroes the band at its source when a strip is present", () => {
    const body = ruleBody(appearance, "[data-aia-dropdown][data-aia-has-products]");
    expect(body).toContain("--aia-grid-overlap-bottom: 0px");
    expect(body).toContain("--aia-grid-scroll-bottom: 0px");
    expect(body).toContain("--aia-grid-overlap-top: 0px");
    expect(body).toContain("--aia-grid-scroll-top: 0px");
    expect(body).toContain("--aia-footer-fade-lead: 0px");
  });

  // React's above-position rule carries a second, unwrapped selector
  // ([data-aia-dropdown][data-options-position="above"]) with the SAME
  // two-attribute specificity, so source order is what decides — unlike
  // vanilla, where the :where()-wrapped selector loses on specificity alone.
  it("is declared after the optionsPosition=above rule that re-arms the band", () => {
    const aboveIdx = appearance.indexOf('[data-aia-dropdown][data-options-position="above"] {');
    const stripIdx = appearance.indexOf("[data-aia-dropdown][data-aia-has-products] {");
    expect(aboveIdx).toBeGreaterThan(-1);
    expect(stripIdx).toBeGreaterThan(aboveIdx);
  });
});
