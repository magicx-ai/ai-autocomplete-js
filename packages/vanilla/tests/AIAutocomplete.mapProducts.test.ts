import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  CoreOptions,
  CustomFieldsReport,
  MatchedItem,
  Product,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

// A consumer can change the server's product cards before they draw (for
// example a price in the shopper's currency that it reads on its own), and
// redraw them when its data lands. The same cards stay on screen.

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const SUGGESTION: Suggestion = {
  parameter: "size",
  text: "size",
  required: true,
  options: [{ text: "M", is_tappable: true, kind: null }],
};

function report(matched: MatchedItem[]): CustomFieldsReport {
  return { applied_filters: [], dropped_filters: [], items: { total: matched.length, matched } };
}

const JACKET: MatchedItem = {
  source_id: "item-1",
  origin_id: "gid://shopify/Product/1",
  title: "Chaqueta",
  price: "75.00",
  currency: "USD",
  handle: "chaqueta",
  image_url: "https://cdn.test/chaqueta.jpg",
};
const SHIRT: MatchedItem = {
  source_id: "item-2",
  origin_id: "gid://shopify/Product/2",
  title: "Camisa",
  price: "50.00",
  currency: "USD",
  handle: "camisa",
};
const BOOT: MatchedItem = { source_id: "item-3", title: "Bota", price: "90.00", currency: "USD" };

/** Serve `byQuery[raw_query]` for a typed query, and nothing on mount. */
function serve(byQuery: Record<string, MatchedItem[]>) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const matched = byQuery[body.data.raw_query];
      const response: AutocompleteResponse = {
        data: {
          raw_query: body.data.raw_query,
          input: [],
          suggestions: [SUGGESTION],
          ...(matched ? { custom_fields: report(matched) } : {}),
        },
        meta: { request_id: "req", request_at: "2026-10-22T12:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
  );
}

function build(opts: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
    language: "en-US",
    ...opts,
  } as CoreOptions);
  return { el, instance };
}

async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

async function type(instance: AIAutocomplete, text: string) {
  instance.setFocused(true);
  instance.handleTextChange(text);
  await settle(instance);
}

