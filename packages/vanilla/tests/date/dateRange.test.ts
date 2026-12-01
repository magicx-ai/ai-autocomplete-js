import { describe, expect, it } from "vitest";
import { formatAbsoluteDate, formatDate, isoDate } from "../../src/date/dateGrid";
import {
  buildRangeOption,
  DATE_RANGE_META_END,
  DATE_RANGE_META_START,
  formatDateRange,
  orderedRange,
  parseLooseDateRange,
  selectedRangeFor,
} from "../../src/date/dateRange";
import { dateCellMarks, dateSelectionFor, visibleDateRange } from "../../src/date/dateSelection";

/** A fixed "now", so a yearless date resolves to a known year in every case. */
const TODAY = new Date(2026, 8, 4); // 2026-09-04
const opts = { today: TODAY };

describe("parseLooseDateRange", () => {
  it("reads a span written with either separator, in any date format", () => {
    const cases: Array<[string, string, string]> = [
      ["September 11 - October 13", "2026-09-11", "2026-10-13"],
      ["September 11 to November 16", "2026-09-11", "2026-11-16"],
      ["Sep 11 - Oct 13", "2026-09-11", "2026-10-13"],
      // No spaces around the dash — a real way for a server to write one.
      ["Sep 11-Oct 13", "2026-09-11", "2026-10-13"],
      ["11 September - 13 October", "2026-09-11", "2026-10-13"],
      ["September 11, 2026 - October 13, 2026", "2026-09-11", "2026-10-13"],
      ["2026-09-11 to 2026-10-13", "2026-09-11", "2026-10-13"],
      // Every dash is tried as the separator, and exactly one split reads.
      ["2026-09-11 - 2026-10-13", "2026-09-11", "2026-10-13"],
      // Only one reading is possible for each half (13 and 20 are not months).
      ["13/05/2027 - 20/05/2027", "2027-05-13", "2027-05-20"],
      ["September 11 through October 13", "2026-09-11", "2026-10-13"],
      ["September 11 until October 13", "2026-09-11", "2026-10-13"],
      // En and em dashes, which is how a server that formats its own text writes it.
      ["September 11 – October 13", "2026-09-11", "2026-10-13"],
      ["September 11 — October 13", "2026-09-11", "2026-10-13"],
      // One day, written as a span of itself.
      ["September 11 - September 11", "2026-09-11", "2026-09-11"],
    ];
    for (const [text, start, end] of cases) {
      expect(parseLooseDateRange(text, opts), text).toEqual({ start, end });
    }
  });

  it("resolves a yearless span across the turn of the year", () => {
    // Each half resolves to its own next occurrence, which is what stops
    // "December 30 - January 5" reading as eleven months backwards.
    expect(parseLooseDateRange("December 30 - January 5", opts)).toEqual({
      start: "2026-12-30",
      end: "2027-01-05",
    });
  });

  it("refuses what it cannot read with confidence", () => {
    for (const text of [
      // Backwards: a typo and an implicit year boundary look identical here.
      "October 13 - September 11",
      // The right half is not a date on its own, and inferring the month from
      // the left half is exactly the guess this parser doesn't make.
      "September 11 - 13",
      // A single date, however it is written — a dash inside it is not a separator.
      "September 11",
      "2026-09-11",
      "13-05-2026",
      // Both halves ambiguous about which number is the month.
      "09/05 - 10/06",
      // Relative phrases, which parseLooseDate refuses on either side.
      "today - tomorrow",
      "next week to next month",
      "",
    ]) {
      expect(parseLooseDateRange(text, opts), text).toBeNull();
    }
  });
});

