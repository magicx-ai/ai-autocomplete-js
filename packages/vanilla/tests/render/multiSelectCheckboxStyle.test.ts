import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");

function topLevel(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let out = "";
  for (let i = 0; i < noComments.length; i++) {
    if (noComments[i] !== "@") {
      out += noComments[i];
      continue;
    }
    // Skip the complete at-rule.
    let depth = 0;
    let seenBrace = false;
    while (i < noComments.length) {
      const ch = noComments[i];
      if (ch === "{") {
        depth++;
        seenBrace = true;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) break;
      } else if (ch === ";" && !seenBrace) {
        break;
      }
      i++;
    }
  }
  return out;
}

function declarations(css: string, selector: string): Record<string, string> {
  const resolved: Record<string, string> = {};
  let found = false;
  const rules = topLevel(css);
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match = pattern.exec(rules);
  while (match !== null) {
    const selectors = match[1]
      .split(",")
      .map((value) =>
        value.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim(),
      );
    if (selectors.includes(selector)) {
      found = true;
      for (const declaration of match[2].split(";")) {
        const colon = declaration.indexOf(":");
        if (colon === -1) continue;
        const property = declaration.slice(0, colon).replace(/\s+/g, " ").trim();
        resolved[property] = declaration
          .slice(colon + 1)
          .replace(/\s+/g, " ")
          .replace(/\(\s+/g, "(")
          .replace(/\s+\)/g, ")")
          .trim();
      }
    }
    match = pattern.exec(rules);
  }
  if (!found) throw new Error(`no rule for selector: ${selector}`);
  return resolved;
}

