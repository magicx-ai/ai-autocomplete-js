/**
 * Entrance choreography for the dropdown's option rows.
 *
 * When a new set of options lands, each row fades in while rising into place,
 * and the rows start one after another from the input's side outward — the
 * row nearest the input first, timed to the text-box motion spec
 * (2026-11): opacity 0→1 and a 7 px rise together over 340 ms on
 * cubic-bezier(.2,.8,.2,1), consecutive rows 40 ms apart.
 *
 * The per-row motion is CSS: the option's *content* rule in each package's
 * stylesheet both fades and rises it. Neither half runs on the cell — the
 * tappable element — itself: the rise because a transformed cell extends the
 * grid's scrollable area and flashed a scrollbar through the entrance, the
 * fade because iOS Safari drops a tap on a scripted-clickable element (the
 * row is a div with a click handler) whose own opacity is mid-animation — it
 * fires the hover events, so the row highlights, and never the click. Keep
 * the three copies identical; the parity test compares them and
 * tests/render/optionEntranceOverflow.test.ts pins the split. This module
 * owns the *timing numbers* and the per-row delay, so vanilla, React and
 * Angular can't drift onto three different cascades. `OPTION_ENTER_RISE_MS` and
 * `OPTION_ENTER_FADE_MS` must match the durations declared in those rules.
 */

/** Gap between consecutive rows starting their entrance. */
export const OPTION_ENTER_STAGGER_MS = 40;
/** Duration of a row's opacity fade — mirrors the stylesheets' entrance rule. */
export const OPTION_ENTER_FADE_MS = 340;
/** Duration of a row's rise into place — mirrors the stylesheets' entrance rule. */
export const OPTION_ENTER_RISE_MS = 340;
/** Distance a row rises from, in CSS px — mirrors the stylesheets' entrance rule. */
export const OPTION_ENTER_RISE_PX = 7;

/** Inline custom property each option carries with its own start delay. */
export const OPTION_ENTER_DELAY_VAR = "--aia-option-enter-delay";

/**
 * Start delay (ms) for the option at `index` in a grid of `count` options laid
 * out in `cols` columns, when the dropdown sits `optionsPosition` the input.
 *
 * Rows, not cells, are the unit: the cells of one row share a start so a
 * two-column layout reads as rows appearing, not as a zig-zag. "below" starts
 * at the top row (the one against the input); "above" starts at the bottom row
 * for the same reason — the stack is reversed there and the last row is the
 * one nearest the input.
 */
export function optionEnterDelayMs(
  index: number,
  cols: number,
  count: number,
  optionsPosition: "above" | "below" = "below",
): number {
  const safeCols = Math.max(1, Math.floor(cols));
  const row = Math.floor(Math.max(0, index) / safeCols);
  if (optionsPosition !== "above") return row * OPTION_ENTER_STAGGER_MS;
  const rows = Math.max(1, Math.ceil(Math.max(0, count) / safeCols));
  return Math.max(0, rows - 1 - row) * OPTION_ENTER_STAGGER_MS;
}

/**
 * How long after the options render until the last row has settled — the
 * moment anything that measures the grid (the scroll arrow) can trust its
 * geometry again, since a row mid-rise still extends the scrollable area.
 */
export function optionsEntranceDurationMs(count: number, cols: number): number {
  const safeCols = Math.max(1, Math.floor(cols));
  const rows = Math.max(1, Math.ceil(Math.max(0, count) / safeCols));
  return (rows - 1) * OPTION_ENTER_STAGGER_MS + OPTION_ENTER_RISE_MS;
}
