import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeOptionsGridLayout,
  measureOptionsGrid,
  needsOptionsGridMeasurement,
  optionsGridTemplateColumns,
  planOptionsGrid,
  sameOptionRows,
} from "../../src/derive/optionsGridLayout";

/**
 * The single place the options-grid rows/columns policy is asserted. All three
 * packages call `computeOptionsGridLayout`, and each package's own spec only
 * checks that its grid applies the result — so the policy can't be changed in
 * one package and left behind in the others.
 */
describe("computeOptionsGridLayout", () => {
  it("web: one to four options render one column, capped at their own row count", () => {
    expect(computeOptionsGridLayout(1, false)).toMatchObject({ cols: 1, rows: 1 });
    expect(computeOptionsGridLayout(3, false)).toMatchObject({ cols: 1, rows: 3 });
    expect(computeOptionsGridLayout(4, false)).toMatchObject({ cols: 1, rows: 4 });
  });

  it("web: five or more options stay one column, capped at four rows (the baseline)", () => {
    expect(computeOptionsGridLayout(5, false)).toMatchObject({ cols: 1, rows: 4 });
    expect(computeOptionsGridLayout(7, false)).toMatchObject({ cols: 1, rows: 4 });
    expect(computeOptionsGridLayout(40, false)).toMatchObject({ cols: 1, rows: 4 });
  });

  it("mobile: always one column, five rows visible (scroll past five)", () => {
    expect(computeOptionsGridLayout(3, true)).toMatchObject({ cols: 1, rows: 3 });
    expect(computeOptionsGridLayout(5, true)).toMatchObject({ cols: 1, rows: 5 });
    expect(computeOptionsGridLayout(6, true)).toMatchObject({ cols: 1, rows: 5 });
    expect(computeOptionsGridLayout(40, true)).toMatchObject({ cols: 1, rows: 5 });
  });

  it("an empty list asks for no rows rather than a negative cap", () => {
    expect(computeOptionsGridLayout(0, false)).toMatchObject({ cols: 1, rows: 0 });
    expect(computeOptionsGridLayout(0, true)).toMatchObject({ cols: 1, rows: 0 });
  });

  /**
   * The grid reserves the footer band as its own padding and is `border-box`,
   * so the cap has to add the band on top of the rows or it eats one. Reading
   * the same custom properties the padding reads (rather than a hardcoded
   * height) is also what keeps it correct when the product strip zeroes the
   * band.
   */
  it("caps the scroll box at N rows plus the reserved footer band", () => {
    expect(computeOptionsGridLayout(4, false).maxHeight).toBe(
      "calc(4 * var(--aia-option-row-height, 37px) + " +
        "var(--aia-grid-scroll-top, 0px) + var(--aia-grid-scroll-bottom, 0px))",
    );
  });

  /**
   * `--aia-option-peek` (a unitless fraction of a row, default 0) is added to
   * the cap only when the list has more options than the cap shows, so a list
   * where every option fits keeps exactly the cap it has always had.
   */
  const cap = (rows: string) =>
    `calc(${rows} * var(--aia-option-row-height, 37px) + ` +
    "var(--aia-grid-scroll-top, 0px) + var(--aia-grid-scroll-bottom, 0px))";
  const peek = (rows: number) => cap(`(${rows} + max(0, var(--aia-option-peek, 0)))`);

  it.each([
    [1, false, cap("1")],
    [4, false, cap("4")],
    [5, false, peek(4)],
    [40, false, peek(4)],
    [3, true, cap("3")],
    [5, true, cap("5")],
    [6, true, peek(5)],
    [40, true, peek(5)],
    [0, false, cap("0")],
  ])("%i options, mobile=%s: the peek joins the cap only when the list scrolls", (count, isMobile, expected) => {
    expect(computeOptionsGridLayout(count, isMobile).maxHeight).toBe(expected);
  });

  it("two columns: the peek joins the three-row cap only past six options", () => {
    const widths = (n: number) => Array.from({ length: n }, () => 100);
    expect(planOptionsGrid(5, false, widths(5), 300).maxHeight).toBe(cap("3"));
    expect(planOptionsGrid(6, false, widths(6), 300).maxHeight).toBe(cap("3"));
    expect(planOptionsGrid(7, false, widths(7), 300)).toMatchObject({
      cols: 2,
      rows: 3,
      maxHeight: peek(3),
    });
  });
});

