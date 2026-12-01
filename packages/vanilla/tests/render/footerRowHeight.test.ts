import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The footer's hint / branding row against the band the options grid reserves
 * for it. The band is `--aia-footer-gap + --aia-footer-row-height`, and the
 * footer rides up over it; the row itself took its height from what was in it.
 * With the brand link hidden (a consumer's `display: none`, or a branding
 * toggle built on one) the row shrank to the keyboard hint's 22px — and on a
 * phone, where the hint is hidden too, to nothing — so the footer's plate
 * stopped short of the band: a sliver of the next option row showed under
 * "tab to select" on desktop, and on a phone the grid ran past the dropdown's
 * bottom edge. Every copy now holds the row at the band's row height —
 * except where the product strip zeroes the band, which zeroes the floor too,
 * or a phone's empty row would leave a blank strip under the cards.
 *
 * jsdom has no layout, so this pins the contract in the stylesheets; the
 * geometry was checked in Chromium against the built bundle.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const ROWS = {
  vanilla: ["packages/vanilla/src/styles.css", ".magicx-aia-footer-row"],
  react: ["packages/react/src/components/DropdownFooter.module.css", ".row"],
  angular: [
    "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
    ".magicx-aia-footer-row",
  ],
} as const;

const APPEARANCE = {
  vanilla: "packages/vanilla/src/appearance.css",
  react: "packages/react/src/appearance.css",
  "angular shared": "packages/angular/src/lib/shared/appearance.css",
  "angular tier 1": "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
};

/** `css` with every at-rule block (`@media` …) removed, so only top-level rules remain. */
const withoutAtRules = (css: string) => {
  let out = "";
  for (let i = 0; i < css.length; i++) {
    if (css[i] !== "@") {
      out += css[i];
      continue;
    }
    let depth = 0;
    for (; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}" && --depth === 0) break;
    }
  }
  return out;
};

/** Declarations of the top-level rules whose selector is exactly `selector`. */
const topLevelRule = (css: string, selector: string) => {
  const escaped = selector.replace(/[.[\]]/g, "\\$&");
  const re = new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^{}]*)\\}`, "g");
  return [...withoutAtRules(css).matchAll(re)].map((m) => m[1]).join(";");
};

describe.each(Object.entries(ROWS))("the %s footer row", (_pkg, [file, selector]) => {
  it("is at least the row height the footer band reserves, with or without the badge", () => {
    expect(topLevelRule(read(file), selector)).toMatch(
      /min-height:\s*var\(--aia-footer-row-min-height,\s*var\(--aia-footer-row-height,\s*23px\)\);/,
    );
  });
});

describe.each(Object.entries(APPEARANCE))("the %s footer band", (_copy, file) => {
  it("reserves the footer gap plus that same row height", () => {
    expect(read(file)).toMatch(
      /--aia-footer-band:\s*calc\(\s*var\(--aia-footer-gap,\s*12px\)\s*\+\s*var\(--aia-footer-row-height,\s*23px\)\s*\);/,
    );
  });

  it("drops the row's floor where the product strip zeroes the band", () => {
    const css = read(file);
    const rule = topLevelRule(css, "[data-aia-dropdown][data-aia-has-products]");
    expect(rule).toMatch(/--aia-grid-scroll-bottom:\s*0px;/);
    expect(rule).toMatch(/--aia-footer-row-min-height:\s*0px;/);
  });
});
