import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { APIConfig, AutocompleteResponse } from "../src/shared-types";
import { startingStateUrl } from "../src/utils/startingState";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const STARTING_STATE = "https://cdn.ai-autocomplete.com/api/starting-state/:productId";
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

const STARTING_STATE_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      { parameter: "placeholder", text: "Find", required: true, options: [] },
      {
        parameter: "style",
        text: "Style",
        required: true,
        options: [{ text: "leggings", is_tappable: true }],
      },
    ],
  },
  meta: { request_id: "", request_at: "", funnel_telemetry: true },
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

interface Traffic {
  suggestQueries: string[];
  startingStateUrls: string[];
}

function captureTraffic(startingState: () => Response): Traffic {
  const traffic: Traffic = { suggestQueries: [], startingStateUrls: [] };
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      traffic.suggestQueries.push(body.data.raw_query);
      return HttpResponse.json(MOCK_INITIAL_RESPONSE);
    }),
    http.get(STARTING_STATE, ({ request }) => {
      traffic.startingStateUrls.push(request.url);
      return startingState();
    }),
    http.get(`${STARTING_STATE}/:language`, ({ request }) => {
      traffic.startingStateUrls.push(request.url);
      return startingState();
    }),
  );
  return traffic;
}

function mount(productId?: string, language?: string): AIAutocomplete {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, productId, language });
}

function actionableParameters(instance: AIAutocomplete): string[] {
  return instance.getState().actionableSuggestions.map((s) => s.parameter);
}

describe("productId option", () => {
  it("reads the starting state from the product's URL instead of a suggestion request", async () => {
    const traffic = captureTraffic(() => HttpResponse.json(STARTING_STATE_RESPONSE));
    const instance = mount(PRODUCT_ID);

    await expect.poll(() => actionableParameters(instance)).toEqual(["style"]);
    // The browser language (jsdom's en-US) when none is configured.
    expect(traffic.startingStateUrls).toEqual([
      `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}/en`,
    ]);
    expect(traffic.suggestQueries).toEqual([]);
    instance.destroy();
  });

  it("learns from the starting state's meta that the server completes a typed word", async () => {
    captureTraffic(() =>
      HttpResponse.json({
        ...STARTING_STATE_RESPONSE,
        meta: { ...STARTING_STATE_RESPONSE.meta, traditional_autocomplete: true },
      }),
    );
    const instance = mount(PRODUCT_ID);

    await expect.poll(() => actionableParameters(instance)).toEqual(["style"]);
    expect(instance.getState().traditionalAutocomplete).toBe(true);
    instance.destroy();
  });

  it("reads it again, not a suggestion request, when the input is cleared", async () => {
    const traffic = captureTraffic(() => HttpResponse.json(STARTING_STATE_RESPONSE));
    const instance = mount(PRODUCT_ID);
    await expect.poll(() => traffic.startingStateUrls).toHaveLength(1);

    instance.setValue("zapatos");
    await expect.poll(() => traffic.suggestQueries).toEqual(["zapatos"]);
    instance.setValue("");

    await expect.poll(() => traffic.startingStateUrls).toHaveLength(2);
    expect(traffic.suggestQueries).toEqual(["zapatos"]);
    instance.destroy();
  });

  it("falls back to a suggestion request when the starting state cannot be read", async () => {
    for (const answer of [
      () => new HttpResponse(null, { status: 500 }),
      () => HttpResponse.json({}),
      () => HttpResponse.error(),
    ]) {
      const traffic = captureTraffic(answer);
      const instance = mount(PRODUCT_ID);

      await expect.poll(() => actionableParameters(instance)).toEqual(["task"]);
      expect(traffic.suggestQueries).toEqual([""]);
      instance.destroy();
      server.resetHandlers();
    }
  });

  it("falls back to a suggestion request when an older server rejects the regional code", async () => {
    const traffic = captureTraffic(() => new HttpResponse(null, { status: 404 }));
    const instance = mount(PRODUCT_ID, "zh-TW");

    await expect.poll(() => actionableParameters(instance)).toEqual(["task"]);
    expect(traffic.suggestQueries).toEqual([""]);
    expect(traffic.startingStateUrls).toEqual([
      `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}/zh-TW`,
    ]);
    instance.destroy();
  });

  it("reads the copy of the shopper's language", async () => {
    for (const [language, suffix] of [
      ["es-MX", "/es"],
      ["en-US", "/en"],
      ["zh-TW", "/zh-TW"],
      ["zh-Hant", "/zh-TW"],
    ] as const) {
      const traffic = captureTraffic(() => HttpResponse.json(STARTING_STATE_RESPONSE));
      const instance = mount(PRODUCT_ID, language);

      await expect.poll(() => actionableParameters(instance)).toEqual(["style"]);
      expect(traffic.startingStateUrls).toEqual([
        `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}${suffix}`,
      ]);
      expect(traffic.suggestQueries).toEqual([]);
      instance.destroy();
      server.resetHandlers();
    }
  });

  it("is a suggestion request like any other without a product id", async () => {
    const traffic = captureTraffic(() => HttpResponse.json(STARTING_STATE_RESPONSE));
    const instance = mount();

    await expect.poll(() => actionableParameters(instance)).toEqual(["task"]);
    expect(traffic.startingStateUrls).toEqual([]);
    expect(traffic.suggestQueries).toEqual([""]);
    instance.destroy();
  });
});

