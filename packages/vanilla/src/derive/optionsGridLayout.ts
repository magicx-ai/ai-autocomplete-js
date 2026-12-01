/**
 * Rows/columns policy for the dropdown's options grid.
 *
 * All three packages render the same grid and must agree on the policy, so it
 * lives here (in the core) and is imported by the React and Angular shells
 * rather than reimplemented per package — the way the rest of the shared logic
 * works. Duplicating it left the row-height and footer-band constants free to
 * drift three ways with three green suites.
 */

/** The viewport width the grid treats as "phone" — same breakpoint as the mobile footer. */
export const OPTIONS_GRID_MOBILE_QUERY = "(max-width: 768px)";

/** Rows visible before the list scrolls, per viewport. */
const MOBILE_VISIBLE_ROWS = 5;
const WEB_VISIBLE_ROWS = 4;
const WEB_TWO_COL_VISIBLE_ROWS = 3;

/** Option count from which web tries the two-column layout (see planOptionsGrid). */
const TWO_COLUMN_MIN = 5;

/**
 * Fallback height of a single (unwrapped) option row: its line-height plus its
 * vertical padding, as declared by the option rule in each package's
 * stylesheet. Exposed as `--aia-option-row-height` so a consumer restyling the
 * option row can keep the cap in step; an option long enough to wrap is taller
 * than this, so the cap is an estimate for those.
 */
const ROW_HEIGHT = "var(--aia-option-row-height, 37px)";

/**
 * The grid reserves the footer band as its own padding (`--aia-grid-scroll-top`
 * / `-bottom` in appearance.css) and the box is `border-box`, so the cap has to
 * carry the band on top of the rows or it eats one. Reading the same custom
 * properties the padding reads keeps the two in step — including when the
 * product strip zeroes the band, where a hardcoded band would have overshot by
 * its own height and shown a sliver of an extra row.
 */
const RESERVED_BAND = "var(--aia-grid-scroll-top, 0px) + var(--aia-grid-scroll-bottom, 0px)";

/**
 * The consumer's `--aia-option-peek`: a unitless fraction of one more row a
 * list that scrolls shows past its visible rows (0.5 = half of the next row),
 * as a hint that there is more. Default 0. It joins the cap only when the
 * list has more options than the cap shows: a list where every option fits
 * keeps the cap it always had. The stylesheets' three-row caps
 * (appearance.css, multi-select) add the same term. max() keeps a negative
 * from taking rows away. A value that is not a unitless number (0.5rem, 50%)
 * makes the whole calc invalid, and with it the cap: the stylesheets cannot
 * register the property to catch that (the sheet is also adopted into shadow
 * roots, where a registration is ignored), so REFERENCE.md says so.
 */
const PEEK = "max(0, var(--aia-option-peek, 0))";

export interface OptionsGridLayout {
  /** Column count for `grid-template-columns`. */
  cols: number;
  /** Rows visible before the list scrolls. */
  rows: number;
  /**
   * Value for `--aia-grid-max-height` — caps the scroll box at `rows` rows,
   * plus the consumer's `--aia-option-peek` when the list scrolls.
   */
  maxHeight: string;
}

/**
 * - Mobile: one column, five rows visible (scroll past five).
 * - Web: one column, four rows visible (scroll past four).
 *
 * This is the measurement-free baseline (and the only layout mobile ever
 * uses). On web, `planOptionsGrid` upgrades five-plus options to two columns
 * when the rendered rows prove they fit — the upgrade needs the DOM, so it
 * can't live here.
 */
export function computeOptionsGridLayout(count: number, isMobile: boolean): OptionsGridLayout {
  const visible = isMobile ? MOBILE_VISIBLE_ROWS : WEB_VISIBLE_ROWS;
  return layout(1, Math.min(count, visible), count > visible);
}

