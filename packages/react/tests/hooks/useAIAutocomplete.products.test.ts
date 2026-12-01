import type {
  AutocompleteResponse,
  CustomFieldsReport,
  Product,
  ProductsConfig,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "colour",
        text: "colour",
        required: true,
        options: [
          { text: "black", is_tappable: true, kind: null },
          { text: "white", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
};

function product(id: string, title = `Product ${id}`): Product {
  return { id, title, url: `https://shop.test/${id}` };
}

const REPORT: CustomFieldsReport = {
  applied_filters: [{ parameter: "product_type", value: "Sweater", op: "eq" }],
  dropped_filters: [{ parameter: "Color", value: "Chartreuse", op: "eq" }],
  items: {
    total: 3,
    matched: [
      { source_id: "item-1", title: "Merino Crew", price: "100.00", handle: "merino-crew" },
      { source_id: "item-2", title: "House Blend" },
    ],
  },
};

/** Serve the report for a typed query only — the mount request reads no catalog. */
function serveReportForTypedQuery() {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const typed = body.data.raw_query.length > 0;
      return HttpResponse.json({
        ...RESPONSE,
        data: { ...RESPONSE.data, ...(typed ? { custom_fields: REPORT } : {}) },
      });
    }),
  );
}

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  consoleWarn.mockClear();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

