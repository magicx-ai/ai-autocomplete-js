import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Two things a host page reaches for first when the widget sits in its own
 * design: how focus shows, and how wide the options panel is.
 *
 * Focus. The editor never draws a ring of its own. A page-wide
 * `:focus-visible { outline: … }` names a pseudo-class, which outranks the
 * consumer-isolation reset (0,0,5) and ties with the editor's base
 * `outline: none` (0,1,0), so the stylesheet that loads last decides — and
 * under a dev server, CSS-in-JS or route-split CSS that is the page's. The
 * ring then outlines the bare editor: a bar beside the caret while it is
 * empty, a box around the text once it isn't. The editor's focus rules sit at
 * (0,3,0) to win whatever the load order. A field-level ring is opt-in through
 * `--aia-focus-ring` on the wrapper's `:focus-within`, off by default.
 *
 * Width. The options panel is capped by `--aia-dropdown-max-width` (544px by
 * default; `none` spans the field), and on desktop it hugs its widest option
 * between `--aia-panel-min-width` and the full width — so `100%` there turns
 * the hug off.
 *
 * jsdom does not cascade, so these pin the rules as written; the parity tests
 * pin that the copies agree with each other.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

/** Normalised selectors → body of every top-level rule whose selector list includes it. */
function body(css: string, selector: string): string {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match = re.exec(flat);
  while (match !== null) {
    const selectors = match[1].split(",").map((s) => s.replace(/\s+/g, " ").trim());
    if (selectors.includes(selector)) return match[2].replace(/\s+/g, " ").trim();
    match = re.exec(flat);
  }
  throw new Error(`no rule for selector: ${selector}`);
}

/**
 * Class, attribute and pseudo-class count of a compound selector list entry —
 * the middle term of its specificity. Enough for the flat selectors pinned
 * here (no :is()/:where()/:not() arguments).
 */
function classTerm(selector: string): number {
  const withoutPseudoElements = selector.replace(/::[\w-]+/g, "");
  const classes = withoutPseudoElements.match(/\.[\w-]+/g)?.length ?? 0;
  const attributes = withoutPseudoElements.match(/\[[^\]]+\]/g)?.length ?? 0;
  const pseudoClasses = withoutPseudoElements.match(/:[\w-]+/g)?.length ?? 0;
  return classes + attributes + pseudoClasses;
}

const VANILLA = read("packages/vanilla/src/styles.css");

const SHELLS = [
  {
    name: "vanilla",
    css: VANILLA,
    wrapper: ".magicx-aia-input-wrapper",
    editor: ".magicx-aia-input",
  },
  {
    name: "react",
    css: read("packages/react/src/AIAutocomplete.module.css"),
    wrapper: ".inputWrapper",
    editor: ".input",
  },
  {
    name: "angular",
    css: read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
    wrapper: ".magicx-aia-input-wrapper",
    editor: ".magicx-aia-input",
  },
];

const DROPDOWNS = [
  { name: "vanilla", css: VANILLA, selector: ".magicx-aia-dropdown" },
  {
    name: "react",
    css: read("packages/react/src/AIAutocompleteDropdown.module.css"),
    selector: ".dropdown",
  },
  {
    name: "angular",
    css: read(
      "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
    ),
    selector: ".magicx-aia-dropdown",
  },
];

const APPEARANCES = [
  "packages/vanilla/src/appearance.css",
  "packages/react/src/appearance.css",
  "packages/angular/src/lib/shared/appearance.css",
  "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
];

/** The strongest page focus rules seen in practice: `[contenteditable]:focus-visible`, `.app :focus-visible`. */
const PAGE_FOCUS_RULE_CLASS_TERM = 2;

describe.each(SHELLS)("$name: focus shows on the field, never on the bare editor", (shell) => {
  for (const pseudo of [":focus", ":focus-visible"]) {
    const selector = `${shell.editor}[contenteditable]${pseudo}`;

    it(`${selector} clears the outline`, () => {
      expect(body(shell.css, selector)).toBe("outline: none;");
    });

    it(`${selector} outranks a page's ${pseudo} rule on specificity, not load order`, () => {
      // Given the strongest page focus rule a host is likely to ship
      // When the editor's own focus rule is weighed against it
      // Then it wins on specificity alone, so stylesheet order cannot matter
      expect(classTerm(selector)).toBeGreaterThan(PAGE_FOCUS_RULE_CLASS_TERM);
    });
  }

  it("the field's focus ring is opt-in through --aia-focus-ring and off by default", () => {
    expect(body(shell.css, `${shell.wrapper}:focus-within`)).toBe(
      "outline: var(--aia-focus-ring, none); outline-offset: var(--aia-focus-ring-offset, 0px);",
    );
  });
});

describe.each(DROPDOWNS)("$name: the options panel's width is the host's to set", (dropdown) => {
  it("caps the panel at --aia-dropdown-max-width, 544px by default", () => {
    expect(body(dropdown.css, dropdown.selector)).toContain(
      "max-width: var(--aia-dropdown-max-width, 544px);",
    );
  });
});

describe.each(APPEARANCES)("%s: the hug can be turned off with --aia-panel-min-width", (file) => {
  it("floors the hugged width at --aia-panel-min-width and caps it at the full width", () => {
    // Given a host that sets --aia-panel-min-width: 100%
    // When the panel hugs its options on desktop
    // Then the clamp's floor and ceiling are both the full width: no hug
    const css = read(file).replace(/\s+/g, " ");
    expect(css).toContain(
      "width: clamp( min(var(--aia-panel-min-width, 160px), 100%), var(--aia-panel-fit-width, 100%), 100% );",
    );
  });
});
