import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { LOCATION_META_KEY, locationQueryFromTyped } from "../../src/location/location";
import { renderLocationField } from "../../src/render/renderLocationField";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { uiStringsFor } from "../../src/utils/uiStrings";
import { server } from "../mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const LOCATIONS = "https://api.ai-autocomplete.com/api/locations/autocomplete";

/** A location parameter with nothing behind it: the server sends no options. */
const DESTINATION: Suggestion = {
  parameter: "destination",
  text: "destination",
  required: true,
  type: { kind: "location" },
  options: [],
};

const NEXT: Suggestion = {
  parameter: "travelers",
  text: "travelers",
  required: true,
  options: [{ text: "2 adults", is_tappable: true, kind: null }],
};

const PLACES = [
  { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
  { id: "p-seaside", name: "Seaside", secondary: "OR, USA" },
];

interface SuggestBody {
  data: { completed_params?: Array<{ text?: string }> };
}
interface LocationBody {
  query: string;
  session_token: string;
  language: string;
}

/**
 * Serves the destination pill until it's answered, then moves on. The
 * location search answers every query with PLACES unless `places` says
 * otherwise; `capable: false` leaves out the old `meta.location_autocomplete`
 * flag, which the SDK no longer reads.
 */
function serve(
  opts: {
    suggestion?: Suggestion;
    capable?: boolean;
    places?: (query: string) => unknown;
    status?: number;
  } = {},
) {
  const suggestBodies: SuggestBody[] = [];
  const locationRequests: Array<{ body: LocationBody; auth: string | null }> = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as SuggestBody;
      suggestBodies.push(body);
      const answered = (body.data.completed_params ?? []).length > 0;
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions: [answered ? NEXT : (opts.suggestion ?? DESTINATION)],
        },
        meta: {
          request_id: "loc-1",
          request_at: "2026-11-10T12:00:00Z",
          ...(opts.capable === false ? {} : { location_autocomplete: true }),
        },
      };
      return HttpResponse.json(response);
    }),
    http.post(LOCATIONS, async ({ request }) => {
      const body = (await request.json()) as LocationBody;
      locationRequests.push({ body, auth: request.headers.get("Authorization") });
      if (opts.status && opts.status !== 200)
        return new HttpResponse(null, { status: opts.status });
      return HttpResponse.json({ places: opts.places ? opts.places(body.query) : PLACES });
    }),
  );
  return { suggestBodies, locationRequests };
}

async function openLocation(extra: Record<string, unknown> = {}) {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
    ...extra,
  });
  await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
  instance.setFocused(true);
  instance.handleCaretMove(0);
  return instance;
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

