import { animateScrollBy } from "./animateScroll";
import { VIEWPORT_FIT_ATTR } from "./viewportFit";

/**
 * Keeps the option the keyboard highlights in view.
 *
 * The options grid scrolls past its row cap, and the arrow keys walk the
 * highlight through every option, so a highlight moved by a key has to bring
 * its row along. A highlight the pointer set must not: the row is under the
 * cursor already, and a list that moves under the cursor highlights whatever
 * row lands there next.
 *
 * All three packages render the same grid, so the behaviour lives here and
 * each one makes the same two calls:
 *
 * - `syncHighlightScroll(grid, activeIndex)` after every render;
 * - `pointerMayHighlight(grid, index, event)` before its hover handlers
 *   change the highlight (`-1` when the pointer leaves a row).
 *
 * The second call is how the two sources are told apart. It also holds the
 * pointer off after a scripted scroll: a browser re-targets a resting cursor
 * when the content under it moves and fires mouseenter / mouseleave for the
 * rows that pass, which would take the highlight back from the keyboard on
 * every step. Those events carry the cursor's last screen position, so the
 * pointer is let back in by the first event that reports another one.
 */

/** Where a mouse event says the cursor is. */
export interface PointerPosition {
  screenX: number;
  screenY: number;
}

/** A scroll box, in its own layout pixels. */
export interface ScrollBoxMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  /** How much of the box's top edge something else covers (the footer band, when it sits on top). */
  coverTop: number;
  /** The same at the bottom edge. */
  coverBottom: number;
}

/** A row of the box: `top` runs from the top of the box's scrollable content. */
export interface ScrollRowMetrics {
  top: number;
  height: number;
}

/** A row this close to an edge is on it: layout hands out fractions of a pixel. */
const EDGE_SLACK_PX = 0.5;

/**
 * The scroll position that shows `row` whole in `box` with the least
 * movement: unchanged when the row is already clear of both covered edges,
 * else the row's top on the visible top edge (it was above) or its bottom on
 * the visible bottom edge (it was below). A row taller than the visible part
 * shows from its top. Whole pixels, rounded toward the row, since not every
 * engine keeps a fractional scroll position.
 */
export function nearestScrollTop(box: ScrollBoxMetrics, row: ScrollRowMetrics): number {
  const max = Math.max(0, box.scrollHeight - box.clientHeight);
  const visible = box.clientHeight - box.coverTop - box.coverBottom;
  const viewTop = box.scrollTop + box.coverTop;
  const rowBottom = row.top + row.height;
  let next = box.scrollTop;
  if (row.top < viewTop - EDGE_SLACK_PX || row.height > visible + EDGE_SLACK_PX) {
    next = Math.floor(row.top - box.coverTop);
  } else if (rowBottom > viewTop + visible + EDGE_SLACK_PX) {
    next = Math.ceil(rowBottom - box.coverTop - visible);
  }
  return Math.min(max, Math.max(0, next));
}

interface HighlightScrollState {
  /** The highlight the last sync dealt with. */
  shown: number;
  /** The index the pointer last asked to highlight, until a sync reads it. */
  byPointer: number;
  /** A scripted scroll moved the list and the pointer has not moved since. */
  held: boolean;
  /** The cursor's last reported screen position. */
  x: number | null;
  y: number | null;
  /** Stops the scripted scroll in flight. */
  cancel: (() => void) | null;
}

const states = new WeakMap<HTMLElement, HighlightScrollState>();

function stateOf(grid: HTMLElement): HighlightScrollState {
  const known = states.get(grid);
  if (known) return known;
  const state: HighlightScrollState = {
    shown: -1,
    byPointer: -1,
    held: false,
    x: null,
    y: null,
    cancel: null,
  };
  states.set(grid, state);
  // Keeps the cursor's place over the grid current between hover events: a
  // cursor moved inside one row and left there fires no mouseenter.
  const onPointer = (event: MouseEvent) => seePointer(state, event);
  for (const type of ["mouseover", "mouseout", "mousemove"] as const) {
    grid.addEventListener(type, onPointer, { capture: true, passive: true });
  }
  return state;
}

