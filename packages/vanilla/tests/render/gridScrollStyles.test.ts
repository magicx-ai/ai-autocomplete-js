import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The options list's scroll box, in all three hand-maintained copies of the
 * Grid layout primitive. Safari drew a permanent scrollbar on the list and let
 * a fling past its end scroll the page behind the dropdown; Chrome did
 * neither. The cause was a ::-webkit-scrollbar rule — Safari honours it, and
 * any custom ::-webkit-scrollbar styling replaces Safari's auto-hiding overlay
 * scrollbar with a drawn one — and no overscroll containment on the list.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const COPIES = {
  vanilla: "packages/vanilla/src/layout/Grid.css",
  react: "packages/react/src/layout/Grid.css",
  angular: "packages/angular/src/lib/internal/layout/grid.component.css",
};

const scrollRule = (css: string) => {
  const m = /\.aia-grid\[data-scroll\]\s*\{([^}]*)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  if (!m) throw new Error("no .aia-grid[data-scroll] rule");
  return m[1];
};

describe.each(Object.entries(COPIES))("the %s options-list scroll box", (_pkg, file) => {
  const css = fs.readFileSync(path.join(ROOT, file), "utf8");

  it("keeps a fling past either end of the list off the page", () => {
    expect(scrollRule(css)).toMatch(/overscroll-behavior:\s*contain;/);
  });

  it("hides its scrollbar in every engine", () => {
    expect(scrollRule(css)).toMatch(/scrollbar-width:\s*none;/);
    expect(css).toMatch(
      /\.aia-grid\[data-scroll\]::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/,
    );
  });
});
