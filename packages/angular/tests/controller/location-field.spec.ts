import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { LOCATION_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

const DESTINATION: Suggestion = {
  parameter: "destination",
  text: "destination",
  required: true,
  type: { kind: "location" },
  options: [],
};

const RESPONSE: AutocompleteResponse = {
  data: { raw_query: "", input: [], suggestions: [DESTINATION] },
  meta: { request_id: "loc-1", request_at: "2026-11-10T12:00:00Z" },
};

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("AIAutocompleteController — location search", () => {
  let locationQueries: string[];

  beforeEach(() => {
    locationQueries = [];
    const { fetchSpy } = installFetchStub();
    fetchSpy.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/locations/autocomplete")) {
        locationQueries.push(JSON.parse(String(init?.body)).query);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            places: [{ id: "p-seattle", name: "Seattle", secondary: "WA, USA" }],
          }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => RESPONSE });
    });
  });

  afterEach(() => jest.clearAllMocks());

  function makeController() {
    return new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    });
  }

  it("passes `locationSearch: false` through: the field takes typed text only", async () => {
    const controller = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      locationSearch: false,
    });
    await settle();
    const dd = await firstValueFrom(controller.dropdown$);
    expect(dd.locationView?.status).toBe("unavailable");
    controller.setLocationQuery("sea");
    await new Promise((r) => setTimeout(r, 300));
    expect(locationQueries).toEqual([]);
    controller.destroy();
  });

  it("flows the location field through dropdown$, searches, and answers", async () => {
    const controller = makeController();
    await settle();

    let dd = await firstValueFrom(controller.dropdown$);
    expect(dd.formatType).toBe("location");
    expect(dd.locationView).toEqual({ query: "", places: [], status: "idle", highlighted: -1 });

    controller.setLocationQuery("sea");
    await new Promise((r) => setTimeout(r, 300));
    await settle();
    expect(locationQueries).toEqual(["sea"]);
    dd = await firstValueFrom(controller.dropdown$);
    expect(dd.locationView?.places).toEqual([
      { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
    ]);

    controller.setLocationFieldFocused(true);
    dd = await firstValueFrom(controller.dropdown$);
    expect(dd.isFocused).toBe(true);

    controller.commitLocation();
    const state = await firstValueFrom(controller.state$);
    expect(state.completedParams[0]?.text).toBe("Seattle, WA");
    expect(state.completedParams[0]?.metadata?.[LOCATION_META_KEY]).toEqual({
      id: "p-seattle",
      name: "Seattle",
    });

    controller.destroy();
  });
});