describe("formatDateRange", () => {
  it("writes each end absolutely, never as a weekday", () => {
    // Tomorrow, which formatDate alone writes as its weekday name — a name
    // that means a different day every week the sentence is read.
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const text = formatDateRange({
      start: isoDate(tomorrow),
      end: `${now.getFullYear() + 1}-10-13`,
    });
    expect(text.split(" - ")[0]).toBe(formatAbsoluteDate(tomorrow));
    expect(text.split(" - ")[0]).not.toBe(formatDate(tomorrow));
  });

  it("carries the year only on the end that needs it", () => {
    const year = new Date().getFullYear();
    expect(formatDateRange({ start: `${year}-12-30`, end: `${year + 1}-01-05` })).toBe(
      `December 30 - January 5 ${year + 1}`,
    );
  });

  it("writes a one-day span as that day alone", () => {
    const year = new Date().getFullYear();
    expect(formatDateRange({ start: `${year}-10-13`, end: `${year}-10-13` })).toBe("October 13");
  });
});

describe("buildRangeOption", () => {
  it("orders the two ends and records both as metadata", () => {
    // Picked end-first, which the calendar allows.
    const year = new Date().getFullYear();
    const opt = buildRangeOption(`${year}-10-13`, `${year}-09-11`);
    expect(opt.text).toBe("September 11 - October 13");
    expect(opt.metadata?.[DATE_RANGE_META_START]).toBe(`${year}-09-11`);
    expect(opt.metadata?.[DATE_RANGE_META_END]).toBe(`${year}-10-13`);
    expect(opt.is_tappable).toBe(true);
  });

  it("carries no cell metadata, so committing it is never read as another tap", () => {
    expect(buildRangeOption("2026-09-11", "2026-10-13").metadata?.aiaDate).toBeUndefined();
  });
});

describe("selectedRangeFor", () => {
  it("prefers the exact span the SDK itself recorded", () => {
    expect(
      selectedRangeFor({
        // Text and metadata deliberately disagree: metadata wins, because it
        // is what was picked rather than a re-reading of prose.
        text: "September 11 - October 13",
        metadata: { [DATE_RANGE_META_START]: "2027-01-01", [DATE_RANGE_META_END]: "2027-01-31" },
      }),
    ).toEqual({ start: "2027-01-01", end: "2027-01-31" });
  });

  it("falls back to reading the text, for a span that arrived any other way", () => {
    expect(selectedRangeFor({ text: "September 11 to November 16" }, opts)).toEqual({
      start: "2026-09-11",
      end: "2026-11-16",
    });
    expect(selectedRangeFor({ text: "email" }, opts)).toBeNull();
    expect(selectedRangeFor(null)).toBeNull();
  });
});

describe("what the calendar paints", () => {
  it("previews the span between a pending start and the highlighted cell", () => {
    expect(
      visibleDateRange({
        pendingStart: "2026-09-11",
        highlightedIso: "2026-09-20",
        selected: null,
      }),
    ).toEqual({ start: "2026-09-11", end: "2026-09-20" });
    // Pointing before the start still previews a forwards span.
    expect(
      visibleDateRange({
        pendingStart: "2026-09-11",
        highlightedIso: "2026-09-02",
        selected: null,
      }),
    ).toEqual({ start: "2026-09-02", end: "2026-09-11" });
    // Nothing highlighted: the start marks itself, so the first tap is visible.
    expect(
      visibleDateRange({ pendingStart: "2026-09-11", highlightedIso: null, selected: null }),
    ).toEqual({ start: "2026-09-11", end: "2026-09-11" });
  });

  it("falls back to the committed span once nothing is pending", () => {
    const selected = { start: "2026-09-11", end: "2026-10-13" };
    expect(
      visibleDateRange({ pendingStart: null, highlightedIso: "2026-09-20", selected }),
    ).toEqual(selected);
    expect(
      visibleDateRange({ pendingStart: null, highlightedIso: null, selected: null }),
    ).toBeNull();
  });

  it("fills both ends of a span and bands the days between", () => {
    const range = { start: "2026-09-11", end: "2026-09-14" };
    const marksFor = (iso: string) => dateCellMarks(iso, { selectedIso: null, range });
    expect(marksFor("2026-09-11")).toEqual({ selected: true, inRange: false, reference: false });
    expect(marksFor("2026-09-14")).toEqual({ selected: true, inRange: false, reference: false });
    expect(marksFor("2026-09-12")).toEqual({ selected: false, inRange: true, reference: false });
    expect(marksFor("2026-09-10")).toEqual({ selected: false, inRange: false, reference: false });
    expect(marksFor("2026-09-15")).toEqual({ selected: false, inRange: false, reference: false });
    // Padding cells have no date and are never marked.
    expect(dateCellMarks(null, { selectedIso: "2026-09-11", range })).toEqual({
      selected: false,
      inRange: false,
      reference: false,
    });
  });
});

