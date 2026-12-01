import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The time wheel ships as three hand-maintained copies of one stylesheet:
 *
 * - `packages/vanilla/src/styles.css` — BEM classes, inlined into the bundle
 * - `packages/react/src/components/TimeWheel.module.css` — CSS module
 * - `packages/angular/.../time-wheel.component.css` — prefixed globals
 *
 * They are duplicated for the same real reason the product strip and the
 * layout primitives are: React and Angular run the core in headless mode, so
 * vanilla's auto-injected stylesheet never fires on their behalf.
 *
 * Geometry is the whole feature here, and more so than for the calendar: the
 * renderers turn a wheel's scroll offset into a row by dividing by the 30px row
 * height, so a copy whose rows, column height or bottom padding drifted would
 * read the wrong time. This compares the declarations across all three.
 *
 * When a rule genuinely must differ per package, add it to PER_PACKAGE below
 * with a reason rather than deleting this test.
 */
const ROOT = path.resolve(__dirname, "../../../..");

const VANILLA = fs.readFileSync(path.join(ROOT, "packages/vanilla/src/styles.css"), "utf8");
const REACT = fs.readFileSync(
  path.join(ROOT, "packages/react/src/components/TimeWheel.module.css"),
  "utf8",
);
const ANGULAR = fs.readFileSync(
  path.join(ROOT, "packages/angular/src/lib/internal/time-wheel/time-wheel.component.css"),
  "utf8",
);

/**
 * Each copy names the same rules differently. Map every selector list onto a
 * package-independent key so the bodies can be compared. Angular's copy keeps
 * vanilla's own names — it renders with ViewEncapsulation.None — so only React
 * differs, but all three are listed so a rename in any one of them fails here.
 */
const RULES = [
  { key: "ROOT", vanilla: [".magicx-aia-time-wheel"], react: [".timeWheel"] },
  { key: "VALUE", vanilla: [".magicx-aia-time-wheel-value"], react: [".value"] },
  { key: "COLUMNS", vanilla: [".magicx-aia-time-wheel-columns"], react: [".columns"] },
  { key: "BAND", vanilla: [".magicx-aia-time-wheel-band"], react: [".band"] },
  { key: "COLUMN", vanilla: [".magicx-aia-time-wheel-column"], react: [".column"] },
  {
    key: "COLUMN_SCROLLBAR",
    vanilla: [".magicx-aia-time-wheel-column::-webkit-scrollbar"],
    react: [".column::-webkit-scrollbar"],
  },
  { key: "ROW", vanilla: [".magicx-aia-time-wheel-row"], react: [".row"] },
  { key: "SELECTED", vanilla: [".magicx-aia-time-wheel-row--selected"], react: [".selected"] },
  { key: "SEPARATOR", vanilla: [".magicx-aia-time-wheel-separator"], react: [".separator"] },
  { key: "DONE", vanilla: [".magicx-aia-time-wheel-done"], react: [".done"] },
  { key: "DONE_HOVER", vanilla: [".magicx-aia-time-wheel-done:hover"], react: [".done:hover"] },
] as const;

/** Rules that are allowed to differ, with the reason. Empty today. */
const PER_PACKAGE: Record<string, string> = {};

/**
 * Only these selectors in vanilla's shared stylesheet belong to the wheel. The
 * panel-width rule names the wheel's data attribute, not its class, so it is
 * left to `inputAndOptionsParity`, which compares it with the other panel rules.
 */
const TIME_WHEEL_SELECTOR = /magicx-aia-time-wheel/;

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

describe("time wheel stylesheets stay in sync across the three packages", () => {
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
  ] as const)("%s declares exactly the time wheel rules this test compares", (_label, rules, known, filterToWheel) => {
    const declared = [...rules.keys()].filter((key) =>
      filterToWheel ? TIME_WHEEL_SELECTOR.test(key) : true,
    );
    expect(declared.sort()).toEqual([...known].sort());
  });
});
