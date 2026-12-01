import { describe, expect, it, vi } from "vitest";
import { PANEL_GHOST_CLASS } from "../../src/render/ghost";
import { renderProductStrip, setProductStripFocusable } from "../../src/render/renderProductStrip";
import type { Product } from "../../src/shared-types";

const FULL: Product = {
  id: "p1",
  title: "Merino Runner",
  url: "https://shop.test/products/merino-runner",
  imageUrl: "https://cdn.test/merino.jpg",
  price: "$120.00",
  vendor: "Allbirds",
};

function host(): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("data-aia-dropdown", "");
  return el;
}

function render(products: Product[], handlers: Partial<{ select: () => void }> = {}) {
  const parent = host();
  const onSelect = vi.fn(handlers.select);
  const onFocusChange = vi.fn();
  renderProductStrip(parent, products, "lb", onSelect, onFocusChange);
  return { parent, onSelect, onFocusChange };
}

function cards(parent: HTMLElement): HTMLElement[] {
  return Array.from(parent.querySelectorAll<HTMLElement>("[data-aia-product]"));
}

describe("renderProductStrip", () => {
  it.each([
    undefined,
    null,
    "",
    "   ",
  ])("renders a decorative initial for missing URL %s", (imageUrl) => {
    const parent = host();
    renderProductStrip(
      parent,
      [{ ...FULL, title: "  slack", imageUrl }],
      "lb",
      vi.fn(),
      vi.fn(),
      "list",
      "initial",
    );
    const initial = parent.querySelector("[data-aia-product-initial]");
    expect(initial?.textContent).toBe("S");
    expect(initial?.getAttribute("aria-hidden")).toBe("true");
    expect(parent.querySelector("[data-aia-product-placeholder]")).toBeNull();
    expect(parent.querySelector("img")).toBeNull();
  });

  it.each([
    "image",
    "initial",
  ] as const)("uses the %s fallback on error and retries a changed URL", (imageFallback) => {
    const parent = host();
    const draw = (products: Product[]) =>
      renderProductStrip(parent, products, "lb", vi.fn(), vi.fn(), "row", imageFallback);
    draw([FULL]);
    const img = parent.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(FULL.imageUrl);
    img.dispatchEvent(new Event("error"));
    expect(parent.querySelector("img")).toBeNull();
    const selector =
      imageFallback === "initial" ? "[data-aia-product-initial]" : "[data-aia-product-placeholder]";
    expect(parent.querySelector(selector)).toBeTruthy();
    draw([{ ...FULL }]);
    expect(parent.querySelector("img")).toBeNull();
    draw([{ ...FULL, imageUrl: "https://cdn.test/new.png" }]);
    expect(parent.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/new.png");
    expect(parent.querySelector(selector)).toBeNull();
    draw([FULL]);
    expect(parent.querySelector("img")?.getAttribute("src")).toBe(FULL.imageUrl);
  });

  // The media fill is the placeholder until the photo paints; the CSS drops
  // it on this attribute.
  it("marks the media tile once its photo loads", () => {
    const parent = host();
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "row", "image");
    const media = parent.querySelector(".magicx-aia-product-media");
    expect(media?.hasAttribute("data-aia-image-loaded")).toBe(false);
    parent.querySelector("img")?.dispatchEvent(new Event("load"));
    expect(media?.hasAttribute("data-aia-image-loaded")).toBe(true);
  });

  it("falls back from a Shopify thumbnail to the original before the placeholder", () => {
    const original = "https://cdn.shopify.com/s/files/1/0618/files/merino.png?v=3";
    const { parent } = render([{ ...FULL, imageUrl: original }]);
    const img = parent.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(`${original}&width=360&format=pjpg`);
    img.dispatchEvent(new Event("error"));
    expect(parent.querySelector("img")).toBe(img);
    expect(img.getAttribute("src")).toBe(original);
    expect(parent.querySelector("[data-aia-product-placeholder]")).toBeNull();
    img.dispatchEvent(new Event("error"));
    expect(parent.querySelector("img")).toBeNull();
    expect(parent.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
  });

  it("changes fallback mode after a load failure without rebuilding the card or retrying", () => {
    const { parent } = render([FULL]);
    const card = cards(parent)[0];
    parent.querySelector("img")!.dispatchEvent(new Event("error"));
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "row", "initial");
    expect(parent.querySelector("[data-aia-product-initial]")?.textContent).toBe("M");
    expect(parent.querySelector("img")).toBeNull();
    expect(cards(parent)[0]).toBe(card);
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "row", "image");
    expect(parent.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    expect(parent.querySelector("[data-aia-product-initial]")).toBeNull();
  });

  it("lays the cards out as a row unless told otherwise", () => {
    const { parent } = render([FULL]);
    const section = parent.querySelector<HTMLElement>(".magicx-aia-products");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("row");
  });

  it("marks the section for the list layout, and follows a change of layout", () => {
    const parent = host();
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "list");
    const section = parent.querySelector<HTMLElement>(".magicx-aia-products");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("list");
    // The same cards, re-laid out: the section and its cards are reused, only
    // the attribute changes.
    const card = cards(parent)[0];
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "row");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("row");
    expect(cards(parent)[0]).toBe(card);
  });

  it("marks a sold-out product with a badge assistive tech reads", () => {
    const { parent } = render([{ ...FULL, available: false }]);
    const [card] = cards(parent);
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(true);
    const badge = card.querySelector(".magicx-aia-product-badge");
    expect(badge?.textContent).toBe("Sold out");
    // In the text column, not the aria-hidden media tile, so it is announced.
    expect(badge?.closest("[aria-hidden]")).toBeNull();
    expect(badge?.parentElement?.classList.contains("magicx-aia-product-body")).toBe(true);
  });

  it.each([true, undefined])("shows no badge when available is %s", (available) => {
    const { parent } = render([{ ...FULL, available }]);
    const [card] = cards(parent);
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(false);
    expect(card.querySelector(".magicx-aia-product-badge")).toBeNull();
  });

  it("rebuilds a card whose availability changed", () => {
    const parent = host();
    renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn());
    renderProductStrip(parent, [{ ...FULL, available: false }], "lb", vi.fn(), vi.fn());
    expect(cards(parent)[0].querySelector(".magicx-aia-product-badge")).not.toBeNull();
  });

  it("renders nothing when there are no products", () => {
    const { parent } = render([]);
    expect(parent.querySelector(".magicx-aia-products")).toBeNull();
  });

  it("removes the section when the products go away", () => {
    const { parent } = render([FULL]);
    expect(parent.querySelector(".magicx-aia-products")).toBeTruthy();

    renderProductStrip(parent, [], "lb", vi.fn(), vi.fn());
    expect(parent.querySelector(".magicx-aia-products")).toBeNull();
  });

  it("labels the section and points the group at that label", () => {
    const { parent } = render([FULL]);
    const section = parent.querySelector<HTMLElement>(".magicx-aia-products");
    const label = parent.querySelector<HTMLElement>(".magicx-aia-products-label");

    expect(section?.getAttribute("role")).toBe("group");
    expect(section?.getAttribute("aria-labelledby")).toBe("lb-products-label");
    expect(label?.id).toBe("lb-products-label");
    expect(label?.textContent).toBe("Items");
  });

  it("renders a full card with image, vendor, title and price", () => {
    const { parent } = render([FULL]);
    const card = cards(parent)[0];

    expect(card.querySelector<HTMLImageElement>(".magicx-aia-product-image")?.src).toBe(
      FULL.imageUrl,
    );
    expect(card.querySelector(".magicx-aia-product-vendor")?.textContent).toBe("Allbirds");
    expect(card.querySelector(".magicx-aia-product-title")?.textContent).toBe("Merino Runner");
    expect(card.querySelector(".magicx-aia-product-price")?.textContent).toBe("$120.00");
  });

  describe("a price before a markdown", () => {
    it("strikes it through after the price, inside the price line", () => {
      const { parent } = render([{ ...FULL, compareAtPrice: "$160.00" }]);
      const price = cards(parent)[0].querySelector(".magicx-aia-product-price");
      const was = price?.querySelector("s.magicx-aia-product-compare-at");

      expect(price?.firstChild?.textContent).toBe("$120.00");
      expect(was?.textContent).toBe("$160.00");
    });

    it("renders no struck price when the product has none", () => {
      const { parent } = render([FULL]);
      expect(parent.querySelector(".magicx-aia-product-compare-at")).toBeNull();
    });

    it("renders no struck price without a price to stand beside", () => {
      const { parent } = render([{ ...FULL, price: undefined, compareAtPrice: "$160.00" }]);
      expect(parent.querySelector(".magicx-aia-product-compare-at")).toBeNull();
    });

    it("adds, changes and removes it on the same card", () => {
      const parent = host();
      const draw = (product: Product) =>
        renderProductStrip(parent, [product], "lb", vi.fn(), vi.fn());
      draw(FULL);
      const card = cards(parent)[0];

      draw({ ...FULL, compareAtPrice: "$160.00" });
      expect(card.querySelector(".magicx-aia-product-compare-at")?.textContent).toBe("$160.00");

      draw({ ...FULL, price: "$99.00", compareAtPrice: "$150.00" });
      expect(card.querySelector(".magicx-aia-product-price")?.firstChild?.textContent).toBe(
        "$99.00",
      );
      expect(card.querySelector(".magicx-aia-product-compare-at")?.textContent).toBe("$150.00");

      draw({ ...FULL, price: "$99.00" });
      expect(card.querySelector(".magicx-aia-product-compare-at")).toBeNull();
      expect(card.querySelector(".magicx-aia-product-price")?.textContent).toBe("$99.00");
      expect(cards(parent)[0]).toBe(card);
    });
  });

  describe("showVendor", () => {
    function draw(parent: HTMLElement, products: Product[], showVendor?: boolean) {
      renderProductStrip(
        parent,
        products,
        "lb",
        vi.fn(),
        vi.fn(),
        "row",
        "image",
        undefined,
        undefined,
        showVendor,
      );
    }

    it("draws the vendor line above the title by default", () => {
      const parent = host();
      draw(parent, [FULL]);
      const vendor = parent.querySelector(".magicx-aia-product-vendor");
      expect(vendor?.textContent).toBe("Allbirds");
      expect(vendor?.nextElementSibling?.className).toBe("magicx-aia-product-title");
    });

    it("emits no vendor element when off, and leaves the rest of the card alone", () => {
      const parent = host();
      draw(parent, [FULL], false);
      expect(parent.querySelector(".magicx-aia-product-vendor")).toBeNull();
      expect(parent.querySelector(".magicx-aia-product-title")?.textContent).toBe("Merino Runner");
      expect(parent.querySelector(".magicx-aia-product-price")?.textContent).toBe("$120.00");
    });

    it("removes and restores the line on the same card when the option changes", () => {
      const parent = host();
      draw(parent, [FULL]);
      const [card] = cards(parent);
      draw(parent, [FULL], false);
      expect(cards(parent)[0]).toBe(card);
      expect(parent.querySelector(".magicx-aia-product-vendor")).toBeNull();
      draw(parent, [FULL], true);
      expect(cards(parent)[0]).toBe(card);
      const vendor = parent.querySelector(".magicx-aia-product-vendor");
      expect(vendor?.textContent).toBe("Allbirds");
      expect(vendor?.nextElementSibling?.className).toBe("magicx-aia-product-title");
    });

    it("leaves a product without a vendor unchanged either way", () => {
      const { vendor: _vendor, ...noVendor } = FULL;
      const on = host();
      draw(on, [noVendor], true);
      const off = host();
      draw(off, [noVendor], false);
      expect(off.innerHTML).toBe(on.innerHTML);
      expect(off.querySelector(".magicx-aia-product-vendor")).toBeNull();
    });
  });

  describe("optional fields — the card reflows rather than leaving a gap", () => {
    it("renders the placeholder tile when imageUrl is missing", () => {
      const { parent } = render([{ ...FULL, imageUrl: undefined }]);
      const media = parent.querySelector<HTMLElement>(".magicx-aia-product-media");

      expect(media).toBeTruthy();
      expect(media?.hasAttribute("data-aia-product-placeholder")).toBe(true);
      expect(media?.querySelector("img")).toBeNull();
    });

    it("renders the placeholder tile when imageUrl is explicitly null", () => {
      const { parent } = render([{ ...FULL, imageUrl: null }]);
      const media = parent.querySelector<HTMLElement>(".magicx-aia-product-media");

      expect(media?.hasAttribute("data-aia-product-placeholder")).toBe(true);
    });

    it("emits no vendor element when vendor is missing", () => {
      const { parent } = render([{ ...FULL, vendor: undefined }]);
      expect(parent.querySelector(".magicx-aia-product-vendor")).toBeNull();
      expect(parent.querySelector(".magicx-aia-product-title")?.textContent).toBe("Merino Runner");
    });

    it("emits no price element when price is missing", () => {
      const { parent } = render([{ ...FULL, price: undefined }]);
      expect(parent.querySelector(".magicx-aia-product-price")).toBeNull();
    });

    it("renders a title-only product with no empty boxes at all", () => {
      const { parent } = render([{ id: "bare", title: "Bare", url: "https://shop.test/bare" }]);
      const card = cards(parent)[0];

      expect(card.querySelector(".magicx-aia-product-title")?.textContent).toBe("Bare");
      expect(card.querySelector(".magicx-aia-product-vendor")).toBeNull();
      expect(card.querySelector(".magicx-aia-product-price")).toBeNull();
      expect(card.querySelector("img")).toBeNull();
      // Media tile stays (it's the placeholder), body holds only the title.
      expect(card.querySelector(".magicx-aia-product-body")?.children).toHaveLength(1);
    });
  });

  describe("selection emits, it does not navigate", () => {
    it("fires onProductSelect and prevents the link's navigation", () => {
      const { parent, onSelect } = render([FULL]);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      cards(parent)[0].dispatchEvent(event);

      expect(onSelect).toHaveBeenCalledWith(FULL);
      expect(event.defaultPrevented).toBe(true);
    });

    it("keeps a real href so cmd-click and copy-link-address still work", () => {
      const { parent } = render([FULL]);
      expect(cards(parent)[0].getAttribute("href")).toBe(FULL.url);
    });

    // jsdom logs "Not implemented: navigation to another Document" for the
    // cases below — that log IS the assertion's point: the click was left
    // un-prevented, so the environment tried to follow the link.
    it("leaves modifier clicks to the browser and does not emit", () => {
      for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) {
        const { parent, onSelect } = render([FULL]);
        const event = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          [modifier]: true,
        });
        cards(parent)[0].dispatchEvent(event);

        expect(onSelect).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
      }
    });

    it("leaves non-primary-button clicks to the browser", () => {
      const { parent, onSelect } = render([FULL]);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 1 });
      cards(parent)[0].dispatchEvent(event);

      expect(onSelect).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe("keyboard", () => {
    it("cards are in the tab order and carry the option role", () => {
      const { parent } = render([FULL]);
      const card = cards(parent)[0];

      expect(card.tabIndex).toBe(0);
      expect(card.getAttribute("role")).toBe("option");
      expect(card.getAttribute("aria-selected")).toBe("false");
    });

    it("activates on Enter and on Space", () => {
      for (const key of ["Enter", " "]) {
        const { parent, onSelect } = render([FULL]);
        const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        cards(parent)[0].dispatchEvent(event);

        expect(onSelect).toHaveBeenCalledWith(FULL);
        expect(event.defaultPrevented).toBe(true);
      }
    });

    it("ignores other keys so typing still reaches the input", () => {
      const { parent, onSelect } = render([FULL]);
      cards(parent)[0].dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));

      expect(onSelect).not.toHaveBeenCalled();
    });

    it("setProductStripFocusable pulls the cards out of the tab order", () => {
      const { parent } = render([FULL, { ...FULL, id: "p2" }]);

      setProductStripFocusable(parent, false);
      expect(cards(parent).map((c) => c.tabIndex)).toEqual([-1, -1]);

      setProductStripFocusable(parent, true);
      expect(cards(parent).map((c) => c.tabIndex)).toEqual([0, 0]);
    });

    it("setProductStripFocusable leaves the crossfade copy's cards out of the tab order", () => {
      const { parent } = render([FULL]);
      // The crossfade's frozen copy, its cards already taken out of the tab order.
      const ghost = document.createElement("div");
      ghost.className = PANEL_GHOST_CLASS;
      const copy = cards(parent)[0].cloneNode(true) as HTMLElement;
      copy.tabIndex = -1;
      ghost.appendChild(copy);
      parent.appendChild(ghost);

      setProductStripFocusable(parent, true);
      expect(copy.tabIndex).toBe(-1);
      expect(cards(parent)[0].tabIndex).toBe(0);
    });
  });

  describe("focus reporting keeps the panel open", () => {
    it("reports focused when a card takes focus", () => {
      const { parent, onFocusChange } = render([FULL]);
      cards(parent)[0].dispatchEvent(new FocusEvent("focus"));

      expect(onFocusChange).toHaveBeenCalledWith(true);
    });

    it("reports blurred when focus leaves the dropdown entirely", () => {
      const { parent, onFocusChange } = render([FULL]);
      const outside = document.createElement("button");
      cards(parent)[0].dispatchEvent(new FocusEvent("blur", { relatedTarget: outside }));

      expect(onFocusChange).toHaveBeenCalledWith(false);
    });

    it("stays focused when focus moves between cards", () => {
      const { parent, onFocusChange } = render([FULL, { ...FULL, id: "p2" }]);
      const [first, second] = cards(parent);
      first.dispatchEvent(new FocusEvent("blur", { relatedTarget: second }));

      expect(onFocusChange).not.toHaveBeenCalledWith(false);
    });
  });

  describe("reconciliation", () => {
    it("indexes card ids off the listbox id", () => {
      const { parent } = render([FULL, { ...FULL, id: "p2" }]);
      expect(cards(parent).map((c) => c.id)).toEqual(["lb-product-0", "lb-product-1"]);
    });

    it("reuses a card whose product is unchanged", () => {
      const { parent } = render([FULL]);
      const before = cards(parent)[0];

      renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn());
      expect(cards(parent)[0]).toBe(before);
    });

    it("rebuilds a card when the same id comes back with a different title", () => {
      const { parent } = render([FULL]);
      const before = cards(parent)[0];

      const onSelect = vi.fn();
      const updated = { ...FULL, title: "Updated title" };
      renderProductStrip(parent, [updated], "lb", onSelect, vi.fn());

      const after = cards(parent)[0];
      expect(after).not.toBe(before);
      expect(after.querySelector(".magicx-aia-product-title")?.textContent).toBe("Updated title");

      after.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(onSelect).toHaveBeenCalledWith(updated);
    });

    it("renders many products as a single scroll row", () => {
      const many = Array.from({ length: 40 }, (_, i) => ({ ...FULL, id: `p${i}` }));
      const { parent } = render(many);

      expect(parent.querySelectorAll(".magicx-aia-products-row")).toHaveLength(1);
      expect(cards(parent)).toHaveLength(40);
    });
  });
});

