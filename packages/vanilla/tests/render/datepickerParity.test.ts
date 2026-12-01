import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The datepicker ships as three hand-maintained copies of one stylesheet:
 *
 * - `packages/vanilla/src/styles.css` — BEM classes, inlined into the bundle
 * - `packages/react/src/components/DateGrid.module.css` — CSS module
 * - `packages/angular/.../date-grid.component.css` — prefixed globals
 *
 * They are duplicated for the same real reason the product strip and the
 * layout primitives are: React and Angular run the core in headless mode, so
 * vanilla's auto-injected stylesheet never fires on their behalf.
 *
 * Geometry is the whole feature here — a calendar that disagrees with itself
 * about column widths or cell sizing is visibly broken, and `datepickerStyles`
 * only pins vanilla's copy. This compares the declarations across all three.
 *
 * When a rule genuinely must differ per package, add it to PER_PACKAGE below
 * with a reason rather than deleting this test.
 */
const ROOT = path.resolve(__dirname, "../../../..");

const VANILLA = fs.readFileSync(path.join(ROOT, "packages/vanilla/src/styles.css"), "utf8");
const REACT = fs.readFileSync(
  path.join(ROOT, "packages/react/src/components/DateGrid.module.css"),
  "utf8",
);
const ANGULAR = fs.readFileSync(
  path.join(ROOT, "packages/angular/src/lib/internal/date-grid/date-grid.component.css"),
  "utf8",
);

/**
 * Each copy names the same rules differently. Map every selector list onto a
 * package-independent key so the bodies can be compared. Angular's copy keeps
 * vanilla's own names — it renders with ViewEncapsulation.None — so only React
 * differs, but all three are listed so a rename in any one of them fails here.
 */
const RULES = [
  { key: "ROOT", vanilla: [".magicx-aia-datepicker"], react: [".datepicker"] },
  { key: "HEADER", vanilla: [".magicx-aia-datepicker-header"], react: [".header"] },
  { key: "MONTH", vanilla: [".magicx-aia-datepicker-month"], react: [".month"] },
  { key: "NAV", vanilla: [".magicx-aia-datepicker-nav"], react: [".nav"] },
  { key: "NAV_HOVER", vanilla: [".magicx-aia-datepicker-nav:hover"], react: [".nav:hover"] },
  {
    // The one rule that must stay grouped: the two grids share their column
    // template so they cannot drift apart and mis-align the header.
    key: "GRIDS",
    vanilla: [".magicx-aia-datepicker-weekdays", ".magicx-aia-datepicker-grid"],
    react: [".weekdays", ".grid"],
  },
  {
    // The weeks' row sizing: what lets a fitted panel squeeze the month
    // instead of slicing its last week. A copy without it keeps the bug.
    key: "WEEKS",
    vanilla: [".magicx-aia-datepicker-grid"],
    react: [".grid"],
  },
  { key: "WEEKDAY", vanilla: [".magicx-aia-datepicker-weekday"], react: [".weekday"] },
  { key: "CELL", vanilla: [".magicx-aia-date-cell"], react: [".cell"] },
  { key: "NUMBER", vanilla: [".magicx-aia-date-cell-number"], react: [".number"] },
  { key: "DAY", vanilla: [".magicx-aia-date-cell--day"], react: [".day"] },
  { key: "BLANK", vanilla: [".magicx-aia-date-cell--blank"], react: [".blank"] },
  { key: "PAST", vanilla: [".magicx-aia-date-cell--past"], react: [".past"] },
  {
    key: "HOVER_AND_HIGHLIGHT",
    vanilla: [
      ".magicx-aia-date-cell--day:hover .magicx-aia-date-cell-number",
      ".magicx-aia-date-cell--highlighted .magicx-aia-date-cell-number",
    ],
    react: [".day:hover .number", ".highlighted .number"],
  },
  {
    key: "TODAY",
    vanilla: [".magicx-aia-date-cell--today .magicx-aia-date-cell-number"],
    react: [".today .number"],
  },
  {
    key: "IN_RANGE",
    vanilla: [".magicx-aia-date-cell--in-range"],
    react: [".inRange"],
  },
  {
    key: "SELECTED",
    vanilla: [".magicx-aia-date-cell--selected .magicx-aia-date-cell-number"],
    react: [".selected .number"],
  },
  {
    key: "REFERENCE",
    vanilla: [".magicx-aia-date-cell--reference .magicx-aia-date-cell-number"],
    react: [".reference .number"],
  },
  {
    key: "PRESSED",
    vanilla: [".magicx-aia-date-cell--pressed .magicx-aia-date-cell-number"],
    react: [".pressed .number"],
  },
] as const;

/** Rules that are allowed to differ, with the reason. Empty today. */
const PER_PACKAGE: Record<string, string> = {};

/** Only these selectors in vanilla's shared stylesheet belong to the datepicker. */
const DATEPICKER_SELECTOR = /magicx-aia-datepicker|magicx-aia-date-cell/;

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

describe("datepicker stylesheets stay in sync across the three packages", () => {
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
  ] as const)("%s declares exactly the datepicker rules this test compares", (_label, rules, known, filterToDatepicker) => {
    const declared = [...rules.keys()].filter((key) =>
      filterToDatepicker ? DATEPICKER_SELECTOR.test(key) : true,
    );
    expect(declared.sort()).toEqual([...known].sort());
  });
});