/** `scrolls`: the list holds more options than `rows` rows of `cols` show. */
function layout(cols: number, rows: number, scrolls: boolean): OptionsGridLayout {
  const shown = scrolls ? `(${rows} + ${PEEK})` : `${rows}`;
  return {
    cols,
    rows,
    maxHeight: `calc(${shown} * ${ROW_HEIGHT} + ${RESERVED_BAND})`,
  };
}

export interface OptionsGridPlan extends OptionsGridLayout {
  /**
   * Value for `grid-template-columns`. Tracks carry no inner spaces (the
   * keyboard controller counts tracks by splitting on spaces).
   */
  template: string;
  /**
   * Indices of the options on the last visible row of a scrollable web grid —
   * their text gets the fade that signals more options below. Empty on mobile
   * and whenever everything is already visible.
   */
  scrollHintIndices: number[];
}

/**
 * Whether measuring the rendered rows could change the plan at all. Measuring
 * clones every row and forces a layout, and renders happen per keystroke —
 * so the callers skip it whenever `planOptionsGrid` would ignore the result
 * anyway (mobile, or fewer options than the two-column minimum).
 */
export function needsOptionsGridMeasurement(count: number, isMobile: boolean): boolean {
  return !isMobile && count >= TWO_COLUMN_MIN;
}

/**
 * The full layout decision, measurements included.
 *
 * Web, five-plus options: two columns of three visible rows — but only when
 * every option provably fits on one line in half the grid. Rows fill
 * row-major (even indices left, odd right) and the two columns are always the
 * same width, a plain 50/50 split, so the fit check is that the widest option
 * fits in half of `gridWidth`. Content-sized tracks were tried twice (split in
 * proportion to the column maxima, then left column to its content) and both
 * read as columns of "weird widths" (2026-09-04); an even split is what the
 * eye expects. When the widest option doesn't fit in half — or there are no
 * usable measurements (SSR, hidden grid, loading skeletons) — the layout stays
 * one scrollable column.
 *
 * `rowWidths` are single-line pixel widths of the rendered rows (see
 * `measureOptionsGrid`); `gridWidth` is the grid's content width.
 */
export function planOptionsGrid(
  count: number,
  isMobile: boolean,
  rowWidths: number[] | null,
  gridWidth: number | null,
): OptionsGridPlan {
  const twoCol = !isMobile && count >= TWO_COLUMN_MIN && fitsTwoColumns(rowWidths, gridWidth);
  if (!twoCol) {
    const base = computeOptionsGridLayout(count, isMobile);
    return {
      ...base,
      template: optionsGridTemplateColumns(base.cols),
      scrollHintIndices: !isMobile && count > base.rows ? [base.rows - 1] : [],
    };
  }
  const visible = WEB_TWO_COL_VISIBLE_ROWS * 2;
  return {
    ...layout(2, WEB_TWO_COL_VISIBLE_ROWS, count > visible),
    template: optionsGridTemplateColumns(2),
    scrollHintIndices: count > visible ? [visible - 2, visible - 1] : [],
  };
}

/**
 * Whether the widest row fits in half the grid — the only fit that matters
 * when the two tracks are equal. Rounded up so a fractional width never
 * squeaks through and wraps.
 */
function fitsTwoColumns(rowWidths: number[] | null, gridWidth: number | null): boolean {
  if (!rowWidths || rowWidths.length === 0 || gridWidth == null || gridWidth <= 0) return false;
  // A zero width means the row wasn't really rendered (hidden grid, jsdom) —
  // no evidence it fits, so don't pretend it does.
  if (rowWidths.some((w) => w <= 0)) return false;
  const widest = Math.ceil(Math.max(...rowWidths));
  return widest * 2 <= gridWidth;
}

/**
 * Measure the rendered option rows for `planOptionsGrid`: each row's
 * single-line width (a hidden `max-content` + `nowrap` clone, so real classes,
 * fonts, icons, tags and padding are all in the number), and the width the
 * columns have to share — the grid's content box less its column gap.
 * Returns null when there's nothing to measure.
 */
