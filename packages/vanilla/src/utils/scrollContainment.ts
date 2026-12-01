/**
 * Keep wheel and touch scrolling that starts over the dropdown from ever
 * scrolling the page behind it.
 *
 * `overscroll-behavior: contain` only covers half of this: it stops a
 * scrollable box from chaining to the page once it hits its end, but a box
 * that has nothing to scroll (a short option list, the pill bar, the footer)
 * isn't a scroll container at all, so the gesture goes straight to the page.
 * A shopper whose pointer is on the open dropdown is aiming at the dropdown;
 * the page sliding out from under it reads as broken.
 *
 * So the rule is: let the gesture through only when some box between the
 * target and `root` can still scroll in that direction (the options grid, the
 * horizontal product strip), and cancel it otherwise. That one check also
 * covers the end-of-list case, so it doesn't depend on any CSS.
 *
 * Returns an unsubscribe. Listeners are on `root` itself, so a caller that
 * drops `root` with its element (vanilla's createDropdown) can ignore it.
 */
export function containScroll(root: HTMLElement): () => void {
  const onWheel = (e: WheelEvent) => {
    // Pinch-zoom arrives as a ctrl+wheel; that's the browser's, not ours.
    if (e.ctrlKey) return;
    if (!canConsume(e.target, root, e.deltaX, e.deltaY)) e.preventDefault();
  };

  let lastX = 0;
  let lastY = 0;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    lastX = t.clientX;
    lastY = t.clientY;
  };
  const onTouchMove = (e: TouchEvent) => {
    // Pinch-zoom on a phone; leave it alone.
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    // The finger moving up scrolls content down, so the delta is inverted.
    const dx = lastX - t.clientX;
    const dy = lastY - t.clientY;
    lastX = t.clientX;
    lastY = t.clientY;
    if (e.cancelable && !canConsume(e.target, root, dx, dy)) e.preventDefault();
  };

  // Explicitly non-passive: a passive listener's preventDefault is ignored.
  root.addEventListener("wheel", onWheel, { passive: false });
  root.addEventListener("touchstart", onTouchStart, { passive: true });
  root.addEventListener("touchmove", onTouchMove, { passive: false });
  return () => {
    root.removeEventListener("wheel", onWheel);
    root.removeEventListener("touchstart", onTouchStart);
    root.removeEventListener("touchmove", onTouchMove);
  };
}

/**
 * Whether some box from `target` up to and including `root` can scroll
 * further by (dx, dy). Exported for tests.
 */
export function canConsume(
  target: EventTarget | null,
  root: HTMLElement,
  dx: number,
  dy: number,
): boolean {
  let el = target instanceof Element ? target : null;
  while (el) {
    if ((dy !== 0 && canScrollY(el, dy)) || (dx !== 0 && canScrollX(el, dx))) return true;
    if (el === root) break;
    el = el.parentElement;
  }
  return false;
}

const SCROLLABLE = /^(auto|scroll|overlay)$/;

function canScrollY(el: Element, dy: number): boolean {
  if (el.scrollHeight <= el.clientHeight) return false;
  if (!SCROLLABLE.test(getComputedStyle(el).overflowY)) return false;
  // 1px slack: fractional zoom leaves scrollTop a hair short of the end.
  if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  return el.scrollTop > 0;
}

function canScrollX(el: Element, dx: number): boolean {
  if (el.scrollWidth <= el.clientWidth) return false;
  const cs = getComputedStyle(el);
  if (!SCROLLABLE.test(cs.overflowX)) return false;
  // RTL scrollLeft runs from 0 down to -(max); measure distance from the start
  // edge either way, and flip the direction the start edge is in.
  const pos = Math.abs(el.scrollLeft);
  const max = el.scrollWidth - el.clientWidth;
  const towardEnd = cs.direction === "rtl" ? dx < 0 : dx > 0;
  if (towardEnd) return pos < max - 1;
  return pos > 0;
}
