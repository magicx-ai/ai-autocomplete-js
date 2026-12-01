import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Product, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

const TASK_SUGGESTION: Suggestion = {
  parameter: "task",
  text: "type",
  required: true,
  options: [
    { text: "email", is_tappable: true, kind: "email" },
    { text: "automation", is_tappable: true, kind: "automation" },
  ],
};

const PRODUCT: Product = { id: "p1", title: "Merino Runner", url: "https://shop.test/p1" };

function state(overrides: Partial<AIAutocompleteDropdownState> = {}): AIAutocompleteDropdownState {
  return {
    suggestions: [TASK_SUGGESTION],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    ...overrides,
  };
}

function makeFakeController(initial: AIAutocompleteDropdownState) {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(initial);
  const selectProduct = jest.fn();
  const setFocused = jest.fn();
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct,
    setFocused,
  } as unknown as AIAutocompleteController;
  return { controller, dropdown$, selectProduct, setFocused };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown
    [controller]="controller"
    [showPills]="showPills"
    [productsLayout]="productsLayout"
    [productImageFallback]="productImageFallback"
    [showProductVendor]="showProductVendor"
  ></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
  showPills = true;
  productsLayout: "row" | "list" = "row";
  productImageFallback: "image" | "initial" = "image";
  showProductVendor = true;
}

