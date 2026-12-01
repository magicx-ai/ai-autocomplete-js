import type { Product } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProductStrip } from "../../src/components/ProductStrip";

const FULL: Product = {
  id: "p1",
  title: "Merino Runner",
  url: "https://shop.test/products/merino-runner",
  imageUrl: "https://cdn.test/merino.jpg",
  price: "$120.00",
  vendor: "Allbirds",
};

function setup(
  products: Product[],
  overrides: Partial<{
    focusable: boolean;
    layout: "row" | "list";
    imageFallback: "image" | "initial";
    showVendor: boolean;
  }> = {},
) {
  const onSelect = vi.fn();
  const onFocusChange = vi.fn();
  const utils = render(
    <div data-aia-dropdown="">
      <ProductStrip
        products={products}
        listboxId="lb"
        onSelect={onSelect}
        onFocusChange={onFocusChange}
        {...overrides}
      />
    </div>,
  );
  return { ...utils, onSelect, onFocusChange };
}

function cards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("[data-aia-product]"));
}

describe("ProductStrip", () => {
  it.each([
    undefined,
    null,
    "",
    "   ",
  ])("renders a decorative initial for missing URL %s", (imageUrl) => {
    const { container } = setup([{ ...FULL, title: "  slack", imageUrl }], {
      imageFallback: "initial",
    });
    const initial = container.querySelector("[data-aia-product-initial]");
    expect(initial).toHaveTextContent("S");
    expect(initial).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[data-aia-product-placeholder]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("option")).toHaveAccessibleName("Allbirds slack $120.00");
  });

  // The media fill is the placeholder until the photo paints; the CSS drops
  // it on this attribute.
  it("marks the media tile once its photo loads", () => {
    const { container } = render(
      <ProductStrip products={[FULL]} listboxId="lb" onSelect={vi.fn()} imageFallback="image" />,
    );
    const media = container.querySelector("img")!.parentElement!;
    expect(media).not.toHaveAttribute("data-aia-image-loaded");
    fireEvent.load(container.querySelector("img")!);
    expect(media).toHaveAttribute("data-aia-image-loaded");
  });

  it.each([
    "image",
    "initial",
  ] as const)("uses the %s fallback on error and retries a changed URL", (imageFallback) => {
    const props = { products: [FULL], listboxId: "lb", onSelect: vi.fn(), imageFallback };
    const { container, rerender } = render(<ProductStrip {...props} />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", FULL.imageUrl);
    expect(container.querySelector("[data-aia-product-initial]")).toBeNull();
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    const selector =
      imageFallback === "initial" ? "[data-aia-product-initial]" : "[data-aia-product-placeholder]";
    expect(container.querySelector(selector)).toBeTruthy();
    rerender(<ProductStrip {...props} products={[{ ...FULL }]} />);
    expect(container.querySelector("img")).toBeNull();
    rerender(
      <ProductStrip {...props} products={[{ ...FULL, imageUrl: "https://cdn.test/new.png" }]} />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://cdn.test/new.png");
    expect(container.querySelector(selector)).toBeNull();
    // Returning to the original URL is a fresh attempt, not a permanent blacklist.
    rerender(<ProductStrip {...props} />);
    expect(container.querySelector("img")).toHaveAttribute("src", FULL.imageUrl);
  });

  it("falls back from a Shopify thumbnail to the original before the placeholder", () => {
    const original = "https://cdn.shopify.com/s/files/1/0618/files/merino.png?v=3";
    const { container } = setup([{ ...FULL, imageUrl: original }]);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", `${original}&width=360&format=pjpg`);
    fireEvent.error(img);
    expect(container.querySelector("img")).toHaveAttribute("src", original);
    expect(container.querySelector("[data-aia-product-placeholder]")).toBeNull();
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
  });

  it("changes fallback mode after a load failure without retrying the failed image", () => {
    const props = { products: [FULL], listboxId: "lb", onSelect: vi.fn() };
    const { container, rerender } = render(<ProductStrip {...props} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    rerender(
      <ProductStrip
        {...props}
        imageFallback="initial"
        products={[{ ...FULL, title: "10x Science" }]}
      />,
    );
    expect(container.querySelector("[data-aia-product-initial]")).toHaveTextContent("1");
    expect(container.querySelector("img")).toBeNull();
    rerender(<ProductStrip {...props} imageFallback="image" />);
    expect(container.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
  });

  describe("showVendor", () => {
    it("draws the vendor line above the title by default", () => {
      const { container } = setup([FULL]);
      const body = container.querySelector("[data-aia-product] > span:last-of-type")!;
      expect(body.children[0]).toHaveTextContent("Allbirds");
      expect(body.children[1]).toHaveTextContent("Merino Runner");
      expect(screen.getByRole("option")).toHaveAccessibleName("Allbirds Merino Runner $120.00");
    });

    it("renders no vendor element when off, and leaves the rest of the card alone", () => {
      const { container } = setup([FULL], { showVendor: false });
      const body = container.querySelector("[data-aia-product] > span:last-of-type")!;
      expect(container).not.toHaveTextContent("Allbirds");
      expect(body.children).toHaveLength(2);
      expect(body.children[0]).toHaveTextContent("Merino Runner");
      expect(body.children[1]).toHaveTextContent("$120.00");
    });

    it("removes and restores the line on the same card when the prop changes", () => {
      const props = { products: [FULL], listboxId: "lb", onSelect: vi.fn() };
      const { container, rerender } = render(<ProductStrip {...props} />);
      const card = cards(container)[0];
      rerender(<ProductStrip {...props} showVendor={false} />);
      expect(cards(container)[0]).toBe(card);
      expect(container).not.toHaveTextContent("Allbirds");
      rerender(<ProductStrip {...props} showVendor />);
      expect(cards(container)[0]).toBe(card);
      expect(container).toHaveTextContent("Allbirds");
    });

    it("leaves a product without a vendor unchanged either way", () => {
      const { vendor: _vendor, ...noVendor } = FULL;
      const on = setup([noVendor]);
      const shown = on.container.innerHTML;
      on.unmount();
      const off = setup([noVendor], { showVendor: false });
      expect(off.container.innerHTML).toBe(shown);
    });
  });

  it("lays the cards out as a row unless told otherwise", () => {
    const { container } = setup([FULL]);
    expect(
      container.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("row");
  });

  it("marks the section for the list layout", () => {
    const { container } = setup([FULL], { layout: "list" });
    expect(
      container.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("list");
  });

  it("marks a sold-out product with a badge assistive tech reads", () => {
    const { container } = setup([{ ...FULL, available: false }]);
    const [card] = cards(container);
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(true);
    const badge = screen.getByText("Sold out");
    // In the text column, not the aria-hidden media tile, so it is announced.
    expect(badge.closest("[aria-hidden]")).toBeNull();
    expect(card.contains(badge)).toBe(true);
  });

  it.each([true, undefined])("shows no badge when available is %s", (available) => {
    const { container } = setup([{ ...FULL, available }]);
    const [card] = cards(container);
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(false);
    expect(screen.queryByText("Sold out")).toBeNull();
  });

  it("renders nothing when there are no products", () => {
    const { container } = setup([]);
    expect(container.querySelector("[data-aia-products]")).toBeNull();
  });

  it("labels the section and points the group at that label", () => {
    setup([FULL]);
    const group = screen.getByRole("group", { name: "Items" });
    expect(group.getAttribute("aria-labelledby")).toBe("lb-products-label");
    expect(document.getElementById("lb-products-label")?.textContent).toBe("Items");
  });

  it("renders a full card with image, vendor, title and price", () => {
    const { container } = setup([FULL]);
    const card = cards(container)[0];

    expect(card.querySelector("img")?.getAttribute("src")).toBe(FULL.imageUrl);
    expect(card.textContent).toContain("Allbirds");
    expect(card.textContent).toContain("Merino Runner");
    expect(card.textContent).toContain("$120.00");
  });

  describe("a price before a markdown", () => {
    it("strikes it through after the price", () => {
      const { container } = setup([{ ...FULL, compareAtPrice: "$160.00" }]);
      const was = cards(container)[0].querySelector("s");

      expect(was?.textContent).toBe("$160.00");
      expect(was?.parentElement?.firstChild?.textContent).toBe("$120.00");
    });

    it("renders no struck price when the product has none", () => {
      const { container } = setup([FULL]);
      expect(container.querySelector("s")).toBeNull();
    });

    it("renders no struck price without a price to stand beside", () => {
      const { container } = setup([{ ...FULL, price: undefined, compareAtPrice: "$160.00" }]);
      expect(container.querySelector("s")).toBeNull();
    });
  });

  describe("optional fields — the card reflows rather than leaving a gap", () => {
    it("renders the placeholder tile when there is no image", () => {
      for (const imageUrl of [undefined, null]) {
        const { container, unmount } = setup([{ ...FULL, imageUrl }]);
        const media = container.querySelector("[data-aia-product-placeholder]");

        expect(media).toBeTruthy();
        expect(container.querySelector("img")).toBeNull();
        unmount();
      }
    });

    it("emits no vendor element when vendor is missing", () => {
      const { container } = setup([{ ...FULL, vendor: undefined }]);
      expect(container.textContent).not.toContain("Allbirds");
      expect(container.textContent).toContain("Merino Runner");
    });

    it("emits no price element when price is missing", () => {
      const { container } = setup([{ ...FULL, price: undefined }]);
      expect(container.textContent).not.toContain("$120.00");
    });

    it("renders a title-only product with no empty boxes at all", () => {
      const { container } = setup([{ id: "bare", title: "Bare", url: "https://shop.test/bare" }]);
      const body = container.querySelector("[data-aia-product] span:last-child");

      expect(container.textContent).toContain("Bare");
      // Body holds only the title — no placeholder spans for the absent fields.
      expect(body?.children).toHaveLength(1);
    });
  });

  describe("selection emits, it does not navigate", () => {
    it("fires onSelect and prevents the link's navigation", () => {
      const { container, onSelect } = setup([FULL]);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      fireEvent(cards(container)[0], event);

      expect(onSelect).toHaveBeenCalledWith(FULL);
      expect(event.defaultPrevented).toBe(true);
    });

    it("keeps a real href so cmd-click and copy-link-address still work", () => {
      const { container } = setup([FULL]);
      expect(cards(container)[0].getAttribute("href")).toBe(FULL.url);
    });

    it("renders a product without a url as a card with no href that still emits", () => {
      const bare: Product = { id: "bare", title: "Bare" };
      const { container, onSelect } = setup([bare]);
      const card = cards(container)[0];

      expect(card.hasAttribute("href")).toBe(false);
      fireEvent.click(card);
      expect(onSelect).toHaveBeenCalledWith(bare);
    });

    it("leaves modifier clicks to the browser and does not emit", () => {
      for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) {
        const { container, onSelect, unmount } = setup([FULL]);
        const event = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          [modifier]: true,
        });
        fireEvent(cards(container)[0], event);

        expect(onSelect).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
        unmount();
      }
    });
  });

  describe("keyboard", () => {
    it("cards are in the tab order and carry the option role", () => {
      const { container } = setup([FULL]);
      const card = cards(container)[0];

      expect(card.tabIndex).toBe(0);
      expect(card.getAttribute("role")).toBe("option");
      expect(card.getAttribute("aria-selected")).toBe("false");
    });

    it("activates on Enter and on Space", () => {
      for (const key of ["Enter", " "]) {
        const { container, onSelect, unmount } = setup([FULL]);
        fireEvent.keyDown(cards(container)[0], { key });

        expect(onSelect).toHaveBeenCalledWith(FULL);
        unmount();
      }
    });

    it("ignores other keys so typing still reaches the input", () => {
      const { container, onSelect } = setup([FULL]);
      fireEvent.keyDown(cards(container)[0], { key: "a" });
      expect(onSelect).not.toHaveBeenCalled();
    });

    // The closed dropdown keeps rendering its last content for the fade —
    // focusable cards inside it would still answer Tab.
    it("leaves the tab order when the panel is not focusable", () => {
      const { container } = setup([FULL, { ...FULL, id: "p2" }], { focusable: false });
      expect(cards(container).map((c) => c.tabIndex)).toEqual([-1, -1]);
    });
  });

  describe("focus reporting keeps the panel open", () => {
    it("reports focused when a card takes focus", () => {
      const { container, onFocusChange } = setup([FULL]);
      fireEvent.focus(cards(container)[0]);
      expect(onFocusChange).toHaveBeenCalledWith(true);
    });

    it("reports blurred when focus leaves the dropdown entirely", () => {
      const { container, onFocusChange } = setup([FULL]);
      const outside = document.createElement("button");
      document.body.appendChild(outside);
      fireEvent.blur(cards(container)[0], { relatedTarget: outside });

      expect(onFocusChange).toHaveBeenCalledWith(false);
      outside.remove();
    });

    it("stays focused when focus moves between cards", () => {
      const { container, onFocusChange } = setup([FULL, { ...FULL, id: "p2" }]);
      const [first, second] = cards(container);
      fireEvent.blur(first, { relatedTarget: second });

      expect(onFocusChange).not.toHaveBeenCalledWith(false);
    });
  });

  it("indexes card ids off the listbox id", () => {
    const { container } = setup([FULL, { ...FULL, id: "p2" }]);
    expect(cards(container).map((c) => c.id)).toEqual(["lb-product-0", "lb-product-1"]);
  });

  it("renders many products as a single scroll row", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...FULL, id: `p${i}` }));
    const { container } = setup(many);

    expect(container.querySelectorAll("[data-aia-products-row]")).toHaveLength(1);
    expect(cards(container)).toHaveLength(40);
  });
});

