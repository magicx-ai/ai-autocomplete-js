import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The arrow submit button is drawn by all three packages, each from its own
 * stylesheet. While a submit is in progress the arrow gives way to a spinner:
 * this pins the three copies of that state to the same declarations. Each copy
 * names its own keyframes (vanilla shares the add-to-cart button's).
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

const COPIES = [
  {
    name: "vanilla",
    css: read("packages/vanilla/src/styles.css"),
    button: ".magicx-aia-submit",
    spin: "magicx-aia-product-cart-spin",
  },
  {
    name: "react",
    css: read("packages/react/src/components/SubmitButton.module.css"),
    button: ".submitButton",
    spin: "submitSpin",
  },
  {
    name: "angular",
    css: read("packages/angular/src/lib/internal/submit-button/submit-button.component.css"),
    button: ".magicx-aia-submit-button",
    spin: "magicx-aia-submit-spin",
  },
];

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

function keyframes(css: string, name: string): string {
  const at = css.indexOf(`@keyframes ${name} {`);
  if (at < 0) throw new Error(`no keyframes: ${name}`);
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("} }", open) + 1).trim();
}

describe("submit button busy state: the three stylesheets match", () => {
  it.each(COPIES)("$name hides the arrow", ({ css, button }) => {
    expect(rule(css, `${button}:where([data-aia-submit-state="busy"]) svg`)).toEqual([
      "display: none",
    ]);
  });

  it.each(COPIES)("$name spins the add-to-cart arc in its place", ({ css, button, spin }) => {
    expect(rule(css, `${button}:where([data-aia-submit-state="busy"])::after`)).toEqual(
      [
        `animation: ${spin} 0.8s linear infinite`,
        "border-radius: 50%",
        "border-right-color: transparent",
        "border: var(--aia-spinner-width, 2px) solid var(--aia-submit-spinner-color, currentColor)",
        "box-sizing: border-box",
        'content: ""',
        "height: var(--aia-spinner-size, 16px)",
        "width: var(--aia-spinner-size, 16px)",
      ].sort(),
    );
    expect(keyframes(css, spin)).toBe("to { transform: rotate(360deg); }");
  });

  it.each(COPIES)("$name turns it slower under reduced motion", ({ css, button }) => {
    const blocks = css.split("@media (prefers-reduced-motion: reduce) {").slice(1);
    expect(
      blocks.some((block) =>
        block.startsWith(
          ` ${button}:where([data-aia-submit-state="busy"])::after { animation-duration: 2s; }`,
        ),
      ),
    ).toBe(true);
  });
});
