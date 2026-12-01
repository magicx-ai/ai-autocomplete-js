import {
  type AutocompleteResponse,
  type Product,
  uiStringsFor,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ProductStrip } from "../../src/components/ProductStrip";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const RUNNER: Product = { id: "p1", title: "Merino Runner", url: "https://shop.test/p1" };
const SOLD_OUT: Product = { id: "p2", title: "Wool Loafer", available: false };

function setup(
  products: Product[],
  onAddToCart?: (product: Product) => void | PromiseLike<unknown>,
  layout: "row" | "list" = "row",
) {
  const onSelect = vi.fn();
  const onFocusChange = vi.fn();
  const utils = render(
    <div data-aia-dropdown="">
      <ProductStrip
        products={products}
        listboxId="lb"
        onSelect={onSelect}
        onAddToCart={onAddToCart}
        onFocusChange={onFocusChange}
        layout={layout}
      />
    </div>,
  );
  return { ...utils, onSelect, onFocusChange };
}

function cartOf(container: HTMLElement, id = 0): HTMLElement | null {
  const card = container.querySelectorAll<HTMLElement>("[data-aia-product]")[id];
  return card?.querySelector<HTMLElement>("[data-aia-product-cart]") ?? null;
}

describe("ProductStrip photo fill", () => {
  const TALL: Product = { ...RUNNER, imageUrl: "https://cdn.test/tall.jpg" };

  function loadTall(container: HTMLElement) {
    const img = container.querySelector("img") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 300 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    fireEvent.load(img);
  }

  const fillX = (container: HTMLElement) =>
    container
      .querySelector<HTMLElement>("[data-aia-product]")
      ?.style.getPropertyValue("--aia-product-photo-fill-x");

  it("puts the loaded photo's fill on the card", () => {
    const { container } = setup([TALL], vi.fn());
    loadTall(container);
    expect(fillX(container)).toBe("0.75");
    expect(
      container
        .querySelector<HTMLElement>("[data-aia-product]")
        ?.style.getPropertyValue("--aia-product-photo-fill-y"),
    ).toBe("1");
  });

  it.each([
    ["changes", "https://cdn.test/other.jpg"],
    ["goes away", undefined],
  ])("drops the old fill when the image %s", (_, imageUrl) => {
    const { container, rerender } = setup([TALL], vi.fn());
    loadTall(container);
    rerender(
      <div data-aia-dropdown="">
        <ProductStrip
          products={[{ ...TALL, imageUrl }]}
          listboxId="lb"
          onSelect={vi.fn()}
          onAddToCart={vi.fn()}
          layout="row"
        />
      </div>,
    );
    expect(fillX(container)).toBe("");
  });
});

