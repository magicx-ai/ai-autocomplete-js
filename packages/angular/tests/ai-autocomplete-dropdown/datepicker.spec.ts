import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
  addMonths,
  buildDateOptions,
  cellDay,
  cellIso,
  monthLabel,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

// March of next year: always in the future whatever day the suite runs on
// (days before today render disabled), and at 31 days it can never fill its
// weeks exactly, so the padding-cell test always has a padding cell to find.
const VIEW = { year: new Date().getFullYear() + 1, month: 2 };
const CELLS = buildDateOptions(VIEW);
const LABEL = monthLabel(VIEW);
const COMMITTED = `March 23 ${VIEW.year}`;

/**
 * The dropdown receives the month's cells as the active suggestion's options —
 * the core swaps them in its derive layer, so by the time they reach Angular
 * the suggestion's own options are already gone. Modelling the fixture any
 * other way would test a shape that never occurs.
 */
function state(overrides: Partial<AIAutocompleteDropdownState> = {}): AIAutocompleteDropdownState {
  return {
    suggestions: [{ parameter: "end_date", text: "end date", required: true, options: CELLS }],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    formatType: "date",
    dateView: VIEW,
    selectedDateIso: null,
    ...overrides,
  };
}

function makeFakeController(initial: AIAutocompleteDropdownState) {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(initial);
  const selectOption = jest.fn();
  const showPreviousMonth = jest.fn();
  const showNextMonth = jest.fn();
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption,
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    showPreviousMonth,
    showNextMonth,
  } as unknown as AIAutocompleteController;
  return { controller, dropdown$, selectOption, showPreviousMonth, showNextMonth };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller"></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
}