describe("AIAutocompleteDropdownComponent — product strip", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;
  let fake: ReturnType<typeof makeFakeController>;

  function render(initial: AIAutocompleteDropdownState) {
    fake = makeFakeController(initial);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    return fake;
  }

  afterEach(() => fixture?.destroy());

  it("marks the strip loading while a request is in flight, so it fades with the options", () => {
    render(state({ products: [PRODUCT] }));
    expect(host.querySelector("[data-aia-products]")?.hasAttribute("data-aia-loading")).toBe(false);
    fake.dropdown$.next(state({ products: [PRODUCT], isLoading: true }));
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-products]")?.hasAttribute("data-aia-loading")).toBe(true);
  });

  // Regression: the component's own *ngIf hides the section, but the host
  // element <aia-product-strip> is an in-flow child of .aia-stack
  // (display:flex; gap:8px). Instantiating it unconditionally added a SECOND
  // 8px gap between the grid and the footer in every dropdown, products or
  // not — and the grid's negative overlap margin is tuned for exactly one gap,
  // so the footer landed 8px below the band it is meant to cover. Assert on
  // the host, not the section.
  it("renders no strip host at all without products — no extra stack child", () => {
    render(state());
    expect(host.querySelector("aia-product-strip")).toBeNull();
    expect(host.querySelector("[data-aia-products]")).toBeNull();
    expect(host.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      false,
    );

    // Grid + footer, nothing between them.
    const stack = host.querySelector(".aia-stack");
    expect(Array.from(stack?.children ?? []).map((el) => el.tagName.toLowerCase())).toEqual([
      "aia-suggestion-grid",
      "footer",
    ]);
  });

  it("hands the strip its layout, defaulting to a row", () => {
    render(state({ products: [PRODUCT] }));
    expect(
      host.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("row");

    expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    fixture.componentInstance.productImageFallback = "initial";
    fixture.componentInstance.productsLayout = "list";
    fixture.detectChanges();
    expect(
      host.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("list");
    expect(host.querySelector("[data-aia-product-initial]")?.textContent?.trim()).toBe("M");
  });

  it("draws the vendor line unless [showProductVendor] is false", () => {
    render(state({ products: [{ ...PRODUCT, vendor: "Allbirds" }] }));
    expect(host.querySelector(".aia-product-vendor")?.textContent).toBe("Allbirds");
    fixture.componentInstance.showProductVendor = false;
    fixture.detectChanges();
    expect(host.querySelector(".aia-product-vendor")).toBeNull();
    expect(host.querySelector(".aia-product-title")?.textContent).toBe("Merino Runner");
    fixture.componentInstance.showProductVendor = true;
    fixture.detectChanges();
    expect(host.querySelector(".aia-product-vendor")?.textContent).toBe("Allbirds");
  });

  it("places the strip below the options grid and above the footer", () => {
    render(state({ products: [PRODUCT] }));
    const stack = host.querySelector(".aia-stack");
    const sections = Array.from(stack?.children ?? []);

    const idxOf = (predicate: (el: Element) => boolean) => sections.findIndex(predicate);
    const gridIdx = idxOf((el) => !!el.querySelector("[data-aia-option]"));
    const stripIdx = idxOf((el) => !!el.querySelector("[data-aia-products]"));
    const footerIdx = idxOf(
      (el) => !!el.querySelector("[data-aia-footer]") || el.matches("footer"),
    );

    expect(gridIdx).toBeGreaterThanOrEqual(0);
    expect(gridIdx).toBeLessThan(stripIdx);
    expect(stripIdx).toBeLessThan(footerIdx);
  });

  // The options grid pulls the next section up over its last row via a negative
  // bottom margin. The attribute is how the appearance layer knows to zero that
  // band at its source instead of the strip cancelling it from outside.
  it("marks the dropdown so the footer's overlap band is zeroed", () => {
    const { dropdown$ } = render(state({ products: [PRODUCT] }));
    expect(host.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      true,
    );

    dropdown$.next(state({ products: [] }));
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      false,
    );
  });

  describe("visibility table", () => {
    const isVisible = () =>
      host
        .querySelector("[data-aia-dropdown]")
        ?.classList.contains("magicx-aia-dropdown-visible") ?? false;

    it("opens with both halves", () => {
      render(state({ products: [PRODUCT] }));
      expect(isVisible()).toBe(true);
      expect(host.querySelector("[data-aia-option]")).toBeTruthy();
      expect(host.querySelector("[data-aia-products]")).toBeTruthy();
    });

    it("opens on products alone — strip only, no options grid", () => {
      render(state({ suggestions: [], pills: [], products: [PRODUCT] }));
      expect(isVisible()).toBe(true);
      expect(host.querySelector("[data-aia-option]")).toBeNull();
      expect(host.querySelector("[data-aia-products]")).toBeTruthy();
    });

    it("opens on suggestions alone — no strip", () => {
      render(state({ products: [] }));
      expect(isVisible()).toBe(true);
      expect(host.querySelector("[data-aia-products]")).toBeNull();
    });

    it("stays closed with neither", () => {
      render(state({ suggestions: [], pills: [], products: [] }));
      expect(isVisible()).toBe(false);
    });
  });

  it("takes the cards out of the tab order while the panel is closed", () => {
    const { dropdown$ } = render(state({ products: [PRODUCT] }));
    expect(host.querySelector("[data-aia-product]")?.getAttribute("tabindex")).toBe("0");

    dropdown$.next(state({ products: [PRODUCT], isOpen: false }));
    fixture.detectChanges();
    // Content is kept for the fade-out, but nothing inside answers Tab.
    expect(host.querySelector("[data-aia-product]")).toBeTruthy();
    expect(host.querySelector("[data-aia-product]")?.getAttribute("tabindex")).toBe("-1");
  });

  it("takes the cards out of the tab order while the next step loads", () => {
    const { dropdown$ } = render(state({ products: [PRODUCT] }));
    expect(host.querySelector("[data-aia-product]")?.getAttribute("tabindex")).toBe("0");

    dropdown$.next(state({ products: [PRODUCT], isLoading: true }));
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-product]")?.getAttribute("tabindex")).toBe("-1");
  });

  it("routes card activation to the controller", () => {
    const { selectProduct } = render(state({ products: [PRODUCT] }));
    host
      .querySelector("[data-aia-product]")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(selectProduct).toHaveBeenCalledWith(PRODUCT);
  });

  it("reports strip focus so the panel doesn't close under a tabbed-to card", () => {
    const { setFocused } = render(state({ products: [PRODUCT] }));
    host.querySelector("[data-aia-product]")?.dispatchEvent(new FocusEvent("focus"));

    expect(setFocused).toHaveBeenCalledWith(true);
  });
});
