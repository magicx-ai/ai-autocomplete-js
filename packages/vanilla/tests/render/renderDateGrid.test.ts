import { describe, expect, it, vi } from "vitest";
import { addMonths, buildDateOptions, cellDay, cellIso, todayView } from "../../src/date/dateGrid";
import type { DateSelection } from "../../src/date/dateSelection";
import type { DateGridCallbacks } from "../../src/render/renderDateGrid";
import { renderDateGrid } from "../../src/render/renderDateGrid";

/** Nothing answered yet — the state every calendar opens in. */
const UNANSWERED: DateSelection = { selectedIso: null, selectedRange: null, rangeStart: null };

function callbacks(): DateGridCallbacks {
  return {
    onSelect: vi.fn(),
    onHighlight: vi.fn(),
    onPreviousMonth: vi.fn(),
    onNextMonth: vi.fn(),
  };
}

describe("renderDateGrid", () => {
  it("dims past days but keeps them fully clickable", () => {
    // Last month is wholly past whatever day the suite runs on, so its 15th is
    // always a past day — the current month would offer nothing to check on
    // the 1st.
    const view = addMonths(todayView(), -1);
    const options = buildDateOptions(view);
    const cbs = callbacks();
    const parent = document.createElement("div");
    renderDateGrid(parent, options, -1, "lb", view, UNANSWERED, cbs);

    const index = options.findIndex((o) => cellDay(o) === 15);
    const cell = parent.querySelector<HTMLElement>(`#lb-option-${index}`);
    // Dimmed so the month visibly starts at today…
    expect(cell?.textContent).toBe("15");
    expect(cell?.classList.contains("magicx-aia-date-cell--past")).toBe(true);
    // …but de-emphasized, not disabled: no aria-disabled, and hover and click
    // behave like any other day.
    expect(cell?.getAttribute("aria-disabled")).toBeNull();
    cell?.dispatchEvent(new MouseEvent("mouseenter"));
    expect(cbs.onHighlight).toHaveBeenCalledWith(index);
    cell?.click();
    expect(cbs.onSelect).toHaveBeenCalledWith(options[index]);
  });

  it("leaves days from today onward unmarked", () => {
    // Next month is wholly future, so none of its days carries the past class.
    const view = addMonths(todayView(), 1);
    const options = buildDateOptions(view);
    const cbs = callbacks();
    const parent = document.createElement("div");
    renderDateGrid(parent, buildDateOptions(view), -1, "lb", view, UNANSWERED, cbs);

    const index = options.findIndex((o) => cellDay(o) === 15);
    const cell = parent.querySelector<HTMLElement>(`#lb-option-${index}`);
    expect(cell?.classList.contains("magicx-aia-date-cell--past")).toBe(false);
    cell?.click();
    expect(cbs.onSelect).toHaveBeenCalled();
  });

  it("fills both ends of a pending span and bands the days between", () => {
    // The preview that tells the user their first tap registered: the span
    // runs from the pending start to whatever cell is highlighted.
    const view = addMonths(todayView(), 1);
    const options = buildDateOptions(view);
    const indexOf = (day: number) => options.findIndex((o) => cellDay(o) === day);
    const parent = document.createElement("div");
    renderDateGrid(
      parent,
      options,
      indexOf(14),
      "lb",
      view,
      { ...UNANSWERED, rangeStart: cellIso(options[indexOf(10)]) },
      callbacks(),
    );

    const classesOf = (day: number) =>
      parent.querySelector<HTMLElement>(`#lb-option-${indexOf(day)}`)?.classList;
    expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(classesOf(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(classesOf(12)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
    expect(classesOf(12)?.contains("magicx-aia-date-cell--selected")).toBe(false);
    expect(classesOf(9)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
    expect(classesOf(15)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
  });

  it("marks a known start, dims the days before it, and previews no span to them", () => {
    // Next month holds no day gone by, so only the floor dims its days.
    const view = addMonths(todayView(), 1);
    const options = buildDateOptions(view);
    const indexOf = (day: number) => options.findIndex((o) => cellDay(o) === day);
    const start = cellIso(options[indexOf(10)]) as string;
    const selection: DateSelection = {
      selectedIso: null,
      selectedRange: null,
      rangeStart: start,
      floor: start,
    };
    const draw = (highlighted: number) => {
      const parent = document.createElement("div");
      renderDateGrid(parent, options, indexOf(highlighted), "lb", view, selection, callbacks());
      return (day: number) =>
        parent.querySelector<HTMLElement>(`#lb-option-${indexOf(day)}`)?.classList;
    };

    // The highlight on a day before the start: dimmed, and no end of any span.
    const earlier = draw(7);
    expect(earlier(7)?.contains("magicx-aia-date-cell--past")).toBe(true);
    expect(earlier(7)?.contains("magicx-aia-date-cell--selected")).toBe(false);
    expect(earlier(8)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
    expect(earlier(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(earlier(10)?.contains("magicx-aia-date-cell--past")).toBe(false);

    // The highlight on a later day: the span runs from the start to it.
    const later = draw(14);
    expect(later(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(later(12)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
    expect(later(9)?.contains("magicx-aia-date-cell--past")).toBe(true);
  });

  it("marks both ends of a span already answered", () => {
    const view = addMonths(todayView(), 1);
    const options = buildDateOptions(view);
    const indexOf = (day: number) => options.findIndex((o) => cellDay(o) === day);
    const parent = document.createElement("div");
    renderDateGrid(
      parent,
      options,
      -1,
      "lb",
      view,
      {
        ...UNANSWERED,
        selectedRange: {
          start: cellIso(options[indexOf(10)]) as string,
          end: cellIso(options[indexOf(14)]) as string,
        },
      },
      callbacks(),
    );

    const classesOf = (day: number) =>
      parent.querySelector<HTMLElement>(`#lb-option-${indexOf(day)}`)?.classList;
    expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(classesOf(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    expect(classesOf(11)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
  });

  it("keeps both month page-turns available on the current month", () => {
    // Past days are pickable, so paging back is a real destination — the
    // previous-month arrow must not be disabled anywhere.
    const current = todayView();
    const parent = document.createElement("div");
    renderDateGrid(parent, buildDateOptions(current), -1, "lb", current, UNANSWERED, callbacks());
    expect(parent.querySelector<HTMLButtonElement>("[data-aia-date-prev]")?.disabled).toBe(false);
    expect(parent.querySelector<HTMLButtonElement>("[data-aia-date-next]")?.disabled).toBe(false);
  });
});
