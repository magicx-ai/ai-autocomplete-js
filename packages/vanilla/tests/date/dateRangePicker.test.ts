import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { cellDay, cellIso } from "../../src/date/dateGrid";
import { DATE_RANGE_META_END, DATE_RANGE_META_START } from "../../src/date/dateRange";
import { dateSelectionFor } from "../../src/date/dateSelection";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * A span suggestion as the server sends one: its `type` names a date range,
 * and it still carries options — the spans themselves — which the calendar
 * has to ignore. The name deliberately doesn't say "date": the `type` is what
 * decides.
 */
/**
 * A fixed "now". Every span below is written without a year, so it resolves
 * relative to the clock: once the real date passes September 11, that half
 * jumps to next year and "September 11 - October 13" reads backwards — no
 * longer a span, and the calendar never opens. The same day
 * `dateRange.test.ts` pins.
 */
const TODAY = new Date(2026, 8, 4); // 2026-09-04

const RANGE_SUGGESTION: Suggestion = {
  parameter: "when",
  text: "when",
  required: true,
  type: { kind: "date_range", date_format: "YYYY-MM-DD", separator: " - " },
  options: [
    { text: "September 11 - October 13", is_tappable: true, kind: null },
    { text: "September 11 to November 16", is_tappable: true, kind: null },
    { text: "October 1 - October 31", is_tappable: true, kind: null },
  ],
};

function responseWith(suggestions: Suggestion[], id = "range-1"): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: id, request_at: "2026-03-03T12:00:00Z" },
  };
}

/** A mounted instance sitting on an open range calendar. */
async function mountOnRangePill(suggestions: Suggestion[] = [RANGE_SUGGESTION]) {
  let requests = 0;
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => {
      requests += 1;
      return HttpResponse.json(responseWith(suggestions));
    }),
  );
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
  await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date-range"));
  return { instance, requestCount: () => requests };
}

