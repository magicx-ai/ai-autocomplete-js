import {
  addMonths,
  buildDateOptions,
  cellDay,
  cellIso,
  monthLabel,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

// March of next year: always in the future whatever day the suite runs on
// (days before today render disabled), and at 31 days it can never fill its
// weeks exactly, so the padding-cell test always has a padding cell to find.
const VIEW = { year: new Date().getFullYear() + 1, month: 2 };
const CELLS = buildDateOptions(VIEW);
const LABEL = monthLabel(VIEW);
const COMMITTED = `March 23 ${VIEW.year}`;

/**
 * The dropdown receives the month's cells as the active suggestion's options —
 * the core swaps them in its derive layer, so by the time they reach React the
 * suggestion's own options are already gone. Modelling the fixture any other
 * way would test a shape that never occurs.
 */
function renderDatepicker(props: Record<string, unknown> = {}) {
  return render(
    <AIAutocompleteDropdown
      suggestions={[{ parameter: "end_date", text: "end date", required: true, options: CELLS }]}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="dd"
      formatType="date"
      dateView={VIEW}
      {...props}
    />,
  );
}

describe("<AIAutocompleteDropdown> datepicker", () => {
  it("renders a calendar instead of the options grid", () => {
    const { container } = renderDatepicker();

    expect(container.querySelector("[data-aia-datepicker]")).not.toBeNull();
    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(container.querySelectorAll("[data-aia-date-cell]")).toHaveLength(CELLS.length);
    // The options grid must be gone, not merely hidden: two bodies would mean
    // two elements answering to the same option id, and the keyboard
    // controller commits by clicking `#dd-option-${i}`.
    expect(container.querySelector("[data-aia-grid]")).toBeNull();
  });

  it("keeps the option id scheme the shared keyboard controller commits through", () => {
    const { container } = renderDatepicker();
    const cells = [...container.querySelectorAll("[data-aia-date-cell]")];

    expect(cells[0].id).toBe("dd-option-0");
    expect(cells.at(-1)?.id).toBe(`dd-option-${CELLS.length - 1}`);
    // 7 columns on the cell container itself — getEffectiveColumns measures
    // option-0's parent, and that count is what makes ArrowDown mean +1 week.
    expect(cells[0].parentElement?.getAttribute("data-aia-date-grid")).toBe("");
  });

  it("paints the day number but commits the full date", () => {
    const onSelect = vi.fn();
    const { container } = renderDatepicker({ onSelect });
    const twentyThird = CELLS.findIndex((c) => cellDay(c) === 23);

    const cell = container.querySelector(`#dd-option-${twentyThird}`) as HTMLElement;
    expect(cell.textContent).toBe("23");
    expect(cell).toHaveAttribute("aria-label", COMMITTED);

    fireEvent.click(cell);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ text: COMMITTED }));
  });

  it("leaves padding cells inert so arrow navigation skips them", () => {
    const onSelect = vi.fn();
    const { container } = renderDatepicker({ onSelect });
    const padIndex = CELLS.findIndex((c, i) => i > 0 && cellDay(c) === null);

    const pad = container.querySelector(`#dd-option-${padIndex}`) as HTMLElement;
    expect(pad).toHaveAttribute("aria-hidden", "true");
    expect(pad.tabIndex).toBe(-1);
    fireEvent.click(pad);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks today and the param's existing answer", () => {
    const iso = cellIso(CELLS.find((c) => cellDay(c) === 10));
    const { container } = renderDatepicker({ selectedDateIso: iso });
    const index = CELLS.findIndex((c) => cellIso(c) === iso);

    const cell = container.querySelector(`#dd-option-${index}`) as HTMLElement;
    // CSS modules hash the local name, so assert the class is applied at all
    // rather than its literal text — the parity test owns the declarations.
    expect(cell.className).toMatch(/selected/);
  });

  it("pages the month through the caller's handlers", () => {
    const onPreviousMonth = vi.fn();
    const onNextMonth = vi.fn();
    renderDatepicker({ onPreviousMonth, onNextMonth });

    fireEvent.click(screen.getByLabelText("Next month"));
    expect(onNextMonth).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("Previous month"));
    expect(onPreviousMonth).toHaveBeenCalledTimes(1);
  });

  it("dims past days but keeps them fully clickable", () => {
    // Last month is wholly past whatever day the suite runs on, so its 15th is
    // always a past day — asserting on the current month would find nothing
    // to check on the 1st.
    const now = new Date();
    const pastView = addMonths({ year: now.getFullYear(), month: now.getMonth() }, -1);
    const cells = buildDateOptions(pastView);
    const pastIndex = cells.findIndex((c) => cellDay(c) === 15);

    const onSelect = vi.fn();
    const onHighlight = vi.fn();
    const { container } = renderDatepicker({
      suggestions: [{ parameter: "end_date", text: "end date", required: true, options: cells }],
      dateView: pastView,
      onSelect,
      onHighlight,
    });

    const cell = container.querySelector(`#dd-option-${pastIndex}`) as HTMLElement;
    // Dimmed so the month visibly starts at today…
    expect(cell.textContent).toBe("15");
    expect(cell.className).toMatch(/past/);
    // …but de-emphasized, not disabled: no aria-disabled, and hover and click
    // behave like any other day.
    expect(cell).not.toHaveAttribute("aria-disabled");
    fireEvent.mouseEnter(cell);
    expect(onHighlight).toHaveBeenCalledWith(pastIndex);
    fireEvent.click(cell);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ text: cells[pastIndex].text }));
  });

  describe("range", () => {
    const isoFor = (day: number) => cellIso(CELLS.find((c) => cellDay(c) === day)) as string;
    const indexOf = (day: number) => CELLS.findIndex((c) => cellDay(c) === day);

    it("bands the days between a pending start and the highlighted cell", () => {
      // The preview that tells the user their first tap registered: both ends
      // filled, everything in between banded, and nothing outside marked.
      const { container } = renderDatepicker({
        formatType: "date-range",
        dateRangeStart: isoFor(10),
        activeIndex: indexOf(14),
      });
      const classOf = (day: number) =>
        (container.querySelector(`#dd-option-${indexOf(day)}`) as HTMLElement).className;

      // CSS modules hash the local names, so assert the classes are applied at
      // all rather than their literal text — the parity test owns the rules.
      expect(classOf(10)).toMatch(/selected/);
      expect(classOf(14)).toMatch(/selected/);
      expect(classOf(12)).toMatch(/inRange/);
      expect(classOf(12)).not.toMatch(/selected/);
      expect(classOf(9)).not.toMatch(/inRange|selected/);
      expect(classOf(15)).not.toMatch(/inRange|selected/);
    });

    it("marks the known start of a range whose end is asked and dims the days before it", () => {
      // A single-date question that continues a started range: the core hands
      // the start over as `dateRangeStart` and refuses a pick before it.
      const { container } = renderDatepicker({ formatType: "date", dateRangeStart: isoFor(10) });
      const classOf = (day: number) =>
        (container.querySelector(`#dd-option-${indexOf(day)}`) as HTMLElement).className;

      expect(classOf(10)).toMatch(/selected/);
      expect(classOf(10)).not.toMatch(/past/);
      // The fixture month holds no day gone by, so only the start dims these.
      expect(classOf(9)).toMatch(/past/);
      expect(classOf(1)).toMatch(/past/);
      expect(classOf(11)).not.toMatch(/past/);
    });

    it("previews no span to a highlighted day before the start, and the span to one after it", () => {
      const classesWith = (highlighted: number) => {
        const { container, unmount } = renderDatepicker({
          formatType: "date",
          dateRangeStart: isoFor(10),
          activeIndex: indexOf(highlighted),
        });
        const classOf = (day: number) =>
          (container.querySelector(`#dd-option-${indexOf(day)}`) as HTMLElement).className;
        const classes = {
          7: classOf(7),
          8: classOf(8),
          10: classOf(10),
          12: classOf(12),
          14: classOf(14),
        };
        unmount();
        return classes;
      };

      const before = classesWith(7);
      expect(before[7]).not.toMatch(/selected/);
      expect(before[8]).not.toMatch(/inRange/);
      expect(before[10]).toMatch(/selected/);

      const after = classesWith(14);
      expect(after[14]).toMatch(/selected/);
      expect(after[12]).toMatch(/inRange/);
    });

    it("dims no day before a range picker's own first tap", () => {
      const { container } = renderDatepicker({
        formatType: "date-range",
        dateRangeStart: isoFor(10),
      });
      const classOf = (day: number) =>
        (container.querySelector(`#dd-option-${indexOf(day)}`) as HTMLElement).className;

      expect(classOf(9)).not.toMatch(/past/);
    });

    it("marks both ends of a span already answered", () => {
      const { container } = renderDatepicker({
        formatType: "date-range",
        selectedDateRange: { start: isoFor(10), end: isoFor(14) },
      });
      const classOf = (day: number) =>
        (container.querySelector(`#dd-option-${indexOf(day)}`) as HTMLElement).className;

      expect(classOf(10)).toMatch(/selected/);
      expect(classOf(14)).toMatch(/selected/);
      expect(classOf(11)).toMatch(/inRange/);
    });

    it("still renders the calendar body rather than the options grid", () => {
      const { container } = renderDatepicker({ formatType: "date-range" });
      expect(container.querySelector("[data-aia-datepicker]")).not.toBeNull();
      expect(container.querySelector("[data-aia-grid]")).toBeNull();
    });
  });

  // Regression: answering the pill before a date pill fires a request, and
  // the date pill becomes active while it is in flight. The pill bar showed
  // skeletons for that window but the body drew a live calendar — the
  // month's cells count as options, so the fallback skeleton never applied.
  it("holds the calendar back while loading and shows the fallback skeleton instead", () => {
    const { container } = renderDatepicker({ isLoading: true });

    expect(container.querySelector("[data-aia-datepicker]")).toBeNull();
    // Nor do the cells fall through to the options grid as skeleton rows.
    expect(container.querySelector("[data-aia-grid]")).toBeNull();
    expect(container.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("does not render a calendar for an ordinary suggestion", () => {
    const { container } = render(
      <AIAutocompleteDropdown
        suggestions={[
          {
            parameter: "task",
            text: "type",
            required: true,
            options: [{ text: "email", is_tappable: true, kind: "email" }],
          },
        ]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dd"
      />,
    );

    expect(container.querySelector("[data-aia-datepicker]")).toBeNull();
    expect(screen.getByText("email")).toBeInTheDocument();
  });
});
