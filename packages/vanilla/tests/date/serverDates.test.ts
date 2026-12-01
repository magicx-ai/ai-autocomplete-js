import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { cellIso } from "../../src/date/dateGrid";
import {
  dateCellMarks,
  dateFloorFor,
  dateSelectionFor,
  isDimmedDay,
  visibleDateRange,
} from "../../src/date/dateSelection";
import type { AutocompleteRequest, AutocompleteResponse, InputItem } from "../../src/shared-types";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

/** A response whose identified span carries the dates the server read from it. */
function datedResponse(
  span: string,
  kind: "date" | "date_range",
  dates: Pick<InputItem, "iso_date" | "iso_date_end">,
): AutocompleteResponse {
  return {
    data: {
      raw_query: `Book hotel in Seoul ${span}`,
      input: [
        {
          parameter: "Stay dates",
          text: span,
          state: "completed",
          source: "identified",
          type: { kind, date_format: "YYYY-MM-DD", separator: " - " },
          ...dates,
        },
      ],
      suggestions: [],
    },
    meta: { request_id: "dated-1", request_at: "2026-11-16T03:00:00Z" },
  };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("a date the response carries for an identified span", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 16)); // 16 November 2026
  });
  afterEach(() => vi.useRealTimers());

  async function mount(response: AutocompleteResponse) {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(response)));
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    instance.setFocused(true);
    instance.handleTextChange(response.data.raw_query);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));
    return instance;
  }

  it("marks the day of a relative phrase the SDK itself cannot read", async () => {
    const instance = await mount(
      datedResponse("this Saturday", "date", { iso_date: "2026-11-21" }),
    );
    const param = instance.getState().identifiedParams[0];

    expect(instance.startEditingIdentified(param.id)).toBe(true);
    const state = instance.getState();
    expect(state.editingIdentified?.iso).toBe("2026-11-21");
    expect(state.editingIdentified?.isoEnd).toBeNull();
    expect(state.dateView).toEqual({ year: 2026, month: 10 }); // November 2026

    instance.destroy();
  });

  it("marks both ends of a range the response carries", async () => {
    const instance = await mount(
      datedResponse("from this Saturday for 1 week", "date_range", {
        iso_date: "2026-11-21",
        iso_date_end: "2026-11-28",
      }),
    );
    const param = instance.getState().identifiedParams[0];

    expect(instance.startEditingIdentified(param.id)).toBe(true);
    const state = instance.getState();
    expect(state.activeFormatType).toBe("date-range");
    expect(state.editingIdentified?.iso).toBe("2026-11-21");
    expect(state.editingIdentified?.isoEnd).toBe("2026-11-28");

    instance.destroy();
  });

  it("marks the start alone of a range with no end", async () => {
    const instance = await mount(
      datedResponse("from this Saturday", "date_range", { iso_date: "2026-11-21" }),
    );
    const param = instance.getState().identifiedParams[0];

    expect(instance.startEditingIdentified(param.id)).toBe(true);
    const state = instance.getState();
    expect(state.editingIdentified?.iso).toBe("2026-11-21");
    expect(state.editingIdentified?.isoEnd).toBeNull();

    instance.destroy();
  });

  it("prefers the carried dates to its own reading of the text", async () => {
    // The text alone reads as December 12 to 19. The response names other days on purpose, to show which one wins.
    const instance = await mount(
      datedResponse("December 12 - December 19", "date_range", {
        iso_date: "2026-12-13",
        iso_date_end: "2026-12-20",
      }),
    );
    const param = instance.getState().identifiedParams[0];

    instance.startEditingIdentified(param.id);
    expect(instance.getState().editingIdentified?.iso).toBe("2026-12-13");
    expect(instance.getState().editingIdentified?.isoEnd).toBe("2026-12-20");

    instance.destroy();
  });

  it("reads the text when the response names an end with no start", async () => {
    const instance = await mount(
      datedResponse("December 12 - December 19", "date_range", { iso_date_end: "2026-12-25" }),
    );
    const param = instance.getState().identifiedParams[0];

    instance.startEditingIdentified(param.id);
    expect(instance.getState().editingIdentified?.iso).toBe("2026-12-12");
    expect(instance.getState().editingIdentified?.isoEnd).toBe("2026-12-19");

    instance.destroy();
  });

  it("ignores a date that is not YYYY-MM-DD and reads the text as before", async () => {
    const instance = await mount(
      datedResponse("December 12 - December 19", "date_range", { iso_date: "soon" }),
    );
    const param = instance.getState().identifiedParams[0];

    instance.startEditingIdentified(param.id);
    expect(instance.getState().editingIdentified?.iso).toBe("2026-12-12");
    expect(instance.getState().editingIdentified?.isoEnd).toBe("2026-12-19");

    instance.destroy();
  });
});

