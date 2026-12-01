/**
 * A mouse wheel over the product strip scrolls it sideways.
 *
 * The strip is one row scrolling on the x axis with its scrollbar hidden
 * (styles.css), so a mouse — whose wheel is vertical — had no way to reach the
 * cards past the panel's edge. Trackpads and touch already scroll the row
 * natively; this hands mouse users the same reach by turning a vertical wheel
 * over the row into horizontal travel and keeping the page still.
 *
 * Shared by all three packages: vanilla binds it in `renderProductStrip`, and
 * the React and Angular strips bind it on their own row element.
 */

/** The scroll metrics a wheel decision reads; a subset of `HTMLElement`. */
export interface ProductRowMetrics {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

/** The wheel fields a decision reads; a subset of `WheelEvent`. */
export interface ProductRowWheel {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
}

/**
 * Pixels per line for a `deltaMode` of `DOM_DELTA_LINE`. Firefox reports about
 * three lines a notch, so one notch lands near Chrome's 100px.
 */
export const PRODUCT_ROW_PX_PER_LINE = 32;

/**
 * The row's next `scrollLeft` for a wheel turn over it, or `null` to leave the
 * event to the browser, which already does the right thing when:
 *
 * - the gesture is sideways, or a diagonal whose horizontal part is at least
 *   as large as its vertical one — a trackpad's horizontal delta scrolls the
 *   row natively, and shift+wheel arrives as horizontal delta the same way. A
 *   diagonal that is mostly vertical is still a wheel turn;
 * - ctrl is held — that is a pinch zoom, not a scroll;
 * - the row has nothing to scroll.
 *
 * A turn past either end is still the row's: it returns the end the row is
 * already at, so the binder keeps the page still rather than letting the turn
 * chain out and scroll the page from under the dropdown. That mirrors
 * `overscroll-behavior-x: contain` on the row, which stops a native horizontal
 * fling from chaining out the same way. The page scrolls again the moment the
 * pointer leaves the strip.
 *
 * Pure over the row's metrics so it can be tested without layout.
 */
export function productRowWheelTarget(row: ProductRowMetrics, e: ProductRowWheel): number | null {
  if (e.ctrlKey) return null;
  const dy = e.deltaY || 0;
  const dx = e.deltaX || 0;
  if (!dy || Math.abs(dx) >= Math.abs(dy)) return null;
  const maxLeft = row.scrollWidth - row.clientWidth;
  if (maxLeft <= 1) return null;
  const left = row.scrollLeft;
  let step = dy;
  if (e.deltaMode === 1) step *= PRODUCT_ROW_PX_PER_LINE;
  else if (e.deltaMode === 2) step *= row.clientWidth;
  return Math.max(0, Math.min(maxLeft, left + step));
}

/**
 * Bind the wheel-to-sideways behaviour on a strip's row. Returns the detach.
 *
 * Registered non-passive on purpose: a wheel listener that cannot call
 * `preventDefault` leaves the page scrolling under the row. React's `onWheel`
 * prop is passive by default, which is why the React strip binds through a
 * ref rather than the prop.
 */
export function attachProductRowWheel(row: HTMLElement): () => void {
  const onWheel = (e: WheelEvent): void => {
    const next = productRowWheelTarget(row, e);
    if (next === null) return;
    e.preventDefault();
    row.scrollLeft = next;
  };
  row.addEventListener("wheel", onWheel, { passive: false });
  return () => row.removeEventListener("wheel", onWheel);
}
