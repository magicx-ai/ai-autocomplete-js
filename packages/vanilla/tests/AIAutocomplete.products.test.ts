import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  CoreOptions,
  CustomFieldsReport,
  Product,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const SHOE_SUGGESTION: Suggestion = {
  parameter: "colour",
  text: "colour",
  required: true,
  options: [
    { text: "black", is_tappable: true, kind: null },
    { text: "white", is_tappable: true, kind: null },
  ],
};

function suggestResponse(
  suggestions: Suggestion[] = [SHOE_SUGGESTION],
  customFields?: CustomFieldsReport,
): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions,
      ...(customFields ? { custom_fields: customFields } : {}),
    },
    meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
  };
}

/** The block a response carries once the catalog was read for "black sweater". */
const SWEATER_REPORT: CustomFieldsReport = {
  applied_filters: [{ parameter: "product_type", value: "Sweater", op: "eq" }],
  dropped_filters: [{ parameter: "Color", value: "Chartreuse", op: "eq" }],
  items: {
    total: 3,
    matched: [
      {
        source_id: "item-1",
        origin_id: "gid://shopify/Product/1",
        title: "Merino Crew",
        price: "100.00",
        vendor: "Northbound",
        handle: "merino-crew",
        image_url: "https://cdn.test/merino.jpg",
      },
      // A catalog without handles or images: the card has no link and shows
      // the placeholder tile.
      { source_id: "item-2", title: "House Blend" },
    ],
  },
};

/**
 * Serve the report only for a non-empty query, the way a real server does:
 * the mount request reads no catalog and carries no block.
 */
const SIZE_SUGGESTION: Suggestion = {
  parameter: "size",
  text: "size",
  required: true,
  options: [{ text: "M", is_tappable: true, kind: null }],
};

/**
 * Serve the report only for a non-empty query, the way a real server does:
 * the mount request reads no catalog and carries no block. The typed response
 * also suggests a different parameter, so a test can tell its write apart
 * from the mount response's.
 */
function serveReportForTypedQuery(report: CustomFieldsReport = SWEATER_REPORT) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const typed = body.data.raw_query.length > 0;
      return HttpResponse.json(
        typed ? suggestResponse([SIZE_SUGGESTION], report) : suggestResponse([SHOE_SUGGESTION]),
      );
    }),
  );
}

function product(id: string, title = `Product ${id}`): Product {
  return { id, title, url: `https://shop.test/${id}` };
}

function build(opts: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
    ...opts,
  } as CoreOptions);
  return { el, instance };
}