/** Bodies of every `@media (forced-colors: active)` block, which topLevel() skips. */
function forcedColorsBodies(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const bodies: string[] = [];
  const marker = /@media\s*\(forced-colors:\s*active\)\s*\{/g;
  let m = marker.exec(noComments);
  while (m !== null) {
    let depth = 1;
    let i = marker.lastIndex;
    const start = i;
    while (i < noComments.length && depth > 0) {
      if (noComments[i] === "{") depth++;
      else if (noComments[i] === "}") depth--;
      i++;
    }
    bodies.push(noComments.slice(start, i - 1));
    m = marker.exec(noComments);
  }
  return bodies.join("\n");
}

describe.each([
  {
    name: "vanilla",
    icon: ".magicx-aia-option-icon",
    file: "packages/vanilla/src/styles.css",
    content: ".magicx-aia-option-content",
    checkbox: ".magicx-aia-checkbox",
    row: ".magicx-aia-option",
    doneFile: "packages/vanilla/src/styles.css",
    done: ".magicx-aia-multi-done",
  },
  {
    name: "react",
    icon: ".icon",
    file: "packages/react/src/components/SuggestionItem.module.css",
    content: ".content",
    checkbox: ".checkbox",
    row: ".item",
    doneFile: "packages/react/src/AIAutocompleteDropdown.module.css",
    done: ".multiDone",
  },
  {
    name: "angular",
    icon: ".aia-suggestion-icon",
    file: "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
    content: ".aia-suggestion-content",
    checkbox: ".aia-checkbox",
    row: ".aia-suggestion-item",
    doneFile:
      "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
    done: ".magicx-aia-multi-done",
  },
])("$name multi_select checkbox styles", ({
  file,
  content,
  checkbox,
  icon,
  row,
  doneFile,
  done,
}) => {
  const css = fs.readFileSync(path.join(ROOT, file), "utf8");

  it("centers the checkbox beside option text with a 10px gap", () => {
    expect(declarations(css, `${content}:has(${checkbox})`)).toMatchObject({
      display: "flex",
      "align-items": "center",
      gap: "10px",
    });
  });

  it("lays an option icon out beside the checkbox without the hanging indent", () => {
    expect(declarations(css, `${content}:has(${checkbox}):has(${icon})`)).toMatchObject({
      "padding-left": "0",
      "text-indent": "0",
    });
    expect(declarations(css, `${content}:has(${checkbox}) ${icon}`)).toMatchObject({
      "margin-right": "0",
    });
  });

  it("declares the icon reset after the icon's hanging indent, so it wins", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    // The icon rule itself: the first rule that names the icon and hangs the text.
    const indent = rules.search(
      new RegExp(
        `:has\\(${icon.replace(".", "\\.")}\\)\\s*\\{[^}]*text-indent:\\s*calc\\(-1em - 8px\\)`,
      ),
    );
    const reset = rules.indexOf(`${content}:has(${checkbox}):has(${icon})`);
    expect(indent).toBeGreaterThan(-1);
    expect(reset).toBeGreaterThan(indent);
  });

  it("uses a fixed 18px checkbox with a hidden unchecked mark", () => {
    expect(declarations(css, checkbox)).toMatchObject({
      width: "18px",
      height: "18px",
      flex: "0 0 18px",
      border:
        "1.5px solid var(--aia-checkbox-border, color-mix(in srgb, var(--aia-option-color, var(--aia-color-text-default, #262626)) 65%, transparent))",
      "border-radius": "6px",
      background: "var(--aia-surface)",
      color: "transparent",
      "line-height": "1",
    });
  });

  it("draws the tick as a rounded SF-style stroke in the box's text colour", () => {
    const mark = declarations(css, `${checkbox}::after`);
    expect(mark).toMatchObject({ content: '""', background: "currentColor" });
    for (const prop of ["mask", "-webkit-mask"]) {
      expect(mark[prop]).toContain("M5.2 12.6l4.6 4.6 9-10.6");
      expect(mark[prop]).toContain("stroke-linecap='round'");
      expect(mark[prop]).toContain("stroke-linejoin='round'");
    }
  });

  it("keeps the mark inside the box whatever indent the row inherits", () => {
    expect(declarations(css, checkbox)).toMatchObject({
      display: "inline-flex",
      "align-items": "center",
      "justify-content": "center",
      "text-indent": "0",
    });
  });

  it("uses the solid confirm fill with a contrasting mark when checked", () => {
    expect(declarations(css, `${checkbox}[data-checked="true"]`)).toMatchObject({
      background: "var(--aia-confirm-bg, #262626)",
      "border-color": "var(--aia-confirm-bg, #262626)",
      color: "var(--aia-confirm-color, #ffffff)",
    });
  });

  it("paints the forced-colors tick only on checked boxes", () => {
    const forced = forcedColorsBodies(css);
    expect(declarations(forced, `${checkbox}[data-checked="true"]::after`)).toMatchObject({
      "forced-color-adjust": "none",
      background: "CanvasText",
    });
    expect(() => declarations(forced, `${checkbox}::after`)).toThrow(/no rule for selector/);
  });

  it("keeps the option background on checked rows", () => {
    expect(declarations(css, `${row}:has(${checkbox}[data-checked="true"])`)).toMatchObject({
      background: "var(--aia-option-bg, transparent)",
    });
  });

  it.each([
    `${content}:has(${checkbox})`,
    checkbox,
    `${checkbox}[data-checked="true"]`,
    `${row}:has(${checkbox}[data-checked="true"])`,
  ])("does not declare font-weight in %s", (selector) => {
    expect(declarations(css, selector)).not.toHaveProperty("font-weight");
  });

  it("uses a soft Done button sized to the options, with a minimum width", () => {
    const doneCss = fs.readFileSync(path.join(ROOT, doneFile), "utf8");
    expect(declarations(doneCss, done)).toMatchObject({
      display: "block",
      width: "var(--aia-multi-done-width, var(--aia-multi-done-fit, 100%))",
      "min-width": "min(var(--aia-multi-done-min-width, 120px), 100%)",
      "max-width": "100%",
      height: "44px",
      padding: "0 12px",
      border: "none",
      "border-radius": "12px",
      background: "var(--aia-multi-done-bg, var(--aia-done-bg, #e4e8f0))",
      color: "var(--aia-multi-done-color, var(--aia-done-color, #2a3150))",
      "font-family": "inherit",
      "font-size": "15px",
      "font-weight": "600",
      cursor: "pointer",
    });
    expect(declarations(doneCss, done)).not.toHaveProperty("margin-left");
  });
});

describe("footer under a picker's Done button", () => {
  it.each([
    [
      "vanilla",
      "packages/vanilla/src/styles.css",
      ".magicx-aia-dropdown:has([data-aia-multi-actions]) [data-aia-footer]",
      ".magicx-aia-dropdown:has([data-aia-time-wheel]) [data-aia-footer]",
    ],
    [
      "react",
      "packages/react/src/AIAutocompleteDropdown.module.css",
      ".dropdown:has([data-aia-multi-done]) [data-aia-footer]",
      ".dropdown:has([data-aia-time-wheel]) [data-aia-footer]",
    ],
    [
      "angular",
      "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
      ".magicx-aia-dropdown:has([data-aia-multi-done]) [data-aia-footer]",
      ".magicx-aia-dropdown:has([data-aia-time-wheel]) [data-aia-footer]",
    ],
  ])("%s hides the footer while multi-select or the time wheel shows", (_name, file, multi, time) => {
    const css = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(declarations(css, multi)).toEqual({ display: "none" });
    expect(declarations(css, time)).toEqual({ display: "none" });
  });
});