describe("startingStateUrl", () => {
  it("sends the registry's regional code for a language the registry keys with a region", () => {
    const base = `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}`;
    const cases: [string, string][] = [
      ["zh-TW", `${base}/zh-TW`],
      ["zh-tw", `${base}/zh-TW`],
      ["ZH-TW", `${base}/zh-TW`],
      ["zh_TW", `${base}/zh-TW`],
      ["zh_tw", `${base}/zh-TW`],
      // The script subtag wins over the region, as on the server.
      ["zh-Hant", `${base}/zh-TW`],
      ["zh_Hant", `${base}/zh-TW`],
      ["zh-hant", `${base}/zh-TW`],
      ["ZH-HANT", `${base}/zh-TW`],
      ["zh-Hant-TW", `${base}/zh-TW`],
      ["zh_Hant_TW", `${base}/zh-TW`],
      ["zh-hant-tw", `${base}/zh-TW`],
      ["zh-Hant-HK", `${base}/zh-TW`],
      ["zh-Hant-MO", `${base}/zh-TW`],
      ["zh-Hant-CN", `${base}/zh-TW`],
      ["zh-HK", `${base}/zh-TW`],
      ["zh-hk", `${base}/zh-TW`],
      ["zh_HK", `${base}/zh-TW`],
      ["zh-MO", `${base}/zh-TW`],
      ["zh-mo", `${base}/zh-TW`],
      ["zh_MO", `${base}/zh-TW`],
      ["zh", `${base}/zh`],
      ["ZH", `${base}/zh`],
      ["zh-CN", `${base}/zh`],
      ["zh_CN", `${base}/zh`],
      ["zh-Hans", `${base}/zh`],
      ["zh-hans", `${base}/zh`],
      ["zh-Hans-CN", `${base}/zh`],
      ["zh-SG", `${base}/zh`],
      ["zh_SG", `${base}/zh`],
      ["zh-Hans-SG", `${base}/zh`],
      ["zh-Hans-HK", `${base}/zh`],
      ["zh-Hans-TW", `${base}/zh`],
      ["zh-Hans-MO", `${base}/zh`],
    ];
    for (const [language, want] of cases) {
      expect.soft(startingStateUrl(PRODUCT_ID, undefined, language), language).toBe(want);
    }
  });

  it("sits beside the suggestion endpoint, so it is served by the same environment", () => {
    const cases: [APIConfig | undefined, string | undefined][] = [
      // Each environment reads it through its CDN host.
      [undefined, `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}`],
      [
        { apiKey: "k", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
        `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}`,
      ],
      [
        { apiKey: "k", endpoint: "https://dev-api.ai-autocomplete.com/api/suggest" },
        `https://dev-cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}`,
      ],
      // Only the exact host moves.
      [
        { apiKey: "k", endpoint: "https://dev-api.ai-autocomplete.com:443/api/suggest" },
        `https://dev-api.ai-autocomplete.com:443/api/starting-state/${PRODUCT_ID}`,
      ],
      [
        { apiKey: "k", endpoint: "https://dev-api.ai-autocomplete.com.example.com/api/suggest" },
        `https://dev-api.ai-autocomplete.com.example.com/api/starting-state/${PRODUCT_ID}`,
      ],
      [{ apiKey: "k", endpoint: "/proxy/api/suggest" }, `/proxy/api/starting-state/${PRODUCT_ID}`],
      // A custom endpoint not ending in /suggest has no starting state URL.
      [{ apiKey: "k", endpoint: "https://example.com/autocomplete" }, undefined],
    ];
    for (const [apiConfig, want] of cases) {
      expect(startingStateUrl(PRODUCT_ID, apiConfig)).toBe(want);
    }
  });

  it("adds the language's primary subtag, lowercased, so one language shares one URL", () => {
    const base = `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}`;
    const cases: [string | undefined, string][] = [
      ["es", `${base}/es`],
      ["es-MX", `${base}/es`],
      ["es_ES", `${base}/es`],
      ["ES-es", `${base}/es`],
      ["en-US", `${base}/en`],
      ["eu-ES", `${base}/eu`],
      ["fr", `${base}/fr`],
      ["fil-PH", `${base}/fil`],
      // Not a 2–3 letter code: the bare URL.
      ["x", base],
      ["english", base],
      ["", base],
      [undefined, base],
    ];
    for (const [language, want] of cases) {
      expect(startingStateUrl(PRODUCT_ID, undefined, language)).toBe(want);
    }
    // Beside a proxied endpoint, before its query string.
    expect(
      startingStateUrl(PRODUCT_ID, { apiKey: "k", endpoint: "/proxy/api/suggest?x=1" }, "es"),
    ).toBe(`/proxy/api/starting-state/${PRODUCT_ID}/es?x=1`);
  });
});