/** Record where the cursor is; a new place ends the hold. */
function seePointer(state: HighlightScrollState, at: PointerPosition): void {
  if (at.screenX === state.x && at.screenY === state.y) return;
  state.held = false;
  state.x = at.screenX;
  state.y = at.screenY;
}

/**
 * Whether the pointer may change the highlight now. Call it from the hover
 * handlers with the option's index (-1 when the pointer leaves a row) and
 * their mouse event, and leave the highlight alone when it answers false: the
 * list has just been scrolled by a key and the cursor has not moved, so the
 * event is the list passing under it. The event is judged here as well as by
 * the grid's own listeners because a framework may deliver a row's enter
 * from an event the grid never sees (React reads it off the mouseout of the
 * element the cursor came from).
 */
export function pointerMayHighlight(
  grid: HTMLElement | null | undefined,
  index: number,
  event: PointerPosition,
): boolean {
  if (!grid) return true;
  const state = stateOf(grid);
  seePointer(state, event);
  if (state.held) return false;
  state.byPointer = index;
  return true;
}

/**
 * The box that scrolls the grid's rows: the grid itself, or the panel's stack
 * when the panel is fitted to the viewport (the grid then shows every row and
 * the stack scrolls). Null when neither overflows.
 */
function scrollBoxOf(grid: HTMLElement): HTMLElement | null {
  if (grid.scrollHeight - grid.clientHeight > 1) return grid;
  const stack = grid.closest<HTMLElement>(".aia-stack");
  if (
    stack?.parentElement?.hasAttribute(VIEWPORT_FIT_ATTR) &&
    stack.scrollHeight - stack.clientHeight > 1
  ) {
    return stack;
  }
  return null;
}

/**
 * Where `row` sits in `box`. Read from rects, which keep fractions of a pixel
 * and hold whatever wraps the row, then divided by the box's rendered scale
 * so a panel caught mid-transform still gives layout pixels.
 */
function measure(
  box: HTMLElement,
  row: HTMLElement,
): { box: ScrollBoxMetrics; row: ScrollRowMetrics } | null {
  const boxRect = box.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  if (!(boxRect.height > 0) || !(rowRect.height > 0)) return null;
  const scale = box.offsetHeight > 0 ? boxRect.height / box.offsetHeight : 1;
  const style = box.ownerDocument.defaultView?.getComputedStyle(box);
  return {
    box: {
      scrollTop: box.scrollTop,
      clientHeight: box.clientHeight,
      scrollHeight: box.scrollHeight,
      // The grid reserves the band the footer covers as its own padding
      // (--aia-grid-scroll-top / -bottom), so the padding is what is covered.
      coverTop: Number.parseFloat(style?.paddingTop ?? "") || 0,
      coverBottom: Number.parseFloat(style?.paddingBottom ?? "") || 0,
    },
    row: {
      top: (rowRect.top - boxRect.top) / scale - box.clientTop + box.scrollTop,
      height: rowRect.height / scale,
    },
  };
}

/**
 * Scroll the highlighted option into view when the highlight moved and the
 * pointer did not move it. Call after every render with the index the grid
 * shows as highlighted (-1 for none, and while the rows are loading
 * skeletons). Only the rows' own scroll box moves, never the page.
 */
export function syncHighlightScroll(grid: HTMLElement, activeIndex: number): void {
  const state = stateOf(grid);
  if (activeIndex === state.shown) return;
  const byPointer = activeIndex === state.byPointer;
  state.byPointer = -1;
  if (activeIndex < 0 || byPointer) {
    state.shown = activeIndex;
    return;
  }
  const row = grid.querySelectorAll<HTMLElement>("[data-aia-option]")[activeIndex];
  // Not laid out yet (a panel still closed): the next render asks again.
  if (!row || !(grid.getBoundingClientRect().height > 0)) return;
  state.shown = activeIndex;
  state.cancel?.();
  state.cancel = null;
  const box = scrollBoxOf(grid);
  const measured = box ? measure(box, row) : null;
  if (!box || !measured) return;
  const target = nearestScrollTop(measured.box, measured.row);
  if (Math.abs(target - box.scrollTop) < EDGE_SLACK_PX) return;
  state.held = true;
  state.cancel = animateScrollBy(box, target - box.scrollTop, box.ownerDocument.defaultView, () => {
    state.cancel = null;
  });
}