/** Wait past the core's fast (100ms) and slow (300ms) debounce windows. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 450));
  });
}

describe("useAIAutocomplete — products from the /suggest response (the default)", () => {
  it("fills the strip from the response's matched items and exposes the report", async () => {
    serveReportForTypedQuery();
    const { result } = renderHook(() => useAIAutocomplete({}));
    await settle();
    expect(result.current.customFields).toBeNull();

    act(() => result.current.handleTextChange("black sweater"));
    await settle();

    expect(result.current.customFields).toEqual(REPORT);
    expect(result.current.products).toEqual([
      {
        id: "item-1",
        title: "Merino Crew",
        url: "/products/merino-crew",
        imageUrl: null,
        price: "100.00",
      },
      { id: "item-2", title: "House Blend", imageUrl: null },
    ]);
    expect(result.current.dropdownProps.products?.map((p) => p.id)).toEqual(["item-1", "item-2"]);
  });

  it("showProducts={false} renders no strip and can be toggled back on without a request", async () => {
    serveReportForTypedQuery();
    let showProducts = false;
    const { result, rerender } = renderHook(() => useAIAutocomplete({ showProducts }));
    await settle();
    act(() => result.current.handleTextChange("black sweater"));
    await settle();

    expect(result.current.customFields).toEqual(REPORT);
    expect(result.current.products).toEqual([]);

    showProducts = true;
    rerender();
    expect(result.current.products).toHaveLength(2);
  });

  it("a custom products config takes the strip over from the server's items", async () => {
    serveReportForTypedQuery();
    const products: ProductsConfig = {
      fetch: async () => [product("mine")],
      transform: (raw) => raw as Product[],
    };
    const { result } = renderHook(() => useAIAutocomplete({ products }));
    await settle();
    act(() => result.current.handleTextChange("black sweater"));
    await settle();

    expect(result.current.products.map((p) => p.id)).toEqual(["mine"]);
    expect(result.current.customFields).toEqual(REPORT);
  });
});

describe("useAIAutocomplete — products", () => {
  it("shows nothing when the response carries no items and no config is set", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    const { result } = renderHook(() => useAIAutocomplete({}));
    await settle();

    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    expect(result.current.products).toEqual([]);
    expect(result.current.dropdownProps.products).toEqual([]);
    expect(result.current.customFields).toBeNull();
  });

  it("rides the core's fetch cadence and exposes the results", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    const queries: string[] = [];
    const products: ProductsConfig = {
      fetch: async (query) => {
        queries.push(query);
        return [product("a")];
      },
      transform: (raw) => raw as Product[],
    };
    const { result } = renderHook(() => useAIAutocomplete({ products }));
    await settle();

    // The mount fetch carries an empty query, which never reaches the
    // integration.
    expect(queries).toEqual([]);

    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    expect(queries).toEqual(["running shoes"]);
    expect(result.current.products.map((p) => p.id)).toEqual(["a"]);
    expect(result.current.dropdownProps.products?.map((p) => p.id)).toEqual(["a"]);
  });

  // The React-specific hazard: consumers write `products={{ fetch, transform }}`
  // inline, so the object and its members get a fresh identity on every render.
  // Passing that straight to the core would look like a swapped integration and
  // clear the strip on every keystroke.
  it("survives a re-created products object on every render", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    let fetchCalls = 0;
    const { result, rerender } = renderHook(() =>
      useAIAutocomplete({
        // Fresh object AND fresh function identities each render.
        products: {
          fetch: async () => {
            fetchCalls++;
            return [product("a")];
          },
          transform: (raw) => raw as Product[],
        },
      }),
    );
    await settle();
    act(() => result.current.handleTextChange("running shoes"));
    await settle();
    expect(result.current.products).toHaveLength(1);

    rerender();
    rerender();
    rerender();

    // Still on screen, and no extra searches were triggered by the re-renders.
    expect(result.current.products).toHaveLength(1);
    expect(fetchCalls).toBe(1);
  });

  it("picks up a changed limit without re-creating the integration", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    let limit = 1;
    const { result, rerender } = renderHook(() =>
      useAIAutocomplete({
        products: {
          fetch: async () => [product("a"), product("b"), product("c")],
          transform: (raw) => raw as Product[],
          limit,
        },
      }),
    );
    await settle();
    act(() => result.current.handleTextChange("running"));
    await settle();
    expect(result.current.products).toHaveLength(1);

    limit = 3;
    rerender();
    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    expect(result.current.products).toHaveLength(3);
  });

  it("clears the strip when products is removed", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    let products: ProductsConfig | undefined = {
      fetch: async () => [product("a")],
      transform: (raw) => raw as Product[],
    };
    const { result, rerender } = renderHook(() => useAIAutocomplete({ products }));
    await settle();
    act(() => result.current.handleTextChange("running shoes"));
    await settle();
    expect(result.current.products).toHaveLength(1);

    products = undefined;
    rerender();

    expect(result.current.products).toEqual([]);
  });

  describe("failure leaves the suggestions half untouched", () => {
    for (const [label, products] of [
      [
        "rejected fetch",
        {
          fetch: async () => {
            throw new Error("network down");
          },
          transform: () => [],
        },
      ],
      [
        "throwing transform",
        {
          fetch: async () => ({ unexpected: true }),
          transform: () => {
            throw new TypeError("bad shape");
          },
        },
      ],
      ["empty results", { fetch: async () => [], transform: () => [] }],
    ] as const) {
      it(label, async () => {
        server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
        const onError = vi.fn();
        const { result } = renderHook(() => useAIAutocomplete({ products, onError }));
        await settle();

        act(() => result.current.setFocused(true));
        act(() => result.current.handleTextChange("running shoes"));
        await settle();

        expect(result.current.error).toBeNull();
        expect(onError).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
        expect(result.current.suggestionPills).toHaveLength(1);
        expect(result.current.dropdownProps.suggestions[0]?.options).toHaveLength(2);
        expect(result.current.products).toEqual([]);
      });
    }
  });

  it("never renders a superseded response", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    let release: (() => void) | null = null;
    const products: ProductsConfig = {
      fetch: async (query) => {
        if (query === "run") {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return [product("stale", "Stale result")];
        }
        return [product("fresh", "Fresh result")];
      },
      transform: (raw) => raw as Product[],
    };
    const { result } = renderHook(() => useAIAutocomplete({ products }));
    await settle();

    act(() => result.current.handleTextChange("run"));
    await settle();
    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    await act(async () => {
      release?.();
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.products.map((p) => p.title)).toEqual(["Fresh result"]);
  });

  it("holds the dropdown open on products alone", async () => {
    server.use(
      http.post(ENDPOINT, () =>
        HttpResponse.json({
          data: { raw_query: "", input: [], suggestions: [] },
          meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
        }),
      ),
    );
    const { result } = renderHook(() =>
      useAIAutocomplete({
        products: {
          fetch: async () => [product("a")],
          transform: (raw) => raw as Product[],
        },
      }),
    );
    await settle();
    act(() => result.current.setFocused(true));
    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    expect(result.current.products).toHaveLength(1);
    expect(result.current.isDropdownOpen).toBe(true);
    expect(result.current.dropdownProps.suggestions).toEqual([]);
  });

  it("selectProduct emits onProductSelect without navigating", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
    const onProductSelect = vi.fn();
    const { result } = renderHook(() =>
      useAIAutocomplete({
        products: { fetch: async () => [product("a")], transform: (raw) => raw as Product[] },
        onProductSelect,
      }),
    );
    await settle();
    act(() => result.current.handleTextChange("running shoes"));
    await settle();

    act(() => result.current.selectProduct(result.current.products[0]));

    expect(onProductSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    // The hook wires the dropdown's card handler to the same action.
    expect(result.current.dropdownProps.onProductSelect).toBe(result.current.selectProduct);
  });
});
