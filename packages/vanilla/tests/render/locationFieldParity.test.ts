import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The location search field ships as three hand-maintained copies of one
 * stylesheet:
 *
 * - `packages/vanilla/src/styles.css` — BEM classes, inlined into the bundle
 * - `packages/react/src/components/LocationField.module.css` — CSS module
 * - `packages/angular/.../location-field.component.css` — prefixed globals
 *
 * They are duplicated for the same real reason the product
 * strip and the layout primitives are: React and Angular run the core in
 * headless mode, so vanilla's auto-injected stylesheet never fires on their
 * behalf. This compares the declarations across all three.
 *
 * When a rule genuinely must differ per package, add it to PER_PACKAGE below
 * with a reason rather than deleting this test.
 */
const ROOT = path.resolve(__dirname, "../../../..");

const VANILLA = fs.readFileSync(path.join(ROOT, "packages/vanilla/src/styles.css"), "utf8");
const REACT = fs.readFileSync(
  path.join(ROOT, "packages/react/src/components/LocationField.module.css"),
  "utf8",
);
const ANGULAR = fs.readFileSync(
  path.join(ROOT, "packages/angular/src/lib/internal/location-field/location-field.component.css"),
  "utf8",
);

/**
 * Each copy names the same rules differently. Map every selector list onto a
 * package-independent key so the bodies can be compared. Angular's copy keeps
 * vanilla's own names — it renders with ViewEncapsulation.None — so only React
 * differs, but all three are listed so a rename in any one of them fails here.
 */
const RULES = [
  { key: "ROOT", vanilla: [".magicx-aia-location"], react: [".location"] },
  { key: "FIELD", vanilla: [".magicx-aia-location-field"], react: [".field"] },
  {
    key: "FIELD_ACTIVE",
    vanilla: [".magicx-aia-location-field:hover", ".magicx-aia-location-field:focus-within"],
    react: [".field:hover", ".field:focus-within"],
  },
  { key: "ICON", vanilla: [".magicx-aia-location-icon"], react: [".icon"] },
  { key: "INPUT", vanilla: [".magicx-aia-location-input"], react: [".input"] },
  {
    key: "PLACEHOLDER",
    vanilla: [".magicx-aia-location-input::placeholder"],
    react: [".input::placeholder"],
  },
  { key: "RESULTS", vanilla: [".magicx-aia-location-results"], react: [".results"] },
  { key: "ROW", vanilla: [".magicx-aia-location-row"], react: [".row"] },
  {
    key: "ROW_HIGHLIGHTED",
    vanilla: [".magicx-aia-location-row:hover", ".magicx-aia-location-row--highlighted"],
    react: [".row:hover", ".highlighted"],
  },
  { key: "PIN", vanilla: [".magicx-aia-location-pin"], react: [".pin"] },
  { key: "TEXT", vanilla: [".magicx-aia-location-text"], react: [".text"] },
  { key: "NAME", vanilla: [".magicx-aia-location-name"], react: [".name"] },
  { key: "SECONDARY", vanilla: [".magicx-aia-location-secondary"], react: [".secondary"] },
  { key: "NOTE", vanilla: [".magicx-aia-location-note"], react: [".note"] },
  { key: "EMPTY", vanilla: [".magicx-aia-location-empty"], react: [".empty"] },
  { key: "LOADING", vanilla: [".magicx-aia-location-loading"], react: [".loading"] },
  { key: "LOADING_BAR", vanilla: [".magicx-aia-location-loading-bar"], react: [".loadingBar"] },
  {
    key: "LOADING_BAR_2",
    vanilla: [".magicx-aia-location-loading-bar:nth-child(2)"],
    react: [".loadingBar:nth-child(2)"],
  },
  {
    key: "LOADING_BAR_3",
    vanilla: [".magicx-aia-location-loading-bar:nth-child(3)"],
    react: [".loadingBar:nth-child(3)"],
  },
] as const;

/** Rules that are allowed to differ, with the reason. Empty today. */
const PER_PACKAGE: Record<string, string> = {};

/** Only these selectors in vanilla's shared stylesheet belong to the location field. */
const LOCATION_SELECTOR = /magicx-aia-location/;

/**
 * Parse a stylesheet into `selector list → declarations`. Handles grouped
 * selectors, which an `indexOf(selector + " {")` lookup cannot: the formatter
 * puts each selector of a group on its own line, so `.grid {` never appears
 * literally in `.weekdays,\n.grid {`.
 *
 * Declarations are normalised — comments dropped, whitespace collapsed (the
 * formatter wraps long `var()` chains differently per file) and sorted, so
 * neither declaration order nor line wrapping counts as a difference.
 */
function parseRules(css: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match = re.exec(stripped);
  while (match !== null) {
    const key = match[1]
      .split(",")
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(", ");
    const decls = match[2]
      .split(";")
      .map((d) => d.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .sort();
    out.set(key, decls);
    match = re.exec(stripped);
  }
  return out;
}

const vanillaRules = parseRules(VANILLA);
const reactRules = parseRules(REACT);
const angularRules = parseRules(ANGULAR);

function bodyOf(rules: Map<string, string[]>, selectors: readonly string[]): string[] {
  const key = selectors.join(", ");
  const body = rules.get(key);
  if (!body) throw new Error(`no rule for selector list: ${key}`);
  return body;
}

describe("location field stylesheets stay in sync across the three packages", () => {
  for (const rule of RULES) {
    const skip = PER_PACKAGE[rule.key];
    const run = skip ? it.skip : it;

    run(`${rule.key} — React matches vanilla`, () => {
      expect(bodyOf(reactRules, rule.react)).toEqual(bodyOf(vanillaRules, rule.vanilla));
    });

    run(`${rule.key} — Angular matches vanilla`, () => {
      // Angular reuses vanilla's class names verbatim.
      expect(bodyOf(angularRules, rule.vanilla)).toEqual(bodyOf(vanillaRules, rule.vanilla));
    });
  }

  // A rule added to one copy and forgotten in the others is the likeliest way
  // to drift, and comparing only the known rules above would miss it — as
  // would a rule added to all three but never listed in RULES, which would
  // then go uncompared forever.
  it.each([
    ["vanilla", vanillaRules, RULES.map((r) => r.vanilla.join(", ")), true],
    ["React", reactRules, RULES.map((r) => r.react.join(", ")), false],
    ["Angular", angularRules, RULES.map((r) => r.vanilla.join(", ")), false],
  ] as const)("%s declares exactly the location field rules this test compares", (_label, rules, known, filterToField) => {
    const declared = [...rules.keys()].filter((key) =>
      filterToField ? LOCATION_SELECTOR.test(key) : true,
    );
    expect(declared.sort()).toEqual([...known].sort());
  });
});
