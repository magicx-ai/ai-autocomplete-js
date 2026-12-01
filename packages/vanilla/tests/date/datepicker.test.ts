import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import {
  addMonths,
  buildDateOptions,
  cellDay,
  cellIso,
  formatDate,
  isoDate,
  parseDate,
  WEEKDAY_NAMES,
} from "../../src/date/dateGrid";
import { resolveFormatType } from "../../src/date/formatType";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * A date suggestion that ALSO carries options. Every gate has to ignore these;
 * a test whose date suggestion had no options would pass without proving that.
 */
const DATE_SUGGESTION: Suggestion = {
  parameter: "end_date",
  text: "end date",
  required: true,
  type: { kind: "date", date_format: "YYYY-MM-DD" },
  options: [
    { text: "today", is_tappable: true, kind: null },
    { text: "tomorrow", is_tappable: true, kind: null },
  ],
};

function responseWith(suggestions: Suggestion[], id = "date-1"): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: id, request_at: "2026-03-03T12:00:00Z" },
  };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("resolveFormatType", () => {
  it("follows the value type the server names, whatever the name and options say", () => {
    expect(resolveFormatType({ type: { kind: "date", date_format: "DD/MM/YYYY" } })).toBe("date");
    expect(resolveFormatType({ type: { kind: "date_range", separator: " to " } })).toBe(
      "date-range",
    );
    expect(resolveFormatType({ type: { kind: "string" } })).toBe("options");
    expect(resolveFormatType({ type: { kind: "numeric", unit: "mm" } })).toBe("options");
  });

  it("answers options for a suggestion with no type, however date-like it looks", () => {
    // The regression this exists for: a "Ring size" whose options include
    // "4.75", "7.25" and "8.5" read as three dates under the old option
    // heuristic, and the user got a calendar instead of their sizes.
    const ringSizes = ["2", "3", "4.75", "6", "7.25", "8.5", "10", "11.25", "12.75", "15.5"].map(
      (text) => ({ text, is_tappable: true, kind: null, parameter: "Ring size" }),
    );
    expect(resolveFormatType({ parameter: "Ring size", options: ringSizes } as never)).toBe(
      "options",
    );
    // Neither a date-shaped name nor date-shaped options make it a date.
    const dated = ["March 23 2026", "April 1 2026", "May 12 2026"].map((text) => ({
      text,
      is_tappable: true,
      kind: null,
    }));
    expect(resolveFormatType({ parameter: "end_date", options: dated } as never)).toBe("options");
  });

  it("answers options for no suggestion at all", () => {
    expect(resolveFormatType(undefined)).toBe("options");
    expect(resolveFormatType(null)).toBe("options");
  });
});

