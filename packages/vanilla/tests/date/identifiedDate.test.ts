import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { cellDay, cellIso } from "../../src/date/dateGrid";
import { parseLooseDate } from "../../src/date/looseDate";
import type { AutocompleteResponse } from "../../src/shared-types";
import { identifiedParamLabel } from "../../src/utils/paramType";
import { server } from "../mocks/server";

const TEXT = "Fly to vegas on september 5th";
const SPAN = "september 5th";

/**
 * The server marks a span of the user's own words as a date and echoes back
 * the literal text they typed — no normalized value. `input` is what carries
 * it, with `source: "identified"`.
 */
function identifiedResponse(text = SPAN): AutocompleteResponse {
  return {
    data: {
      raw_query: TEXT,
      input: [
        { parameter: "text", text: "Fly to vegas on ", state: "completed" },
        {
          parameter: "travel_date",
          text,
          state: "completed",
          source: "identified",
          type: { kind: "date", date_format: "YYYY-MM-DD" },
        },
      ],
      suggestions: [],
    },
    meta: { request_id: "ident-1", request_at: "2026-03-03T12:00:00Z" },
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

describe("parseLooseDate", () => {
  const today = new Date(2026, 7, 24); // 24 August 2026

  it("reads the shapes people actually write", () => {
    for (const text of [
      "september 5th",
      "September 5",
      "5th september",
      "5 September",
      "Sept 5",
      "5 of September",
      "September 5, 2026",
      "sep 5th 2026",
      "2026-09-05",
    ]) {
      expect(parseLooseDate(text, { today }), text).toBe("2026-09-05");
    }
  });

  it("resolves a missing year to the next occurrence", () => {
    // Someone writing "march 1st" in August means next March, not one five
    // months gone.
    expect(parseLooseDate("march 1st", { today })).toBe("2027-03-01");
    expect(parseLooseDate("september 5th", { today })).toBe("2026-09-05");
  });

  it("refuses a numeric pair that has two readings", () => {
    // 09/05 is September 5th to an American and May 9th to everyone else, and
    // nothing in the response says which. Guessing would leave a wrong date
    // sitting pre-selected, which is worse than none.
    for (const text of ["09/05", "9/5", "05-09-2026", "09.05"]) {
      expect(parseLooseDate(text, { today }), text).toBeNull();
    }
  });

  it("resolves a numeric pair that has only one reading", () => {
    // 13 can't be a month, so this is unambiguous day-first.
    expect(parseLooseDate("13/05", { today })).toBe("2027-05-13");
  });

  it("refuses what it cannot read rather than guessing", () => {
    for (const text of [
      "next friday",
      "tomorrow",
      "sometime in september",
      "February 31",
      "ma 5",
      "",
    ]) {
      expect(parseLooseDate(text, { today }), text).toBeNull();
    }
  });
});

describe("tapping a date the server identified", () => {
  // The span is read relative to the clock: "september 5th" is next year's
  // once September 5 has passed. Pin the day so the month and ISO dates the
  // assertions name stay the ones the span resolves to.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 7, 24)); // 24 August 2026
  });
  afterEach(() => vi.useRealTimers());

  async function mount(span = SPAN) {
    // The identified text has to be findable in the input — it IS a span of the
    // user's own words, so the two move together.
    const text = `Fly to vegas on ${span}`;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(identifiedResponse(span)),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    // Tapping a chip focuses the editor, and the panel's visibility gate reads
    // focus — without this the dropdown stays shut for a reason that has
    // nothing to do with what these tests are checking.
    instance.setFocused(true);
    instance.handleTextChange(text);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));
    return instance;
  }

  it("leaves a span inert when the server names no date type, whatever it is called", async () => {
    // The SDK never guesses a picker: a `travel_date` span whose input item
    // carries no `type` is just text, however date-like its name and words.
    const untyped = identifiedResponse();
    const item = untyped.data.input[1];
    delete item.type;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(untyped)),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
    });
    instance.setFocused(true);
    instance.handleTextChange(TEXT);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));

    const param = instance.getState().identifiedParams[0];
    expect(instance.startEditingIdentified(param.id)).toBe(false);
    expect(instance.getState().editingIdentified).toBeNull();
    instance.destroy();
  });

  it("opens the calendar on the month the span names", async () => {
    const instance = await mount();
    const param = instance.getState().identifiedParams[0];

    expect(instance.startEditingIdentified(param.id)).toBe(true);
    const state = instance.getState();
    expect(state.activeFormatType).toBe("date");
    expect(state.dateView).toEqual({ year: 2026, month: 8 }); // September 2026
    expect(state.isDropdownOpen).toBe(true);
    // The cell for the 5th is marked as what the span already says.
    expect(state.editingIdentified?.iso).toBe("2026-09-05");

    instance.destroy();
  });

  it("still opens when the span's text can't be read, just unmarked", async () => {
    const instance = await mount("sometime next week");
    const param = instance.getState().identifiedParams[0];

    expect(instance.startEditingIdentified(param.id)).toBe(true);
    const state = instance.getState();
    // The whole point: an unreadable span costs the pre-selection, not the
    // feature. The user can still pick a date.
    expect(state.activeFormatType).toBe("date");
    expect(state.editingIdentified?.iso).toBeNull();
    expect(state.filteredOptions.length % 7).toBe(0);

    instance.destroy();
  });

  it("replaces the user's words with the canonical date on pick", async () => {
    const instance = await mount();
    const param = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(param.id);

    const cell = instance.getState().filteredOptions.find((o) => cellIso(o) === "2026-09-05");
    if (!cell) throw new Error("no 5th in the visible month");
    instance.selectOption(cell);

    // Asserted against the cell's own text: what that text looks like on a
    // given day ("September 5" / "Saturday") is formatDate's contract, pinned
    // by its own tests — this one is about the span being replaced by it.
    const state = instance.getState();
    expect(state.text).toBe(`Fly to vegas on ${cell.text} `);
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0].text).toBe(cell.text);
    // It inherits the parameter the server matched the span to, so the answer
    // reaches the server as that parameter rather than as loose text.
    expect(state.completedParams[0].parameter).toBe("travel_date");
    // The identified span is gone — its text no longer exists in the input.
    expect(state.identifiedParams).toHaveLength(0);
    expect(state.editingIdentified).toBeNull();

    instance.destroy();
  });

  // Same rule as the two re-edit commit paths: committing an answer mid-text
  // parks the caret at the END of the input, or the caret-at-end dropdown
  // gate would close the options box on the follow-up suggestion.
  it("parks the caret at the end when the picked span sits mid-text", async () => {
    const text = `Fly to vegas on ${SPAN} to gamble`;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          data: {
            raw_query: text,
            input: [
              { parameter: "text", text: "Fly to vegas on ", state: "completed" },
              {
                parameter: "travel_date",
                text: SPAN,
                state: "completed",
                source: "identified",
                type: { kind: "date", date_format: "YYYY-MM-DD" },
              },
              { parameter: "text", text: " to gamble", state: "completed" },
            ],
            suggestions: [],
          },
          meta: { request_id: "ident-mid", request_at: "2026-03-03T12:00:00Z" },
        }),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(text);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));

    const param = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(param.id);
    const cell = instance.getState().filteredOptions.find((o) => cellIso(o) === "2026-09-05");
    if (!cell) throw new Error("no 5th in the visible month");
    instance.selectOption(cell);

    const state = instance.getState();
    expect(state.text).toBe(`Fly to vegas on ${cell.text} to gamble`);
    expect(state.caretOffset).toBe(state.text.length);
    expect(state.filterBase).toBe(state.text.length);

    instance.destroy();
  });

  it("can pick a different date than the one written", async () => {
    const instance = await mount();
    const param = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(param.id);

    const twelfth = instance.getState().filteredOptions.find((o) => cellDay(o) === 12);
    if (!twelfth) throw new Error("no 12th");
    instance.selectOption(twelfth);

    expect(instance.getState().text).toBe(`Fly to vegas on ${twelfth.text} `);

    instance.destroy();
  });

  it("leaves an identified span that isn't a date inert", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          data: {
            raw_query: TEXT,
            input: [
              { parameter: "text", text: "Fly to ", state: "completed" },
              { parameter: "destination", text: "vegas", state: "completed", source: "identified" },
            ],
            suggestions: [],
          },
          meta: { request_id: "ident-2", request_at: "2026-03-03T12:00:00Z" },
        } satisfies AutocompleteResponse),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    instance.handleTextChange("Fly to vegas");
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));

    const param = instance.getState().identifiedParams[0];
    // Unchanged behaviour for every non-date span: tapping does nothing.
    expect(instance.startEditingIdentified(param.id)).toBe(false);
    expect(instance.getState().editingIdentified).toBeNull();

    instance.destroy();
  });

  it("hands the panel over when a completed param is tapped mid-pick", async () => {
    // The two edit states must never both be live. The derive layer lets an
    // identified pick outrank `editingParam`, and `selectOption` routes an
    // identified pick first — so a leftover pick would keep the old span's
    // calendar on screen over the param just tapped, and committing from it
    // would splice text at the PREVIOUS span's offsets, corrupting a part of
    // the query the user never touched.
    const instance = await mount();
    const identified = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(identified.id);
    expect(instance.getState().activeFormatType).toBe("date");

    // Answer a pill so there's a real completed param to tap.
    instance.setCompletedParams([
      {
        id: "c1",
        placeholder: "",
        parameter: "lodging",
        text: "vegas",
        kind: null,
        suggestionParameter: "lodging",
        suggestionPlaceholder: "lodging",
        options: [{ text: "vegas", is_tappable: true, kind: null }],
      },
    ]);
    instance.startEditingParam("c1");

    const state = instance.getState();
    expect(state.editingIdentified).toBeNull();
    expect(state.editingParam?.id).toBe("c1");
    // The panel now answers the tapped param, not the abandoned span.
    expect(state.activeFormatType).toBe("options");
    expect(state.filteredOptions.map((o) => o.text)).toEqual(["vegas"]);

    instance.destroy();
  });

  it("abandons the pick when a controlled setValue moves the text", async () => {
    // The span's offsets are captured when the picker opens. A controlled
    // consumer replacing the text leaves them pointing into the old string, and
    // committing there spliced the date into an unrelated position — the input
    // came out as "Book a flightSeptember 5 2026" with the span never replaced.
    const instance = await mount();
    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    expect(instance.getState().editingIdentified).not.toBeNull();

    instance.setValue("Book a flight");
    expect(instance.getState().editingIdentified).toBeNull();

    instance.destroy();
  });

  it("refuses to splice at offsets that no longer bound the span", async () => {
    // Defence in depth for the same class of bug. Every known path that moves
    // the text clears the pick; this makes a path that forgets fail safe
    // instead of rewriting a part of the query the user never touched.
    const instance = await mount();
    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    const cell = instance.getState().filteredOptions.find((o) => cellIso(o) === "2026-09-05");
    if (!cell) throw new Error("no 5th");

    // Move the text without going through any of the clearing paths.
    instance.getState();
    const before = instance.getState().text;
    (instance as unknown as { store: { set: (p: unknown) => void } }).store.set({
      text: "something else entirely",
    });
    instance.selectOption(cell);

    const state = instance.getState();
    expect(state.text).toBe("something else entirely");
    expect(state.completedParams).toHaveLength(0);
    expect(state.editingIdentified).toBeNull();
    expect(before).not.toBe(state.text);

    instance.destroy();
  });

  it("survives a response landing mid-pick", async () => {
    // Every response mints fresh ids for the identified set, so a background
    // fetch orphans the open pick's id even when the span is untouched.
    // Closing on a missing id would shut the calendar under the user on every
    // debounced fetch — it re-binds to the re-issued entry instead.
    const instance = await mount();
    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    const openedAt = instance.getState().editingIdentified?.anchor;
    expect(openedAt).toBeDefined();

    const store = (instance as unknown as { store: { set: (p: unknown) => void } }).store;
    store.set({
      identifiedParams: instance
        .getState()
        .identifiedParams.map((p) => ({ ...p, id: `reissued-${p.id}` })),
    });

    const state = instance.getState();
    expect(state.editingIdentified).not.toBeNull();
    expect(state.editingIdentified?.anchor).toBe(openedAt);
    expect(state.activeFormatType).toBe("date");
    // Whatever id it now holds, it names a param that actually exists.
    expect(state.identifiedParams.some((p) => p.id === state.editingIdentified?.id)).toBe(true);

    instance.destroy();
  });

  it("re-binds to the right span when the same date appears twice", async () => {
    // Matching the re-issued entry by text alone rebinds to the FIRST span with
    // those words. Picking for the second would then hold the first's id while
    // the offsets still bound the second — and tapping the first chip would
    // no-op against that stale identity.
    const text = "Meet on september 5th and call back september 5th";
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          data: {
            raw_query: text,
            input: [
              { parameter: "text", text: "Meet on ", state: "completed" },
              {
                parameter: "travel_date",
                text: SPAN,
                state: "completed",
                source: "identified",
                type: { kind: "date", date_format: "YYYY-MM-DD" },
              },
              { parameter: "text", text: " and call back ", state: "completed" },
              {
                parameter: "travel_date",
                text: SPAN,
                state: "completed",
                source: "identified",
                type: { kind: "date", date_format: "YYYY-MM-DD" },
              },
            ],
            suggestions: [],
          },
          meta: { request_id: "dup", request_at: "2026-03-03T12:00:00Z" },
        } satisfies AutocompleteResponse),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(text);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(2));

    // Open the pick on the SECOND occurrence.
    const secondAnchor = text.indexOf(SPAN, text.indexOf(SPAN) + 1);
    instance.startEditingIdentified(instance.getState().identifiedParams[1].id);
    expect(instance.getState().editingIdentified?.anchor).toBe(secondAnchor);

    // Re-issue both ids the way a landing response does — same texts, same
    // order, new identities. Driven directly so the churn is guaranteed rather
    // than left to a debounced fetch that may not have landed yet.
    const store = (instance as unknown as { store: { set: (p: unknown) => void } }).store;
    store.set({
      identifiedParams: instance
        .getState()
        .identifiedParams.map((p, i) => ({ ...p, id: `reissued-${i}` })),
    });

    const state = instance.getState();
    // Still bound to the second span, by position — not silently moved to the first.
    expect(state.editingIdentified?.anchor).toBe(secondAnchor);
    expect(state.editingIdentified?.id).toBe("reissued-1");

    instance.destroy();
  });

  it("abandons the pick when the span it belongs to is dropped", async () => {
    // The other half: when the span genuinely goes — claimed by a completed
    // param, or edited away — the calendar must not stay open over a param
    // that no longer exists.
    const instance = await mount();
    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    expect(instance.getState().editingIdentified).not.toBeNull();

    // Drop the identified set the way a landing response would, with the span
    // no longer present.
    (instance as unknown as { store: { set: (p: unknown) => void } }).store.set({
      identifiedParams: [],
    });

    expect(instance.getState().editingIdentified).toBeNull();
    expect(instance.getState().activeFormatType).toBe("options");

    instance.destroy();
  });

  it("abandons the pick when the caret leaves the span", async () => {
    const instance = await mount();
    const param = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(param.id);
    expect(instance.getState().editingIdentified).not.toBeNull();

    instance.handleCaretMove(0);
    expect(instance.getState().editingIdentified).toBeNull();
    expect(instance.getState().activeFormatType).toBe("options");

    instance.destroy();
  });

  it("abandons the pick when the span is typed over", async () => {
    const instance = await mount();
    const param = instance.getState().identifiedParams[0];
    instance.startEditingIdentified(param.id);

    instance.handleTextChange(`${TEXT}x`);
    expect(instance.getState().editingIdentified).toBeNull();

    instance.destroy();
  });

  it("labels the pill over the open calendar with words, not the raw wire type", async () => {
    // The label the user actually sees first: it is on screen for as long as
    // the calendar is open over the span, before anything is committed. It was
    // built straight from the wire `type`, so it read `travel_date`.
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(identifiedResponse()),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    instance.setFocused(true);
    instance.handleTextChange(TEXT);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));
    // The pill bar renders skeletons while a request is in flight, so the real
    // pill only exists once the typing fetch has settled.
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);

    await vi.waitFor(() =>
      expect(el.querySelector(".magicx-aia-pill-bar .magicx-aia-pill")?.textContent).toBe(
        "travel date",
      ),
    );

    instance.destroy();
  });

  it("labels the committed param with words, not the raw wire type", async () => {
    // Re-editing that param puts this string in the dropdown's pill bar (all
    // three packages read `suggestionPlaceholder` for it). A span the user
    // wrote has no source suggestion to borrow a readable phrase from, so the
    // wire type is read back into words rather than shown raw.
    const instance = await mount();
    instance.startEditingIdentified(instance.getState().identifiedParams[0].id);
    const cell = instance.getState().filteredOptions.find((o) => cellIso(o) === "2026-09-05");
    if (!cell) throw new Error("no 5th");
    instance.selectOption(cell);

    expect(instance.getState().completedParams[0].suggestionPlaceholder).toBe("travel date");

    instance.destroy();
  });

  it("falls back to the raw type when there are no words to read", () => {
    expect(identifiedParamLabel("travel_date")).toBe("travel date");
    expect(identifiedParamLabel("travelDate")).toBe("travel date");
    // `tokenize` keeps ASCII alphanumerics only, so a type written in another
    // script leaves nothing behind — a blank pill label would be worse.
    expect(identifiedParamLabel("\u65e5\u4ed8")).toBe("\u65e5\u4ed8");
  });
});
