import type { Product } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const suggestions = [
  {
    parameter: "task",
    text: "type",
    required: true,
    options: [
      { text: "email", is_tappable: true, kind: "email" as const },
      { text: "automation", is_tappable: true, kind: "automation" as const },
    ],
  },
];

const PRODUCT: Product = {
  id: "p1",
  title: "Merino Runner",
  url: "https://shop.test/p1",
};

function renderDropdown(props: Record<string, unknown> = {}) {
  return render(
    <AIAutocompleteDropdown
      suggestions={suggestions}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="dropdown"
      {...props}
    />,
  );
}

describe("AIAutocompleteDropdown — product strip", () => {
  it("hands the strip its layout, defaulting to a row", () => {
    const { container, unmount } = renderDropdown({ products: [PRODUCT] });
    expect(
      container.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("row");
    unmount();
    const listed = renderDropdown({ products: [PRODUCT], productsLayout: "list" });
    expect(
      listed.container
        .querySelector("[data-aia-products]")
        ?.getAttribute("data-aia-products-layout"),
    ).toBe("list");
  });

  it("supports opting into initials on the standalone dropdown", () => {
    const { container } = renderDropdown({ products: [PRODUCT], productImageFallback: "initial" });
    expect(container.querySelector("[data-aia-product-initial]")).toHaveTextContent("M");
  });

  it("draws the vendor line unless showProductVendor is false", () => {
    const branded = { ...PRODUCT, vendor: "Allbirds" };
    const { container, unmount } = renderDropdown({ products: [branded] });
    expect(container.querySelector("[data-aia-product]")).toHaveTextContent("Allbirds");
    unmount();
    const hidden = renderDropdown({ products: [branded], showProductVendor: false });
    const card = hidden.container.querySelector("[data-aia-product]");
    expect(card).toHaveTextContent("Merino Runner");
    expect(card).not.toHaveTextContent("Allbirds");
  });

  it("marks the strip loading while a request is in flight, so it fades with the options", () => {
    const { container, unmount } = renderDropdown({ products: [PRODUCT] });
    expect(container.querySelector("[data-aia-products]")?.hasAttribute("data-aia-loading")).toBe(
      false,
    );
    unmount();
    const loading = renderDropdown({ products: [PRODUCT], isLoading: true });
    expect(
      loading.container.querySelector("[data-aia-products]")?.hasAttribute("data-aia-loading"),
    ).toBe(true);
  });

  it("renders no strip and no layout hook without products", () => {
    const { container } = renderDropdown();
    expect(container.querySelector("[data-aia-products]")).toBeNull();
    expect(screen.getByRole("listbox").hasAttribute("data-aia-has-products")).toBe(false);
  });

  it("places the strip below the options grid and above the footer", () => {
    const { container } = renderDropdown({ products: [PRODUCT] });
    const stack = container.querySelector(".aia-stack");
    const sections = Array.from(stack?.children ?? []);

    const gridIdx = sections.findIndex((el) => el.querySelector("[data-aia-option]"));
    const stripIdx = sections.findIndex((el) => el.hasAttribute("data-aia-products"));
    const footerIdx = sections.findIndex((el) => el.hasAttribute("data-aia-footer"));

    expect(gridIdx).toBeGreaterThanOrEqual(0);
    expect(gridIdx).toBeLessThan(stripIdx);
    expect(stripIdx).toBeLessThan(footerIdx);
  });

  // The options grid pulls the next section up over its last row via a negative
  // bottom margin. The attribute is how appearance.css knows to zero that band
  // at its source instead of the strip cancelling it from outside.
  it("marks the dropdown so the footer's overlap band is zeroed", () => {
    const { rerender } = renderDropdown({ products: [PRODUCT] });
    expect(screen.getByRole("listbox").hasAttribute("data-aia-has-products")).toBe(true);

    rerender(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dropdown"
        products={[]}
      />,
    );
    expect(screen.getByRole("listbox").hasAttribute("data-aia-has-products")).toBe(false);
  });

  describe("visibility table", () => {
    it("opens with both halves", () => {
      const { container } = renderDropdown({ products: [PRODUCT] });
      expect(screen.getByRole("listbox").className).toContain("visible");
      expect(container.querySelector("[data-aia-option]")).toBeTruthy();
      expect(container.querySelector("[data-aia-products]")).toBeTruthy();
    });

    it("opens on products alone — strip only, no options grid", () => {
      const { container } = renderDropdown({
        suggestions: [],
        pills: [],
        showPills: false,
        products: [PRODUCT],
      });

      expect(screen.getByRole("listbox").className).toContain("visible");
      expect(container.querySelector("[data-aia-option]")).toBeNull();
      expect(container.querySelector("[data-aia-products]")).toBeTruthy();
    });

    it("opens on suggestions alone — no strip", () => {
      const { container } = renderDropdown({ products: [] });
      expect(screen.getByRole("listbox").className).toContain("visible");
      expect(container.querySelector("[data-aia-products]")).toBeNull();
    });

    it("stays closed with neither", () => {
      renderDropdown({ suggestions: [], pills: [], showPills: false, products: [] });
      expect(screen.getByRole("listbox", { hidden: true }).className).not.toContain("visible");
    });
  });

  it("takes the cards out of the tab order while the panel is closed", () => {
    const props = {
      suggestions,
      activeIndex: -1,
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      id: "dropdown",
      products: [PRODUCT],
    };
    const { container, rerender } = render(<AIAutocompleteDropdown {...props} isOpen={true} />);
    expect(container.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);

    rerender(<AIAutocompleteDropdown {...props} isOpen={false} />);
    // Content is kept for the fade-out, but nothing inside answers Tab.
    expect(container.querySelector("[data-aia-product]")).toBeTruthy();
    expect(container.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(-1);
  });

  it("takes the cards out of the tab order while the next step loads", () => {
    const props = {
      suggestions,
      activeIndex: -1,
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      id: "dropdown",
      products: [PRODUCT],
      isOpen: true,
    };
    const { container, rerender } = render(<AIAutocompleteDropdown {...props} />);
    expect(container.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);

    rerender(<AIAutocompleteDropdown {...props} isLoading />);
    expect(container.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(-1);
  });

  it("routes card activation to onProductSelect", () => {
    const onProductSelect = vi.fn();
    const { container } = renderDropdown({ products: [PRODUCT], onProductSelect });

    fireEvent.click(container.querySelector("[data-aia-product]") as HTMLElement);
    expect(onProductSelect).toHaveBeenCalledWith(PRODUCT);
  });

  it("reports strip focus so the panel doesn't close under a tabbed-to card", () => {
    const onProductFocusChange = vi.fn();
    const { container } = renderDropdown({ products: [PRODUCT], onProductFocusChange });

    fireEvent.focus(container.querySelector("[data-aia-product]") as HTMLElement);
    expect(onProductFocusChange).toHaveBeenCalledWith(true);
  });

  it("draws cart buttons only with onProductAddToCart, and a press calls it, not onProductSelect", () => {
    const { container, unmount } = renderDropdown({ products: [PRODUCT] });
    expect(container.querySelector("[data-aia-product-cart]")).toBeNull();
    unmount();

    const onProductAddToCart = vi.fn();
    const onProductSelect = vi.fn();
    const withCart = renderDropdown({ products: [PRODUCT], onProductAddToCart, onProductSelect });
    fireEvent.click(withCart.container.querySelector("[data-aia-product-cart]") as HTMLElement);
    expect(onProductAddToCart).toHaveBeenCalledWith(PRODUCT);
    expect(onProductSelect).not.toHaveBeenCalled();
  });
});