/** Wait past the fast (100ms) and slow (300ms) debounce windows. */
async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.use(http.post(ENDPOINT, () => HttpResponse.json(suggestResponse())));
  consoleWarn.mockClear();
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — products (server items, the default)", () => {
  it("fills the strip from the response's matched items, in the same write as its suggestions", async () => {
    serveReportForTypedQuery();
    const writes: Array<{ products: number; suggested: string | undefined }> = [];
    const { el, instance } = build();
    await settle(instance);
    instance.subscribe((s) =>
      writes.push({ products: s.products.length, suggested: s.suggestions[0]?.parameter }),
    );
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);

    const state = instance.getState();
    expect(state.products).toEqual([
      {
        id: "item-1",
        title: "Merino Crew",
        url: "/products/merino-crew",
        imageUrl: "https://cdn.test/merino.jpg",
        price: "100.00",
        vendor: "Northbound",
      },
      { id: "item-2", title: "House Blend", imageUrl: null },
    ]);
    // Cards and suggestions describe one narrowing, so they land together —
    // never a notification with the new suggestions and the old strip.
    expect(writes.some((w) => w.products === 2 && w.suggested === "size")).toBe(true);
    expect(writes.some((w) => w.products === 0 && w.suggested === "size")).toBe(false);

    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2));
    const [linked, bare] = Array.from(el.querySelectorAll<HTMLAnchorElement>("[data-aia-product]"));
    expect(linked.getAttribute("href")).toBe("/products/merino-crew");
    expect(linked.querySelector(".magicx-aia-product-price")?.textContent).toBe("100.00");
    expect(bare.hasAttribute("href")).toBe(false);
    expect(bare.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    expect(el.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      true,
    );

    instance.destroy();
  });

  it("productsLayout reaches the strip through the orchestrator, and update() re-lays it out in place", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ productsLayout: "list" });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);

    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2));
    const section = el.querySelector("[data-aia-products]");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("list");

    // One attribute write on the same section: the cards are reused, not
    // rebuilt. The orchestrator batches the render behind update(), hence the
    // wait.
    const card = el.querySelector("[data-aia-product]");
    instance.update({ productsLayout: "row" });
    await vi.waitFor(() => expect(section?.getAttribute("data-aia-products-layout")).toBe("row"));
    expect(el.querySelector("[data-aia-products]")).toBe(section);
    expect(el.querySelector("[data-aia-product]")).toBe(card);

    instance.destroy();
  });

  it.each([
    "full",
    "dropdown",
  ] as const)("updates productImageFallback in %s mode", async (renderMode) => {
    serveReportForTypedQuery();
    const { el, instance } = build({ renderMode, productImageFallback: "initial" });
    try {
      await settle(instance);
      instance.setFocused(true);
      instance.handleTextChange("black sweater");
      await settle(instance);
      await vi.waitFor(() =>
        expect(el.querySelector("[data-aia-product-initial]")?.textContent).toBe("H"),
      );
      instance.update({ productImageFallback: "image" });
      await vi.waitFor(() => expect(el.querySelector("[data-aia-product-initial]")).toBeNull());
      expect(el.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    } finally {
      instance.destroy();
    }
  });

  it.each([
    "full",
    "dropdown",
  ] as const)("showProductVendor draws the vendor line by default and follows update() in %s mode", async (renderMode) => {
    serveReportForTypedQuery();
    const { el, instance } = build({ renderMode });
    try {
      await settle(instance);
      instance.setFocused(true);
      instance.handleTextChange("black sweater");
      await settle(instance);
      await vi.waitFor(() =>
        expect(el.querySelector(".magicx-aia-product-vendor")?.textContent).toBe("Northbound"),
      );
      // Only the item that names a vendor has the line.
      expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2);
      expect(el.querySelectorAll(".magicx-aia-product-vendor")).toHaveLength(1);
      const card = el.querySelector("[data-aia-product]");

      instance.update({ showProductVendor: false });
      await vi.waitFor(() => expect(el.querySelector(".magicx-aia-product-vendor")).toBeNull());
      expect(el.querySelector("[data-aia-product]")).toBe(card);
      expect(el.querySelector(".magicx-aia-product-title")?.textContent).toBe("Merino Crew");

      instance.update({ showProductVendor: true });
      await vi.waitFor(() =>
        expect(el.querySelector(".magicx-aia-product-vendor")?.textContent).toBe("Northbound"),
      );
    } finally {
      instance.destroy();
    }
  });

  it.each([
    "full",
    "dropdown",
  ] as const)("showProductVendor: false draws no vendor line from the start in %s mode", async (renderMode) => {
    serveReportForTypedQuery();
    const { el, instance } = build({ renderMode, showProductVendor: false });
    try {
      await settle(instance);
      instance.setFocused(true);
      instance.handleTextChange("black sweater");
      await settle(instance);
      await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2));
      expect(el.querySelector(".magicx-aia-product-vendor")).toBeNull();
    } finally {
      instance.destroy();
    }
  });

  it("a card without a url still emits onProductSelect on activation", async () => {
    serveReportForTypedQuery({
      ...SWEATER_REPORT,
      items: { total: 1, matched: [{ source_id: "item-2", title: "House Blend" }] },
    });
    const onProductSelect = vi.fn();
    const { el, instance } = build({ onProductSelect });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("house blend");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-product]")).toBeTruthy());

    el.querySelector<HTMLElement>("[data-aia-product]")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(onProductSelect).toHaveBeenCalledWith({
      id: "item-2",
      title: "House Blend",
      imageUrl: null,
    });

    instance.destroy();
  });

  it("exposes the report on state and clears both when the next response carries none", async () => {
    serveReportForTypedQuery();
    const { instance } = build();
    await settle(instance);
    expect(instance.getState().customFields).toBeNull();

    instance.handleTextChange("black sweater");
    await settle(instance);
    expect(instance.getState().customFields).toEqual(SWEATER_REPORT);
    expect(instance.getState().products).toHaveLength(2);

    // A response with no block is "no news" about the catalog — but the strip
    // must not keep showing a previous query's items.
    server.use(http.post(ENDPOINT, () => HttpResponse.json(suggestResponse())));
    instance.handleTextChange("black sweater xl");
    await settle(instance);
    expect(instance.getState().customFields).toBeNull();
    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });

  it("an empty match with a non-zero total renders no strip", async () => {
    serveReportForTypedQuery({ ...SWEATER_REPORT, items: { total: 87, matched: [] } });
    const { el, instance } = build();
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);

    expect(instance.getState().customFields?.items.total).toBe(87);
    expect(instance.getState().products).toEqual([]);
    expect(el.querySelector(".magicx-aia-products")).toBeNull();

    instance.destroy();
  });

  it("carries the report on the result event and on getResult(), and omits it when absent", async () => {
    serveReportForTypedQuery();
    const onResult = vi.fn();
    const { instance } = build({ onResult });
    await settle(instance);
    // The mount response read no catalog: no key at all, mirroring the wire.
    expect(onResult).toHaveBeenLastCalledWith(expect.not.objectContaining({ custom_fields: {} }));
    expect("custom_fields" in instance.getResult()).toBe(false);

    instance.handleTextChange("black sweater");
    await settle(instance);
    expect(onResult).toHaveBeenLastCalledWith(
      expect.objectContaining({ custom_fields: SWEATER_REPORT }),
    );
    expect(instance.getResult().custom_fields).toEqual(SWEATER_REPORT);

    instance.destroy();
  });

  it("showProducts: false renders no strip but keeps the report readable", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ showProducts: false });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);

    expect(instance.getState().customFields).toEqual(SWEATER_REPORT);
    expect(instance.getState().products).toEqual([]);
    expect(el.querySelector(".magicx-aia-products")).toBeNull();

    // Turning the strip back on shows the items the store already holds —
    // no request needed.
    instance.update({ showProducts: true });
    expect(instance.getState().products).toHaveLength(2);
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2));

    instance.update({ showProducts: false });
    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });

  it("a custom integration owns the strip: the server's items are not rendered", async () => {
    serveReportForTypedQuery();
    const { instance } = build({
      products: {
        fetch: async () => [product("mine", "From my search")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.handleTextChange("black sweater");
    await settle(instance);
    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

    expect(instance.getState().products[0].title).toBe("From my search");
    // The report is still there for a consumer who wants both.
    expect(instance.getState().customFields).toEqual(SWEATER_REPORT);

    // Removing the integration hands the strip back to the server's items
    // at once.
    instance.update({ products: undefined });
    expect(instance.getState().products.map((p) => p.id)).toEqual(["item-1", "item-2"]);

    instance.destroy();
  });

  it("clears the report on reset()", async () => {
    serveReportForTypedQuery();
    const { instance } = build();
    await settle(instance);
    instance.handleTextChange("black sweater");
    await settle(instance);
    expect(instance.getState().customFields).not.toBeNull();

    instance.reset();
    expect(instance.getState().customFields).toBeNull();
    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });
});

describe("AIAutocomplete — products (response carries no items)", () => {
  it("changes nothing: no strip, no products in state", async () => {
    const { el, instance } = build();
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-dropdown--visible")).toBeTruthy());

    expect(instance.getState().products).toEqual([]);
    expect(el.querySelector(".magicx-aia-products")).toBeNull();
    expect(el.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      false,
    );

    instance.destroy();
  });
});

describe("AIAutocomplete — products (configured)", () => {
  it("rides the SDK's fetch cadence — one scheduler, no timer of its own", async () => {
    const queries: string[] = [];
    const { instance } = build({
      products: {
        fetch: async (query) => {
          queries.push(query);
          return [product("a")];
        },
        transform: (raw) => raw as Product[],
      },
    });

    // The mount fetch carries an empty query, which never reaches the
    // integration.
    await settle(instance);
    expect(queries).toEqual([]);

    instance.handleTextChange("running shoes");
    await settle(instance);

    // Exactly one product search, carrying the plain typed text (not the
    // {{PLACEHOLDER}}-laden raw_query), and no extra one from a second timer.
    expect(queries).toEqual(["running shoes"]);
    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

    instance.destroy();
  });

  it("aborts an in-flight product search when a newer query goes out", async () => {
    const signals: AbortSignal[] = [];
    const { instance } = build({
      products: {
        fetch: (_query, signal) => {
          signals.push(signal);
          // Never resolves — the only way out is the abort.
          return new Promise(() => {});
        },
        transform: () => [],
      },
    });
    await settle(instance);

    instance.handleTextChange("running");
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);

    expect(signals.length).toBeGreaterThanOrEqual(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[signals.length - 1].aborted).toBe(false);

    instance.destroy();
  });

  it("never renders a superseded response", async () => {
    let release: (() => void) | null = null;
    const { instance } = build({
      products: {
        fetch: async (query) => {
          if (query === "run") {
            // Hold the first query open until the second has landed, then let
            // it resolve — out of order, with results for stale text.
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
    await settle(instance);

    instance.handleTextChange("run");
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

    release?.();
    await new Promise((r) => setTimeout(r, 20));

    expect(instance.getState().products.map((p) => p.title)).toEqual(["Fresh result"]);

    instance.destroy();
  });

  describe("failure leaves the suggestions half completely unaffected", () => {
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
        const onError = vi.fn();
        const { el, instance } = build({ products, onError });
        await settle(instance);
        instance.setFocused(true);
        instance.handleTextChange("running shoes");
        await settle(instance);

        const state = instance.getState();
        expect(state.error).toBeNull();
        expect(onError).not.toHaveBeenCalled();
        expect(state.isLoading).toBe(false);
        expect(state.suggestions).toHaveLength(1);
        expect(state.filteredOptions.map((o) => o.text)).toEqual(["black", "white"]);
        expect(state.products).toEqual([]);
        await vi.waitFor(() =>
          expect(el.querySelector(".magicx-aia-dropdown--visible")).toBeTruthy(),
        );
        expect(el.querySelectorAll("[data-aia-option]")).toHaveLength(2);
        expect(el.querySelector(".magicx-aia-products")).toBeNull();

        instance.destroy();
      });
    }

    it("logs at most once across repeated failures", async () => {
      const { instance } = build({
        products: {
          fetch: async () => {
            throw new Error("network down");
          },
          transform: () => [],
        },
      });
      await settle(instance);

      instance.handleTextChange("running");
      await settle(instance);
      instance.handleTextChange("running shoes");
      await settle(instance);
      instance.handleTextChange("running shoes black");
      await settle(instance);

      expect(consoleWarn).toHaveBeenCalledTimes(1);

      instance.destroy();
    });
  });

  it("holds the panel open on products alone, with no options left to show", async () => {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(suggestResponse([]))));
    const { el, instance } = build({
      products: {
        fetch: async () => [product("a", "Merino Runner")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("running shoes");
    await settle(instance);

    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));
    await vi.waitFor(() => {
      expect(el.querySelector(".magicx-aia-dropdown--visible")).toBeTruthy();
    });

    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(el.querySelector(".aia-grid")).toBeNull();
    expect(el.querySelector(".magicx-aia-product-title")?.textContent).toBe("Merino Runner");

    instance.destroy();
  });

  it("emits onProductSelect on card activation and does not navigate", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = build({
      products: {
        fetch: async () => [product("a", "Merino Runner")],
        transform: (raw) => raw as Product[],
      },
      onProductSelect,
    });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-product]")).toBeTruthy());

    const card = el.querySelector<HTMLAnchorElement>("[data-aia-product]");
    expect(card?.href).toBe("https://shop.test/a");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    card?.dispatchEvent(click);

    expect(onProductSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a", title: "Merino Runner" }),
    );
    expect(click.defaultPrevented).toBe(true);

    instance.destroy();
  });

  it("also emits through the `productSelect` event subscription", async () => {
    const listener = vi.fn();
    const { el, instance } = build({
      products: {
        fetch: async () => [product("a")],
        transform: (raw) => raw as Product[],
      },
    });
    const unsubscribe = instance.on("productSelect", listener);
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-product]")).toBeTruthy());

    el.querySelector<HTMLElement>("[data-aia-product]")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    instance.destroy();
  });

  it("drops a custom search that resolves after showProducts was turned off", async () => {
    let release: ((products: Product[]) => void) | null = null;
    const { instance } = build({
      products: {
        fetch: () =>
          new Promise<Product[]>((resolve) => {
            release = resolve;
          }),
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(release).not.toBeNull());

    // The search is in flight when the strip is hidden. Its answer must not
    // bring the strip back: a config change bumps no fetch version and aborts
    // no request, so this is the one guard that can catch it.
    instance.update({ showProducts: false });
    release?.([product("late", "Late answer")]);
    await new Promise((r) => setTimeout(r, 20));

    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });

  it("drops a custom search that resolves after the integration was removed", async () => {
    serveReportForTypedQuery();
    let release: ((products: Product[]) => void) | null = null;
    const { instance } = build({
      products: {
        fetch: () =>
          new Promise<Product[]>((resolve) => {
            release = resolve;
          }),
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.handleTextChange("black sweater");
    await settle(instance);
    await vi.waitFor(() => expect(release).not.toBeNull());

    // Removing the integration hands the strip to the server's items; the
    // old integration's late answer must not overwrite them.
    instance.update({ products: undefined });
    expect(instance.getState().products.map((p) => p.id)).toEqual(["item-1", "item-2"]);
    release?.([product("late", "Late answer")]);
    await new Promise((r) => setTimeout(r, 20));

    expect(instance.getState().products.map((p) => p.id)).toEqual(["item-1", "item-2"]);

    instance.destroy();
  });

  it("clears the strip on reset()", async () => {
    const { instance } = build({
      products: {
        fetch: async () => [product("a")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

    instance.reset();
    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });

  it("clears the strip when update() swaps the integration out", async () => {
    const { instance } = build({
      products: {
        fetch: async () => [product("a")],
        transform: (raw) => raw as Product[],
      },
    });
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);
    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

    instance.update({ products: undefined });
    expect(instance.getState().products).toEqual([]);

    instance.destroy();
  });

  it("applies the limit the SDK owns, after the integration's transform", async () => {
    const { instance } = build({
      products: {
        fetch: async () => [product("a"), product("b"), product("c")],
        transform: (raw) => raw as Product[],
        limit: 2,
      },
    });
    await settle(instance);
    instance.handleTextChange("running shoes");
    await settle(instance);

    await vi.waitFor(() => expect(instance.getState().products).toHaveLength(2));

    instance.destroy();
  });
});

describe("AIAutocomplete — product price with a currency", () => {
  const PRICED_REPORT: CustomFieldsReport = {
    applied_filters: [],
    dropped_filters: [],
    items: {
      total: 1,
      matched: [
        { source_id: "item-1", title: "Chaqueta", price: "250.00", currency: "USD", handle: "c" },
      ],
    },
  };

  it.each([
    ["es", "250,00 US$"],
    ["en-US", "$250.00"],
  ])("formats the card price in the configured language %s", async (language, expected) => {
    serveReportForTypedQuery(PRICED_REPORT);
    const { el, instance } = build({ language });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("chaqueta");
    await settle(instance);

    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(1));
    const price = el.querySelector(".magicx-aia-product-price")?.textContent;
    expect(price?.replace(/ /g, " ")).toBe(expected);

    instance.destroy();
  });
});
