import type {
  AutocompleteResponse,
  CustomFieldsReport,
  MatchedItem,
  Product,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

// Parity with the vanilla core: mapProducts changes the server's cards before
// they draw, and refreshProducts maps the shown items again.

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const REPORT: CustomFieldsReport = {
  applied_filters: [],
  dropped_filters: [],
  items: {
    total: 2,
    matched: [
      {
        source_id: "item-1",
        origin_id: "gid://shopify/Product/1",
        title: "Chaqueta",
        price: "75.00",
      },
      {
        source_id: "item-2",
        origin_id: "gid://shopify/Product/2",
        title: "Camisa",
        price: "50.00",
      },
    ],
  },
};

function serveReportForTypedQuery() {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const response: AutocompleteResponse = {
        data: {
          raw_query: body.data.raw_query,
          input: [],
          suggestions: [],
          ...(body.data.raw_query ? { custom_fields: REPORT } : {}),
        },
        meta: { request_id: "req", request_at: "2026-10-22T12:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
  );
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

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 450));
  });
}

describe("useAIAutocomplete — mapProducts and refreshProducts", () => {
  it("maps the server's cards and maps them again on refreshProducts", async () => {
    serveReportForTypedQuery();
    let shopperPrices: Record<string, string> = {};
    const mapProducts = (products: Product[], items: MatchedItem[]) =>
      products.map((product, i) => ({
        ...product,
        price: shopperPrices[items[i].origin_id ?? ""] ?? "",
      }));
    const { result } = renderHook(() => useAIAutocomplete({ mapProducts }));
    await settle();
    act(() => result.current.handleTextChange("ropa"));
    await settle();

    expect(result.current.products.map((p) => p.price)).toEqual(["", ""]);

    shopperPrices = { "gid://shopify/Product/1": "€67.80", "gid://shopify/Product/2": "€45.00" };
    act(() => result.current.refreshProducts());

    expect(result.current.products.map((p) => p.price)).toEqual(["€67.80", "€45.00"]);
    expect(result.current.dropdownProps.products?.map((p) => p.price)).toEqual([
      "€67.80",
      "€45.00",
    ]);
  });

  it("an inline mapper that changes each render is the latest one a refresh uses", async () => {
    serveReportForTypedQuery();
    let price = "€1";
    const { result, rerender } = renderHook(() =>
      useAIAutocomplete({
        mapProducts: (products) => products.map((product) => ({ ...product, price })),
      }),
    );
    await settle();
    act(() => result.current.handleTextChange("ropa"));
    await settle();
    expect(result.current.products.map((p) => p.price)).toEqual(["€1", "€1"]);

    price = "€2";
    rerender();
    act(() => result.current.refreshProducts());

    expect(result.current.products.map((p) => p.price)).toEqual(["€2", "€2"]);
  });
});