describe("meta.timezone", () => {
  function captureBodies(): AutocompleteRequest[] {
    const bodies: AutocompleteRequest[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        bodies.push((await request.json()) as AutocompleteRequest);
        return HttpResponse.json(datedResponse("x", "date", {}));
      }),
    );
    return bodies;
  }

  it("sends the browser's time zone, so the server reads dates as the user says them", async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Asia/Seoul",
    } as Intl.ResolvedDateTimeFormatOptions);
    const bodies = captureBodies();
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect(bodies[0].meta.timezone).toBe("Asia/Seoul");

    instance.destroy();
  });

  it("sends no time zone when the browser names none", async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue(
      {} as Intl.ResolvedDateTimeFormatOptions,
    );
    const bodies = captureBodies();
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect("timezone" in bodies[0].meta).toBe(false);

    instance.destroy();
  });
});

describe("asking the end of a range the user has only started", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 16)); // 16 November 2026
  });
  afterEach(() => vi.useRealTimers());

  /** The start pill "from December 12", and the question that asks the range's end as one date. */
  function endQuestion(
    pill: Pick<InputItem, "iso_date" | "iso_date_end">,
    askedParameter = "Stay dates",
  ): AutocompleteResponse {
    const response = datedResponse("from December 12", "date_range", pill);
    response.data.suggestions = [
      {
        parameter: askedParameter,
        text: "To when",
        required: false,
        options: [],
        type: { kind: "date", date_format: "YYYY-MM-DD" },
      },
    ];
    return response;
  }

  async function mount(response: AutocompleteResponse) {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(response)));
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    instance.setFocused(true);
    instance.handleTextChange(response.data.raw_query);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("date"));
    return instance;
  }

  const cell = (instance: AIAutocomplete, iso: string) => {
    const option = instance.getState().filteredOptions.find((o) => cellIso(o) === iso);
    if (!option) throw new Error(`no cell for ${iso}`);
    return option;
  };

  it("opens on the start's month with the start marked", async () => {
    const instance = await mount(endQuestion({ iso_date: "2026-12-12" }));

    const state = instance.getState();
    expect(state.dateView).toEqual({ year: 2026, month: 11 }); // December 2026
    expect(state.dateFloor).toBe("2026-12-12");
    // Nothing is half-picked here, so the range picker's own start stays empty.
    expect(state.dateRangeStart).toBeNull();
    expect(dateSelectionFor(state)).toMatchObject({
      rangeStart: "2026-12-12",
      floor: "2026-12-12",
    });

    instance.destroy();
  });

  it("draws the start as picked and dims the days before it", async () => {
    const response = endQuestion({ iso_date: "2026-12-12" });
    server.use(http.post(ENDPOINT, () => HttpResponse.json(response)));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const instance = new AIAutocomplete(host, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(response.data.raw_query);
    await vi.waitFor(() => expect(host.querySelector("[data-aia-date-cell]")).not.toBeNull());

    const classesOf = (day: string) =>
      [...host.querySelectorAll<HTMLElement>("[data-aia-date-cell]")].find(
        (cell) => cell.textContent?.trim() === day,
      )?.className ?? "";
    // Today is 16 November, so no December day is past: only the start dims these.
    expect(classesOf("5")).toContain("magicx-aia-date-cell--past");
    expect(classesOf("11")).toContain("magicx-aia-date-cell--past");
    expect(classesOf("12")).toContain("magicx-aia-date-cell--selected");
    expect(classesOf("12")).not.toContain("magicx-aia-date-cell--past");
    expect(classesOf("13")).not.toContain("magicx-aia-date-cell--past");

    instance.destroy();
    host.remove();
  });

  it("takes no day before the start", async () => {
    const instance = await mount(endQuestion({ iso_date: "2026-12-12" }));
    const text = instance.getState().text;

    instance.selectOption(cell(instance, "2026-12-05"));

    expect(instance.getState().text).toBe(text);
    expect(instance.getState().completedParams).toEqual([]);

    instance.destroy();
  });

  it("takes the start's own day and any later one", async () => {
    const instance = await mount(endQuestion({ iso_date: "2026-12-12" }));

    instance.selectOption(cell(instance, "2026-12-19"));

    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().completedParams[0].parameter).toBe("Stay dates");

    instance.destroy();
  });

  it("lands the keyboard on the start, refuses Enter on an earlier day, and lets Escape drop the highlight", async () => {
    const instance = await mount(endQuestion({ iso_date: "2026-12-12" }));
    const key = (name: string) =>
      instance.handleKeyDown(new KeyboardEvent("keydown", { key: name, cancelable: true }));
    const highlighted = () => {
      const state = instance.getState();
      return cellIso(state.filteredOptions[state.activeDropdownIndex]);
    };

    // The arrow enters the calendar only from the end of the text.
    instance.handleCaretMove(instance.getState().text.length);
    key("ArrowDown");
    expect(highlighted()).toBe("2026-12-12");

    key("ArrowLeft");
    expect(highlighted()).toBe("2026-12-11");
    key("Enter");
    expect(instance.getState().completedParams).toEqual([]);

    key("Escape");
    expect(instance.getState().activeDropdownIndex).toBe(-1);

    instance.destroy();
  });

  it("boxes a day another answer holds on another parameter's calendar, and keeps it pickable", async () => {
    // Picked up on November 27, now asking the return date.
    const response = endQuestion({ iso_date: "2026-11-27" }, "Return date");
    server.use(http.post(ENDPOINT, () => HttpResponse.json(response)));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const instance = new AIAutocomplete(host, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(response.data.raw_query);
    await vi.waitFor(() => expect(host.querySelector("[data-aia-date-cell]")).not.toBeNull());

    expect(instance.getState().dateReferences).toEqual(["2026-11-27"]);
    expect(dateSelectionFor(instance.getState()).references).toEqual(["2026-11-27"]);
    await vi.waitFor(() =>
      expect(host.querySelector(".magicx-aia-date-cell--reference")).not.toBeNull(),
    );
    const boxed = [...host.querySelectorAll<HTMLElement>(".magicx-aia-date-cell--reference")];
    expect(boxed.map((el) => el.textContent?.trim())).toEqual(["27"]);
    expect(boxed[0].className).not.toContain("magicx-aia-date-cell--selected");

    instance.selectOption(cell(instance, "2026-11-27"));
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().completedParams[0].parameter).toBe("Return date");

    instance.destroy();
    host.remove();
  });

  it("opens on the month of a later reference, so its box is in view", async () => {
    // Today is November 16; the pickup is January 8, two months out.
    const response = endQuestion({ iso_date: "2027-01-08" }, "Return date");
    server.use(http.post(ENDPOINT, () => HttpResponse.json(response)));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const instance = new AIAutocomplete(host, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(response.data.raw_query);
    await vi.waitFor(() => expect(host.querySelector("[data-aia-date-cell]")).not.toBeNull());

    expect(instance.getState().dateView).toMatchObject({ year: 2027, month: 0 });
    await vi.waitFor(() =>
      expect(host.querySelector(".magicx-aia-date-cell--reference")).not.toBeNull(),
    );
    const boxed = [...host.querySelectorAll<HTMLElement>(".magicx-aia-date-cell--reference")];
    expect(boxed.map((el) => el.textContent?.trim())).toEqual(["8"]);

    instance.destroy();
    host.remove();
  });

  it("ignores a carried date that is not YYYY-MM-DD, and opens on today's month", async () => {
    const instance = await mount(endQuestion({ iso_date: "next Friday" }));

    expect(instance.getState().dateReferences).toEqual([]);
    expect(instance.getState().dateView).toMatchObject({ year: 2026, month: 10 });

    instance.destroy();
  });

  it("boxes nothing when no other answer holds a date", async () => {
    const instance = await mount(endQuestion({}));

    expect(instance.getState().dateReferences).toEqual([]);

    instance.destroy();
  });

  it("keeps an ordinary date question as it is", async () => {
    // A range that already has its end, and a date question of another parameter, have no start to continue from.
    // The view opens on the month of a day another answer holds (December), else today's (November).
    for (const [response, month, earlier] of [
      [endQuestion({ iso_date: "2026-12-12", iso_date_end: "2026-12-19" }), 11, "2026-12-05"],
      [endQuestion({ iso_date: "2026-12-12" }, "Return date"), 11, "2026-12-05"],
      [endQuestion({}), 10, "2026-11-05"],
    ] as const) {
      const instance = await mount(response);

      const state = instance.getState();
      expect(state.dateFloor).toBeNull();
      expect(state.dateView).toEqual({ year: 2026, month });
      expect(dateSelectionFor(state).floor ?? null).toBeNull();
      instance.selectOption(cell(instance, earlier));
      expect(instance.getState().completedParams).toHaveLength(1);

      instance.destroy();
    }
  });
});