describe("location search in the core", () => {
  it("answers a location parameter without options with the search field", async () => {
    serve();
    const instance = await openLocation();
    const state = instance.getState();
    expect(state.locationView).toEqual({ query: "", places: [], status: "idle", highlighted: -1 });
    expect(state.filteredOptions).toEqual([]);
    // Nothing to list yet, and the panel still stays up for the field.
    expect(state.isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("leaves a location parameter that has options to its options", async () => {
    serve({
      suggestion: {
        ...DESTINATION,
        options: [
          { text: "Seattle", is_tappable: true, kind: null },
          { text: "Portland", is_tappable: true, kind: null },
        ],
      },
    });
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
    });
    await vi.waitFor(() => expect(instance.getState().suggestions).toHaveLength(1));
    const state = instance.getState();
    expect(state.activeFormatType).toBe("options");
    expect(state.locationView).toBeNull();
    expect(state.filteredOptions.map((o) => o.text)).toEqual(["Seattle", "Portland"]);
    instance.destroy();
  });

  it("searches the server as the user types, then answers with the picked place", async () => {
    const { locationRequests, suggestBodies } = serve({
      suggestion: { ...DESTINATION, lead_in: "to" },
    });
    const instance = await openLocation();

    instance.setLocationQuery("sea");
    expect(instance.getState().locationView?.status).toBe("loading");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));

    expect(locationRequests).toHaveLength(1);
    expect(locationRequests[0].body.query).toBe("sea");
    expect(locationRequests[0].body.session_token).toEqual(expect.any(String));
    expect(locationRequests[0].body.language).toEqual(expect.any(String));
    expect(locationRequests[0].auth).toBe("Bearer test");
    const view = instance.getState().locationView;
    expect(view?.places).toEqual(PLACES);
    // The first place is ready for Enter.
    expect(view?.highlighted).toBe(0);

    instance.moveLocationHighlight(1);
    expect(instance.getState().locationView?.highlighted).toBe(1);
    instance.moveLocationHighlight(1);
    expect(instance.getState().locationView?.highlighted).toBe(0);

    instance.commitLocation();
    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0].parameter).toBe("destination");
    expect(state.completedParams[0].text).toBe("Seattle, WA");
    expect(state.completedParams[0].metadata?.[LOCATION_META_KEY]).toEqual({
      id: "p-seattle",
      name: "Seattle",
    });
    // The lead-in comes along, as it does for the other pickers.
    expect(state.text).toBe("To Seattle, WA ");
    // Answering moves on, conditioned on the place.
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    expect(suggestBodies[suggestBodies.length - 1].data.completed_params?.[0].text).toBe(
      "Seattle, WA",
    );
    expect(instance.getState().locationView).toBeNull();
    instance.destroy();
  });

  it("answers a tapped row with that place", async () => {
    serve();
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    instance.commitLocation(1);
    expect(instance.getState().completedParams[0].text).toBe("Seaside, OR");
    instance.destroy();
  });

  it("asks once per pause in typing, and only for phrases long enough", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();

    instance.setLocationQuery("s");
    expect(instance.getState().locationView?.status).toBe("idle");
    instance.setLocationQuery("se");
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    expect(locationRequests.map((r) => r.body.query)).toEqual(["sea"]);
    instance.destroy();
  });

  it("keeps one session token across a pill's searches, and starts a new one after an answer", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(1));
    instance.setLocationQuery("seat");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(2));
    expect(locationRequests[1].body.session_token).toBe(locationRequests[0].body.session_token);
    instance.destroy();
  });

  it("never lets a search for an older phrase land", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(SUGGEST, () =>
        HttpResponse.json({
          data: { raw_query: "", input: [], suggestions: [DESTINATION] },
          meta: { request_id: "x", request_at: "", location_autocomplete: true },
        } satisfies AutocompleteResponse),
      ),
      http.post(LOCATIONS, async ({ request }) => {
        const { query } = (await request.json()) as LocationBody;
        if (query === "sea") await gate;
        return HttpResponse.json({
          places: [{ id: `p-${query}`, name: query === "sea" ? "Seattle" : "Portland" }],
        });
      }),
    );
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    // Let the first search go out, then type on.
    await new Promise((r) => setTimeout(r, 300));
    instance.setLocationQuery("port");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    release?.();
    await new Promise((r) => setTimeout(r, 50));
    expect(instance.getState().locationView?.places.map((p) => p.name)).toEqual(["Portland"]);
    instance.destroy();
  });

  it("answers with the typed text when nothing is highlighted", async () => {
    serve({ places: () => [] });
    const instance = await openLocation();
    instance.setLocationQuery("Middle of nowhere");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    expect(instance.getState().locationView?.places).toEqual([]);
    instance.commitLocation();
    const param = instance.getState().completedParams[0];
    expect(param.text).toBe("Middle of nowhere");
    expect(param.metadata?.[LOCATION_META_KEY]).toBeUndefined();
    instance.destroy();
  });

  it("falls back to typed text when the search fails, and tries again on the next phrase", async () => {
    const { locationRequests } = serve({ status: 502 });
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("error"));
    // Only a 404 means the server has no search; anything else is one failure.
    instance.setLocationQuery("seat");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(2));
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("error"));
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("error"));
    instance.commitLocation();
    // Typed as written (capitalized only because it starts the input).
    expect(instance.getState().completedParams[0].text).toBe("Sea");
    instance.destroy();
  });

  it("calls the search route directly, with no signal from /suggest", async () => {
    // The server's /suggest responses say nothing about the location search.
    const { locationRequests } = serve({ capable: false });
    const instance = await openLocation();
    expect(instance.getState().locationView?.status).toBe("idle");
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    expect(locationRequests).toHaveLength(1);
    instance.destroy();
  });

  it("stops asking once the route answers 404, and takes typed text from then on", async () => {
    // A server without the location search route: one wasted request at most.
    const { locationRequests } = serve({ status: 404 });
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("unavailable"));
    expect(locationRequests).toHaveLength(1);
    instance.setLocationQuery("seat");
    await new Promise((r) => setTimeout(r, 350));
    expect(locationRequests).toHaveLength(1);
    expect(instance.getState().locationView?.status).toBe("unavailable");
    instance.setLocationQuery("sea");
    instance.commitLocation();
    // Typed as written (capitalized only because it starts the input).
    expect(instance.getState().completedParams[0].text).toBe("Sea");
    instance.destroy();
  });

  it("takes typed text only when the consumer turns the search off", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation({ locationSearch: false });
    expect(instance.getState().locationView?.status).toBe("unavailable");
    instance.setLocationQuery("sea");
    await new Promise((r) => setTimeout(r, 350));
    expect(locationRequests).toHaveLength(0);
    instance.commitLocation();
    expect(instance.getState().completedParams[0].text).toBe("Sea");
    instance.destroy();
  });

  it("gives way to the consumer's option override for the parameter", async () => {
    const { locationRequests } = serve();
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
      optionOverrides: {
        destination: () => [
          { text: "Downtown branch", is_tappable: true, kind: null },
          { text: "Airport branch", is_tappable: true, kind: null },
        ],
      },
    });
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual([
        "Downtown branch",
        "Airport branch",
      ]),
    );
    expect(instance.getState().activeFormatType).toBe("options");
    expect(instance.getState().locationView).toBeNull();
    instance.setLocationQuery("sea");
    await new Promise((r) => setTimeout(r, 350));
    expect(locationRequests).toHaveLength(0);
    instance.destroy();
  });

  it("answers from the consumer's override even when the server sent options", async () => {
    // The rule: server options → options; no options → search field; an
    // override for the parameter → the override's options, either way.
    serve({
      suggestion: {
        ...DESTINATION,
        options: [{ text: "Lisbon", is_tappable: true, kind: null }],
      },
    });
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
      optionOverrides: {
        destination: () => [{ text: "Downtown branch", is_tappable: true, kind: null }],
      },
    });
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Downtown branch"]),
    );
    expect(instance.getState().activeFormatType).toBe("options");
    expect(instance.getState().locationView).toBeNull();
    instance.destroy();
  });

  it("types no lead-in before an override option on a location parameter", async () => {
    // Regression: the lead-in check asked the suggestion's own format, which
    // is still "location", not the derived one the override turned into
    // "options" — so "Downtown branch" came out as "in Downtown branch".
    serve({ suggestion: { ...DESTINATION, lead_in: "in" } });
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
      optionOverrides: {
        destination: () => [{ text: "Downtown branch", is_tappable: true, kind: null }],
      },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(1));
    instance.selectOption(instance.getState().filteredOptions[0]);
    expect(instance.getState().text.trim()).toBe("Downtown branch");
    instance.destroy();
  });

  it("drops the search once a place is committed, so the same key opens empty", async () => {
    // Regression: the answered search stayed in the store under its key; the
    // server suggesting the same parameter again re-opened the field on the
    // old phrase with its old places highlighted, ready to commit again.
    serve();
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    instance.commitLocation();
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().locationSearch).toBeNull();
    instance.destroy();
  });

  it("does nothing on commit with neither a place nor text", async () => {
    serve();
    const instance = await openLocation();
    instance.commitLocation();
    expect(instance.getState().completedParams).toHaveLength(0);
    instance.destroy();
  });

  it("re-opens a location answer on its search field, filled with the answer", async () => {
    serve();
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    instance.commitLocation();
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));

    const param = instance.getState().completedParams[0];
    instance.startEditingParam(param.id);
    expect(instance.getState().activeFormatType).toBe("location");
    expect(instance.getState().locationView?.query).toBe("Seattle, WA");
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("keeps the panel open, and the widget focused, while focus is in the field", async () => {
    serve();
    const instance = await openLocation();
    const onBlur = vi.fn();
    instance.on("blur", onBlur);

    // The field claims focus first, then the input blurs.
    instance.setLocationFieldFocused(true);
    instance.setFocused(false);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(onBlur).not.toHaveBeenCalled();

    instance.setLocationFieldFocused(false);
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(onBlur).toHaveBeenCalledTimes(1);
    instance.destroy();
  });
});