describe("date grid math", () => {
  it("lays a month out in whole 7-cell weeks with padding at both ends", () => {
    // March 2026 starts on a Sunday and has 31 days → no leading padding,
    // 5 trailing cells to finish week five.
    const cells = buildDateOptions({ year: 2026, month: 2 });
    expect(cells).toHaveLength(35);
    expect(cellDay(cells[0])).toBe(1);
    expect(cellDay(cells[30])).toBe(31);
    expect(cells.slice(31).every((c) => !c.is_tappable)).toBe(true);
  });

  it("pads the days before the 1st and leaves them non-tappable", () => {
    // February 2026 starts on a Sunday; April 2026 starts on a Wednesday.
    const april = buildDateOptions({ year: 2026, month: 3 });
    expect(april.slice(0, 3).every((c) => !c.is_tappable && cellDay(c) === null)).toBe(true);
    expect(cellDay(april[3])).toBe(1);
    expect(april.length % 7).toBe(0);
  });

  it("keeps every real day pickable, past days included", () => {
    // Past days are DIMMED by the renderers, never disabled — the regression
    // this pins is a well-meaning tidy-up flipping them back to
    // `is_tappable: false`, which would silently kill clicks, hover, and
    // keyboard commits on them. Derived from `new Date()` on both sides, so
    // the test can't flake with the calendar (see lessons.md).
    const now = new Date();
    const view = { year: now.getFullYear(), month: now.getMonth() };
    const allDaysTappable = (cells: ReturnType<typeof buildDateOptions>) =>
      cells.filter((c) => cellDay(c) != null).every((c) => c.is_tappable);
    expect(allDaysTappable(buildDateOptions(view))).toBe(true);
    expect(allDaysTappable(buildDateOptions(addMonths(view, -1)))).toBe(true);
    expect(allDaysTappable(buildDateOptions(addMonths(view, 1)))).toBe(true);
  });

  it("carries the committed value as text and the label as metadata", () => {
    // March of next year: a different year always keeps the year in the text,
    // whatever day the suite runs on.
    const year = new Date().getFullYear() + 1;
    const cells = buildDateOptions({ year, month: 2 });
    const twentyThird = cells.find((c) => cellDay(c) === 23);
    // `computeSelectionPatch` commits `option.text` verbatim, so the full date
    // has to live there — the "23" the cell paints is metadata.
    expect(twentyThird?.text).toBe(`March 23 ${year}`);
    expect(cellIso(twentyThird)).toBe(`${year}-03-23`);
  });

  it("handles a leap February", () => {
    // Counted by day cells, not tappability, so the count keeps meaning "days
    // in the month" whatever the tappability rules become.
    const feb2028 = buildDateOptions({ year: 2028, month: 1 });
    expect(feb2028.filter((c) => cellDay(c) != null)).toHaveLength(29);
  });

  it("derives the ISO date from local components, not UTC", () => {
    // toISOString() would roll this back a day for any user behind UTC.
    const lateNight = new Date(2026, 2, 23, 23, 30);
    expect(isoDate(lateNight)).toBe("2026-03-23");
  });

  it("writes each date the way a person would", () => {
    const now = new Date();
    const at = (delta: number) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
    // Today through six days out is a bare weekday name — one that still
    // names exactly one date when read back.
    expect(formatDate(at(0))).toBe(WEEKDAY_NAMES[at(0).getDay()]);
    expect(formatDate(at(6))).toBe(WEEKDAY_NAMES[at(6).getDay()]);
    // From a week out the month and day are written; the year only when it
    // isn't the current one.
    expect(formatDate(at(7))).toMatch(
      at(7).getFullYear() === now.getFullYear()
        ? /^[A-Z][a-z]+ \d{1,2}$/
        : /^[A-Z][a-z]+ \d{1,2} \d{4}$/,
    );
    const nextYear = new Date(now.getFullYear() + 1, 2, 23);
    expect(formatDate(nextYear)).toBe(`March 23 ${now.getFullYear() + 1}`);
  });

  it("round-trips every committed shape through parseDate", () => {
    const now = new Date();
    // Weekday names, yearless month-day, and month-day-year all come back as
    // the same calendar day they were written from.
    for (const delta of [0, 3, 6, 7, 20, 400]) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
      const back = parseDate(formatDate(d));
      expect(back && isoDate(back), formatDate(d)).toBe(isoDate(d));
    }
  });

  it("re-reads a weekday name relatively once the clock has moved on", () => {
    // A committed weekday name is RELATIVE, like the sentence it sits in:
    // "Schedule a campaign Tuesday" means the next Tuesday to everyone who
    // reads it — the user re-reading their sentence, parseDate, and the
    // server parsing the submitted query alike. So after the picked Tuesday
    // goes by, re-editing marks the date the sentence now names (a week on),
    // not the stale pick — anchoring to the pick would make the calendar
    // disagree with the sentence above it. This pins that deliberately: the
    // text is the source of truth, and its meaning moves with the clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 7, 24)); // Monday 24 August 2026
      const committed = formatDate(new Date(2026, 7, 25)); // tomorrow
      expect(committed).toBe("Tuesday");

      vi.setSystemTime(new Date(2026, 7, 26)); // Wednesday — Tuesday has passed
      const reRead = parseDate(committed);
      expect(reRead && isoDate(reRead)).toBe("2026-09-01"); // the NEXT Tuesday
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an impossible or unknown date", () => {
    // `new Date(2026, 1, 31)` silently rolls into March rather than failing.
    expect(parseDate("February 31 2026")).toBeNull();
    expect(parseDate("February 31")).toBeNull();
    expect(parseDate("not a date")).toBeNull();
    expect(parseDate("Someday")).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });
});