describe("the earliest day a calendar takes", () => {
  it("is the range start of a single-date question, and nothing for a range picker", () => {
    expect(dateFloorFor("date", "2026-12-12")).toBe("2026-12-12");
    expect(dateFloorFor("date", null)).toBeNull();
    expect(dateFloorFor("date-range", "2026-12-12")).toBeNull();
    expect(dateFloorFor(undefined, "2026-12-12")).toBeNull();
  });

  it("previews no span to a highlighted day before the floor", () => {
    const start = "2026-12-12";
    // After the start: the span runs from the start to the highlighted day, as in a range picker.
    expect(
      visibleDateRange({
        pendingStart: start,
        highlightedIso: "2026-12-15",
        selected: null,
        floor: start,
      }),
    ).toEqual({ start, end: "2026-12-15" });
    // Before the start: that day cannot be picked, so it is no end of the span.
    const before = visibleDateRange({
      pendingStart: start,
      highlightedIso: "2026-12-05",
      selected: null,
      floor: start,
    });
    expect(before).toEqual({ start, end: start });
    expect(dateCellMarks("2026-12-05", { selectedIso: null, range: before })).toEqual({
      selected: false,
      inRange: false,
      reference: false,
    });
    expect(dateCellMarks("2026-12-08", { selectedIso: null, range: before }).inRange).toBe(false);
    // A range picker has no floor: its first tap may still be followed by an earlier day.
    expect(
      visibleDateRange({ pendingStart: start, highlightedIso: "2026-12-05", selected: null }),
    ).toEqual({ start: "2026-12-05", end: start });
  });

  it("dims a day gone by and a day before the floor", () => {
    expect(isDimmedDay("2026-11-15", "2026-11-16")).toBe(true);
    expect(isDimmedDay("2026-11-16", "2026-11-16")).toBe(false);
    expect(isDimmedDay("2026-12-05", "2026-11-16", "2026-12-12")).toBe(true);
    expect(isDimmedDay("2026-12-12", "2026-11-16", "2026-12-12")).toBe(false);
    expect(isDimmedDay(null, "2026-11-16", "2026-12-12")).toBe(false);
  });
});