describe("locationQueryFromTyped", () => {
  it.each([
    ["paris", "paris"],
    ["going to paris", "paris"],
    ["  to paris  ", "paris"],
    ["going to paris,", "paris"],
    ["to san ,", ""],
    ["to san fran", "san fran"],
    ["flying to New York", "New York"],
    ["to St. Louis", "St. Louis"],
    ["to las vegas", "las vegas"],
    ["miami beach", "miami beach"],
    ["off to Salt Lake City", "Salt Lake City"],
    ["flying to new york city", "new york city"],
    ["to the beach", "beach"],
    ["dropping off in", ""],
    ["dropping off", ""],
    ["pick up at", ""],
    ["fly to", ""],
    ["dropping off in Austin", "Austin"],
    ["back in the city", "city"],
    ["", ""],
    ["   ", ""],
  ])("%j → %j", (typed, expected) => {
    expect(locationQueryFromTyped(typed)).toBe(expected);
  });
});

describe("typing in the input feeds the location search", () => {
  /** A keystroke as the input delivers it: the text, then the caret after it. */
  const typeInto = (instance: AIAutocomplete, text: string, caret = text.length) => {
    instance.handleTextChange(text);
    instance.handleCaretMove(caret);
  };

  describe("a space after an exact match picks the top place", () => {
    const AIRPORT = [
      { id: "p-sfo", name: "San Francisco International Airport (SFO)", secondary: "CA, USA" },
      { id: "p-sforza", name: "Sforzacosta", secondary: "Italy" },
    ];
    const typedThenDone = async (instance: AIAutocomplete, text: string) => {
      typeInto(instance, text);
      await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    };

    it("picks the top place when its name is exactly what was typed", async () => {
      serve();
      const instance = await openLocation();
      await typedThenDone(instance, "going to seattle");
      typeInto(instance, "going to seattle ");
      expect(instance.getState().completedParams[0]?.text).toBe("Seattle, WA");
      instance.destroy();
    });

    it("leaves the caret after the picked place, as a tap does", async () => {
      serve();
      const instance = await openLocation();
      await typedThenDone(instance, "going to seattle");
      // The editors report the caret where the space went, after the change.
      instance.handleTextChange("going to seattle ");
      instance.handleCaretAfterInput("going to seattle ".length);
      const state = instance.getState();
      expect(state.completedParams[0]?.text).toBe("Seattle, WA");
      expect(state.caretOffset).toBe(state.text.length);
      expect(state.isDropdownOpen).toBe(true);
      instance.destroy();
    });

    it("ignores capitals and accents", async () => {
      serve({ places: () => [{ id: "p-mal", name: "Málaga", secondary: "Spain" }] });
      const instance = await openLocation();
      await typedThenDone(instance, "to MALAGA");
      typeInto(instance, "to MALAGA ");
      expect(instance.getState().completedParams[0]?.text).toBe("Málaga, Spain");
      // The words that named the place give way to it, as they do for "seattle".
      expect(instance.getState().text).toBe("to Málaga, Spain ");
      instance.destroy();
    });

    it("picks the top place when the typed words are what its brackets hold", async () => {
      serve({ places: () => AIRPORT });
      const instance = await openLocation();
      await typedThenDone(instance, "car to sfo");
      typeInto(instance, "car to sfo ");
      expect(instance.getState().completedParams[0]?.text).toBe(
        "San Francisco International Airport (SFO), CA",
      );
      expect(instance.getState().text).toBe(
        "car to San Francisco International Airport (SFO), CA ",
      );
      instance.destroy();
    });

    it("replaces the words that name a place when its row is tapped", async () => {
      serve({ places: () => AIRPORT });
      const instance = await openLocation();
      await typedThenDone(instance, "car to sfo");
      instance.commitLocation(0);
      expect(instance.getState().text).toBe(
        "car to San Francisco International Airport (SFO), CA ",
      );
      instance.destroy();
    });

    it("keeps typing when the top place only starts with the words", async () => {
      serve();
      const instance = await openLocation();
      await typedThenDone(instance, "going to sea");
      typeInto(instance, "going to sea ");
      expect(instance.getState().completedParams).toEqual([]);
      expect(instance.getState().text).toBe("going to sea ");
      instance.destroy();
    });

    it("keeps typing when the answered search was for longer words since cut back", async () => {
      serve();
      const instance = await openLocation();
      await typedThenDone(instance, "seattle");
      typeInto(instance, "s");
      typeInto(instance, "s ");
      expect(instance.getState().completedParams).toEqual([]);
      expect(instance.getState().text).toBe("s ");
      instance.destroy();
    });

    it("keeps typing while the field is not on screen", async () => {
      serve();
      const instance = await openLocation({ dropdownTrigger: "manual" });
      instance.setLocationQuery("seattle");
      await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
      expect(instance.getState().isDropdownOpen).toBe(false);
      typeInto(instance, "going to seattle");
      typeInto(instance, "going to seattle ");
      expect(instance.getState().completedParams).toEqual([]);
      expect(instance.getState().text).toBe("going to seattle ");
      instance.destroy();
    });

    it("keeps typing while the search for the words is still loading", async () => {
      serve();
      const instance = await openLocation();
      typeInto(instance, "going to seattle");
      typeInto(instance, "going to seattle ");
      expect(instance.getState().completedParams).toEqual([]);
      instance.destroy();
    });
  });

  it("searches only the last word of what was typed", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    typeInto(instance, "going to paris");
    expect(instance.getState().locationView?.query).toBe("paris");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(1));
    expect(locationRequests[0].body.query).toBe("paris");
    instance.destroy();
  });

  it("keeps a place-name start word with the last word", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    typeInto(instance, "to san fran");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(1));
    expect(locationRequests[0].body.query).toBe("san fran");
    instance.destroy();
  });

  it("keeps the word before a place-name end word", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    typeInto(instance, "miami beach");
    await vi.waitFor(() => expect(locationRequests).toHaveLength(1));
    expect(locationRequests[0].body.query).toBe("miami beach");
    instance.destroy();
  });

  it("keeps the place name when a /suggest response lands between keystrokes", async () => {
    const { suggestBodies, locationRequests } = serve();
    const instance = await openLocation();
    const queries: string[] = [];
    const phrase = "going to paris";
    for (let i = 1; i <= phrase.length; i++) {
      const sent = suggestBodies.length;
      typeInto(instance, phrase.slice(0, i));
      queries.push(instance.getState().locationView?.query ?? "");
      // Let any /suggest this keystroke fired answer before the next one.
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (suggestBodies.length > sent) {
        await vi.waitFor(() => expect(instance.getState().filterBase).toBe(i));
      }
    }
    // The responses moved the filter base along with the text.
    expect(suggestBodies.length).toBeGreaterThan(1);
    expect(queries.at(-1)).toBe("paris");
    // Once a word was searched, the field was never cleared.
    expect(queries.slice(queries.findIndex(Boolean))).not.toContain("");
    await vi.waitFor(() => expect(locationRequests.at(-1)?.body.query).toBe("paris"));
    instance.destroy();
  }, 15_000);

  it("does not search words the server recognized as another parameter", async () => {
    const locationQueries: string[] = [];
    server.use(
      http.post(SUGGEST, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query?: string } };
        const dated = (body.data.raw_query ?? "").includes("27th");
        const response: AutocompleteResponse = {
          data: {
            raw_query: "",
            input: dated
              ? [
                  {
                    parameter: "pickup_date",
                    text: "27th",
                    state: "completed",
                    source: "identified",
                  },
                ]
              : [],
            suggestions: [dated ? DESTINATION : NEXT],
          },
          meta: { request_id: "loc-3", request_at: "2026-11-10T12:00:00Z" },
        };
        return HttpResponse.json(response);
      }),
      http.post(LOCATIONS, async ({ request }) => {
        locationQueries.push(((await request.json()) as LocationBody).query);
        return HttpResponse.json({ places: PLACES });
      }),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    instance.setFocused(true);
    typeInto(instance, "book a car on the 27th");
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(instance.getState().locationView?.query).toBe("");
    expect(locationQueries).toEqual([]);
    instance.destroy();
  });

  it("still searches a place the server recognized as the asked parameter", async () => {
    const locationQueries: string[] = [];
    server.use(
      http.post(SUGGEST, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query?: string } };
        const typed = (body.data.raw_query ?? "").includes("paris");
        const response: AutocompleteResponse = {
          data: {
            raw_query: "",
            input: typed
              ? [
                  {
                    parameter: DESTINATION.parameter,
                    text: "paris",
                    state: "completed",
                    source: "identified",
                  },
                ]
              : [],
            suggestions: [typed ? DESTINATION : NEXT],
          },
          meta: { request_id: "loc-4", request_at: "2026-11-10T12:00:00Z" },
        };
        return HttpResponse.json(response);
      }),
      http.post(LOCATIONS, async ({ request }) => {
        locationQueries.push(((await request.json()) as LocationBody).query);
        return HttpResponse.json({ places: PLACES });
      }),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    instance.setFocused(true);
    typeInto(instance, "going to paris");
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    await vi.waitFor(() => expect(locationQueries).toEqual(["paris"]));
    instance.destroy();
  });

  it("searches the place already typed when the location question arrives after it", async () => {
    const locationQueries: string[] = [];
    server.use(
      http.post(SUGGEST, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query?: string } };
        const typed = (body.data.raw_query ?? "").includes("paris");
        const response: AutocompleteResponse = {
          data: { raw_query: "", input: [], suggestions: [typed ? DESTINATION : NEXT] },
          meta: { request_id: "loc-2", request_at: "2026-11-10T12:00:00Z" },
        };
        return HttpResponse.json(response);
      }),
      http.post(LOCATIONS, async ({ request }) => {
        locationQueries.push(((await request.json()) as LocationBody).query);
        return HttpResponse.json({ places: PLACES });
      }),
    );
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
    });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    instance.setFocused(true);
    typeInto(instance, "going to paris");
    expect(instance.getState().locationView).toBeNull();
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    expect(instance.getState().locationView?.query).toBe("paris");
    await vi.waitFor(() => expect(locationQueries).toEqual(["paris"]));
    instance.destroy();
  });

  it("searches nothing while the panel is closed", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation({ dropdownTrigger: "manual" });
    expect(instance.getState().isDropdownOpen).toBe(false);
    typeInto(instance, "going to paris");
    expect(instance.getState().locationView?.query).toBe("");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(locationRequests).toHaveLength(0);
    instance.destroy();
  });

  it("searches a retyped answer whole when the question comes back", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    instance.setLocationQuery("sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    instance.commitLocation();
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    instance.startEditingParam(instance.getState().completedParams[0].id);
    // Typing over a location chip leaves the re-edit; the server asks again.
    typeInto(instance, "New York City");
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    expect(instance.getState().locationView?.query).toBe("New York City");
    await vi.waitFor(() => expect(locationRequests.at(-1)?.body.query).toBe("New York City"));
    instance.destroy();
  });

  it("keeps a search typed in the field when the panel reopens on the same text", async () => {
    serve();
    const instance = await openLocation();
    typeInto(instance, "going to paris");
    instance.setLocationFieldFocused(true);
    instance.setLocationQuery("seattle");
    instance.setLocationFieldFocused(false);
    instance.handleCaretMove(0);
    expect(instance.getState().isDropdownOpen).toBe(false);
    instance.handleCaretMove("going to paris".length);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().locationView?.query).toBe("seattle");
    instance.destroy();
  });

  it("clears the search it put in the field once those words are deleted", async () => {
    const { locationRequests } = serve();
    const instance = await openLocation();
    typeInto(instance, "fr");
    await vi.waitFor(() =>
      expect(instance.getState().locationView?.places.length).toBeGreaterThan(0),
    );
    typeInto(instance, "");
    expect(instance.getState().locationView?.query).toBe("");
    expect(instance.getState().locationView?.places).toEqual([]);
    expect(locationRequests).toHaveLength(1);
    instance.destroy();
  });

  it("clears the search it put in the field when joining words are all that is left", async () => {
    serve();
    const instance = await openLocation();
    typeInto(instance, "driving to fre");
    expect(instance.getState().locationView?.query).toBe("fre");
    typeInto(instance, "driving to ");
    expect(instance.getState().locationView?.query).toBe("");
    expect(instance.getState().locationView?.places).toEqual([]);
    instance.destroy();
  });

  it("keeps the search it put in the field while the words are only shortened", async () => {
    serve();
    const instance = await openLocation();
    typeInto(instance, "going to paris");
    typeInto(instance, "going to p");
    expect(instance.getState().locationView?.query).toBe("paris");
    instance.destroy();
  });

  it("never clears a search typed in the field when the input holds no place", async () => {
    serve();
    const instance = await openLocation();
    instance.setLocationFieldFocused(true);
    instance.setLocationQuery("seattle");
    instance.setLocationFieldFocused(false);
    typeInto(instance, " ");
    expect(instance.getState().locationView?.query).toBe("seattle");
    // One letter is too short to search, so it leaves the field alone too.
    typeInto(instance, "p");
    expect(instance.getState().locationView?.query).toBe("seattle");
    instance.destroy();
  });

  it("leaves the field alone while the user types in it", async () => {
    serve();
    const instance = await openLocation();
    instance.setLocationFieldFocused(true);
    instance.setLocationQuery("seattle");
    typeInto(instance, "going to paris");
    expect(instance.getState().locationView?.query).toBe("seattle");
    instance.destroy();
  });

  it("answers with the place the input's words found", async () => {
    serve();
    const instance = await openLocation();
    typeInto(instance, "going to sea");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    instance.commitLocation();
    expect(instance.getState().completedParams[0]?.text).toBe("Seattle, WA");
    instance.destroy();
  });
});