describe("datepicker in the core", () => {
  it("replaces a date suggestion's options with the month's cells", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DATE_SUGGESTION])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      const state = instance.getState();
      expect(state.activeFormatType).toBe("date");
      expect(state.dateView).not.toBeNull();
      // The server's own options are nowhere in what the dropdown renders.
      expect(state.filteredOptions.some((o) => o.text === "today")).toBe(false);
      expect(state.filteredOptions.length % 7).toBe(0);
    });

    instance.destroy();
  });

  it("leaves a non-date suggestion's options exactly as they were", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(
          responseWith([
            {
              parameter: "task",
              text: "type",
              required: true,
              options: [{ text: "email", is_tappable: true, kind: "email" }],
            },
          ]),
        ),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      const state = instance.getState();
      expect(state.activeFormatType).toBe("options");
      expect(state.dateView).toBeNull();
      expect(state.filteredOptions.map((o) => o.text)).toEqual(["email"]);
    });

    instance.destroy();
  });

  it("keeps the calendar's padding cells when showNonTappableOptions is false", async () => {
    // Padding cells are non-tappable but structural — they are what puts the
    // 1st under the right weekday. The option is about hiding options the user
    // can't pick, and padding is not an option, so the grid must keep its full
    // week rows. Guards the derive-order comment against a future tidy-up.
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DATE_SUGGESTION])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      showNonTappableOptions: false,
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    const cells = instance.getState().filteredOptions;
    expect(cells.length % 7).toBe(0);
    expect(cells.some((c) => !c.is_tappable)).toBe(true);

    instance.destroy();
  });

  it("commits a picked date in its written form", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DATE_SUGGESTION])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    // Next month's 23rd: always more than a week out, so the committed text
    // is month-day — never a weekday name, and with the year only when the
    // page-turn crossed into January.
    instance.showNextMonth();
    const cell = instance.getState().filteredOptions.find((o) => cellDay(o) === 23);
    if (!cell) throw new Error("no 23rd in the month");
    instance.selectOption(cell);

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0].text).toBe(cell.text);
    expect(state.completedParams[0].parameter).toBe("end_date");
    expect(/^[A-Z][a-z]+ 23( \d{4})?$/.test(state.completedParams[0].text)).toBe(true);
    // The commit goes through the ordinary selection path, so the date lands in
    // the input text like any other answered option.
    expect(state.text).toContain(cell.text);

    instance.destroy();
  });

  it("types the date picker's lead-in before the date and sends the date alone", async () => {
    const bodies: Array<{
      data: { raw_query: string; completed_params?: Array<{ text?: string }> };
    }> = [];
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json(responseWith([{ ...DATE_SUGGESTION, lead_in: "until" }]));
      }),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    instance.showNextMonth();
    const cell = instance.getState().filteredOptions.find((o) => cellDay(o) === 23);
    if (!cell) throw new Error("no 23rd in the month");
    instance.selectOption(cell);

    const state = instance.getState();
    expect(state.text).toBe(`Until ${cell.text} `);
    expect(state.completedParams[0].text).toBe(cell.text);
    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(1));
    const sent = bodies[bodies.length - 1].data;
    expect(sent.raw_query).toMatch(/^Until \{\{[A-Z0-9_]+\}\}/);
    expect(sent.completed_params?.[0].text).toBe(cell.text);

    instance.destroy();
  });

  it("pages the visible month without committing anything", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DATE_SUGGESTION])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().dateView).not.toBeNull());

    const start = instance.getState().dateView;
    if (!start) throw new Error("no view");
    instance.showNextMonth();
    const next = instance.getState().dateView;
    expect(next).toEqual(
      start.month === 11
        ? { year: start.year + 1, month: 0 }
        : { year: start.year, month: start.month + 1 },
    );
    instance.showPreviousMonth();
    expect(instance.getState().dateView).toEqual(start);
    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });

  it("starts a different date pill on its own default month", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(
          responseWith([DATE_SUGGESTION, { ...DATE_SUGGESTION, parameter: "start_date" }]),
        ),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().dateView).not.toBeNull());

    const today = instance.getState().dateView;
    instance.showNextMonth();
    instance.showNextMonth();
    expect(instance.getState().dateView).not.toEqual(today);

    // Moving to the next date pill must not inherit the month the user paged
    // to for the previous one.
    instance.skipActivePill();
    await vi.waitFor(() => {
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("start_date");
      expect(instance.getState().dateView).toEqual(today);
    });

    instance.destroy();
  });

  it("fires a debounced request when the user types, instead of filtering", async () => {
    // The regression this file exists for. `fetchController`'s filter-zone gate
    // suppresses a request while the typed text still matches a tappable
    // option — and a date suggestion HAS options, they are just never shown.
    // Typing "tod" matches the ignored "today", so without the date guard the
    // request is silently never issued and the feature looks like a dead input.
    let fetchCount = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        fetchCount += 1;
        return HttpResponse.json(responseWith([DATE_SUGGESTION], `date-${fetchCount}`));
      }),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(fetchCount).toBe(1));
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    instance.handleTextChange("tod");

    await vi.waitFor(() => expect(fetchCount).toBe(2), { timeout: 2000 });
    // And typing must not have quietly answered the pill with the option the
    // text matched.
    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });

  // Regression: with the server suggesting a plain pill first and a date pill
  // second, answering the first fires a request and hands the date pill the
  // active slot while it is in flight. The pill bar drew skeletons for that
  // window but the body drew a live calendar — inviting a date against
  // suggestions the response was about to replace.
  it("holds the calendar back while the request a selection fires is in flight", async () => {
    const TASK: Suggestion = {
      parameter: "task",
      text: "type",
      required: true,
      options: [{ text: "email", is_tappable: true, kind: "email" }],
    };
    let release: () => void = () => {};
    let fetchCount = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
        fetchCount += 1;
        if (fetchCount === 1) return HttpResponse.json(responseWith([TASK, DATE_SUGGESTION]));
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(responseWith([DATE_SUGGESTION], `date-${fetchCount}`));
      }),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    expect(instance.getState().activeFormatType).toBe("options");

    instance.selectOption(TASK.options[0]);

    // The answered pill leaves after the press animation; the date pill is
    // then active, and the request the selection fired is still open.
    await vi.waitFor(() => {
      const state = instance.getState();
      expect(state.activeFormatType).toBe("date");
      expect(state.inSelectionAnimation).toBe(false);
    });
    expect(instance.getState().isLoading).toBe(true);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(el.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
    expect(el.querySelector(".magicx-aia-datepicker")).toBeNull();

    release();
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    // The faded rows stay up for the rest of the fade (skeletonExiting) before
    // the calendar replaces it.
    expect(instance.getState().skeletonExiting).toBe(true);
    expect(el.querySelector(".magicx-aia-datepicker")).toBeNull();
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-datepicker")).not.toBeNull());
    expect(el.querySelector("[data-aia-skeleton-bars]")).toBeNull();

    instance.destroy();
  });

  describe("keyboard", () => {
    /**
     * Drives the core the way the editor does. jsdom reports no computed
     * `grid-template-columns`, so `getEffectiveColumns` falls back to
     * `ctx.columns` — the ±7 week steps are asserted through the core's own
     * date branches, which don't consult the measured column count.
     */
    async function openCalendar() {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(responseWith([DATE_SUGGESTION])),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));
      instance.setFocused(true);
      instance.handleCaretMove(0);
      return instance;
    }

    const press = (instance: AIAutocomplete, key: string) =>
      instance.handleKeyDown(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );

    const highlightedDay = (instance: AIAutocomplete) =>
      cellDay(instance.getState().filteredOptions[instance.getState().activeDropdownIndex]);

    it("enters the calendar on today, not on an arbitrary first-column cell", async () => {
      const instance = await openCalendar();
      press(instance, "ArrowDown");
      expect(
        cellIso(instance.getState().filteredOptions[instance.getState().activeDropdownIndex]),
      ).toBe(isoDate(new Date()));
      instance.destroy();
    });

    it("moves a day horizontally and a week vertically", async () => {
      const instance = await openCalendar();
      press(instance, "ArrowDown");
      // Park on the 8th rather than wherever today falls. Every month has a
      // 1st, a 7th, a 9th and a 15th, so all four moves below stay inside the
      // grid — entering on today made this pass or fail depending on the date
      // the suite happened to run on, and it broke the first time the month
      // rolled far enough that today + 7 left August.
      const cells = instance.getState().filteredOptions;
      const eighth = cells.findIndex((c) => cellDay(c) === 8);
      if (eighth < 0) throw new Error("no 8th in the month");
      instance.setActiveDropdownIndex(eighth);
      const start = highlightedDay(instance);
      if (start == null) throw new Error("no entry cell");

      press(instance, "ArrowRight");
      expect(highlightedDay(instance)).toBe(start + 1);
      press(instance, "ArrowLeft");
      expect(highlightedDay(instance)).toBe(start);

      // A week is exactly 7 cells on a 7-column grid — and crucially NOT what
      // the generic column-major traversal would give at a month's edges.
      press(instance, "ArrowDown");
      expect(highlightedDay(instance)).toBe(start + 7);
      press(instance, "ArrowUp");
      expect(highlightedDay(instance)).toBe(start);

      instance.destroy();
    });

    it("crosses the week boundary sideways instead of stopping at Saturday", async () => {
      const instance = await openCalendar();
      press(instance, "ArrowDown");
      const cells = instance.getState().filteredOptions;
      // Park on a Saturday: the last cell of some row that still has a day
      // after it. A grid of independent options would refuse to move here.
      const saturday = cells.findIndex(
        (o, i) => o.is_tappable && i % 7 === 6 && cells[i + 1]?.is_tappable,
      );
      if (saturday < 0) throw new Error("no interior Saturday");
      instance.setActiveDropdownIndex(saturday);

      press(instance, "ArrowRight");
      expect(instance.getState().activeDropdownIndex).toBe(saturday + 1);
      expect(cellDay(cells[saturday + 1])).toBe((cellDay(cells[saturday]) ?? 0) + 1);

      instance.destroy();
    });

    it("returns to the input rather than trapping the user past the last week", async () => {
      const instance = await openCalendar();
      press(instance, "ArrowDown");
      const cells = instance.getState().filteredOptions;
      const lastDay = cells.reduce((acc, o, i) => (o.is_tappable ? i : acc), -1);
      instance.setActiveDropdownIndex(lastDay);

      press(instance, "ArrowDown");
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      instance.destroy();
    });

    it("commits the highlighted day on Enter", async () => {
      const instance = await openCalendar();
      press(instance, "ArrowDown");
      const picked = instance.getState().filteredOptions[instance.getState().activeDropdownIndex];

      press(instance, "Enter");
      expect(instance.getState().completedParams[0]?.text).toBe(picked.text);

      instance.destroy();
    });
  });

  it("does not promote an option the calendar hid, even on an exact match", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DATE_SUGGESTION])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    // Exactly one of the ignored options, which for a normal suggestion would
    // bold instantly as a completed param.
    instance.handleTextChange("today");
    await new Promise((r) => setTimeout(r, 400));

    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });
});
