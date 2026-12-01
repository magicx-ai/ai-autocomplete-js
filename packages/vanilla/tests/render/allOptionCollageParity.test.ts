import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The All row's picture collage (`[data-aia-collage]`) is written once per
 * appearance copy: vanilla, React, Angular's shared copy and Angular's Tier 1
 * component stylesheet. CLAUDE.md's rule for a duplicated stylesheet is
 * "change every copy in the same commit, and back it with a parity test":
 * this pins every copy's collage rules to vanilla's, so none can drift.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

/** Every rule whose selector names the collage, as `selector { declarations }`. */
function collageRules(css: string): string[] {
  const rules: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].trim();
    if (selector.includes("[data-aia-collage")) rules.push(`${selector} { ${match[2].trim()} }`);
  }
  return rules;
}

const VANILLA = collageRules(read("packages/vanilla/src/appearance.css"));

const COPIES = [
  { name: "react", css: read("packages/react/src/appearance.css") },
  { name: "angular (shared)", css: read("packages/angular/src/lib/shared/appearance.css") },
  {
    name: "angular (Tier 1)",
    css: read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
  },
];

describe("All option collage stylesheet", () => {
  it("has collage rules in vanilla's appearance", () => {
    expect(VANILLA.length).toBeGreaterThan(0);
  });

  it.each(COPIES)("matches vanilla's collage rules in $name", ({ css }) => {
    expect(collageRules(css)).toEqual(VANILLA);
  });
});