describe("dateCellMarks references", () => {
  it("boxes a reference day only when it is neither picked nor in the span", () => {
    const range = { start: "2026-09-11", end: "2026-09-14" };
    const references = ["2026-09-08", "2026-09-12", "2026-09-14"];
    const marksFor = (iso: string) => dateCellMarks(iso, { selectedIso: null, range, references });
    expect(marksFor("2026-09-08")).toEqual({ selected: false, inRange: false, reference: true });
    expect(marksFor("2026-09-12").reference).toBe(false);
    expect(marksFor("2026-09-14").reference).toBe(false);
    expect(marksFor("2026-09-09").reference).toBe(false);
    expect(dateCellMarks(null, { selectedIso: null, range: null, references }).reference).toBe(
      false,
    );
  });
});

describe("dateSelectionFor", () => {
  const base = {
    activeFormatType: "date-range" as const,
    editingIdentified: null,
    editingParam: null,
    dateRangeStart: null,
  };

  it("reports nothing for a pill answered from a list", () => {
    expect(
      dateSelectionFor({
        ...base,
        activeFormatType: "options",
        // Would read as a span, and must not: the calendar isn't on screen.
        editingParam: { text: "September 11 - October 13" },
        dateRangeStart: "2026-09-11",
      }),
    ).toEqual({ selectedIso: null, selectedRange: null, rangeStart: null });
  });

  it("marks both ends of a re-edited span, and never its start alone", () => {
    const selection = dateSelectionFor({
      ...base,
      editingParam: {
        text: "September 11 - October 13",
        metadata: { [DATE_RANGE_META_START]: "2026-09-11", [DATE_RANGE_META_END]: "2026-10-13" },
      },
    });
    expect(selection.selectedRange).toEqual({ start: "2026-09-11", end: "2026-10-13" });
    expect(selection.selectedIso).toBeNull();
  });

  it("marks a re-edited single date the way it always did", () => {
    const selection = dateSelectionFor({
      ...base,
      activeFormatType: "date",
      editingParam: { text: "October 13" },
    });
    expect(selection.selectedIso).toBe(`${new Date().getFullYear()}-10-13`);
    expect(selection.selectedRange).toBeNull();
  });

  it("carries a half-finished pick through", () => {
    expect(dateSelectionFor({ ...base, dateRangeStart: "2026-09-11" }).rangeStart).toBe(
      "2026-09-11",
    );
  });

  it("reads both ends off an identified span the user wrote themselves", () => {
    const selection = dateSelectionFor({
      ...base,
      editingIdentified: { iso: "2026-09-11", isoEnd: "2026-11-16" },
    });
    expect(selection.selectedRange).toEqual({ start: "2026-09-11", end: "2026-11-16" });
    expect(selection.selectedIso).toBeNull();
  });
});

describe("orderedRange", () => {
  it("puts the earlier date first however it is handed over", () => {
    expect(orderedRange("2026-10-13", "2026-09-11")).toEqual({
      start: "2026-09-11",
      end: "2026-10-13",
    });
    expect(orderedRange("2026-09-11", "2026-09-11")).toEqual({
      start: "2026-09-11",
      end: "2026-09-11",
    });
  });
});