describe("renderProductStrip add to cart", () => {
  function renderWithCart(products: Product[], add: (product: Product) => Promise<void>) {
    const parent = host();
    const onSelect = vi.fn();
    const onFocusChange = vi.fn();
    const onAddToCart = vi.fn(add);
    renderProductStrip(
      parent,
      products,
      "lb",
      onSelect,
      onFocusChange,
      "row",
      "image",
      undefined,
      onAddToCart,
    );
    return { parent, onSelect, onFocusChange, onAddToCart };
  }

  it("draws no button without a handler", () => {
    const { parent } = render([FULL]);
    expect(parent.querySelector("[data-aia-product-cart]")).toBeNull();
    expect(cards(parent)[0].hasAttribute("data-aia-product-has-cart")).toBe(false);
  });

  it("draws a labelled button outside the hidden media tile on available cards only", () => {
    const { parent } = renderWithCart(
      [FULL, { ...FULL, id: "p2", title: "Gone", available: false }],
      () => Promise.resolve(),
    );
    const [available, soldOut] = cards(parent);
    const button = available.querySelector<HTMLElement>("[data-aia-product-cart]");
    expect(button?.getAttribute("role")).toBe("button");
    expect(button?.getAttribute("aria-label")).toBe("Add to cart: Merino Runner");
    expect(button?.tabIndex).toBe(0);
    expect(button?.parentElement).toBe(available);
    expect(available.hasAttribute("data-aia-product-has-cart")).toBe(true);
    expect(soldOut.querySelector("[data-aia-product-cart]")).toBeNull();
  });

  it("adds without selecting or following the card's link", async () => {
    const { parent, onSelect, onAddToCart } = renderWithCart([FULL], () => Promise.resolve());
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    button.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onAddToCart).toHaveBeenCalledWith(FULL);
    expect(onSelect).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(button.getAttribute("data-aia-cart-state")).toBe("added"));
  });

  it("adds on Enter and Space without selecting the card", () => {
    const { parent, onSelect, onAddToCart } = renderWithCart([FULL], () => new Promise(() => {}));
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onAddToCart).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows progress, ignores presses while adding, then keeps the check", async () => {
    vi.useFakeTimers();
    try {
      let finish: () => void = () => {};
      const { parent, onAddToCart } = renderWithCart(
        [FULL],
        () => new Promise<void>((resolve) => (finish = resolve)),
      );
      const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
      button.click();
      expect(button.getAttribute("data-aia-cart-state")).toBe("adding");
      expect(button.getAttribute("aria-busy")).toBe("true");
      // The stylesheet swaps the cart for this arc while adding.
      expect(button.querySelector(".magicx-aia-product-cart-spinner")).not.toBeNull();
      button.click();
      expect(onAddToCart).toHaveBeenCalledTimes(1);
      finish();
      await vi.waitFor(() => expect(button.getAttribute("data-aia-cart-state")).toBe("added"));
      expect(button.hasAttribute("aria-busy")).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(button.getAttribute("data-aia-cart-state")).toBe("added");
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds again from the check: adding, then added again", async () => {
    let finish: () => void = () => {};
    const { parent, onAddToCart } = renderWithCart(
      [FULL],
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    button.click();
    finish();
    await vi.waitFor(() => expect(button.getAttribute("data-aia-cart-state")).toBe("added"));
    button.click();
    expect(onAddToCart).toHaveBeenCalledTimes(2);
    expect(button.getAttribute("data-aia-cart-state")).toBe("adding");
    expect(button.getAttribute("aria-busy")).toBe("true");
    finish();
    await vi.waitFor(() => expect(button.getAttribute("data-aia-cart-state")).toBe("added"));
    expect(button.hasAttribute("aria-busy")).toBe(false);
  });

  it("returns to rest from the check when a later add fails", async () => {
    let settle: { resolve: () => void; reject: (e: Error) => void } | undefined;
    const { parent } = renderWithCart(
      [FULL],
      () => new Promise<void>((resolve, reject) => (settle = { resolve, reject })),
    );
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    button.click();
    settle?.resolve();
    await vi.waitFor(() => expect(button.getAttribute("data-aia-cart-state")).toBe("added"));
    button.click();
    settle?.reject(new Error("422"));
    await vi.waitFor(() => expect(button.hasAttribute("data-aia-cart-state")).toBe(false));
  });

  it("keeps the check through a price-only update and drops it when the product changes", async () => {
    const { parent, onAddToCart } = renderWithCart([FULL], () => Promise.resolve());
    const rerender = (products: Product[]) =>
      renderProductStrip(
        parent,
        products,
        "lb",
        vi.fn(),
        vi.fn(),
        "row",
        "image",
        undefined,
        onAddToCart,
      );
    parent.querySelector<HTMLElement>("[data-aia-product-cart]")!.click();
    await vi.waitFor(() =>
      expect(
        parent.querySelector("[data-aia-product-cart]")!.getAttribute("data-aia-cart-state"),
      ).toBe("added"),
    );
    rerender([{ ...FULL, price: "$99.00" }]);
    expect(
      parent.querySelector("[data-aia-product-cart]")!.getAttribute("data-aia-cart-state"),
    ).toBe("added");
    rerender([{ ...FULL, title: "Merino Runner II" }]);
    expect(
      parent.querySelector("[data-aia-product-cart]")!.hasAttribute("data-aia-cart-state"),
    ).toBe(false);
    rerender([{ ...FULL, id: "p2", title: "Wool Lounger" }]);
    expect(
      parent.querySelector("[data-aia-product-cart]")!.hasAttribute("data-aia-cart-state"),
    ).toBe(false);
  });

  it("returns to rest when the add fails", async () => {
    const { parent } = renderWithCart([FULL], () => Promise.reject(new Error("422")));
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    button.click();
    expect(button.getAttribute("data-aia-cart-state")).toBe("adding");
    await vi.waitFor(() => expect(button.hasAttribute("data-aia-cart-state")).toBe(false));
    expect(button.hasAttribute("aria-busy")).toBe(false);
  });

  it("adds the latest product after a price-only update", () => {
    const { parent, onAddToCart } = renderWithCart([FULL], () => Promise.resolve());
    const repriced = { ...FULL, price: "$99.00" };
    renderProductStrip(
      parent,
      [repriced],
      "lb",
      vi.fn(),
      vi.fn(),
      "row",
      "image",
      undefined,
      onAddToCart,
    );
    parent.querySelector<HTMLElement>("[data-aia-product-cart]")!.click();
    expect(onAddToCart).toHaveBeenCalledWith(repriced);
  });

  it("marks the card with how much of the tile the loaded photo fills", () => {
    const { parent } = renderWithCart([FULL], () => Promise.resolve());
    const card = cards(parent)[0];
    const img = parent.querySelector("img")!;
    // A tall photo, 3:4: three quarters of the tile across, all of it down.
    Object.defineProperty(img, "naturalWidth", { value: 300 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    img.dispatchEvent(new Event("load"));
    expect(card.style.getPropertyValue("--aia-product-photo-fill-x")).toBe("0.75");
    expect(card.style.getPropertyValue("--aia-product-photo-fill-y")).toBe("1");
  });

  it("drops the photo fill when no source loads", () => {
    const { parent } = renderWithCart([{ ...FULL, imageUrl: "https://cdn.test/a.jpg" }], () =>
      Promise.resolve(),
    );
    const card = cards(parent)[0];
    card.style.setProperty("--aia-product-photo-fill-x", "0.5");
    let img = parent.querySelector("img");
    while (img) {
      img.dispatchEvent(new Event("error"));
      img = parent.querySelector("img");
    }
    expect(card.style.getPropertyValue("--aia-product-photo-fill-x")).toBe("");
  });

  it("adds or drops the buttons when the handler comes or goes", () => {
    const parent = host();
    const draw = (add?: (product: Product) => Promise<void>) =>
      renderProductStrip(parent, [FULL], "lb", vi.fn(), vi.fn(), "row", "image", undefined, add);
    draw();
    expect(parent.querySelector("[data-aia-product-cart]")).toBeNull();
    draw(() => Promise.resolve());
    expect(parent.querySelector("[data-aia-product-cart]")).not.toBeNull();
    draw();
    expect(parent.querySelector("[data-aia-product-cart]")).toBeNull();
  });

  it("takes the button out of the tab order with its card while the panel closes", () => {
    const { parent } = renderWithCart([FULL], () => Promise.resolve());
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    setProductStripFocusable(parent, false);
    expect(button.tabIndex).toBe(-1);
    setProductStripFocusable(parent, true);
    expect(button.tabIndex).toBe(0);
  });

  it("keeps the panel open while the button holds focus", () => {
    const { parent, onFocusChange } = renderWithCart([FULL], () => Promise.resolve());
    const button = parent.querySelector<HTMLElement>("[data-aia-product-cart]")!;
    button.dispatchEvent(new FocusEvent("focus"));
    expect(onFocusChange).toHaveBeenLastCalledWith(true);
    button.dispatchEvent(new FocusEvent("blur", { relatedTarget: cards(parent)[0] }));
    expect(onFocusChange).toHaveBeenCalledTimes(1);
    button.dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
    expect(onFocusChange).toHaveBeenLastCalledWith(false);
  });
});

describe("renderProductStrip wheel scrolling", () => {
  // jsdom has no layout: give the row the metrics of 900px of cards in a 300px box.
  function stubRow(row: HTMLElement): void {
    let left = 0;
    Object.defineProperty(row, "scrollLeft", { get: () => left, set: (v: number) => (left = v) });
    Object.defineProperty(row, "scrollWidth", { get: () => 900 });
    Object.defineProperty(row, "clientWidth", { get: () => 300 });
  }

  it("scrolls the row sideways on a wheel turn over a card and keeps the page still", () => {
    const { parent } = render([FULL, { ...FULL, id: "p2" }]);
    const row = parent.querySelector<HTMLElement>("[data-aia-products-row]");
    if (!row) throw new Error("no row");
    stubRow(row);

    const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
    cards(parent)[1].dispatchEvent(e);

    expect(row.scrollLeft).toBe(100);
    expect(e.defaultPrevented).toBe(true);
  });
});