describe("ProductStrip wheel scrolling", () => {
  // jsdom has no layout: give the row the metrics of 900px of cards in a 300px box.
  function stubRow(row: HTMLElement): void {
    let left = 0;
    Object.defineProperty(row, "scrollLeft", { get: () => left, set: (v: number) => (left = v) });
    Object.defineProperty(row, "scrollWidth", { get: () => 900 });
    Object.defineProperty(row, "clientWidth", { get: () => 300 });
  }

  it("scrolls the row sideways on a wheel turn over a card and keeps the page still", () => {
    const { container } = setup([FULL, { ...FULL, id: "p2" }]);
    const row = container.querySelector<HTMLElement>("[data-aia-products-row]");
    if (!row) throw new Error("no row");
    stubRow(row);

    // A native event, not fireEvent.wheel: the listener is bound through a ref
    // because React's own wheel listeners are passive, and the assertion is on
    // the event's defaultPrevented.
    const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
    cards(container)[1].dispatchEvent(e);

    expect(row.scrollLeft).toBe(100);
    expect(e.defaultPrevented).toBe(true);
  });

  it("keeps the page still on a turn past the end", () => {
    const { container } = setup([FULL]);
    const row = container.querySelector<HTMLElement>("[data-aia-products-row]");
    if (!row) throw new Error("no row");
    stubRow(row);
    row.scrollLeft = 600;

    const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
    row.dispatchEvent(e);

    expect(row.scrollLeft).toBe(600);
    expect(e.defaultPrevented).toBe(true);
  });
});
