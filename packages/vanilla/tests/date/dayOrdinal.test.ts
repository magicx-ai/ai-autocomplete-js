import { describe, expect, it } from "vitest";
import { parseLooseDateRange } from "../../src/date/dateRange";
import { parseLooseDate } from "../../src/date/looseDate";

/** November 19, 2026: past the 1st, before the 23rd, in a 30-day month. */
const opts = { today: new Date(2026, 10, 19) };

describe("a day of the month said alone", () => {
  it("reads as the next date that falls on that day", () => {
    const cases: Array<[string, string]> = [
      ["the 1st", "2026-12-01"],
      ["on the 1st", "2026-12-01"],
      ["1st", "2026-12-01"],
      ["the 23rd", "2026-11-23"],
      ["On The 2nd", "2026-12-02"],
      // Today itself is still "the 19th".
      ["the 19th", "2026-11-19"],
      // November has no 31st, so the next one is in December.
      ["the 31st", "2026-12-31"],
      // Any suffix goes with any number, a typing or dictation slip.
      ["the 2st", "2026-12-02"],
      ["the 11st", "2026-12-11"],
    ];
    for (const [text, iso] of cases) expect(parseLooseDate(text, opts), text).toBe(iso);
  });

  it("skips months without the day, across the year end", () => {
    expect(parseLooseDate("the 30th", { today: new Date(2027, 0, 31) })).toBe("2027-03-30");
    expect(parseLooseDate("the 5th", { today: new Date(2026, 11, 20) })).toBe("2027-01-05");
  });

  it("refuses a day no month has, or a number without its suffix", () => {
    for (const text of ["the 233rd", "the 32nd", "the 0th", "the 1", "1"]) {
      expect(parseLooseDate(text, opts), text).toBeNull();
    }
  });

  it("refuses rather than hangs on an invalid today", () => {
    expect(parseLooseDate("the 1st", { today: new Date("nonsense") })).toBeNull();
  });

  it("ends a span on the first such day on or after its start", () => {
    expect(parseLooseDateRange("the 1st to the 23rd", opts)).toEqual({
      start: "2026-12-01",
      end: "2026-12-23",
    });
    expect(parseLooseDateRange("the 23rd to the 2nd", opts)).toEqual({
      start: "2026-11-23",
      end: "2026-12-02",
    });
    expect(parseLooseDateRange("December 20 to the 3rd", opts)).toEqual({
      start: "2026-12-20",
      end: "2027-01-03",
    });
    // A suffixed day after a month shares the start's month; a bare number does not.
    expect(parseLooseDateRange("September 11 - 13th", opts)).toEqual({
      start: "2027-09-11",
      end: "2027-09-13",
    });
    expect(parseLooseDateRange("September 11 - 13", opts)).toBeNull();
  });
});
