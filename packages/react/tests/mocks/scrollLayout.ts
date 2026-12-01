import { vi } from "vitest";

/**
 * jsdom lays nothing out, so a scroll box has no height and its rows no
 * position. This gives a grid the geometry of `rows` equal rows under a cap
 * of `visibleRows` (plus an optional covered band at either edge, as the
 * grid's padding), and makes every `[data-aia-option]` inside report the rect
 * its index and the grid's current scrollTop put it at. The layout is read
 * afresh on every measurement, so a test may change it (or give it getters)
 * while the grid is up.
 */
export interface ScrollLayout {
  rowHeight: number;
  /** Rows the box shows; may be fractional (--aia-option-peek). */
  visibleRows: number;
  cols?: number;
  padTop?: number;
  padBottom?: number;
  /** Where the grid's top edge sits in the viewport. */
  top?: number;
}

export function stubScrollLayout(grid: HTMLElement, layout: ScrollLayout): () => void {
  const { padTop = 0, padBottom = 0, top = 100 } = layout;
  const rows = () => Array.from(grid.querySelectorAll<HTMLElement>("[data-aia-option]"));
  const cols = () => layout.cols ?? 1;
  const clientHeight = () => layout.visibleRows * layout.rowHeight + padTop + padBottom;
  grid.style.paddingTop = `${padTop}px`;
  grid.style.paddingBottom = `${padBottom}px`;
  const define = (name: string, get: () => number) =>
    Object.defineProperty(grid, name, { configurable: true, get });
  define("clientHeight", clientHeight);
  define("offsetHeight", clientHeight);
  define(
    "scrollHeight",
    () => Math.ceil(rows().length / cols()) * layout.rowHeight + padTop + padBottom,
  );
  const rect = (y: number, height: number) =>
    ({ top: y, bottom: y + height, height, left: 0, right: 300, width: 300, x: 0, y }) as DOMRect;
  const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this === grid) return rect(top, clientHeight());
    const index = rows().indexOf(this);
    if (index < 0) return rect(0, 0);
    return rect(
      top + padTop + Math.floor(index / cols()) * layout.rowHeight - grid.scrollTop,
      layout.rowHeight,
    );
  });
  return () => {
    spy.mockRestore();
    for (const name of ["clientHeight", "offsetHeight", "scrollHeight"]) {
      delete (grid as unknown as Record<string, unknown>)[name];
    }
  };
}

/** Whether row `index` sits whole inside the part of the grid nothing covers. */
export function rowIsInView(grid: HTMLElement, index: number, layout: ScrollLayout): boolean {
  const { padTop = 0, padBottom = 0 } = layout;
  const box = grid.getBoundingClientRect();
  const row = grid.querySelectorAll<HTMLElement>("[data-aia-option]")[index];
  if (!row) return false;
  const r = row.getBoundingClientRect();
  return r.top >= box.top + padTop - 0.5 && r.bottom <= box.bottom - padBottom + 0.5;
}
