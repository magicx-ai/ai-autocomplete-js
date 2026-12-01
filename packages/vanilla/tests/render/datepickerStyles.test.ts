import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The datepicker's column alignment is a pure cascade property — jsdom has no
 * layout engine, so a rendered-DOM test cannot see it. These read the shipped
 * stylesheet, which is inlined verbatim into `__MAGICX_AC_STYLES__` at build
 * time (see tsup.config.ts), so what is asserted here is what consumers get.
 */
const styles = fs.readFileSync(path.resolve(__dirname, "../../src/styles.css"), "utf8");

/** The declaration body of a rule, by exact selector. */
function ruleBody(selector: string): string {
  const start = styles.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule found for selector: ${selector}`);
  const open = styles.indexOf("{", start);
  const close = styles.indexOf("}", open);
  return styles.slice(open + 1, close);
}

describe("datepicker stylesheet", () => {
  it("lays the weekday header and the day grid on identical columns", () => {
    // One rule declaring both selectors is what guarantees they cannot drift.
    const shared = ruleBody(".magicx-aia-datepicker-weekdays,\n.magicx-aia-datepicker-grid");
    expect(shared).toMatch(/grid-template-columns:\s*repeat\(7,/);
    expect(shared).toMatch(/display:\s*grid/);
  });

  it("never gives a day cell a definite size, so it stretches to its track", () => {
    // The regression this file exists for. `aspect-ratio: 1/1` + `max-height`
    // gave the grid item a definite 40px box, and a grid item with a definite
    // size does not stretch — every cell parked at its track's start edge and
    // the whole month sat ~17px left of the weekday letters above it. Both
    // grids still agreed on their 7 columns, which is exactly why it read as a
    // column-count bug and not an item-sizing one.
    const cell = ruleBody(".magicx-aia-date-cell");
    expect(cell).not.toMatch(/aspect-ratio:/);
    expect(cell).not.toMatch(/(?:^|[;\s])(?:max-)?width:/);
  });

  it("paints the cell's fill on the inner number, not on the full-width cell", () => {
    // The square highlight is why the cell wanted a definite size in the first
    // place. It lives on the inner span instead, so the cell can fill its track
    // without the fill becoming a column-wide band.
    const number = ruleBody(".magicx-aia-date-cell-number");
    expect(number).toMatch(/width:\s*var\(--aia-date-cell-size/);
    expect(number).toMatch(/height:\s*var\(--aia-date-cell-size/);
    expect(number).toMatch(/border-radius:/);

    for (const state of ["--highlighted", "--selected", "--today", "--pressed"]) {
      const selector = styles.includes(
        `.magicx-aia-date-cell${state} .magicx-aia-date-cell-number`,
      );
      expect(selector, `${state} must target the number span`).toBe(true);
    }
  });
});
