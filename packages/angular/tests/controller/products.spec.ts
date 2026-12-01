import type {
  AutocompleteResponse,
  CustomFieldsReport,
  Product,
  ProductsConfig,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { type FetchStub, installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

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
function serveReportForTypedQuery(stub: FetchStub): void {
  stub.setFetchHandler((body): AutocompleteResponse => {
    const typed = (body as { data: { raw_query: string } }).data.raw_query.length > 0;
    return {
      ...MOCK_INITIAL_RESPONSE,
      data: { ...MOCK_INITIAL_RESPONSE.data, ...(typed ? { custom_fields: REPORT } : {}) },
    };
  });
}

function makeController(
  opts: Partial<ConstructorParameters<typeof AIAutocompleteController>[0]> = {},
) {
  return new AIAutocompleteController({
    apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    ...opts,
  });
}

function product(id: string, title = `Product ${id}`): Product {
  return { id, title, url: `https://shop.test/${id}` };
}

/** Tick microtasks so the initial fetch and the core's batched render drain. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Like settle(), but also lets the core's 300ms debounce fire. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

describe("AIAutocompleteController — products", () => {
  let warnSpy: jest.SpyInstance;
  let stub: FetchStub;

  beforeEach(() => {
    stub = installFetchStub();
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.clearAllMocks();
  });

  it("shows nothing when the response carries no items and no config is set", async () => {
    const controller = makeController();
    await settle();
    controller.handleTextChange("running shoes");
    await settleDebounce();

    expect(await firstValueFrom(controller.products$)).toEqual([]);
    expect(controller.getState().products).toEqual([]);
    expect(await firstValueFrom(controller.customFields$)).toBeNull();
    controller.destroy();
  });

  it("fills the strip from the response's matched items and exposes the report", async () => {
    serveReportForTypedQuery(stub);
    const controller = makeController();
    await settle();
    expect(await firstValueFrom(controller.customFields$)).toBeNull();

    controller.handleTextChange("black sweater");
    await settleDebounce();

    expect(await firstValueFrom(controller.customFields$)).toEqual(REPORT);
    expect(controller.getState().customFields).toEqual(REPORT);
    expect((await firstValueFrom(controller.products$)).map((p) => p.id)).toEqual([
      "item-1",
      "item-2",
    ]);
    const dropdown = await firstValueFrom(controller.dropdown$);
    expect(dropdown.products[0]).toEqual({
      id: "item-1",
      title: "Merino Crew",
      url: "/products/merino-crew",
      imageUrl: null,
      price: "100.00",
    });
    controller.destroy();
  });

  it("showProducts: false renders no strip and update() can turn it back on", async () => {
    serveReportForTypedQuery(stub);
    const controller = makeController({ showProducts: false });
    await settle();
    controller.handleTextChange("black sweater");
    await settleDebounce();

    expect(await firstValueFrom(controller.customFields$)).toEqual(REPORT);
    expect(await firstValueFrom(controller.products$)).toEqual([]);

    controller.update({ showProducts: true });
    expect(await firstValueFrom(controller.products$)).toHaveLength(2);
    controller.destroy();
  });

  it("a custom products config takes the strip over from the server's items", async () => {
    serveReportForTypedQuery(stub);
    const controller = makeController({
      products: {
        fetch: async () => [product("mine")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle();
    controller.handleTextChange("black sweater");
    await settleDebounce();

    expect((await firstValueFrom(controller.products$)).map((p) => p.id)).toEqual(["mine"]);
    expect(await firstValueFrom(controller.customFields$)).toEqual(REPORT);
    controller.destroy();
  });

  it("rides the core's fetch cadence and exposes the results", async () => {
    const queries: string[] = [];
    const products: ProductsConfig = {
      fetch: async (query) => {
        queries.push(query);
        return [product("a")];
      },
      transform: (raw) => raw as Product[],
    };
    const controller = makeController({ products });
    await settle();

    // The mount fetch carries an empty query, which never reaches the
    // integration.
    expect(queries).toEqual([]);

    controller.handleTextChange("running shoes");
    await settleDebounce();

    expect(queries).toEqual(["running shoes"]);
    expect(await firstValueFrom(controller.products$)).toHaveLength(1);
    controller.destroy();
  });

  it("folds the results into the dropdown snapshot", async () => {
    const controller = makeController({
      products: {
        fetch: async () => [product("a", "Merino Runner")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle();
    controller.handleTextChange("running shoes");
    await settleDebounce();

    const dropdown = await firstValueFrom(controller.dropdown$);
    expect(dropdown.products.map((p) => p.title)).toEqual(["Merino Runner"]);
    controller.destroy();
  });

  describe("failure leaves the suggestions half untouched", () => {
    const cases: Array<[string, ProductsConfig]> = [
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
    ];

    for (const [label, products] of cases) {
      it(label, async () => {
        const onError = jest.fn();
        const controller = makeController({ products, onError });
        await settle();
        controller.setFocused(true);
        controller.handleTextChange("running shoes");
        await settleDebounce();

        const state = controller.getState();
        expect(state.error).toBeNull();
        expect(onError).not.toHaveBeenCalled();
        expect(state.isLoading).toBe(false);
        expect(state.suggestions.length).toBeGreaterThan(0);
        expect(state.products).toEqual([]);
        controller.destroy();
      });
    }
  });

  it("never renders a superseded response", async () => {
    let release: (() => void) | null = null;
    const controller = makeController({
      products: {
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
      },
    });
    await settle();

    controller.handleTextChange("run");
    await settleDebounce();
    controller.handleTextChange("running shoes");
    await settleDebounce();

    (release as (() => void) | null)?.();
    await settle();

    expect(controller.getState().products.map((p) => p.title)).toEqual(["Fresh result"]);
    controller.destroy();
  });

  it("holds the dropdown open on products alone", async () => {
    const stub = installFetchStub();
    stub.setFetchResponse({
      data: { raw_query: "", input: [], suggestions: [] },
      meta: { request_id: "r", request_at: "2026-08-02T12:00:00Z" },
    });
    const controller = makeController({
      products: {
        fetch: async () => [product("a")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle();
    controller.setFocused(true);
    controller.handleTextChange("running shoes");
    await settleDebounce();

    expect(controller.getState().products).toHaveLength(1);
    expect(controller.getState().isDropdownOpen).toBe(true);
    controller.destroy();
  });

  it("selectProduct emits onProductSelect without navigating", async () => {
    const onProductSelect = jest.fn();
    const controller = makeController({
      products: { fetch: async () => [product("a")], transform: (raw) => raw as Product[] },
      onProductSelect,
    });
    await settle();

    controller.selectProduct(product("a"));
    expect(onProductSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    controller.destroy();
  });

  it("no-ops selectProduct after destroy()", async () => {
    const onProductSelect = jest.fn();
    const controller = makeController({
      products: { fetch: async () => [], transform: () => [] },
      onProductSelect,
    });
    await settle();
    controller.destroy();

    controller.selectProduct(product("a"));
    expect(onProductSelect).not.toHaveBeenCalled();
  });

  it("clears the strip when update() swaps the integration out", async () => {
    const controller = makeController({
      products: { fetch: async () => [product("a")], transform: (raw) => raw as Product[] },
    });
    await settle();
    controller.handleTextChange("running shoes");
    await settleDebounce();
    expect(controller.getState().products).toHaveLength(1);

    controller.update({ products: undefined });
    expect(controller.getState().products).toEqual([]);
    controller.destroy();
  });

  it("clears the strip on reset()", async () => {
    const controller = makeController({
      products: { fetch: async () => [product("a")], transform: (raw) => raw as Product[] },
    });
    await settle();
    controller.handleTextChange("running shoes");
    await settleDebounce();
    expect(controller.getState().products).toHaveLength(1);

    controller.reset();
    expect(controller.getState().products).toEqual([]);
    controller.destroy();
  });
});
