import { afterEach, describe, expect, it, vi } from "vitest";
import { SCRIPTED_SCROLL_MS } from "../../src/render/animateScroll";
import {
  nearestScrollTop,
  pointerMayHighlight,
  syncHighlightScroll,
} from "../../src/render/highlightScroll";
import { rowIsInView, type ScrollLayout, stubScrollLayout } from "../mocks/scrollLayout";

/**
 * Arrow keys moved the highlight through every option while the list stayed
 * where it was, so past the visible rows the highlight was on a row the user
 * could not see, and Enter picked it.
 */

describe("nearestScrollTop", () => {
  // Twelve 40px rows in a box that shows four.
  const box = { scrollTop: 0, clientHeight: 160, scrollHeight: 480, coverTop: 0, coverBottom: 0 };
  const row = (index: number, height = 40) => ({ top: index * 40, height });

  it.each([
    ["a row already whole in view stays put", 0, 2, 0],
    ["the last whole row stays put", 0, 3, 0],
    ["a row below lands with its bottom on the bottom edge", 0, 4, 40],
    ["a row far below does the same", 0, 11, 320],
    ["a row above lands with its top on the top edge", 200, 4, 160],
    ["a row cut by the top edge is brought whole", 100, 2, 80],
    ["a row cut by the bottom edge is brought whole", 100, 6, 120],
    ["the first row from the far end goes to the top", 320, 0, 0],
  ])("%s", (_name, scrollTop, index, expected) => {
    expect(nearestScrollTop({ ...box, scrollTop }, row(index))).toBe(expected);
  });

  it("keeps the row clear of a covered bottom edge", () => {
    // A 35px footer band at the bottom: reserved as padding, so it is part of
    // both heights and only 160px of the 195px box shows rows.
    const banded = { ...box, clientHeight: 195, scrollHeight: 515, coverBottom: 35 };
    expect(nearestScrollTop(banded, row(3))).toBe(0);
    expect(nearestScrollTop(banded, row(4))).toBe(40);
    // The last row clears the band at the very end of the scroll range.
    expect(nearestScrollTop(banded, row(11))).toBe(320);
  });

  it("keeps the row clear of a covered top edge", () => {
    // The band on top (the panel above the input): rows start 35px down.
    const banded = { ...box, clientHeight: 195, scrollHeight: 515, coverTop: 35 };
    const below = (index: number) => ({ top: 35 + index * 40, height: 40 });
    expect(nearestScrollTop({ ...banded, scrollTop: 320 }, below(11))).toBe(320);
    expect(nearestScrollTop({ ...banded, scrollTop: 320 }, below(7))).toBe(280);
    expect(nearestScrollTop({ ...banded, scrollTop: 320 }, below(0))).toBe(0);
  });

  it("shows the row whole in a box that shows half of the next one", () => {
    // --aia-option-peek: 0.5 makes the box four and a half rows tall.
    const peeking = { ...box, clientHeight: 180 };
    // Row 4 is the half-shown one: it comes up whole, bottom on the edge.
    expect(nearestScrollTop(peeking, row(4))).toBe(20);
    expect(nearestScrollTop({ ...peeking, scrollTop: 20 }, row(5))).toBe(60);
    // Back up: the row cut by the top edge lands with its top on it.
    expect(nearestScrollTop({ ...peeking, scrollTop: 60 }, row(1))).toBe(40);
  });

  it("never asks for a position outside the scroll range", () => {
    expect(nearestScrollTop(box, { top: 460, height: 40 })).toBe(320);
    expect(nearestScrollTop({ ...box, scrollTop: 40 }, { top: -10, height: 40 })).toBe(0);
    expect(nearestScrollTop({ ...box, scrollHeight: 120, clientHeight: 160 }, row(1))).toBe(0);
  });

  it("shows a row taller than the box from its top", () => {
    expect(nearestScrollTop(box, { top: 80, height: 200 })).toBe(80);
    expect(nearestScrollTop({ ...box, scrollTop: 80 }, { top: 80, height: 200 })).toBe(80);
  });

  it("rounds fractional rows toward the row, so no engine cuts it by a rounding", () => {
    // 37.5px rows: row 4 ends at 187.5 in a 150px box.
    expect(nearestScrollTop({ ...box, clientHeight: 150 }, { top: 150, height: 37.5 })).toBe(38);
    expect(nearestScrollTop({ ...box, scrollTop: 100 }, { top: 37.5, height: 37.5 })).toBe(37);
  });

  it("leaves a row within half a pixel of an edge alone", () => {
    expect(nearestScrollTop({ ...box, scrollTop: 40 }, { top: 39.6, height: 40 })).toBe(40);
    expect(nearestScrollTop(box, { top: 120.4, height: 40 })).toBe(0);
  });
});

function buildGrid(count: number, layout: ScrollLayout) {
  // Motion off: a scripted scroll lands at once. The animated path has its own test.
  const root = document.createElement("div");
  root.dataset.animations = "off";
  const grid = document.createElement("div");
  grid.className = "aia-grid";
  for (let i = 0; i < count; i++) {
    const row = document.createElement("div");
    row.setAttribute("data-aia-option", "");
    grid.appendChild(row);
  }
  root.appendChild(grid);
  document.body.appendChild(root);
  const restore = stubScrollLayout(grid, layout);
  cleanups.push(() => {
    restore();
    root.remove();
  });
  return { root, grid };
}

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

