/**
 * Scroll-to-caret for the editor's own scroll container.
 *
 * The editor is a scroll container (`overflow-y: auto` under a height cap in
 * the core stylesheet; a consumer holding it to one line adds `overflow-x`).
 * Browsers scroll such a box to the caret as the user types, but not when the
 * caret is moved by script — which the SDK does on every render that actually
 * rewrites the editable's content (`renderEditable` early-returns on an
 * unchanged segment key, and restores the caret only while focused).
 * Everything here exists to close that gap.
 */

import { documentOf, getSelectionRangeFor } from "./roots";

/**
 * Kept between the caret and the scroll container's edge (CSS px) after a
 * scroll correction, so the caret never sits flush against the boundary.
 */
const CARET_SCROLL_MARGIN = 2;

/** Class marking the widget's own container — the walk never goes past it. */
const WIDGET_CONTAINER_CLASS = "magicx-aia";

function isScrollableOverflow(value: string): boolean {
  // `visible` and `clip` can never be scrolled. `hidden` shows no scrollbar
  // but its scroll offsets are still scriptable, which is all we mutate here.
  return value === "auto" || value === "scroll" || value === "hidden" || value === "overlay";
}

/**
 * Nearest scrollable box, starting at `root` itself and walking up.
 *
 * The walk stops at the widget's own container (and never reaches `<body>` or
 * the document element) so moving the caret can never scroll the consumer's
 * page or layout — only a box the widget lives in.
 */
function findScrollContainer(root: HTMLElement): HTMLElement | null {
  const doc = documentOf(root);
  const win = doc.defaultView;
  if (!win?.getComputedStyle) return null;

  let el: HTMLElement | null = root;
  while (el && el !== doc.body && el !== doc.documentElement) {
    // Cheap gate first: a box whose content fits can't need scrolling, and
    // this runs on every content render.
    const overflowsX = el.scrollWidth > el.clientWidth;
    const overflowsY = el.scrollHeight > el.clientHeight;
    if (overflowsX || overflowsY) {
      const style = win.getComputedStyle(el);
      if (
        (overflowsX && isScrollableOverflow(style.overflowX)) ||
        (overflowsY && isScrollableOverflow(style.overflowY))
      ) {
        return el;
      }
    }
    if (el.classList.contains(WIDGET_CONTAINER_CLASS)) return null;
    el = el.parentElement;
  }
  return null;
}

/**
 * Scroll the caret back into view inside the editor's own scroll container.
 *
 * Browsers do this themselves while the user types, but not when the caret is
 * moved by script — so every programmatic caret placement (option selection,
 * caret restore after a re-render, controlled-mode `setValue`) would otherwise
 * leave the caret, and everything typed next, outside the visible box.
 *
 * Exactly one box is scrolled, by writing its own `scrollLeft` / `scrollTop`:
 * the nearest scrollable ancestor of the editable, which inside the widget's
 * own markup is the editor. `scrollIntoView` is deliberately not used — it
 * would walk the whole ancestor chain and the page with it. When the widget
 * does not own the editable's ancestry (a consumer-rendered editor in
 * `"dropdown"` / `"headless"` mode) that nearest box may be one of the
 * consumer's, which is what the browser would scroll for typed input anyway;
 * nothing above it moves either way. A no-op when nothing overflows, when the
 * caret is already visible, or when the caret has no measurable box.
 */
export function scrollCaretIntoView(root: HTMLElement): void {
  const range = getSelectionRangeFor(root);
  if (!range || !range.collapsed || !root.contains(range.startContainer)) return;

  // Find the box to scroll before measuring the caret: this runs on every
  // render that rewrites the editable, and an editor whose content fits needs
  // neither.
  const container = findScrollContainer(root);
  if (!container) return;

  // jsdom (and other layout-less DOM shims) don't implement Range geometry at
  // all — nothing to measure there, and consumers run their tests on those.
  if (typeof range.getBoundingClientRect !== "function") return;

  const caret = range.getBoundingClientRect();
  // A range with no box (detached, display:none, or a boundary the engine
  // can't measure) reports a zero rect at the viewport origin — acting on it
  // would yank the container back to the start.
  if (caret.height === 0) return;

  const box = container.getBoundingClientRect();

  // Adjust only the axis that actually overflows, and only when the caret is
  // outside the visible box — a caret already in view is never re-clamped.
  // `clientLeft` / `clientTop` skip the border; `clientWidth` / `clientHeight`
  // exclude the border (and any scrollbar gutter) on the far side.
  if (container.scrollWidth > container.clientWidth) {
    const viewLeft = box.left + container.clientLeft;
    const viewRight = viewLeft + container.clientWidth;
    if (caret.right > viewRight) {
      container.scrollLeft += caret.right - viewRight + CARET_SCROLL_MARGIN;
    } else if (caret.left < viewLeft) {
      container.scrollLeft -= viewLeft - caret.left + CARET_SCROLL_MARGIN;
    }
  }

  if (container.scrollHeight > container.clientHeight) {
    const viewTop = box.top + container.clientTop;
    const viewBottom = viewTop + container.clientHeight;
    if (caret.bottom > viewBottom) {
      container.scrollTop += caret.bottom - viewBottom + CARET_SCROLL_MARGIN;
    } else if (caret.top < viewTop) {
      container.scrollTop -= viewTop - caret.top + CARET_SCROLL_MARGIN;
    }
  }
}