const cards = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>("[data-aia-product]"));
const prices = (el: HTMLElement) =>
  cards(el).map(
    (card) =>
      card.querySelector(".magicx-aia-product-price")?.textContent?.replace(/ /g, " ") ?? "",
  );

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => consoleWarn.mockClear());
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — mapProducts and refreshProducts", () => {
  it("maps the server's cards in one call per response, with the items they came from", async () => {
    serve({ ropa: [JACKET, SHIRT] });
    const mapProducts = vi.fn((products: Product[], items: MatchedItem[]) =>
      products.map((product, i) => ({ ...product, price: `€${items[i].origin_id?.slice(-1)}` })),
    );
    const { el, instance } = build({ mapProducts });
    await settle(instance);
    await type(instance, "ropa");

    const calls = mapProducts.mock.calls.filter(([products]) => products.length > 0);
    expect(calls).toHaveLength(1);
    const [products, items] = calls[0];
    // The cards as the SDK built them, next to the items they came from, in one order.
    expect(products.map((p) => [p.id, p.price])).toEqual([
      ["item-1", "$75.00"],
      ["item-2", "$50.00"],
    ]);
    expect(items).toEqual([JACKET, SHIRT]);
    expect(instance.getState().products.map((p) => p.price)).toEqual(["€1", "€2"]);
    await vi.waitFor(() => expect(prices(el)).toEqual(["€1", "€2"]));

    instance.destroy();
  });

  it("a card the mapper leaves without a price draws no price", async () => {
    serve({ ropa: [JACKET, SHIRT] });
    const { el, instance } = build({
      mapProducts: (products) => products.map((product) => ({ ...product, price: "" })),
    });
    await settle(instance);
    await type(instance, "ropa");

    await vi.waitFor(() => expect(cards(el)).toHaveLength(2));
    expect(prices(el)).toEqual(["", ""]);

    instance.destroy();
  });

  it("refreshProducts maps the shown items again and keeps the same cards", async () => {
    serve({ ropa: [JACKET, SHIRT] });
    // The consumer's own price data, empty until its answer lands.
    let shopperPrices: Record<string, string> = {};
    const { el, instance } = build({
      mapProducts: (products, items) =>
        products.map((product, i) => ({
          ...product,
          price: shopperPrices[items[i].origin_id ?? ""] ?? "",
        })),
    });
    await settle(instance);
    await type(instance, "ropa");
    await vi.waitFor(() => expect(cards(el)).toHaveLength(2));
    const before = cards(el);
    const imageBefore = before[0].querySelector("img");
    expect(prices(el)).toEqual(["", ""]);

    shopperPrices = { "gid://shopify/Product/1": "€67.80", "gid://shopify/Product/2": "€45.00" };
    let suggestRequests = 0;
    server.events.on("request:start", () => {
      suggestRequests += 1;
    });
    instance.refreshProducts();

    expect(instance.getState().products.map((p) => p.price)).toEqual(["€67.80", "€45.00"]);
    await vi.waitFor(() => expect(prices(el)).toEqual(["€67.80", "€45.00"]));
    // The same card elements, so the images do not load again and focus stays.
    const after = cards(el);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[0].querySelector("img")).toBe(imageBefore);
    // Only the store is read again. No request goes out.
    expect(suggestRequests).toBe(0);
    server.events.removeAllListeners();

    instance.destroy();
  });

  it("a selected card reports the price it shows after a refresh", async () => {
    serve({ ropa: [JACKET] });
    let price = "";
    const onProductSelect = vi.fn();
    const { el, instance } = build({
      onProductSelect,
      mapProducts: (products) => products.map((product) => ({ ...product, price })),
    });
    await settle(instance);
    await type(instance, "ropa");
    await vi.waitFor(() => expect(cards(el)).toHaveLength(1));

    price = "€67.80";
    instance.refreshProducts();
    await vi.waitFor(() => expect(prices(el)).toEqual(["€67.80"]));
    cards(el)[0].click();

    await vi.waitFor(() => expect(onProductSelect).toHaveBeenCalledTimes(1));
    expect(onProductSelect.mock.calls[0][0].price).toBe("€67.80");

    instance.destroy();
  });

  it("refreshProducts after a newer response maps only the newer items", async () => {
    serve({ ropa: [JACKET, SHIRT], bota: [BOOT] });
    const mapProducts = vi.fn((products: Product[]) => products);
    const { instance } = build({ mapProducts });
    await settle(instance);
    await type(instance, "ropa");
    await type(instance, "bota");
    mapProducts.mockClear();

    instance.refreshProducts();

    expect(mapProducts).toHaveBeenCalledTimes(1);
    expect(mapProducts.mock.calls[0][1]).toEqual([BOOT]);
    expect(instance.getState().products.map((p) => p.id)).toEqual(["item-3"]);

    instance.destroy();
  });

  it("a throwing mapper leaves the server's cards as the SDK built them and warns once", async () => {
    serve({ ropa: [JACKET], bota: [BOOT] });
    const { el, instance } = build({
      mapProducts: () => {
        throw new Error("broken mapper");
      },
    });
    await settle(instance);
    await type(instance, "ropa");
    await vi.waitFor(() => expect(prices(el)).toEqual(["$75.00"]));
    await type(instance, "bota");
    await vi.waitFor(() => expect(prices(el)).toEqual(["$90.00"]));

    expect(consoleWarn).toHaveBeenCalledTimes(1);

    instance.destroy();
  });

  it("a mapper result that is not an array leaves the server's cards", async () => {
    serve({ ropa: [JACKET] });
    const { el, instance } = build({
      mapProducts: (() => undefined) as unknown as CoreOptions["mapProducts"],
    });
    await settle(instance);
    await type(instance, "ropa");

    await vi.waitFor(() => expect(prices(el)).toEqual(["$75.00"]));

    instance.destroy();
  });

  it("does not touch the results of a custom products search", async () => {
    serve({ ropa: [JACKET] });
    const mapProducts = vi.fn((products: Product[]) => products);
    const { instance } = build({
      mapProducts,
      products: {
        fetch: async () => [{ id: "own-1", title: "Own", price: "10" }],
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    await type(instance, "ropa");
    instance.refreshProducts();

    expect(instance.getState().products).toEqual([{ id: "own-1", title: "Own", price: "10" }]);
    expect(mapProducts.mock.calls.filter(([products]) => products.length > 0)).toHaveLength(0);

    instance.destroy();
  });

  it("update({ mapProducts }) maps the shown items with the new mapper", async () => {
    serve({ ropa: [JACKET] });
    const { instance } = build();
    await settle(instance);
    await type(instance, "ropa");
    expect(instance.getState().products.map((p) => p.price)).toEqual(["$75.00"]);

    instance.update({
      mapProducts: (products) => products.map((product) => ({ ...product, price: "€67.80" })),
    });

    expect(instance.getState().products.map((p) => p.price)).toEqual(["€67.80"]);

    instance.destroy();
  });
});