const at = (x: number, y: number) => ({ screenX: x, screenY: y, bubbles: true });
/** A cursor that has not been anywhere yet. */
const HERE = at(50, 200);

describe("syncHighlightScroll", () => {
  const layout = { rowHeight: 40, visibleRows: 4 };

  it("follows the highlight down the whole list and back up", () => {
    const { grid } = buildGrid(12, layout);
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) {
      syncHighlightScroll(grid, i);
      expect(rowIsInView(grid, i, layout)).toBe(true);
      seen.push(grid.scrollTop);
    }
    expect(seen).toEqual([0, 0, 0, 0, 40, 80, 120, 160, 200, 240, 280, 320]);
    for (let i = 10; i >= 0; i--) {
      syncHighlightScroll(grid, i);
      expect(rowIsInView(grid, i, layout)).toBe(true);
    }
    // Up moves only once the row is past the top edge: rows 10..8 were in view.
    expect(grid.scrollTop).toBe(0);
  });

  it("goes to the far end when the highlight wraps", () => {
    const { grid } = buildGrid(12, layout);
    syncHighlightScroll(grid, 11);
    expect(grid.scrollTop).toBe(320);
    syncHighlightScroll(grid, 0);
    expect(grid.scrollTop).toBe(0);
  });

  it("does not move the list for a row already in view", () => {
    const { grid } = buildGrid(12, layout);
    grid.scrollTop = 60;
    syncHighlightScroll(grid, 3);
    expect(grid.scrollTop).toBe(60);
  });

  it("scrolls by rows of the two-column grid, not by options", () => {
    const two = { ...layout, visibleRows: 3, cols: 2 };
    const { grid } = buildGrid(12, two);
    syncHighlightScroll(grid, 5);
    expect(grid.scrollTop).toBe(0);
    // Options 6 and 7 share the fourth row.
    syncHighlightScroll(grid, 6);
    expect(grid.scrollTop).toBe(40);
    syncHighlightScroll(grid, 7);
    expect(grid.scrollTop).toBe(40);
    expect(rowIsInView(grid, 7, two)).toBe(true);
  });

  it.each([
    ["at the bottom", { padBottom: 35 }],
    ["on top, the panel above the input", { padTop: 35 }],
  ])("keeps the row clear of the footer band %s", (_name, band) => {
    const banded = { ...layout, ...band };
    const { grid } = buildGrid(12, banded);
    for (const i of [5, 11, 6, 0, 4]) {
      syncHighlightScroll(grid, i);
      expect(rowIsInView(grid, i, banded)).toBe(true);
    }
  });

  it("shows the row whole in a list that shows half of the next one", () => {
    const peeking = { ...layout, visibleRows: 4.5 };
    const { grid } = buildGrid(12, peeking);
    for (let i = 0; i < 12; i++) {
      syncHighlightScroll(grid, i);
      expect(rowIsInView(grid, i, peeking)).toBe(true);
    }
    for (let i = 10; i >= 0; i--) {
      syncHighlightScroll(grid, i);
      expect(rowIsInView(grid, i, peeking)).toBe(true);
    }
  });

  it("does not scroll for a highlight the pointer set", () => {
    const { grid } = buildGrid(12, layout);
    grid.scrollTop = 20;
    // Row 4 is half out at the bottom; hovering it must not pull it up.
    expect(pointerMayHighlight(grid, 4, HERE)).toBe(true);
    syncHighlightScroll(grid, 4);
    expect(grid.scrollTop).toBe(20);
    // The same row reached by a key afterwards does scroll.
    expect(pointerMayHighlight(grid, -1, at(50, 400))).toBe(true);
    syncHighlightScroll(grid, -1);
    syncHighlightScroll(grid, 4);
    expect(grid.scrollTop).toBe(40);
  });

  it("does not take a hover that changed nothing for the next key's highlight", () => {
    const { grid } = buildGrid(12, layout);
    syncHighlightScroll(grid, 3);
    // The pointer enters the row the keyboard is already on: no new highlight.
    pointerMayHighlight(grid, 3, HERE);
    syncHighlightScroll(grid, 4);
    expect(grid.scrollTop).toBe(40);
  });

  it("does nothing on a re-render with the same highlight", () => {
    const { grid } = buildGrid(12, layout);
    syncHighlightScroll(grid, 6);
    expect(grid.scrollTop).toBe(120);
    // The user scrolls away; a render that changes nothing must not pull back.
    grid.scrollTop = 0;
    syncHighlightScroll(grid, 6);
    expect(grid.scrollTop).toBe(0);
  });

  it("holds the pointer off after a scripted scroll until the cursor moves", () => {
    const { grid } = buildGrid(12, layout);
    const row = grid.querySelectorAll("[data-aia-option]")[2];
    // The cursor comes to rest on the list, a little way into the row.
    expect(pointerMayHighlight(grid, 2, at(50, 190))).toBe(true);
    syncHighlightScroll(grid, 2);
    row.dispatchEvent(new MouseEvent("mousemove", at(50, 200)));

    syncHighlightScroll(grid, 4);
    expect(grid.scrollTop).toBe(40);
    // The list moved under the cursor: the browser reports the rows passing,
    // from the same screen position. Neither may touch the highlight.
    expect(pointerMayHighlight(grid, -1, at(50, 200))).toBe(false);
    expect(pointerMayHighlight(grid, 3, at(50, 200))).toBe(false);

    // A real move within the row lets the pointer back in.
    row.dispatchEvent(new MouseEvent("mousemove", at(52, 200)));
    expect(pointerMayHighlight(grid, 3, at(52, 200))).toBe(true);
  });

  it("lets the pointer back in on a hover event from somewhere else", () => {
    const { grid } = buildGrid(12, layout);
    expect(pointerMayHighlight(grid, 2, at(50, 200))).toBe(true);
    syncHighlightScroll(grid, 2);
    syncHighlightScroll(grid, 4);
    expect(pointerMayHighlight(grid, 3, at(50, 200))).toBe(false);
    // React hands a row its enter from the mouseout of the element the cursor
    // left, which the grid never sees: the enter's own position has to count.
    expect(pointerMayHighlight(grid, 1, at(50, 150))).toBe(true);
  });

  it("does not hold the pointer off when the key did not scroll the list", () => {
    const { grid } = buildGrid(12, layout);
    syncHighlightScroll(grid, 1);
    expect(pointerMayHighlight(grid, 3, HERE)).toBe(true);
    expect(pointerMayHighlight(grid, 4, HERE)).toBe(true);
  });

  it("scrolls the fitted panel's stack when the grid shows every row", () => {
    // Fitted to the viewport, the grid is as tall as its rows and the stack scrolls.
    const fitted = { rowHeight: 40, visibleRows: 12 };
    const { root, grid } = buildGrid(12, fitted);
    const panel = document.createElement("div");
    panel.setAttribute("data-aia-fit", "");
    const stack = document.createElement("div");
    stack.className = "aia-stack";
    panel.appendChild(stack);
    root.appendChild(panel);
    stack.appendChild(grid);
    const restoreGrid = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const rect = (y: number, height: number) =>
          ({
            top: y,
            bottom: y + height,
            height,
            left: 0,
            right: 300,
            width: 300,
            x: 0,
            y,
          }) as DOMRect;
        // The stack shows 200px; the grid starts 30px into its content.
        if (this === stack) return rect(100, 200);
        const index = Array.from(grid.children).indexOf(this);
        if (index < 0) return rect(100 + 30 - stack.scrollTop, 480);
        return rect(100 + 30 + index * 40 - stack.scrollTop, 40);
      });
    cleanups.push(() => restoreGrid.mockRestore());
    Object.defineProperty(stack, "clientHeight", { configurable: true, get: () => 200 });
    Object.defineProperty(stack, "scrollHeight", { configurable: true, get: () => 560 });

    syncHighlightScroll(grid, 3);
    expect(stack.scrollTop).toBe(0);
    syncHighlightScroll(grid, 6);
    // Row 6 ends 310px into the stack's content.
    expect(stack.scrollTop).toBe(110);
    expect(grid.scrollTop).toBe(0);
  });

  it("asks again after a render that had nothing laid out", () => {
    const { grid } = buildGrid(12, layout);
    // The panel is still closed: the grid has no box for this one render.
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValueOnce({
      top: 0,
      bottom: 0,
      height: 0,
    } as DOMRect);
    syncHighlightScroll(grid, 8);
    expect(grid.scrollTop).toBe(0);
    syncHighlightScroll(grid, 8);
    expect(grid.scrollTop).toBe(200);
  });

  it("glides there over the scripted scroll's length, and a new key re-aims it", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { root, grid } = buildGrid(12, layout);
    root.dataset.animations = "on";

    syncHighlightScroll(grid, 11);
    expect(grid.scrollTop).toBe(0);
    vi.advanceTimersByTime(SCRIPTED_SCROLL_MS / 2);
    expect(grid.scrollTop).toBeGreaterThan(0);
    expect(grid.scrollTop).toBeLessThan(320);

    // Back to the first row mid-glide: the first glide stops, the new one lands.
    syncHighlightScroll(grid, 0);
    vi.advanceTimersByTime(SCRIPTED_SCROLL_MS + 50);
    expect(grid.scrollTop).toBe(0);
  });

  it("jumps when the user asks for reduced motion", () => {
    const { root, grid } = buildGrid(12, layout);
    root.dataset.animations = "on";
    const matchMedia = vi
      .spyOn(window, "matchMedia")
      .mockImplementation(
        (query: string) =>
          ({ matches: query.includes("prefers-reduced-motion"), media: query }) as MediaQueryList,
      );
    cleanups.push(() => matchMedia.mockRestore());
    syncHighlightScroll(grid, 11);
    expect(grid.scrollTop).toBe(320);
  });
});
