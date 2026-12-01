import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { SuggestionOption } from "@magicx-eng/ai-autocomplete-vanilla";
import { SuggestionGridComponent } from "../../src/lib/internal/suggestion-grid/suggestion-grid.component";
import { rowIsInView, stubScrollLayout } from "../mocks/scroll-layout";

/**
 * Arrow keys walked the highlight past the last visible row while the list
 * stayed at the top. A highlight that arrives from outside (the keyboard, via
 * `activeIndex`) now brings its row into view; one the grid's own hover
 * handlers set leaves the list where it is. Same cases as the vanilla
 * (keyboardScroll.test.ts) and React grids.
 */

const options: SuggestionOption[] = Array.from({ length: 8 }, (_, i) => ({
  text: `Option ${i + 1}`,
  is_tappable: true,
  kind: null,
}));

// Four 40px rows show; the other four are a scroll away.
const LAYOUT = { rowHeight: 40, visibleRows: 4 };

@Component({
  standalone: true,
  imports: [SuggestionGridComponent],
  // Motion off: a scripted scroll lands at once (the core's suite covers the glide).
  template: `<div data-animations="off">
    <aia-suggestion-grid
      [options]="options"
      [activeIndex]="activeIndex"
      [loading]="loading"
      listboxId="lb"
      groupKey="group-a"
      (highlight)="onHighlight($event)"
      (unhighlight)="onUnhighlight($event)"
    ></aia-suggestion-grid>
  </div>`,
})
class HostComponent {
  options = options;
  activeIndex = -1;
  loading = false;
  highlighted: number[] = [];
  onHighlight(index: number): void {
    this.highlighted.push(index);
    this.activeIndex = index;
  }
  onUnhighlight(index: number): void {
    this.highlighted.push(-1);
    if (this.activeIndex === index) this.activeIndex = -1;
  }
}

describe("SuggestionGridComponent keeps the keyboard's highlighted option in view", () => {
  let fixture: ComponentFixture<HostComponent>;
  let grid: HTMLElement;
  let restore: () => void;

  const row = (i: number) => grid.querySelectorAll<HTMLElement>("[data-aia-option]")[i];
  const mouse = (type: string, el: Element, screenX: number, screenY: number) => {
    el.dispatchEvent(new MouseEvent(type, { screenX, screenY }));
    fixture.detectChanges();
  };
  // The keyboard moves the highlight from outside the grid, through the input.
  const keyTo = (index: number) => {
    fixture.componentInstance.activeIndex = index;
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(".aia-grid");
    if (!el) throw new Error("grid not rendered");
    grid = el;
    restore = stubScrollLayout(grid, LAYOUT);
  });

  afterEach(() => {
    restore();
    fixture.destroy();
  });

  it("scrolls as the highlight passes the last visible row, and back up", () => {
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
    keyTo(0);
    keyTo(7);
    expect(grid.scrollTop).toBe(160);
    keyTo(0);
    expect(grid.scrollTop).toBe(0);
  });

  it("does not scroll when the pointer highlights a row cut by the edge", () => {
    grid.scrollTop = 20;
    // Row 4 shows its top half at the bottom edge.
    mouse("mouseenter", row(4), 50, 250);
    expect(fixture.componentInstance.highlighted).toEqual([4]);
    expect(row(4).getAttribute("aria-selected")).toBe("true");
    expect(grid.scrollTop).toBe(20);
    // The same row reached by the keyboard afterwards does scroll.
    mouse("mouseleave", row(4), 50, 400);
    keyTo(4);
    expect(grid.scrollTop).toBe(40);
  });

  it("keeps the highlight on the keyboard's row when the list slides under a resting cursor", () => {
    mouse("mouseenter", row(1), 50, 160);
    expect(fixture.componentInstance.highlighted).toEqual([1]);
    keyTo(4);
    expect(grid.scrollTop).toBe(40);
    // Row 2 is now where the cursor rests: the browser reports row 1 left and
    // row 2 entered, from the position the cursor never moved off.
    mouse("mouseleave", row(1), 50, 160);
    mouse("mouseenter", row(2), 50, 160);
    expect(fixture.componentInstance.highlighted).toEqual([1]);
    expect(row(4).getAttribute("aria-selected")).toBe("true");

    // The cursor really moving takes the highlight, as before, without a scroll.
    mouse("mouseenter", row(3), 50, 190);
    expect(fixture.componentInstance.highlighted).toEqual([1, 3]);
    expect(grid.scrollTop).toBe(40);
  });

  // The dropdown hands the grid a new options array with every state change,
  // which drops the grid to its one-column baseline until the rows have been
  // measured again. Scrolling against that passing layout put a two-column
  // list a row out (measured in Chromium: the highlight ended off screen).
  it("waits for the measured columns before it scrolls", async () => {
    restore();
    // Every row measures 50px wide in a 300px grid: two columns fit.
    const width = jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(50);
    Object.defineProperty(grid, "clientWidth", { configurable: true, get: () => 300 });
    const twoColumns = () => grid.style.gridTemplateColumns.trim().split(/\s+/).length === 2;
    const layout = {
      rowHeight: 40,
      // One column shows four rows, two columns three, as the plan caps them.
      get cols() {
        return twoColumns() ? 2 : 1;
      },
      get visibleRows() {
        return twoColumns() ? 3 : 4;
      },
    };
    restore = stubScrollLayout(grid, layout);
    const settle = async () => {
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
    };
    const keyWithNewOptions = async (index: number) => {
      fixture.componentInstance.options = [...options];
      fixture.componentInstance.activeIndex = index;
      await settle();
    };
    try {
      fixture.componentInstance.options = [...options];
      await settle();
      expect(twoColumns()).toBe(true);

      // Options 4 and 5 are the third row: in view, nothing to scroll.
      await keyWithNewOptions(4);
      expect(twoColumns()).toBe(true);
      expect(grid.scrollTop).toBe(0);
      // Option 6 opens the fourth row: one row down.
      await keyWithNewOptions(6);
      expect(grid.scrollTop).toBe(40);
      expect(rowIsInView(grid, 6, layout)).toBe(true);
    } finally {
      width.mockRestore();
    }
  });

  it("does not scroll for a highlight the loading skeleton does not show", () => {
    fixture.componentInstance.loading = true;
    keyTo(6);
    expect(grid.scrollTop).toBe(0);
  });
});
