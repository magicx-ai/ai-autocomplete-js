import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The floating options box styles Done, its wrapper and the scrollbar through
 * data-aia-* hooks, because React renders CSS-module class names. The parity
 * test compares the four stylesheets with each other, so it cannot tell when a
 * hook matches no element in one package; this pins that every package's DOM
 * carries the hooks the block styles, and that the scrollbar's colours are
 * defined in both themes.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

const DOM = {
  vanilla: [
    "packages/vanilla/src/render/renderDropdown.ts",
    "packages/vanilla/src/render/scrollArrow.ts",
  ],
  react: ["packages/react/src/AIAutocompleteDropdown.tsx"],
  angular: [
    "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.html",
  ],
} as const;

const HOOKS = ["data-aia-multi-done", "data-aia-multi-actions", "data-aia-scroll-arrow"];

const COPIES = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/shared/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
] as const;

function floatingBlock(file: string): string {
  const css = read(file);
  const start = css.indexOf("/* Floating options box");
  const end = css.indexOf("/* End floating options box. */");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return css.slice(start, end);
}

describe("floating options box hooks", () => {
  it.each(COPIES)("%s styles Done and the scrollbar by attribute, not class", (file) => {
    const block = floatingBlock(file);
    for (const hook of HOOKS) expect(block).toContain(`[${hook}]`);
    expect(block).not.toMatch(/\.magicx-aia-(multi-done|scroll-arrow)\b/);
  });

  it.each(Object.entries(DOM))("%s renders every hook the block styles", (_, files) => {
    const source = files.map(read).join("\n");
    for (const hook of HOOKS) expect(source, hook).toContain(hook);
  });

  it.each(COPIES)("%s defines the scrollbar colours in the light and dark tokens", (file) => {
    const css = read(file);
    const dark = css.indexOf(':where(.magicx-aia[data-mode="dark"])');
    expect(dark).toBeGreaterThan(-1);
    for (const token of ["--aia-scrollbar-track:", "--aia-scrollbar-thumb:"]) {
      const light = css.indexOf(token);
      expect(light, token).toBeGreaterThan(-1);
      expect(light, token).toBeLessThan(dark);
      expect(css.indexOf(token, dark), token).toBeGreaterThan(dark);
    }
  });
});
