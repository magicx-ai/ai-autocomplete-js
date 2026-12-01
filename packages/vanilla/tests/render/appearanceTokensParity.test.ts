import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The appearance layer — the `--aia-*` design tokens every rule reads — ships
 * as three hand-maintained copies, for the same reason the input/option rules
 * and the layout primitives do: React and Angular run the core in `"headless"`
 * mode, so vanilla's auto-injected stylesheet never fires on their behalf.
 *
 * `inputAndOptionsParity.test.ts` compares the RULES, and that is exactly why
 * this file exists. A rule reads `box-shadow: var(--aia-shadow, none)` in all
 * three packages, so the rule-level test passes — while the token behind it is
 * defined in only two of them and the third silently falls back to `none`.
 * That is what happened to `--aia-shadow`: Angular's Tier 1 input carried no
 * elevation at all, through a redesign and a CHANGELOG entry claiming it
 * "now honours --aia-shadow". Honouring a variable nothing defines is `none`.
 *
 * So this compares the token TABLE: every `--aia-*` declaration each copy
 * resolves for the light and dark blocks. A token added to one copy and
 * forgotten in another fails here, by name.
 *
 * A token that genuinely must differ per package goes in IGNORED_TOKENS with a
 * written reason, per CLAUDE.md's rule for duplicated stylesheets.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

const VANILLA = read("packages/vanilla/src/appearance.css");
const REACT = read("packages/react/src/appearance.css");
const ANGULAR = read("packages/angular/src/lib/shared/appearance.css");

/**
 * Tokens excluded from the comparison, with the reason. Anything listed here
 * is a known divergence, not a licence to add more.
 */
const IGNORED_TOKENS: Record<string, string> = {
  // Angular resolves to #b0b0b0 (opaque) where vanilla and React use a
  // translucent slate hairline, rgba(17, 24, 39, 0.14). Reconciling it changes
  // the Angular input's border visibly, so it belongs in its own PR rather
  // than riding along with a shadow change — but it stays pinned here so the
  // gap can't widen unnoticed in the meantime.
  "--aia-border": "Angular's light-mode border has diverged; reconciled separately",
};

/**
 * Tokens Angular alone leaves out, with the reason: vanilla and React still
 * compare them. The "See all results" button (`seeAllResults`) is drawn by
 * vanilla's Tier 1 and React's `<AIAutocomplete>`; Angular draws no such
 * button yet, so it has no rule to read these.
 */
const ANGULAR_IGNORED_TOKENS: Record<string, string> = {
  "--aia-see-all-bg": "seeAllResults is not in Angular yet",
  "--aia-see-all-bg-hover": "seeAllResults is not in Angular yet",
  "--aia-see-all-color": "seeAllResults is not in Angular yet",
};

/**
 * The two token blocks each copy declares outside any at-rule. The
 * `prefers-color-scheme` blocks are skipped along with every other at-rule
 * (see `topLevel`), the same way `inputAndOptionsParity` treats them.
 */
const BLOCKS = [
  { key: "LIGHT", selector: ":where(.magicx-aia)" },
  { key: "DARK", selector: ':where(.magicx-aia[data-mode="dark"])' },
];