/** The cell for a given day of the visible month. */
function cellFor(instance: AIAutocomplete, day: number) {
  const cell = instance.getState().filteredOptions.find((o) => cellDay(o) === day);
  if (!cell) throw new Error(`no ${day} in the visible month`);
  return cell;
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

describe("range datepicker in the core", () => {
  // Only `Date` is faked: msw and `vi.waitFor` keep real timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(TODAY);
  });
  afterEach(() => vi.useRealTimers());

  it("renders a calendar for span-shaped options, with those options ignored", async () => {
    const { instance } = await mountOnRangePill();

    const state = instance.getState();
    expect(state.dateView).not.toBeNull();
    expect(state.filteredOptions.length % 7).toBe(0);
    expect(state.filteredOptions.some((o) => o.text.includes(" - "))).toBe(false);

    instance.destroy();
  });

  it("commits one span from two taps, and nothing at all from the first", async () => {
    const { instance, requestCount } = await mountOnRangePill();
    const before = requestCount();

    const start = cellFor(instance, 11);
    instance.selectOption(start);

    // Half a pick is not an answer: nothing committed, no text written, no
    // request issued, and the calendar is still up waiting for the other end.
    let state = instance.getState();
    expect(state.completedParams).toHaveLength(0);
    expect(state.text).toBe("");
    expect(state.dateRangeStart).toBe(cellIso(start));
    expect(state.activeFormatType).toBe("date-range");
    expect(requestCount()).toBe(before);

    instance.selectOption(cellFor(instance, 20));

    state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    const param = state.completedParams[0];
    expect(param.parameter).toBe("when");
    expect(param.text).toMatch(/^[A-Z][a-z]+ 11( \d{4})? - [A-Z][a-z]+ 20( \d{4})?$/);
    // The span lands in the user's own sentence like any other answer.
    expect(state.text).toContain(param.text);
    // And the pick is over — the next tap on a calendar starts a fresh span.
    expect(state.dateRangeStart).toBeNull();

    instance.destroy();
  });

  it("records both ends as metadata, in order, however they were tapped", async () => {
    const { instance } = await mountOnRangePill();

    // Tapped end-first, which the calendar allows rather than rejecting.
    const later = cellFor(instance, 20);
    const earlier = cellFor(instance, 11);
    instance.selectOption(later);
    instance.selectOption(earlier);

    const param = instance.getState().completedParams[0];
    expect(param.metadata?.[DATE_RANGE_META_START]).toBe(cellIso(earlier));
    expect(param.metadata?.[DATE_RANGE_META_END]).toBe(cellIso(later));
    expect(param.text).toMatch(/ 11( \d{4})? - /);

    instance.destroy();
  });

  it("spans two months when the user pages between the taps", async () => {
    const { instance } = await mountOnRangePill();

    const start = cellFor(instance, 11);
    instance.selectOption(start);
    instance.showNextMonth();
    // Paging is scoped to the same pill, so the half-finished pick survives it.
    expect(instance.getState().dateRangeStart).toBe(cellIso(start));
    const end = cellFor(instance, 13);
    instance.selectOption(end);

    const param = instance.getState().completedParams[0];
    expect(param.metadata?.[DATE_RANGE_META_START]).toBe(cellIso(start));
    expect(param.metadata?.[DATE_RANGE_META_END]).toBe(cellIso(end));

    instance.destroy();
  });

  it("backs a mis-tapped start out with Escape, leaving the calendar up", async () => {
    const { instance } = await mountOnRangePill();
    instance.selectOption(cellFor(instance, 11));
    expect(instance.getState().dateRangeStart).not.toBeNull();

    instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Escape" }));

    const state = instance.getState();
    expect(state.dateRangeStart).toBeNull();
    // Still a calendar, still no answer — the span just starts over.
    expect(state.activeFormatType).toBe("date-range");
    expect(state.completedParams).toHaveLength(0);

    instance.destroy();
  });

  it("abandons a half-finished pick when the pill moves on", async () => {
    const { instance } = await mountOnRangePill([
      RANGE_SUGGESTION,
      { ...RANGE_SUGGESTION, parameter: "second_when" },
    ]);
    instance.selectOption(cellFor(instance, 11));
    expect(instance.getState().dateRangeStart).not.toBeNull();

    instance.skipActivePill();

    await vi.waitFor(() => {
      const state = instance.getState();
      expect(state.actionableSuggestions[0]?.parameter).toBe("second_when");
      // The next pill's calendar opens clean rather than inheriting a start
      // the user chose for a different parameter.
      expect(state.dateRangeStart).toBeNull();
    });

    instance.destroy();
  });

  it("never resurrects an abandoned start when the same pill comes back", async () => {
    // Key-scoping alone hides a stale start; it does not remove it, and
    // `pill:${type}` matches again the moment the server re-suggests that same
    // type. A start left in the store would then pair with the user's next tap
    // and commit a span they never chose.
    let responses = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        responses += 1;
        return HttpResponse.json(
          responseWith(
            responses === 1
              ? [RANGE_SUGGESTION, { ...RANGE_SUGGESTION, parameter: "second_when" }]
              : [RANGE_SUGGESTION],
          ),
        );
      }),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date-range"));

    instance.selectOption(cellFor(instance, 11));
    // Skip through both cached pills; the second skip re-fetches and the
    // server suggests the first type again.
    instance.skipActivePill();
    instance.skipActivePill();
    await vi.waitFor(() => {
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("when");
    });

    expect(instance.getState().dateRangeStart).toBeNull();
    // And the proof that matters: the next tap starts a span rather than
    // closing the abandoned one.
    instance.selectOption(cellFor(instance, 20));
    expect(instance.getState().completedParams).toHaveLength(0);
    expect(instance.getState().dateRangeStart).toBe(cellIso(cellFor(instance, 20)));

    instance.destroy();
  });

  it("never resurrects a start abandoned by leaving a re-edit", async () => {
    // Same resurrection risk as the skip case, through a different door: the
    // re-edit key is the param's own id, which is unchanged by exiting and
    // re-entering the edit — nothing was committed to give it a new one.
    const { instance } = await mountOnRangePill();
    instance.selectOption(cellFor(instance, 11));
    instance.selectOption(cellFor(instance, 20));
    const param = instance.getState().completedParams[0];

    instance.startEditingParam(param.id);
    expect(instance.getState().activeFormatType).toBe("date-range");
    // Start a new span for it, then leave without choosing the other end.
    instance.selectOption(cellFor(instance, 3));
    expect(instance.getState().dateRangeStart).not.toBeNull();
    instance.exitEditMode();

    instance.startEditingParam(param.id);
    expect(instance.getState().dateRangeStart).toBeNull();
    // The next tap starts a span rather than closing the abandoned one.
    instance.selectOption(cellFor(instance, 25));
    expect(instance.getState().dateRangeStart).toBe(cellIso(cellFor(instance, 25)));
    expect(instance.getState().completedParams[0].text).toBe(param.text);

    instance.destroy();
  });

  it("never resurrects a start abandoned by leaving an identified span", async () => {
    // The identified key is the span's type and position, and re-tapping the
    // same untouched span reproduces both exactly.
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          data: {
            raw_query: "Book a trip september 11 to november 16",
            input: [
              { parameter: "text", text: "Book a trip ", state: "completed" },
              {
                parameter: "travel_date",
                text: "september 11 to november 16",
                state: "completed",
                source: "identified",
                type: { kind: "date_range", date_format: "YYYY-MM-DD", separator: " - " },
              },
            ],
            suggestions: [],
          },
          meta: { request_id: "ident-range", request_at: "2026-03-03T12:00:00Z" },
        }),
      ),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    instance.handleTextChange("Book a trip september 11 to november 16");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    const spanId = instance.getState().identifiedParams[0].id;

    // A span the user wrote as a range opens the two-tap calendar.
    expect(instance.startEditingIdentified(spanId)).toBe(true);
    expect(instance.getState().activeFormatType).toBe("date-range");
    instance.selectOption(cellFor(instance, 3));
    expect(instance.getState().dateRangeStart).not.toBeNull();
    instance.exitEditingIdentified();

    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    expect(instance.getState().dateRangeStart).toBeNull();
    // Still the user's own words — abandoning a pick commits nothing.
    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });

  it("re-opens a committed span as a range calendar with both ends marked", async () => {
    const { instance } = await mountOnRangePill();
    // A span that starts in a LATER month and runs into the one after, so
    // "opens on the start's month" is a real claim rather than one the current
    // month satisfies by accident.
    instance.showNextMonth();
    const start = cellFor(instance, 11);
    instance.selectOption(start);
    instance.showNextMonth();
    const end = cellFor(instance, 20);
    instance.selectOption(end);
    const param = instance.getState().completedParams[0];

    instance.startEditingParam(param.id);

    const state = instance.getState();
    expect(state.activeFormatType).toBe("date-range");
    // On the month the span starts in, so the answer is on screen rather than
    // a page-turn away.
    expect(state.dateView).toEqual({
      year: Number(param.metadata?.[DATE_RANGE_META_START]?.toString().slice(0, 4)),
      month: Number(param.metadata?.[DATE_RANGE_META_START]?.toString().slice(5, 7)) - 1,
    });
    const selection = dateSelectionFor(state);
    expect(selection.selectedRange).toEqual({ start: cellIso(start), end: cellIso(end) });
    // A span is never also reported as a single selected day.
    expect(selection.selectedIso).toBeNull();

    instance.destroy();
  });

  it("answers a span from the keyboard, one Enter per end", async () => {
    const { instance } = await mountOnRangePill();
    instance.setFocused(true);
    instance.handleCaretMove(0);
    const press = (key: string) =>
      instance.handleKeyDown(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );

    // Arrow into the calendar, then park on a day with room for four more to
    // its right whatever the month — the entry cell is today, which can be the
    // 28th.
    press("ArrowDown");
    const cells = instance.getState().filteredOptions;
    const eighth = cells.findIndex((c) => cellDay(c) === 8);
    instance.setActiveDropdownIndex(eighth);
    press("Enter");

    expect(instance.getState().dateRangeStart).toBe(cellIso(cells[eighth]));
    expect(instance.getState().completedParams).toHaveLength(0);

    // The highlight survives the first Enter, so the arrows keep navigating
    // the same month toward the other end.
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0].text).toMatch(/ 8( \d{4})? - [A-Z][a-z]+ 10( \d{4})?$/);
    expect(state.dateRangeStart).toBeNull();

    instance.destroy();
  });

  // The three gates `lessons.md`'s "Replacing what the UI renders does not stop
  // the core reasoning about what it replaced" entry names. A span pill hides
  // its options exactly as a single-day pill does, so every one of them has to
  // treat the two the same way.
  describe("the options the calendar hid stay hidden", () => {
    it("fires a request when the user types, instead of filtering them", async () => {
      // "September 11" is a prefix of one of the hidden options, so without the
      // guard `fetchController`'s filter-zone gate suppresses the request and
      // the input looks dead.
      let fetchCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () => {
          fetchCount += 1;
          return HttpResponse.json(responseWith([RANGE_SUGGESTION], `range-${fetchCount}`));
        }),
      );
      const instance = new AIAutocomplete(document.createElement("div"), {
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(fetchCount).toBe(1));
      await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date-range"));

      instance.handleTextChange("September 11");

      await vi.waitFor(() => expect(fetchCount).toBe(2), { timeout: 2000 });
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("does not promote one on an exact match", async () => {
      const { instance } = await mountOnRangePill();

      // Exactly one of the hidden options, which for a normal suggestion would
      // bold instantly as a completed param.
      instance.handleTextChange("September 11 - October 13");
      await new Promise((r) => setTimeout(r, 400));

      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("never asks an optionOverrides entry for a span pill", async () => {
      // The consumer's answer would be written into the suggestion's own
      // options, where the two gates above read it — and none of it can reach
      // the screen while the calendar is up. The override strips the server's
      // options, so only the suggestion's `type` still says this is a span.
      const override = vi.fn(async () => [{ text: "mine", is_tappable: true, kind: null }]);
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(responseWith([{ ...RANGE_SUGGESTION, parameter: "date_range" }])),
        ),
      );
      const instance = new AIAutocomplete(document.createElement("div"), {
        apiConfig: { apiKey: "test" },
        optionOverrides: { date_range: override },
      });
      await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date-range"));

      instance.handleTextChange("Sept");
      await new Promise((r) => setTimeout(r, 600));

      expect(override).not.toHaveBeenCalled();
      expect(instance.getState().isSearchingOptions).toBe(false);

      instance.destroy();
    });
  });

  it("leaves a single-date pill answering in one tap", async () => {
    // The two-tap flow is scoped to `date-range` — a plain date pill still
    // commits on the first tap, exactly as it always has.
    let requests = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        requests += 1;
        return HttpResponse.json(
          responseWith([
            {
              parameter: "end_date",
              text: "end date",
              required: true,
              type: { kind: "date", date_format: "YYYY-MM-DD" },
              options: [{ text: "today", is_tappable: true, kind: null }],
            },
          ]),
        );
      }),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));

    instance.selectOption(cellFor(instance, 11));

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.dateRangeStart).toBeNull();
    expect(requests).toBeGreaterThan(0);

    instance.destroy();
  });
});