describe("planOptionsGrid", () => {
  it("web, five-plus options that fit: two columns, three visible rows, equal tracks", () => {
    // Widest row 120, twice that fits in 300 — two even columns.
    const plan = planOptionsGrid(5, false, [120, 80, 100, 60, 90], 300);
    expect(plan).toMatchObject({ cols: 2, rows: 3 });
    expect(plan.template).toBe("minmax(0,1fr) minmax(0,1fr)");
    // 5 options all fit in the 6 visible slots — nothing to hint at.
    expect(plan.scrollHintIndices).toEqual([]);
  });

  it("web: the split is always 50/50, whatever the columns' widest rows are", () => {
    // Sizes "32" / "34" / "36" / "38" plus one long fifth option ("or type
    // something else...") in a wide box. Content-sized tracks — first in
    // proportion (380fr / 60fr), then left-to-content (380px 1fr) — both read
    // as columns of odd widths; the tracks stay equal no matter the maxima.
    const plan = planOptionsGrid(5, false, [60, 60, 60, 60, 380], 1150);
    expect(plan).toMatchObject({ cols: 2, rows: 3 });
    expect(plan.template).toBe("minmax(0,1fr) minmax(0,1fr)");
  });

  it("web: the widest row must fit in HALF the grid, not just beside its neighbour", () => {
    // Left max 200 + right max 50 = 250 would fit 300 as unequal tracks, but
    // an even split gives each column 150 and the 200 row would wrap.
    const plan = planOptionsGrid(5, false, [200, 50, 50, 50, 50], 300);
    expect(plan).toMatchObject({ cols: 1, rows: 4 });
    expect(plan.template).toBe("minmax(0,1fr)");
  });

  it("web: the widest row is rounded up before the fit check so it never wraps", () => {
    // 149.5 rounds to 150; twice that is 300, one more than the 299 box.
    expect(planOptionsGrid(5, false, [149.5, 80, 90, 70, 95], 299)).toMatchObject({ cols: 1 });
    expect(planOptionsGrid(5, false, [149.5, 80, 90, 70, 95], 300)).toMatchObject({ cols: 2 });
  });

  it("web, seven-plus fitting options: scrollable two columns hint on the third row", () => {
    const widths = [100, 100, 100, 100, 100, 100, 100, 100];
    const plan = planOptionsGrid(8, false, widths, 300);
    expect(plan).toMatchObject({ cols: 2, rows: 3 });
    expect(plan.scrollHintIndices).toEqual([4, 5]);
  });

  it("web: columns too wide for the grid fall back to one scrollable column with a hint", () => {
    const plan = planOptionsGrid(6, false, [200, 150, 180, 120, 160, 140], 300);
    expect(plan).toMatchObject({ cols: 1, rows: 4 });
    expect(plan.template).toBe("minmax(0,1fr)");
    expect(plan.scrollHintIndices).toEqual([3]);
  });

  it("web: no measurements (SSR, hidden grid, skeletons) also fall back to one column", () => {
    expect(planOptionsGrid(6, false, null, null)).toMatchObject({ cols: 1, rows: 4 });
    // Zero widths are no evidence of fitting — jsdom reports 0 for everything.
    expect(planOptionsGrid(6, false, [0, 0, 0, 0, 0, 0], 0)).toMatchObject({ cols: 1, rows: 4 });
  });

  it("web: four or fewer options never split, and hint only when scrollable", () => {
    const four = planOptionsGrid(4, false, [50, 50, 50, 50], 300);
    expect(four).toMatchObject({ cols: 1, rows: 4 });
    expect(four.scrollHintIndices).toEqual([]);
    const five = planOptionsGrid(5, false, null, null);
    expect(five.scrollHintIndices).toEqual([3]);
  });

  // Measuring clones every row and forces a layout on every render, so the
  // renderers must skip it exactly when the plan would ignore the result.
  it("asks for measurement only on web with five-plus options", () => {
    expect(needsOptionsGridMeasurement(5, false)).toBe(true);
    expect(needsOptionsGridMeasurement(40, false)).toBe(true);
    expect(needsOptionsGridMeasurement(4, false)).toBe(false);
    expect(needsOptionsGridMeasurement(5, true)).toBe(false);
  });

  it("mobile keeps the one-column baseline and never hints", () => {
    const plan = planOptionsGrid(8, true, [50, 50, 50, 50, 50, 50, 50, 50], 300);
    expect(plan).toMatchObject({ cols: 1, rows: 5 });
    expect(plan.scrollHintIndices).toEqual([]);
  });
});