/** Strip comments and any at-rule block (@media, @supports, @keyframes …). */
function topLevel(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let out = "";
  for (let i = 0; i < noComments.length; i++) {
    if (noComments[i] !== "@") {
      out += noComments[i];
      continue;
    }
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

/**
 * Every `--aia-*` declaration the given selector resolves, in source order,
 * last value per token winning — the cascade result, not one rule's text, so a
 * copy that splits its tokens across two rules still compares equal.
 */
function tokens(
  css: string,
  selector: string,
  ignored: Record<string, string> = IGNORED_TOKENS,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  let found = false;
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const flat = topLevel(css);
  let match = re.exec(flat);
  while (match !== null) {
    const selectors = match[1].split(",").map((s) => s.replace(/\s+/g, " ").trim());
    if (selectors.includes(selector)) {
      found = true;
      for (const decl of match[2].split(";")) {
        const colon = decl.indexOf(":");
        if (colon === -1) continue;
        const prop = decl.slice(0, colon).replace(/\s+/g, " ").trim();
        if (!prop.startsWith("--aia-")) continue;
        if (prop in ignored) continue;
        resolved[prop] = decl
          .slice(colon + 1)
          .replace(/\s+/g, " ")
          .trim();
      }
    }
    match = re.exec(flat);
  }
  if (!found) throw new Error(`no rule for selector: ${selector}`);
  return resolved;
}

describe("appearance tokens stay in sync across the three packages", () => {
  for (const block of BLOCKS) {
    for (const [wrapper, css, ignored] of [
      ["react", REACT, IGNORED_TOKENS],
      ["angular", ANGULAR, { ...IGNORED_TOKENS, ...ANGULAR_IGNORED_TOKENS }],
    ] as const) {
      it(`${block.key} — ${wrapper} declares the same tokens as vanilla`, () => {
        expect(Object.keys(tokens(css, block.selector, ignored)).sort()).toEqual(
          Object.keys(tokens(VANILLA, block.selector, ignored)).sort(),
        );
      });

      it(`${block.key} — ${wrapper} gives them the same values as vanilla`, () => {
        expect(tokens(css, block.selector, ignored)).toEqual(
          tokens(VANILLA, block.selector, ignored),
        );
      });
    }
  }
});

/**
 * The token this test was written for. `--aia-shadow` is only reachable
 * through the wrapper rule's `var(--aia-shadow, none)`, so a missing
 * definition reads as "no elevation" rather than as an error — nothing else in
 * the suite would notice.
 */
describe("the input elevation token is defined, not just referenced", () => {
  it.each([
    ["vanilla", VANILLA],
    ["react", REACT],
    ["angular", ANGULAR],
  ])("%s defines --aia-shadow in both light and dark", (_label, css) => {
    for (const block of BLOCKS) {
      const value = tokens(css, block.selector)["--aia-shadow"];
      expect(value, `${block.key} --aia-shadow`).toBeTruthy();
    }
  });
});

/**
 * Angular's Tier 1 input has a fourth, input-only copy of the token table.
 * It carries few of the dropdown's tokens (the dropdown ships the shared copy
 * whenever it renders), but every confirm and Done token it does declare must
 * match the shared copy, so the pickers' buttons read the same either way.
 */
describe("angular's full-input copy carries the Done and confirm tokens", () => {
  const FULL = read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css");
  const PICKER_TOKENS = [
    "--aia-confirm-bg",
    "--aia-confirm-bg-hover",
    "--aia-confirm-color",
    "--aia-done-bg",
    "--aia-done-bg-hover",
    "--aia-done-color",
  ];
  it.each(BLOCKS)("$key matches the shared copy", (block) => {
    const full = tokens(FULL, block.selector);
    const shared = tokens(ANGULAR, block.selector);
    for (const token of PICKER_TOKENS) {
      expect(full[token], `${block.key} ${token}`).toBe(shared[token]);
    }
  });
});

/**
 * A half-built syllable reads this token at its point of use. Every copy
 * defines it, the Tier 1 input copy too, so a missing definition can not hide
 * behind the rule's fallback.
 */
describe("the partial match opacity token is defined in every copy", () => {
  it.each([
    ["vanilla", VANILLA],
    ["react", REACT],
    ["angular shared", ANGULAR],
    [
      "angular full input",
      read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
    ],
  ])("%s defines --aia-option-match-partial-opacity for every mode", (_label, css) => {
    // The light block's selector also matches a dark root, and one opacity
    // suits both themes, so the dark block does not repeat it.
    expect(tokens(css, ":where(.magicx-aia)")["--aia-option-match-partial-opacity"]).toBe("0.45");
  });
});

// These controls use inline var() fallbacks rather than theme declarations:
// a theme default on the SDK root would hide a consumer token on its parent.
describe("input radius and weight remain inheritable across modes", () => {
  it.each([
    ["vanilla", VANILLA],
    ["react", REACT],
    ["angular shared", ANGULAR],
    [
      "angular full input",
      read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
    ],
  ])("%s does not shadow consumer radius or weight", (_label, css) => {
    expect(css).not.toMatch(/--aia-input-radius\s*:/);
    expect(css).not.toMatch(/--aia-written-text-font-weight\s*:/);
  });
});