describe("location search in the rendered dropdown (Tier 1)", () => {
  async function mount(opts: Record<string, unknown> = {}) {
    const requests = serve();
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, ...opts });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    return { el, instance, ...requests };
  }

  const field = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>("[data-aia-location-input]") as HTMLInputElement;
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const key = (target: HTMLElement, k: string) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  /** A click into the field, the way the user now gets there: it never takes focus by itself. */
  const focusField = (el: HTMLElement) => {
    const input = field(el);
    input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    input.focus();
  };

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("leaves focus in the input, then searches as the user types and Enter answers", async () => {
    const { el, instance } = await mount();
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    // The field opened while the input had focus (autoFocus); the caret stays put.
    await new Promise((r) => setTimeout(r, 30));
    expect(document.activeElement).toBe(editor);
    expect(instance.getState().locationFieldFocused).toBe(false);
    focusField(el);
    expect(document.activeElement).toBe(field(el));
    expect(el.querySelector(".magicx-aia-dropdown--visible")).not.toBeNull();
    expect(el.querySelector(".magicx-aia-option")).toBeNull();

    type(field(el), "sea");
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-location-row]")).toHaveLength(2));
    const first = el.querySelector("[data-aia-location-row]");
    expect(first?.textContent).toContain("Seattle");
    expect(first?.classList.contains("magicx-aia-location-row--highlighted")).toBe(true);
    expect(field(el).getAttribute("aria-activedescendant")).toBe(first?.id);

    key(field(el), "ArrowDown");
    // Tier 1 renders in batches, so the highlight shows on the next frame.
    await vi.waitFor(() =>
      expect(
        el
          .querySelectorAll("[data-aia-location-row]")[1]
          ?.classList.contains("magicx-aia-location-row--highlighted"),
      ).toBe(true),
    );
    key(field(el), "Enter");
    expect(instance.getState().completedParams[0]?.text).toBe("Seaside, OR");
    // Focus went back to the input before the field went away…
    expect(document.activeElement).toBe(editor);
    // …and stays there through the press window, while the answered field is
    // still on screen (regression: it took focus back, then vanished with it).
    await new Promise((r) => setTimeout(r, 100));
    expect(document.activeElement).toBe(editor);
    instance.destroy();
  });

  it("answers a tapped result", async () => {
    const { el, instance } = await mount();
    instance.setFocused(true);
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    type(field(el), "sea");
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-location-row]")).toHaveLength(2));
    el.querySelectorAll<HTMLElement>("[data-aia-location-row]")[1].click();
    expect(instance.getState().completedParams[0]?.text).toBe("Seaside, OR");
    instance.destroy();
  });

  it("says Enter will use the typed text when nothing was found", async () => {
    server.resetHandlers();
    serve({ places: () => [] });
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    instance.setFocused(true);
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    type(field(el), "zzz");
    await vi.waitFor(() => expect(el.querySelector("[data-aia-location-note]")).not.toBeNull());
    expect(el.querySelector("[data-aia-location-note]")?.textContent).toContain("No places found");
    expect(el.querySelector("[data-aia-location-note]")?.textContent).toContain("Press Enter");
    instance.destroy();
  });

  it("Escape hands focus back to the input and keeps the panel up", async () => {
    const { el, instance } = await mount();
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    key(field(el), "Escape");
    expect(document.activeElement).toBe(editor);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().completedParams).toHaveLength(0);
    // And it stays in the input: the field doesn't pull focus back.
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(editor);
    instance.destroy();
  });

  it("Escape hands focus back after the field was reached by Tab, not a click", async () => {
    const { el, instance } = await mount();
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    editor.focus();
    // Tab: focus moves with no mousedown first.
    field(el).focus();
    expect(document.activeElement).toBe(field(el));
    key(field(el), "Escape");
    expect(document.activeElement).toBe(editor);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("stays in the input when the user comes back to the widget", async () => {
    const { el, instance } = await mount();
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    key(field(el), "Escape");
    // Leave the widget entirely, then come back to the input.
    editor.blur();
    await new Promise((r) => setTimeout(r, 20));
    editor.focus();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(editor);
    instance.destroy();
  });

  it("moves focus into the field, answer selected, when a saved place is edited again", async () => {
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    type(field(el), "sea");
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-location-row]")).toHaveLength(2));
    key(field(el), "Enter");
    const param = instance.getState().completedParams[0];
    expect(param?.text).toBe("Seattle, WA");
    await new Promise((r) => setTimeout(r, 100));
    instance.startEditingParam(param.id);
    await vi.waitFor(() => expect(document.activeElement).toBe(field(el)));
    await vi.waitFor(() => {
      expect(field(el).selectionStart).toBe(0);
      expect(field(el).selectionEnd).toBe("Seattle, WA".length);
    });
    instance.destroy();
  });

  it("keeps focus in the field when the tap that opened it ends on the input wrapper", async () => {
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    // The click that ends a chip tap bubbles to the wrapper, which focuses the
    // editor for clicks elsewhere in it (regression: it took focus back).
    el.querySelector<HTMLElement>("[data-aia-input]")?.click();
    expect(document.activeElement).toBe(field(el));
    instance.destroy();
  });

  it("leaves Tab to the browser, so the keyboard can move on past the field", async () => {
    // Regression: Tab was cancelled and sent focus back to the input, whose
    // next tab stop is the field again — a keyboard trap.
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    field(el).dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    instance.destroy();
  });

  it("claims the widget's focus for a press on the field's icon, not only its input", async () => {
    // Regression: only a press on the <input> itself claimed focus; a press on
    // the search icon focused the input via the label after the editor had
    // already blurred, flashing blur/focus and the panel.
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    // Back in the input, the field no longer claims the widget's focus.
    key(field(el), "Escape");
    expect(instance.getState().locationFieldFocused).toBe(false);
    const icon = el.querySelector(".magicx-aia-location-field svg") as SVGElement;
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    icon.dispatchEvent(press);
    expect(instance.getState().locationFieldFocused).toBe(true);
    // It stopped at the field, so the dropdown's guard didn't cancel the press.
    expect(press.defaultPrevented).toBe(false);
    instance.destroy();
  });

  it("releases its focus claim when focus() is refused", async () => {
    // Regression: the field told the core it held focus, then focus() did
    // nothing; no blur ever came, so the widget counted as focused for good.
    const spy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(() => {});
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    spy.mockRestore();
    expect(document.activeElement).not.toBe(field(el));
    expect(instance.getState().locationFieldFocused).toBe(false);
    instance.destroy();
  });

  it("keeps the result rows across renders that only move the highlight", async () => {
    // Regression: every render rebuilt every row, so a render between
    // mousedown and mouseup replaced the pressed row and lost the tap.
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    type(field(el), "sea");
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-location-row]")).toHaveLength(2));
    const before = Array.from(el.querySelectorAll("[data-aia-location-row]"));
    key(field(el), "ArrowDown");
    await vi.waitFor(() =>
      expect(before[1].classList.contains("magicx-aia-location-row--highlighted")).toBe(true),
    );
    expect(Array.from(el.querySelectorAll("[data-aia-location-row]"))).toEqual(before);
    instance.destroy();
  });

  it("works inside a shadow root: takes a click, keeps the caret, hands focus back", async () => {
    // Regression: every focus check read document.activeElement, which is the
    // host inside a shadow root — each keystroke re-selected the text (so the
    // next one replaced it) and Escape never handed focus back.
    serve();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const el = document.createElement("div");
    shadow.appendChild(el);
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("location"));
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    expect(shadow.activeElement).toBe(field(el));

    type(field(el), "s");
    field(el).setSelectionRange(1, 1);
    type(field(el), "se");
    field(el).setSelectionRange(2, 2);
    await new Promise((r) => setTimeout(r, 30));
    expect(field(el).selectionStart).toBe(2);
    expect(field(el).selectionEnd).toBe(2);

    key(field(el), "Escape");
    expect(shadow.activeElement).toBe(editor);
    expect(instance.getState().locationFieldFocused).toBe(false);
    // Don't leave focus inside a tree the next test's cleanup removes.
    editor.blur();
    instance.destroy();
  });

  it("lets the user click back into the input without the field taking focus back", async () => {
    // Regression: the field's blur made the widget briefly unfocused, a
    // render in that gap reset "declined", and the input's focus then read as
    // "came back to the widget" — the field took focus straight back. Driven
    // through renderLocationField directly, in the order a real click
    // produces renders (Tier 1's batching hides the in-between one in jsdom).
    const editor = document.createElement("div");
    editor.tabIndex = 0;
    const parent = document.createElement("div");
    document.body.append(editor, parent);
    editor.focus();
    const callbacks = {
      onLocationQuery: vi.fn(),
      onLocationMove: vi.fn(),
      onLocationCommit: vi.fn(),
      onLocationFocusChange: vi.fn(),
    };
    const view = { query: "", places: [], status: "idle" as const, highlighted: -1 };
    const draw = (inputFocused: boolean) =>
      renderLocationField(parent, view, uiStringsFor(), callbacks, {
        inputFocused,
        reediting: true,
      });
    draw(true);
    await Promise.resolve();
    expect(document.activeElement).toBe(field(parent));

    editor.focus();
    draw(false);
    await Promise.resolve();
    draw(true);
    await new Promise((r) => setTimeout(r, 20));
    draw(true);
    await Promise.resolve();
    expect(document.activeElement).toBe(editor);
  });

  it("takes focus on a re-edit that starts after the field was declined", async () => {
    // Regression: with two location questions in a row the field never goes
    // away, so an Escape on the first one left it declined, and tapping the
    // answer to edit it again did not move focus into the field.
    const editor = document.createElement("div");
    editor.tabIndex = 0;
    const parent = document.createElement("div");
    document.body.append(editor, parent);
    editor.focus();
    const callbacks = {
      onLocationQuery: vi.fn(),
      onLocationMove: vi.fn(),
      onLocationCommit: vi.fn(),
      onLocationFocusChange: vi.fn(),
    };
    const view = { query: "", places: [], status: "idle" as const, highlighted: -1 };
    const draw = (reediting: boolean) =>
      renderLocationField(parent, view, uiStringsFor(), callbacks, {
        inputFocused: true,
        reediting,
      });
    draw(false);
    await Promise.resolve();
    field(parent).focus();
    key(field(parent), "Escape");
    expect(document.activeElement).toBe(editor);

    draw(true);
    await Promise.resolve();
    expect(document.activeElement).toBe(field(parent));
  });

  it("draws the field above the footer", async () => {
    // Regression: the pickers weren't in the section order, so the field kept
    // the place it was first appended at — after a footer already on screen.
    const { el, instance } = await mount();
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    const stack = el.querySelector(".magicx-aia-dropdown .aia-stack") as HTMLElement;
    const order = Array.from(stack.children).map((c) =>
      c.hasAttribute("data-aia-location") ? "location" : c.className.split(" ")[0],
    );
    expect(order.indexOf("location")).toBeLessThan(order.indexOf("magicx-aia-footer"));
    instance.destroy();
  });

  it("puts the caret back where it was in the input when it hands focus back", async () => {
    // Regression: focus() on the contentEditable put the caret at its start
    // in Chrome, so the next keystroke landed before everything typed.
    const { el, instance } = await mount();
    const editor = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    await vi.waitFor(() => expect(field(el)).not.toBeNull());
    focusField(el);
    key(field(el), "Escape");
    expect(document.activeElement).toBe(editor);
    const range = document.getSelection()?.getRangeAt(0);
    expect(range && editor.contains(range.startContainer)).toBe(true);
    expect(range?.collapsed).toBe(true);
    instance.destroy();
  });

  it("doesn't pull focus onto a page the user wasn't typing in", async () => {
    const { el, instance } = await mount({ autoFocus: false });
    // The field is drawn (the panel is hidden, not torn down) but stays put.
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).not.toBe(field(el));
    instance.destroy();
  });
});