describe("optionsGridTemplateColumns", () => {
  // The keyboard controller counts tracks by splitting the computed value on
  // spaces, so the tracks must carry no inner spaces of their own.
  it("emits one space-separated minmax track per column", () => {
    expect(optionsGridTemplateColumns(1)).toBe("minmax(0,1fr)");
    expect(optionsGridTemplateColumns(2)).toBe("minmax(0,1fr) minmax(0,1fr)");
    expect(optionsGridTemplateColumns(2).split(" ")).toHaveLength(2);
  });
});

describe("measureOptionsGrid takes the column gap off the shared width", () => {
  /**
   * `fitsTwoColumns` checks twice the widest row against `gridWidth`, and the
   * two equal `fr` tracks it plans divide exactly that much space. If the gap
   * were left in the number, a widest row sizing between `(gridWidth - gap) / 2`
   * and `gridWidth / 2` would pass the fit check and then wrap — the one outcome the
   * measurement exists to prevent. The options grid pins `--aia-grid-gap` to
   * 0 today, so this only bites if that token changes; pinned here so it
   * cannot bite silently.
   */
  function gridWithGap(gap: string): HTMLElement {
    const grid = document.createElement("div");
    for (let i = 0; i < 5; i++) {
      const row = document.createElement("div");
      row.setAttribute("data-aia-option", "");
      grid.appendChild(row);
    }
    document.body.appendChild(grid);
    Object.defineProperty(grid, "clientWidth", { value: 500, configurable: true });
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      paddingLeft: "10px",
      paddingRight: "10px",
      columnGap: gap,
    } as unknown as CSSStyleDeclaration);
    return grid;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("subtracts a nonzero column gap", () => {
    const measured = measureOptionsGrid(gridWithGap("24px"));
    // 500 - 10 - 10 - 24
    expect(measured?.gridWidth).toBe(456);
  });

  it("is just the content box when the gap is zero", () => {
    const measured = measureOptionsGrid(gridWithGap("0px"));
    expect(measured?.gridWidth).toBe(480);
  });

  it("treats an unparseable gap as zero rather than NaN", () => {
    const measured = measureOptionsGrid(gridWithGap("normal"));
    expect(measured?.gridWidth).toBe(480);
  });
});

describe("measureOptionsGrid while the panel glides wider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("adds nothing still to come once the content is laid out at the landing width", () => {
    // Given a widening glide, its content already laid out at the landing width
    const panel = document.createElement("div");
    panel.setAttribute("data-aia-dropdown", "");
    panel.setAttribute("data-aia-glide-width", "544");
    panel.style.setProperty("--aia-glide-content-width", "528px");
    panel.getBoundingClientRect = () => ({ width: 476 }) as DOMRect;
    const grid = document.createElement("div");
    for (let i = 0; i < 5; i++) {
      const row = document.createElement("div");
      row.setAttribute("data-aia-option", "");
      grid.appendChild(row);
    }
    panel.appendChild(grid);
    document.body.appendChild(panel);
    Object.defineProperty(grid, "clientWidth", { value: 528, configurable: true });
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      paddingLeft: "0px",
      paddingRight: "0px",
      columnGap: "0px",
    } as unknown as CSSStyleDeclaration);

    // Then the grid's own width is the landing width, not counted twice
    expect(measureOptionsGrid(grid)?.gridWidth).toBe(528);
  });
});

describe("sameOptionRows", () => {
  const rows = [{ text: "email" }, { text: "phone call" }];

  it("matches the same texts in the same order, whatever the object identity", () => {
    expect(sameOptionRows(rows, [{ text: "email" }, { text: "phone call" }])).toBe(true);
  });

  it("rejects a different order, count or text", () => {
    expect(sameOptionRows(rows, [{ text: "phone call" }, { text: "email" }])).toBe(false);
    expect(sameOptionRows(rows, [{ text: "email" }])).toBe(false);
    expect(sameOptionRows(rows, [{ text: "email" }, { text: "sms" }])).toBe(false);
  });

  it("rejects when nothing was measured", () => {
    expect(sameOptionRows(null, rows)).toBe(false);
  });
});
