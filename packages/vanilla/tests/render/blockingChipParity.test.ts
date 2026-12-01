import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The chip that empties the search (`custom_fields.blocking_filters`) is greyed
 * out by a rule in each editor stylesheet: vanilla, React and Angular Tier 1.
 * This pins the three copies to the same declarations.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

/** The declarations of the first rule whose selector is exactly `selector`, sorted. */
function rule(css: string, selector: string): string[] {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for selector: ${selector}`);
  const open = css.indexOf("{", at);
  return css
    .slice(open + 1, css.indexOf("}", open))
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .sort();
}

const COPIES = [
  {
    file: "packages/vanilla/src/styles.css",
    selector: ":where(.magicx-aia-input) strong.magicx-aia-segment--blocking",
  },
  {
    file: "packages/react/src/AIAutocomplete.module.css",
    selector: ':where(.input) strong[class~="magicx-aia-segment--blocking"]',
  },
  {
    file: "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
    selector: ':where(.magicx-aia-input) strong[class~="magicx-aia-segment--blocking"]',
  },
];

const REMOVE_COPIES = [
  {
    file: "packages/vanilla/src/styles.css",
    selector:
      ":where(.magicx-aia-input) strong.magicx-aia-segment--blocking span.magicx-aia-segment-remove",
  },
  {
    file: "packages/react/src/AIAutocomplete.module.css",
    selector:
      ':where(.input) strong[class~="magicx-aia-segment--blocking"] span[class~="magicx-aia-segment-remove"]',
  },
  {
    file: "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
    selector:
      ':where(.magicx-aia-input) strong[class~="magicx-aia-segment--blocking"] span[class~="magicx-aia-segment-remove"]',
  },
];

describe("the blocking chip's × rule matches across the editor stylesheets", () => {
  it.each(REMOVE_COPIES)("$file", ({ file, selector }) => {
    // The formatter wraps a long calc() across lines, so declarations compare without whitespace.
    const compact = (declarations: string[]) => declarations.map((d) => d.replace(/\s+/g, ""));
    expect(compact(rule(read(file), selector))).toEqual([
      "opacity:calc(var(--aia-chip-remove-opacity,0.32)/var(--aia-blocking-chip-opacity,0.5))",
    ]);
    expect(compact(rule(read(file), `${selector}:hover`))).toEqual([
      "opacity:calc(var(--aia-chip-remove-opacity-hover,0.7)/var(--aia-blocking-chip-opacity,0.5))",
    ]);
  });
});

describe("the blocking chip rule matches across the editor stylesheets", () => {
  const [vanilla] = COPIES;
  it.each(COPIES)("$file", ({ file, selector }) => {
    expect(rule(read(file), selector)).toEqual(rule(read(vanilla.file), vanilla.selector));
    expect(rule(read(file), selector)).toEqual(["opacity: var(--aia-blocking-chip-opacity, 0.5)"]);
  });
});
