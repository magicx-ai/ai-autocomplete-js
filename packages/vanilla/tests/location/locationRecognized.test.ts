import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const LOCATIONS = "https://api.ai-autocomplete.com/api/locations/autocomplete";

const location = (parameter: string, text: string): Suggestion => ({
  parameter,
  text,
  required: true,
  type: { kind: "location" },
  options: [],
});
const DESTINATION = location("destination", "Flight destination");
const ORIGIN = location("origin", "Leaving from");
const DATES: Suggestion = {
  parameter: "dates",
  text: "dates",
  required: true,
  options: [{ text: "this weekend", is_tappable: true, kind: null }],
};

const PLACES: Record<string, Array<{ id: string; name: string; secondary: string }>> = {
  paris: [
    { id: "p-paris", name: "Paris", secondary: "France" },
    { id: "p-paris-tx", name: "Paris", secondary: "TX, USA" },
  ],
  sfo: [
    { id: "p-sfo", name: "San Francisco International Airport (SFO)", secondary: "CA, USA" },
    { id: "p-sforza", name: "Sforzacosta", secondary: "Italy" },
  ],
};

interface SuggestBody {
  data: {
    raw_query?: string;
    completed_params?: Array<{ parameter?: string; text?: string }>;
  };
}

/**
 * A flight search as the server answers it: the destination is asked first;
 * once "paris" is typed it is recognized as the destination and the origin
 * is asked; once both are answered, the dates.
 */
function serveFlight() {
  const locationQueries: string[] = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as SuggestBody;
      const raw = body.data.raw_query ?? "";
      const answered = new Set((body.data.completed_params ?? []).map((p) => p.parameter));
      const recognized = raw.includes("paris") && !answered.has("destination");
      const destinationKnown = recognized || answered.has("destination");
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: recognized
            ? [
                {
                  parameter: "destination",
                  text: "paris",
                  state: "completed",
                  source: "identified",
                },
              ]
            : [],
          suggestions: [!destinationKnown ? DESTINATION : answered.has("origin") ? DATES : ORIGIN],
        },
        meta: { request_id: "loc-flight", request_at: "2026-11-10T12:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
    http.post(LOCATIONS, async ({ request }) => {
      const { query } = (await request.json()) as { query: string };
      locationQueries.push(query);
      return HttpResponse.json({ places: PLACES[query.toLowerCase()] ?? [] });
    }),
  );
  return { locationQueries };
}

const typeInto = (instance: AIAutocomplete, text: string) => {
  instance.handleTextChange(text);
  instance.handleCaretMove(text.length);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 450));

async function open(extra: Record<string, unknown> = {}) {
  const instance = new AIAutocomplete(document.createElement("div"), {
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

it("keeps a place recognized as another question's answer out of the open field", async () => {
  // "from sfo" while the destination is asked: the server reads sfo as the
  // origin, so the destination field searches nothing and the space makes
  // sfo the origin's chip rather than the destination's place.
  const locationQueries: string[] = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as SuggestBody;
      const recognized = (body.data.raw_query ?? "").includes("sfo");
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: recognized
            ? [{ parameter: "origin", text: "sfo", state: "completed", source: "identified" }]
            : [],
          suggestions: [DESTINATION],
        },
        meta: { request_id: "loc-origin", request_at: "2026-11-10T12:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
    http.post(LOCATIONS, async ({ request }) => {
      const { query } = (await request.json()) as { query: string };
      locationQueries.push(query);
      return HttpResponse.json({ places: PLACES[query.toLowerCase()] ?? [] });
    }),
  );
  const instance = await open({ commitOnWordEnd: true });
  typeInto(instance, "Book flight from sfo");
  await settle();
  await settle();
  typeInto(instance, "Book flight from sfo ");
  await settle();
  const state = instance.getState();
  expect(state.identifiedParams.map((p) => p.parameter)).toEqual(["origin"]);
  expect(state.completedParams).toEqual([]);
  expect(state.locationView?.query).toBe("");
  instance.destroy();
});

describe.each([
  ["as soon as it is recognized", {}],
  ["once the word ends", { commitOnWordEnd: true }],
])("a place recognized for one location question (%s)", (_name, extra) => {
  it("is not searched in the next location question's field", async () => {
    serveFlight();
    const instance = await open(extra);
    typeInto(instance, "Book flight to paris");
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("origin"),
    );
    await settle();
    typeInto(instance, "Book flight to paris ");
    await settle();
    expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("origin");
    expect(instance.getState().locationView?.query).toBe("");
    expect(instance.getState().locationView?.places).toEqual([]);
    instance.destroy();
  });

  it("leaves the next question to pick its own exact match on a space", async () => {
    serveFlight();
    const instance = await open(extra);
    typeInto(instance, "Book flight to paris");
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("origin"),
    );
    typeInto(instance, "Book flight to paris ");
    await settle();
    typeInto(instance, "Book flight to paris from sfo");
    await vi.waitFor(() => expect(instance.getState().locationView?.status).toBe("done"));
    await settle();
    typeInto(instance, instance.getState().text + " ");
    const origin = instance.getState().completedParams.find((p) => p.parameter === "origin");
    expect(origin?.text).toBe("San Francisco International Airport (SFO), CA");
    instance.destroy();
  });
});