describe("AIAutocompleteDropdownComponent — datepicker", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;
  let fake: ReturnType<typeof makeFakeController>;

  function render(initial: AIAutocompleteDropdownState) {
    fake = makeFakeController(initial);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    return fake;
  }

  it("renders a calendar instead of the options grid", () => {
    render(state());

    expect(host.querySelector("[data-aia-datepicker]")).not.toBeNull();
    expect(host.querySelector("[data-aia-date-month]")?.textContent?.trim()).toBe(LABEL);
    expect(host.querySelectorAll("[data-aia-date-cell]").length).toBe(CELLS.length);
    // The options grid must be gone, not merely hidden: two bodies would mean
    // two elements answering to the same option id, and the keyboard
    // controller commits by clicking `#fake-listbox-option-${i}`.
    expect(host.querySelector("aia-suggestion-item")).toBeNull();
  });

  it("keeps the option id scheme the shared keyboard controller commits through", () => {
    render(state());
    const cells = Array.from(host.querySelectorAll("[data-aia-date-cell]"));

    expect(cells[0].id).toBe("fake-listbox-option-0");
    expect(cells[cells.length - 1].id).toBe(`fake-listbox-option-${CELLS.length - 1}`);
    expect(cells[0].parentElement?.getAttribute("data-aia-date-grid")).toBe("");
  });

  it("paints the day number but commits the full date", () => {
    const f = render(state());
    const index = CELLS.findIndex((c) => cellDay(c) === 23);
    const cell = host.querySelector<HTMLElement>(`#fake-listbox-option-${index}`);

    expect(cell?.textContent?.trim()).toBe("23");
    expect(cell?.getAttribute("aria-label")).toBe(COMMITTED);

    cell?.click();
    expect(f.selectOption).toHaveBeenCalledWith(expect.objectContaining({ text: COMMITTED }));
  });

  it("leaves padding cells inert so arrow navigation skips them", () => {
    const f = render(state());
    const padIndex = CELLS.findIndex((c, i) => i > 0 && cellDay(c) === null);
    const pad = host.querySelector<HTMLElement>(`#fake-listbox-option-${padIndex}`);

    expect(pad?.getAttribute("aria-hidden")).toBe("true");
    expect(pad?.getAttribute("tabindex")).toBe("-1");
    pad?.click();
    expect(f.selectOption).not.toHaveBeenCalled();
  });

  it("marks the answer the param being re-edited already holds", () => {
    const iso = cellIso(CELLS.find((c) => cellDay(c) === 10));
    render(state({ selectedDateIso: iso }));
    const index = CELLS.findIndex((c) => cellIso(c) === iso);
    const cell = host.querySelector(`#fake-listbox-option-${index}`);

    expect(cell?.classList.contains("magicx-aia-date-cell--selected")).toBe(true);
  });

  it("pages the month through the controller", () => {
    const f = render(state());

    host.querySelector<HTMLElement>("[data-aia-date-next]")?.click();
    expect(f.showNextMonth).toHaveBeenCalledTimes(1);
    host.querySelector<HTMLElement>("[data-aia-date-prev]")?.click();
    expect(f.showPreviousMonth).toHaveBeenCalledTimes(1);
  });

  it("dims past days but keeps them fully clickable", () => {
    // Last month is wholly past whatever day the suite runs on, so its 15th is
    // always a past day — asserting on the current month would find nothing
    // to check on the 1st.
    const now = new Date();
    const pastView = addMonths({ year: now.getFullYear(), month: now.getMonth() }, -1);
    const cells = buildDateOptions(pastView);
    const pastIndex = cells.findIndex((c) => cellDay(c) === 15);
    const f = render(
      state({
        suggestions: [{ parameter: "end_date", text: "end date", required: true, options: cells }],
        dateView: pastView,
      }),
    );

    const cell = host.querySelector<HTMLElement>(`#fake-listbox-option-${pastIndex}`);
    // Dimmed so the month visibly starts at today…
    expect(cell?.textContent?.trim()).toBe("15");
    expect(cell?.classList.contains("magicx-aia-date-cell--past")).toBe(true);
    // …but de-emphasized, not disabled: no aria-disabled, and click behaves
    // like any other day.
    expect(cell?.getAttribute("aria-disabled")).toBeNull();
    cell?.click();
    expect(f.selectOption).toHaveBeenCalledWith(
      expect.objectContaining({ text: cells[pastIndex].text }),
    );
  });

  describe("range", () => {
    const isoFor = (day: number) => cellIso(CELLS.find((c) => cellDay(c) === day)) as string;
    const indexOf = (day: number) => CELLS.findIndex((c) => cellDay(c) === day);
    const classesOf = (day: number) =>
      host.querySelector(`#fake-listbox-option-${indexOf(day)}`)?.classList;

    it("bands the days between a pending start and the highlighted cell", () => {
      // The preview that tells the user their first tap registered: both ends
      // filled, everything in between banded, and nothing outside marked.
      render(
        state({
          formatType: "date-range",
          dateRangeStart: isoFor(10),
          activeIndex: indexOf(14),
        }),
      );

      expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(12)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
      expect(classesOf(12)?.contains("magicx-aia-date-cell--selected")).toBe(false);
      expect(classesOf(9)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
      expect(classesOf(15)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
    });

    it("marks the known start of a range whose end is asked and dims the days before it", () => {
      // A single-date question that continues a started range: the core hands
      // the start over as `dateRangeStart` and refuses a pick before it.
      render(state({ formatType: "date", dateRangeStart: isoFor(10) }));

      expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(10)?.contains("magicx-aia-date-cell--past")).toBe(false);
      // March of next year holds no day gone by, so only the start dims these.
      expect(classesOf(9)?.contains("magicx-aia-date-cell--past")).toBe(true);
      expect(classesOf(1)?.contains("magicx-aia-date-cell--past")).toBe(true);
      expect(classesOf(11)?.contains("magicx-aia-date-cell--past")).toBe(false);
    });

    it("previews no span to a highlighted day before the start", () => {
      render(state({ formatType: "date", dateRangeStart: isoFor(10), activeIndex: indexOf(7) }));

      expect(classesOf(7)?.contains("magicx-aia-date-cell--selected")).toBe(false);
      expect(classesOf(8)?.contains("magicx-aia-date-cell--in-range")).toBe(false);
      expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
    });

    it("previews the span to a highlighted day after the start", () => {
      render(state({ formatType: "date", dateRangeStart: isoFor(10), activeIndex: indexOf(14) }));

      expect(classesOf(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(12)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
    });

    it("dims no day before a range picker's own first tap", () => {
      render(state({ formatType: "date-range", dateRangeStart: isoFor(10) }));

      expect(classesOf(9)?.contains("magicx-aia-date-cell--past")).toBe(false);
    });

    it("marks both ends of a span already answered", () => {
      render(
        state({
          formatType: "date-range",
          selectedDateRange: { start: isoFor(10), end: isoFor(14) },
        }),
      );

      expect(classesOf(10)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(14)?.contains("magicx-aia-date-cell--selected")).toBe(true);
      expect(classesOf(11)?.contains("magicx-aia-date-cell--in-range")).toBe(true);
    });

    it("still renders the calendar body rather than the options grid", () => {
      render(state({ formatType: "date-range" }));
      expect(host.querySelector("[data-aia-datepicker]")).not.toBeNull();
      expect(host.querySelector("aia-suggestion-item")).toBeNull();
    });
  });

  // Regression: answering the pill before a date pill fires a request, and
  // the date pill becomes active while it is in flight. The pill bar showed
  // skeletons for that window but the body drew a live calendar — the
  // month's cells count as options, so the fallback skeleton never applied.
  it("holds the calendar back while loading and shows the fallback skeleton instead", () => {
    render(state({ isLoading: true }));

    expect(host.querySelector("[data-aia-datepicker]")).toBeNull();
    // Nor do the cells fall through to the options grid as skeleton rows.
    expect(host.querySelector("aia-suggestion-item")).toBeNull();
    expect(host.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("does not render a calendar for an ordinary suggestion", () => {
    render(
      state({
        suggestions: [
          {
            parameter: "task",
            text: "type",
            required: true,
            options: [{ text: "email", is_tappable: true, kind: "email" }],
          },
        ],
        formatType: "options",
        dateView: null,
      }),
    );

    expect(host.querySelector("[data-aia-datepicker]")).toBeNull();
    expect(host.textContent).toContain("email");
  });
});