export function measureOptionsGrid(
  grid: HTMLElement,
): { rowWidths: number[]; gridWidth: number } | null {
  if (typeof document === "undefined") return null;
  const items = Array.from(grid.querySelectorAll<HTMLElement>("[data-aia-option]"));
  if (items.length === 0) return null;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;left:-9999px;top:0;";
  for (const item of items) {
    const clone = item.cloneNode(true) as HTMLElement;
    // A clone is a width probe, not a row: no duplicate DOM id, and no second
    // option in the accessibility tree, however briefly.
    clone.removeAttribute("id");
    clone.removeAttribute("role");
    clone.removeAttribute("aria-selected");
    clone.style.whiteSpace = "nowrap";
    clone.style.width = "max-content";
    probe.appendChild(clone);
  }
  // Inside the grid so the clones inherit the same cascade (custom properties,
  // hashed module classes, fonts) as the rows they stand in for.
  grid.appendChild(probe);
  const rowWidths = Array.from(probe.children).map((c) => (c as HTMLElement).offsetWidth);
  probe.remove();
  const cs = getComputedStyle(grid);
  // The column gap comes off the top along with the padding, so `gridWidth` is
  // the width the two columns actually share. `fitsTwoColumns` checks that
  // twice the widest row fits in it, and the two equal `fr` tracks it plans
  // divide exactly this much space — a gap left in the number would let a
  // widest row sizing between `(gridWidth - gap) / 2` and `gridWidth / 2` pass
  // the fit check and then wrap, which is the one thing the measurement exists
  // to prevent. The options grid pins `--aia-grid-gap` to 0 today
  // (renderSuggestionGrid), so this reads 0; subtracting it anyway keeps the
  // check honest if that token ever changes. Mid-glide the content is already
  // laid out at the landing width (GLIDE_CONTENT_WIDTH_VAR), so the grid's own
  // width is where it lands and needs no correction.
  const gridWidth =
    grid.clientWidth -
    (Number.parseFloat(cs.paddingLeft) || 0) -
    (Number.parseFloat(cs.paddingRight) || 0) -
    (Number.parseFloat(cs.columnGap) || 0);
  return { rowWidths, gridWidth };
}

/** The width a panel glides to while its glide runs; panelMorph sets and clears it. */
export const GLIDE_WIDTH_ATTR = "data-aia-glide-width";

/**
 * The width a glide lays the panel's content out at (appearance.css
 * reads it while `data-aia-glide-width` is set); panelMorph sets and clears it.
 */
export const GLIDE_CONTENT_WIDTH_VAR = "--aia-glide-content-width";

/**
 * `grid-template-columns` for a fixed column count. Space-separated
 * `minmax(0,1fr)` tracks (no `repeat()`, no inner spaces) so rows fill
 * row-major — which the keyboard controller assumes — and the track count reads
 * back correctly wherever computed styles aren't fully resolved.
 */
export function optionsGridTemplateColumns(cols: number): string {
  return Array.from({ length: cols }, () => "minmax(0,1fr)").join(" ");
}

/** Whether the current viewport is phone-width. `false` when there's no DOM. */
export function isOptionsGridMobileViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(OPTIONS_GRID_MOBILE_QUERY).matches
  );
}

/**
 * Whether two option lists draw the same rows (same texts, same order). A
 * grid that measured `measured` keeps that plan while `next` shows as a
 * loading skeleton: after an answer the skeleton mirrors the rows just on
 * screen (`CoreInputState.skeletonOptions`), so their measured columns still
 * describe it — re-planning would drop a two-column grid to the one-column
 * baseline under the user's eyes.
 */
export function sameOptionRows(
  measured: readonly { text: string }[] | null,
  next: readonly { text: string }[],
): boolean {
  if (!measured || measured.length !== next.length) return false;
  return measured.every((o, i) => o.text === next[i].text);
}