/** A promise the test settles by hand. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("ProductStrip — add-to-cart button", () => {
  it("draws no button without a handler", () => {
    const { container } = setup([RUNNER]);
    expect(container.querySelector("[data-aia-product-cart]")).toBeNull();
    expect(container.querySelector("[data-aia-product-has-cart]")).toBeNull();
  });

  it("draws the button on available cards only, as a direct child of the card", () => {
    const { container } = setup([RUNNER, SOLD_OUT], vi.fn());
    const [available, soldOut] = Array.from(
      container.querySelectorAll<HTMLElement>("[data-aia-product]"),
    );
    const cart = cartOf(container);
    expect(cart).not.toBeNull();
    // Not inside the aria-hidden media tile.
    expect(cart?.parentElement).toBe(available);
    expect(cart?.tagName).toBe("SPAN");
    expect(cart).toHaveAttribute("role", "button");
    expect(cart).toHaveAttribute("tabindex", "0");
    expect(cart).toHaveAttribute("aria-label", "Add to cart: Merino Runner");
    expect(cart?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(available).toHaveAttribute("data-aia-product-has-cart", "");
    expect(soldOut.querySelector("[data-aia-product-cart]")).toBeNull();
    expect(soldOut).not.toHaveAttribute("data-aia-product-has-cart");
  });

  it("a click calls the handler with the product and never selects the card", () => {
    const onAddToCart = vi.fn();
    const { container, onSelect } = setup([RUNNER], onAddToCart);
    const cart = cartOf(container) as HTMLElement;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    cart.dispatchEvent(click);
    expect(onAddToCart).toHaveBeenCalledTimes(1);
    expect(onAddToCart).toHaveBeenCalledWith(RUNNER);
    expect(onSelect).not.toHaveBeenCalled();
    // The card's <a> does not navigate either.
    expect(click.defaultPrevented).toBe(true);
  });

  it.each(["Enter", " "])("%j on the button adds without selecting", (key) => {
    const onAddToCart = vi.fn();
    const { container, onSelect } = setup([RUNNER], onAddToCart);
    fireEvent.keyDown(cartOf(container) as HTMLElement, { key });
    expect(onAddToCart).toHaveBeenCalledWith(RUNNER);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("is adding while the promise is pending, ignores presses, then keeps added", async () => {
    vi.useFakeTimers();
    try {
      const pending = deferred();
      const onAddToCart = vi.fn(() => pending.promise);
      const { container } = setup([RUNNER], onAddToCart);
      const cart = cartOf(container) as HTMLElement;

      fireEvent.click(cart);
      expect(cart).toHaveAttribute("data-aia-cart-state", "adding");
      expect(cart).toHaveAttribute("aria-busy", "true");
      // The stylesheet swaps the cart for this arc while adding.
      expect(cart.querySelector('path[d="M12 4a8 8 0 1 0 8 8"]')).not.toBeNull();
      fireEvent.click(cart);
      expect(onAddToCart).toHaveBeenCalledTimes(1);

      await act(async () => pending.resolve());
      expect(cart).toHaveAttribute("data-aia-cart-state", "added");
      expect(cart).not.toHaveAttribute("aria-busy");

      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(cart).toHaveAttribute("data-aia-cart-state", "added");
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds again from added: adding, then added again", async () => {
    let pending = deferred();
    const onAddToCart = vi.fn(() => pending.promise);
    const { container } = setup([RUNNER], onAddToCart);
    const cart = cartOf(container) as HTMLElement;
    fireEvent.click(cart);
    await act(async () => pending.resolve());
    expect(cart).toHaveAttribute("data-aia-cart-state", "added");

    pending = deferred();
    fireEvent.click(cart);
    expect(onAddToCart).toHaveBeenCalledTimes(2);
    expect(cart).toHaveAttribute("data-aia-cart-state", "adding");
    expect(cart).toHaveAttribute("aria-busy", "true");
    await act(async () => pending.resolve());
    expect(cart).toHaveAttribute("data-aia-cart-state", "added");
    expect(cart).not.toHaveAttribute("aria-busy");
  });

  it("goes back to rest from added when a later add rejects", async () => {
    let pending = deferred();
    const { container } = setup([RUNNER], () => pending.promise);
    const cart = cartOf(container) as HTMLElement;
    fireEvent.click(cart);
    await act(async () => pending.resolve());
    expect(cart).toHaveAttribute("data-aia-cart-state", "added");
    pending = deferred();
    fireEvent.click(cart);
    await act(async () => pending.reject(new Error("out of stock")));
    expect(cart).not.toHaveAttribute("data-aia-cart-state");
  });

  it("keeps added through a price-only change and drops it when the product changes", async () => {
    const onAddToCart = vi.fn();
    const strip = (products: Product[]) => (
      <div data-aia-dropdown="">
        <ProductStrip
          products={products}
          listboxId="lb"
          onSelect={vi.fn()}
          onAddToCart={onAddToCart}
          onFocusChange={vi.fn()}
        />
      </div>
    );
    const { container, rerender } = render(strip([RUNNER]));
    await act(async () => {
      fireEvent.click(cartOf(container) as HTMLElement);
    });
    expect(cartOf(container)).toHaveAttribute("data-aia-cart-state", "added");

    rerender(strip([{ ...RUNNER, price: "$99.00" }]));
    expect(cartOf(container)).toHaveAttribute("data-aia-cart-state", "added");

    rerender(strip([{ ...RUNNER, title: "Merino Runner II" }]));
    expect(cartOf(container)).not.toHaveAttribute("data-aia-cart-state");

    await act(async () => {
      fireEvent.click(cartOf(container) as HTMLElement);
    });
    expect(cartOf(container)).toHaveAttribute("data-aia-cart-state", "added");
    rerender(strip([{ id: "p3", title: "Wool Lounger" }]));
    expect(cartOf(container)).not.toHaveAttribute("data-aia-cart-state");
  });

  it("goes back to rest when the handler rejects or throws", async () => {
    const pending = deferred();
    const { container } = setup([RUNNER], () => pending.promise);
    const cart = cartOf(container) as HTMLElement;
    fireEvent.click(cart);
    await act(async () => pending.reject(new Error("out of stock")));
    expect(cart).not.toHaveAttribute("data-aia-cart-state");
    expect(cart).not.toHaveAttribute("aria-busy");

    const throwing = setup([RUNNER], () => {
      throw new Error("boom");
    });
    const second = cartOf(throwing.container) as HTMLElement;
    await act(async () => {
      fireEvent.click(second);
    });
    expect(second).not.toHaveAttribute("data-aia-cart-state");
  });

  it("a synchronous handler still shows added", async () => {
    const { container } = setup([RUNNER], () => {});
    const cart = cartOf(container) as HTMLElement;
    await act(async () => {
      fireEvent.click(cart);
    });
    expect(cart).toHaveAttribute("data-aia-cart-state", "added");
  });

  it("reports focus moving onto the button, and blur out of the panel", () => {
    const { container, onFocusChange } = setup([RUNNER], vi.fn());
    const cart = cartOf(container) as HTMLElement;
    fireEvent.focus(cart);
    expect(onFocusChange).toHaveBeenLastCalledWith(true);
    fireEvent.blur(cart, { relatedTarget: null });
    expect(onFocusChange).toHaveBeenLastCalledWith(false);
  });

  it("names the button by the localized string", () => {
    render(
      <ProductStrip
        products={[RUNNER]}
        listboxId="lb"
        onSelect={vi.fn()}
        onAddToCart={vi.fn()}
        strings={uiStringsFor("es")}
      />,
    );
    expect(screen.getByRole("button", { name: "Añadir al carrito: Merino Runner" })).toBeTruthy();
  });
});

// --- The hook's plumbing: `onProductAddToCart` → dropdownProps / addProductToCart ---

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";
const RESPONSE: AutocompleteResponse = {
  data: { raw_query: "", input: [], suggestions: [] },
  meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
};

describe("useAIAutocomplete — onProductAddToCart", () => {
  const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
  beforeAll(() => {
    vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
    server.listen({ onUnhandledRequest: "error" });
  });
  afterEach(() => server.resetHandlers());
  afterAll(() => {
    server.close();
    vi.unstubAllEnvs();
    consoleWarn.mockRestore();
  });

  function serve() {
    server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
  }

  it("leaves dropdownProps without a cart handler when none is set", async () => {
    serve();
    const { result } = renderHook(() => useAIAutocomplete({}));
    expect(result.current.dropdownProps.onProductAddToCart).toBeUndefined();
    await act(async () => {
      await result.current.addProductToCart(RUNNER);
    });
  });

  it("routes a press through the core to the latest handler", async () => {
    serve();
    const first = vi.fn();
    const second = vi.fn(() => Promise.resolve("ok"));
    const { result, rerender } = renderHook(
      ({ handler }) => useAIAutocomplete({ onProductAddToCart: handler }),
      { initialProps: { handler: first as (product: Product) => unknown } },
    );
    await act(async () => {});
    expect(typeof result.current.dropdownProps.onProductAddToCart).toBe("function");

    rerender({ handler: second });
    await act(async () => {
      await result.current.dropdownProps.onProductAddToCart?.(RUNNER);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(RUNNER);
  });

  it("rejects with the handler's error", async () => {
    serve();
    const { result } = renderHook(() =>
      useAIAutocomplete({ onProductAddToCart: () => Promise.reject(new Error("nope")) }),
    );
    await act(async () => {});
    await expect(result.current.addProductToCart(RUNNER)).rejects.toThrow("nope");
  });
});
