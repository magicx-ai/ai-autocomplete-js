import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const COPIES = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/shared/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
];
const SELECTORS = [
  "[data-aia-dropdown] [data-aia-footer]::before",
  '[data-aia-dropdown][data-options-position="above"] [data-aia-footer]::before',
  ':where(.magicx-aia[data-options-position="above"]) [data-aia-dropdown] [data-aia-footer]::before',
];

interface Rule {
  selectors: string[];
  body: string;
  ancestors: string[];
}

// Keep each rule's enclosing blocks so media rules cannot pass as global rules.
function rules(css: string, ancestors: string[] = []): Rule[] {
  const result: Rule[] = [];
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let start = 0;
  while (start < source.length) {
    const open = source.indexOf("{", start);
    if (open === -1) break;
    const header = source.slice(start, open).replace(/\s+/g, " ").trim();
    let end = open + 1;
    let depth = 1;
    while (end < source.length && depth > 0) {
      if (source[end] === "{") depth++;
      if (source[end] === "}") depth--;
      end++;
    }
    if (depth !== 0) throw new Error("Unbalanced CSS block");
    const body = source.slice(open + 1, end - 1);
    if (header.startsWith("@")) {
      result.push(...rules(body, [...ancestors, header]));
    } else {
      result.push({
        selectors: header.split(",").map((selector) => selector.trim()),
        body,
        ancestors,
      });
    }
    start = end;
  }
  return result;
}

function declarations(matching: Rule[]): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const rule of matching) {
    for (const declaration of rule.body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      resolved[declaration.slice(0, colon).trim()] = declaration
        .slice(colon + 1)
        .replace(/\s+/g, " ")
        .trim();
    }
  }
  return resolved;
}

function normalize(value: string): string {
  return value.replace(/\s+/g, "");
}

describe("footer fade is solid from the footer's top edge", () => {
  for (const copy of COPIES) {
    const parsed = rules(fs.readFileSync(path.join(ROOT, copy), "utf8"));

    it(`${copy} limits opaque footers to the desktop media block`, () => {
      for (const selector of SELECTORS) {
        const opaqueRules = parsed.filter((rule) => {
          const values = declarations([rule]);
          return (
            rule.selectors.includes(selector) &&
            values.inset === "0" &&
            normalize(values.background ?? "") === "var(--aia-surface,#ffffff)"
          );
        });
        expect.soft(opaqueRules.length, selector).toBeGreaterThan(0);
        for (const rule of opaqueRules) {
          expect.soft(rule.ancestors.map(normalize), selector).toContain("@media(min-width:769px)");
        }
      }
    });

    for (const direction of ["bottom", "top"] as const) {
      it(`${copy} is solid from the footer's top edge with the to ${direction} fade outside media blocks`, () => {
        const selectors = direction === "bottom" ? [SELECTORS[0]] : [SELECTORS[2]];
        if (direction === "top" && (copy === COPIES[1] || copy === COPIES[2])) {
          selectors.push(SELECTORS[1]);
        }
        for (const selector of selectors) {
          const fadeRules = parsed.filter(
            (rule) =>
              rule.ancestors.length === 0 &&
              rule.selectors.length === selectors.length &&
              rule.selectors.includes(selector),
          );
          const expected = `linear-gradient(to ${direction}, transparent, var(--aia-surface, #ffffff) var(--aia-footer-fade-lead, 20px))`;
          expect
            .soft(normalize(declarations(fadeRules).background ?? ""), selector)
            .toBe(normalize(expected));
        }
      });
    }
  }
});
