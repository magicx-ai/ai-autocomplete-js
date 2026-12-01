import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsController } from "../../src/controllers/productsController";
import type { Product, ProductsConfig } from "../../src/shared-types";
import { createStore, type Store } from "../../src/state";
import type { CoreState } from "../../src/types";

function product(id: string, title = `Product ${id}`): Product {
  return { id, title, url: `https://shop.test/${id}` };
}

/**
 * The controller only ever touches `products`, so a store with just that field
 * (cast to the full shape) is enough — and it doubles as the assertion that it
 * never reaches for `isLoading`, `error` or anything else on the suggestions
 * half: those aren't there to reach for.
 */
function store(products: Product[] = []): Store<CoreState> {
  return createStore({ products } as CoreState);
}

function alwaysCurrent() {
  return true;
}

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => {
  consoleWarn.mockClear();
});

describe("ProductsController", () => {
  it("transforms, caps at `limit`, and commits", async () => {
    const config: ProductsConfig = {
      fetch: async () => ({ items: ["a", "b", "c"] }),
      transform: (raw) => (raw as { items: string[] }).items.map((id) => product(id)),
      limit: 2,
    };
    const s = store();
    await new ProductsController(s, () => config).run(
      "shoes",
      new AbortController().signal,
      alwaysCurrent,
    );

    expect(s.get().products.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("keeps every result when no limit is configured", async () => {
    const config: ProductsConfig = {
      fetch: async () => null,
      transform: () => [product("a"), product("b"), product("c")],
    };
    const s = store();
    await new ProductsController(s, () => config).run(
      "shoes",
      new AbortController().signal,
      alwaysCurrent,
    );

    expect(s.get().products).toHaveLength(3);
  });

  it("does nothing at all when products is unconfigured", async () => {
    const s = store();
    const notify = vi.fn();
    s.subscribe(notify);

    await new ProductsController(s, () => undefined).run(
      "shoes",
      new AbortController().signal,
      alwaysCurrent,
    );

    expect(notify).not.toHaveBeenCalled();
    expect(s.get().products).toEqual([]);
  });

  it("never calls the integration with an empty query, and clears the strip", async () => {
    const fetch = vi.fn();
    const config: ProductsConfig = { fetch, transform: () => [] };
    const s = store([product("stale")]);

    await new ProductsController(s, () => config).run(
      "   ",
      new AbortController().signal,
      alwaysCurrent,
    );

    expect(fetch).not.toHaveBeenCalled();
    expect(s.get().products).toEqual([]);
  });

  describe("failure is silent", () => {
    it("clears the strip and logs once when fetch rejects", async () => {
      const config: ProductsConfig = {
        fetch: async () => {
          throw new Error("network down");
        },
        transform: () => [product("a")],
      };
      const s = store([product("stale")]);
      const controller = new ProductsController(s, () => config);

      await controller.run("shoes", new AbortController().signal, alwaysCurrent);
      await controller.run("boots", new AbortController().signal, alwaysCurrent);

      expect(s.get().products).toEqual([]);
      expect(consoleWarn).toHaveBeenCalledTimes(1);
    });

    it("clears the strip and logs once when transform throws", async () => {
      const config: ProductsConfig = {
        fetch: async () => ({ unexpected: "shape" }),
        transform: () => {
          throw new TypeError("cannot read property 'nodes' of undefined");
        },
      };
      const s = store([product("stale")]);
      const controller = new ProductsController(s, () => config);

      await controller.run("shoes", new AbortController().signal, alwaysCurrent);
      await controller.run("boots", new AbortController().signal, alwaysCurrent);

      expect(s.get().products).toEqual([]);
      expect(consoleWarn).toHaveBeenCalledTimes(1);
    });

    it("treats a non-array transform result as no results rather than a crash", async () => {
      const config: ProductsConfig = {
        fetch: async () => null,
        transform: () => undefined as unknown as Product[],
      };
      const s = store([product("stale")]);

      await new ProductsController(s, () => config).run(
        "shoes",
        new AbortController().signal,
        alwaysCurrent,
      );

      expect(s.get().products).toEqual([]);
      expect(consoleWarn).not.toHaveBeenCalled();
    });

    it("empty results just clear the strip — no log", async () => {
      const config: ProductsConfig = { fetch: async () => [], transform: () => [] };
      const s = store([product("stale")]);

      await new ProductsController(s, () => config).run(
        "shoes",
        new AbortController().signal,
        alwaysCurrent,
      );

      expect(s.get().products).toEqual([]);
      expect(consoleWarn).not.toHaveBeenCalled();
    });

    // Regression: the latch used to be module-level, so one instance's
    // transient failure permanently silenced the diagnostic for every other
    // autocomplete on the page — including a genuinely broken transform.
    it("latches per instance, not per module", async () => {
      const failing: ProductsConfig = {
        fetch: async () => {
          throw new Error("network down");
        },
        transform: () => [],
      };

      await new ProductsController(store(), () => failing).run(
        "shoes",
        new AbortController().signal,
        alwaysCurrent,
      );
      await new ProductsController(store(), () => failing).run(
        "boots",
        new AbortController().signal,
        alwaysCurrent,
      );

      expect(consoleWarn).toHaveBeenCalledTimes(2);
    });

    it("stays quiet when the SDK aborts its own request", async () => {
      const abort = new AbortController();
      const config: ProductsConfig = {
        fetch: async () => {
          abort.abort();
          const err = new Error("aborted");
          err.name = "AbortError";
          throw err;
        },
        transform: () => [],
      };
      const s = store([product("keep")]);

      await new ProductsController(s, () => config).run("shoes", abort.signal, alwaysCurrent);

      expect(consoleWarn).not.toHaveBeenCalled();
      // The newer query owns the strip now — the aborted run leaves it alone.
      expect(s.get().products.map((p) => p.id)).toEqual(["keep"]);
    });
  });

  describe("out-of-order protection", () => {
    it("drops a superseded response instead of rendering it", async () => {
      const config: ProductsConfig = {
        fetch: async () => [product("stale-result")],
        transform: (raw) => raw as Product[],
      };
      const s = store();
      let current = true;

      const run = new ProductsController(s, () => config).run(
        "sho",
        new AbortController().signal,
        () => current,
      );
      // A newer query went out while this one was in flight.
      current = false;
      await run;

      expect(s.get().products).toEqual([]);
    });

    it("drops a superseded failure instead of clearing the newer query's strip", async () => {
      const config: ProductsConfig = {
        fetch: async () => {
          throw new Error("slow request finally failed");
        },
        transform: () => [],
      };
      const s = store([product("from-newer-query")]);
      let current = true;

      const run = new ProductsController(s, () => config).run(
        "sho",
        new AbortController().signal,
        () => current,
      );
      current = false;
      await run;

      expect(s.get().products.map((p) => p.id)).toEqual(["from-newer-query"]);
    });

    it("ignores a resolved-after-abort response", async () => {
      const abort = new AbortController();
      const config: ProductsConfig = {
        fetch: async () => {
          // An integration that resolves rather than rejecting on abort.
          abort.abort();
          return [product("stale-result")];
        },
        transform: (raw) => raw as Product[],
      };
      const s = store();

      await new ProductsController(s, () => config).run("shoes", abort.signal, alwaysCurrent);

      expect(s.get().products).toEqual([]);
    });
  });

  it("hands the request's abort signal straight to the integration", async () => {
    const abort = new AbortController();
    const seen: AbortSignal[] = [];
    const config: ProductsConfig = {
      fetch: async (_query, signal) => {
        seen.push(signal);
        return [];
      },
      transform: () => [],
    };

    await new ProductsController(store(), () => config).run("shoes", abort.signal, alwaysCurrent);

    expect(seen).toEqual([abort.signal]);
  });

  it("does not notify subscribers when clearing an already-empty strip", async () => {
    const config: ProductsConfig = { fetch: async () => [], transform: () => [] };
    const s = store();
    const notify = vi.fn();
    s.subscribe(notify);

    await new ProductsController(s, () => config).run(
      "shoes",
      new AbortController().signal,
      alwaysCurrent,
    );

    expect(notify).not.toHaveBeenCalled();
  });
});
