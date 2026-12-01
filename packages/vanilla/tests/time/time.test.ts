import { describe, expect, it } from "vitest";
import { resolveFormatType } from "../../src/date/formatType";
import {
  addMinutes,
  buildTimeOption,
  formatTime,
  fromTimeParts,
  initialTime,
  isoTime,
  parseTime,
  snapTime,
  TIME_META_KEY,
  TIME_WHEEL_ROW_HEIGHT,
  timeParts,
  timeWheelIndex,
  timeWheelIndexFromScroll,
  timeWheelRows,
  withTimeWheelIndex,
} from "../../src/time/time";

const at = (h: number, m = 0) => h * 60 + m;
const opt = (text: string, is_tappable = true) => ({ text, is_tappable, kind: null });

describe("resolveFormatType for times", () => {
  it("answers the time wheel only for a time the server names", () => {
    expect(resolveFormatType({ type: { kind: "time" } })).toBe("time");
    // Time-looking options are not a time type — the SDK never guesses (the
    // "Ring size" regression in datepicker.test.ts).
    expect(resolveFormatType({ options: [opt("6 PM"), opt("7 PM"), opt("8 PM")] } as never)).toBe(
      "options",
    );
  });
});

describe("formatting and parsing", () => {
  it("writes a time the way a person would, in English", () => {
    expect(formatTime(at(19, 30))).toBe("7:30 PM");
    expect(formatTime(at(0, 5))).toBe("12:05 AM");
    expect(formatTime(at(12))).toBe("12:00 PM");
    expect(formatTime(at(9))).toBe("9:00 AM");
  });

  it("stores the exact value as 24-hour HH:MM", () => {
    expect(isoTime(at(19, 30))).toBe("19:30");
    expect(isoTime(at(0, 5))).toBe("00:05");
  });

  it("reads the shapes people and servers write", () => {
    expect(parseTime("7 PM")).toBe(at(19));
    expect(parseTime("7pm")).toBe(at(19));
    expect(parseTime("7:30 p.m.")).toBe(at(19, 30));
    expect(parseTime("12 AM")).toBe(at(0));
    expect(parseTime("12:15 pm")).toBe(at(12, 15));
    expect(parseTime("19:30")).toBe(at(19, 30));
    expect(parseTime("noon")).toBe(at(12));
    expect(parseTime("midnight")).toBe(0);
  });

  it("round-trips every committed shape", () => {
    for (let m = 0; m < 24 * 60; m += 5) expect(parseTime(formatTime(m))).toBe(m);
  });

  it("never guesses", () => {
    expect(parseTime("7")).toBeNull();
    expect(parseTime("13 PM")).toBeNull();
    expect(parseTime("7:75 PM")).toBeNull();
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("evening")).toBeNull();
    expect(parseTime("")).toBeNull();
    expect(parseTime(null)).toBeNull();
  });

  it("splits and rebuilds the wheels' parts", () => {
    expect(timeParts(at(0))).toEqual({ hour: 12, minute: 0, period: "AM" });
    expect(timeParts(at(13, 45))).toEqual({ hour: 1, minute: 45, period: "PM" });
    expect(fromTimeParts({ hour: 12, minute: 0, period: "PM" })).toBe(at(12));
    expect(fromTimeParts({ hour: 12, minute: 0, period: "AM" })).toBe(0);
  });

  it("snaps to the 5-minute step and wraps around the clock", () => {
    expect(snapTime(at(7, 32))).toBe(at(7, 30));
    expect(snapTime(at(7, 33))).toBe(at(7, 35));
    expect(snapTime(at(23, 58))).toBe(0);
    expect(addMinutes(at(23, 55), 5)).toBe(0);
    expect(addMinutes(0, -5)).toBe(at(23, 55));
  });
});

describe("initialTime", () => {
  it("opens on the answer being re-edited first", () => {
    expect(initialTime({ editingText: "8:15 PM", options: [opt("6 PM")] })).toBe(at(20, 15));
  });

  it("opens on the middle of the times the server suggested", () => {
    expect(initialTime({ options: [opt("6 PM"), opt("7 PM"), opt("8 PM")] })).toBe(at(19));
    // Even count: the earlier of the two middles.
    expect(initialTime({ options: [opt("6 PM"), opt("7 PM"), opt("8 PM"), opt("9 PM")] })).toBe(
      at(19),
    );
    // Options that aren't times, or can't be picked, say nothing.
    expect(initialTime({ options: [opt("dinner"), opt("9 AM", false), opt("noon")] })).toBe(at(12));
  });

  it("falls back to the next whole hour", () => {
    expect(initialTime({ now: new Date(2026, 10, 9, 14, 20) })).toBe(at(15));
    expect(initialTime({ now: new Date(2026, 10, 9, 23, 40) })).toBe(0);
  });
});

describe("buildTimeOption", () => {
  it("answers with the written time and carries the exact one", () => {
    expect(buildTimeOption(at(19, 30))).toEqual({
      text: "7:30 PM",
      is_tappable: true,
      kind: null,
      metadata: { [TIME_META_KEY]: "19:30" },
    });
  });
});

describe("wheel rows", () => {
  it("lists the hours from 12, the minutes in fives, and the two halves", () => {
    expect(timeWheelRows("hour").map((r) => r.label)).toEqual([
      "12",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
    ]);
    expect(timeWheelRows("minute")).toHaveLength(12);
    expect(timeWheelRows("minute")[1].label).toBe("05");
    expect(timeWheelRows("period").map((r) => r.label)).toEqual(["AM", "PM"]);
  });

  it("puts each part of the time on its wheel's top row", () => {
    const t = at(19, 35);
    expect(timeWheelRows("hour")[timeWheelIndex("hour", t)].label).toBe("7");
    expect(timeWheelRows("minute")[timeWheelIndex("minute", t)].label).toBe("35");
    expect(timeWheelRows("period")[timeWheelIndex("period", t)].label).toBe("PM");
  });

  it("turns one wheel and leaves the other two", () => {
    const t = at(19, 35);
    expect(withTimeWheelIndex("hour", t, 0)).toBe(at(12, 35)); // 12 PM
    expect(withTimeWheelIndex("minute", t, 0)).toBe(at(19));
    expect(withTimeWheelIndex("period", t, 0)).toBe(at(7, 35));
    // Clamped to the wheel.
    expect(withTimeWheelIndex("period", t, 9)).toBe(t);
  });

  it("reads the row a scrolled wheel rests on", () => {
    expect(timeWheelIndexFromScroll("hour", 0)).toBe(0);
    expect(timeWheelIndexFromScroll("hour", TIME_WHEEL_ROW_HEIGHT * 7 + 10)).toBe(7);
    expect(timeWheelIndexFromScroll("hour", TIME_WHEEL_ROW_HEIGHT * 7 + 20)).toBe(8);
    expect(timeWheelIndexFromScroll("period", 9999)).toBe(1);
    expect(timeWheelIndexFromScroll("minute", -40)).toBe(0);
  });
});
