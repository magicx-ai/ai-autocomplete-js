import { act, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SuggestionGrid } from "../../src/components/SuggestionGrid";
import type { SuggestionOption } from "../../src/types";
import { rowIsInView, stubScrollLayout } from "../mocks/scrollLayout";

/**
 * Arrow keys walked the highlight past the last visible row while the list
 * stayed at the top. A highlight that arrives from outside (the keyboard, via
 * `activeIndex`) now brings its row into view; one the grid's own hover
 * handlers set leaves the list where it is. Same cases as the vanilla
 * (keyboardScroll.test.ts) and Angular grids.
 */

const options: SuggestionOption[] = Array.from({ length: 8 }, (_, i) => ({
  text: `Option ${i + 1}`,
  is_tappable: true,
  kind: null,
}));

// Four 40px rows show; the other four are a scroll away.
const LAYOUT = { rowHeight: 40, visibleRows: 4 };

let setIndex: (index: number) => void = () => {};
const highlighted: number[] = [];

function Harness({ loading = false }: { loading?: boolean }) {
  const [activeIndex, setActiveIndex] = useState(-1);
  setIndex = setActiveIndex;
  return (
    // Motion off: a scripted scroll lands at once (the core's suite covers the glide).
    <div data-animations="off">
      <SuggestionGrid
        options={options}
        activeIndex={activeIndex}
        onSelect={() => {}}
        onHighlight={(index) => {
          highlighted.push(index);
          setActiveIndex(index);
        }}
        onUnhighlight={(index) => {
          highlighted.push(-1);
          setActiveIndex((current) => (current === index ? -1 : current));
        }}
        listboxId="lb"
        loading={loading}
      />
    </div>
  );
}

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  highlighted.length = 0;
});

function mount(props: { loading?: boolean } = {}) {
  const view = render(<Harness {...props} />);
  const grid = view.container.querySelector<HTMLElement>(".aia-grid");
  if (!grid) throw new Error("grid not rendered");
  cleanups.push(stubScrollLayout(grid, LAYOUT));
  const row = (i: number) => grid.querySelectorAll<HTMLElement>("[data-aia-option]")[i];
  // The keyboard moves the highlight from outside the grid, through the prop.
  const keyTo = (index: number) => act(() => setIndex(index));
  return { grid, row, keyTo, view };
}

describe("SuggestionGrid keeps the keyboard's highlighted option in view", () => {
  it("scrolls as the highlight passes the last visible row, and back up", () => {
    const { grid, keyTo } = mount();
    const tops: number[] = [];
    for (let i = 0; i < 8; i++) {
      keyTo(i);
      expect(rowIsInView(grid, i, LAYOUT)).toBe(true);
      tops.push(grid.scrollTop);
    }
    expect(tops).toEqual([0, 0, 0, 0, 40, 80, 120, 160]);
    for (let i = 6; i >= 0; i--) {
      keyTo(i);
      expect(rowIsInView(grid, i, LAYOUT)).toBe(true);
    }
    expect(grid.scrollTop).toBe(0);
  });

  it("goes to the far end when the highlight wraps", () => {
    const { grid, keyTo } = mount();
    keyTo(0);
    keyTo(7);
    expect(grid.scrollTop).toBe(160);
    keyTo(0);
    expect(grid.scrollTop).toBe(0);
  });

  it("does not scroll when the pointer highlights a row cut by the edge", () => {
    const { grid, row, keyTo } = mount();
    grid.scrollTop = 20;
    // Row 4 shows its top half at the bottom edge.
    fireEvent.mouseEnter(row(4), { screenX: 50, screenY: 250 });
    expect(highlighted).toEqual([4]);
    expect(row(4)).toHaveAttribute("aria-selected", "true");
    expect(grid.scrollTop).toBe(20);
    // The same row reached by the keyboard afterwards does scroll.
    fireEvent.mouseLeave(row(4), { screenX: 50, screenY: 400 });
    keyTo(4);
    expect(grid.scrollTop).toBe(40);
  });

  it("keeps the highlight on the keyboard's row when the list slides under a resting cursor", () => {
    const { grid, row, keyTo } = mount();
    fireEvent.mouseEnter(row(1), { screenX: 50, screenY: 160 });
    expect(highlighted).toEqual([1]);
    keyTo(4);
    expect(grid.scrollTop).toBe(40);
    // Row 2 is now where the cursor rests: the browser reports row 1 left and
    // row 2 entered, from the position the cursor never moved off.
    fireEvent.mouseLeave(row(1), { screenX: 50, screenY: 160 });
    fireEvent.mouseEnter(row(2), { screenX: 50, screenY: 160 });
    expect(highlighted).toEqual([1]);
    expect(row(4)).toHaveAttribute("aria-selected", "true");

    // The cursor really moving takes the highlight, as before, without a scroll.
    fireEvent.mouseEnter(row(3), { screenX: 50, screenY: 190 });
    expect(highlighted).toEqual([1, 3]);
    expect(grid.scrollTop).toBe(40);
  });

  it("does not scroll for a highlight the loading skeleton does not show", () => {
    const { grid, keyTo } = mount({ loading: true });
    keyTo(6);
    expect(grid.scrollTop).toBe(0);
  });
});
