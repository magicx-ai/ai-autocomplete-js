import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Product, ProductsConfig } from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Like settle(), but also lets the core's 300ms debounce fire. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

function product(id: string, title = `Product ${id}`): Product {
  return { id, title, url: `https://shop.test/${id}` };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [products]="products"
    [showProducts]="showProducts"
    [productsLayout]="productsLayout"
    [productImageFallback]="productImageFallback"
    [showProductVendor]="showProductVendor"
    [onProductAddToCart]="onProductAddToCart"
    (productSelect)="selected.push($event)"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  showProducts = true;
  productsLayout: "row" | "list" = "row";
  productImageFallback: "image" | "initial" = "image";
  showProductVendor = true;
  // A stable reference, as the input's docs require.
  products: ProductsConfig | undefined = {
    fetch: async () => [product("a", "Merino Runner")],
    transform: (raw) => raw as Product[],
  };
  selected: Product[] = [];
  onProductAddToCart: ((product: Product) => Promise<void>) | undefined = undefined;
}

describe("<ai-autocomplete> — product strip", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => fixture.destroy());

  it("renders the strip inside Tier 1's own dropdown", async () => {
    await settle();
    fixture.componentInstance.selected = [];

    const ac = host.querySelector("ai-autocomplete");
    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();

    expect(ac?.querySelector("[data-aia-products]")).toBeTruthy();
    expect(ac?.querySelector(".aia-product-title")?.textContent).toContain("Merino Runner");
    expect(ac?.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      true,
    );
  });

  it("[productsLayout] reaches the strip, and a change re-lays it out in place", async () => {
    await settle();
    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();

    const section = host.querySelector("[data-aia-products]");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("row");

    expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    fixture.componentInstance.productImageFallback = "initial";
    fixture.componentInstance.productsLayout = "list";
    fixture.detectChanges();
    expect(
      host.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("list");
    expect(host.querySelector("[data-aia-product-initial]")?.textContent?.trim()).toBe("M");
    // The same section, re-laid out — not a rebuilt strip.
    expect(host.querySelector("[data-aia-products]")).toBe(section);
  });

  it("[showProductVendor] draws the vendor line by default, and false takes it off the cards", async () => {
    fixture.componentInstance.products = {
      fetch: async () => [
        { ...product("a", "Merino Runner"), vendor: "Allbirds" },
        product("b", "House Blend"),
      ],
      transform: (raw) => raw as Product[],
    };
    fixture.detectChanges();
    await settle();
    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();

    expect(host.querySelectorAll("[data-aia-product]")).toHaveLength(2);
    const vendors = host.querySelectorAll(".aia-product-vendor");
    expect(vendors).toHaveLength(1);
    expect(vendors[0].textContent).toBe("Allbirds");
    const card = host.querySelector("[data-aia-product]");

    fixture.componentInstance.showProductVendor = false;
    fixture.detectChanges();
    expect(host.querySelector(".aia-product-vendor")).toBeNull();
    expect(host.querySelector(".aia-product-title")?.textContent).toContain("Merino Runner");
    expect(host.querySelector("[data-aia-product]")).toBe(card);

    fixture.componentInstance.showProductVendor = true;
    fixture.detectChanges();
    expect(host.querySelector(".aia-product-vendor")?.textContent).toBe("Allbirds");
  });

  it("emits productSelect on card activation instead of navigating", async () => {
    await settle();
    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();

    const card = host.querySelector("[data-aia-product]");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    card?.dispatchEvent(event);

    expect(fixture.componentInstance.selected.map((p) => p.id)).toEqual(["a"]);
    expect(event.defaultPrevented).toBe(true);
    expect(card?.getAttribute("href")).toBe("https://shop.test/a");
  });

  it("[showProducts]=false renders no strip even with a config, and true restores it", async () => {
    fixture.componentInstance.showProducts = false;
    fixture.detectChanges();
    await settle();

    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();
    expect(host.querySelector("aia-product-strip")).toBeNull();

    // Turning it back on runs the config's search on the next request, so
    // type again to trigger one.
    fixture.componentInstance.showProducts = true;
    fixture.detectChanges();
    component.controller?.handleTextChange("running shoes black");
    await settleDebounce();
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-products]")).toBeTruthy();
  });

  it("renders nothing product-related when the input is not configured", async () => {
    fixture.componentInstance.products = undefined;
    fixture.detectChanges();
    await settle();

    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();

    // The host element too, not just the section: an always-instantiated
    // <aia-product-strip> is a zero-height flex child that adds a second 8px
    // stack gap between the grid and the footer.
    expect(host.querySelector("aia-product-strip")).toBeNull();
    expect(host.querySelector("[data-aia-products]")).toBeNull();
    expect(host.querySelector("[data-aia-dropdown]")?.hasAttribute("data-aia-has-products")).toBe(
      false,
    );
  });

  it("draws cart buttons while onProductAddToCart is bound, and a press calls it", async () => {
    await settle();
    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    component.controller?.setFocused(true);
    component.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-product]")).toBeTruthy();
    expect(host.querySelector("[data-aia-product-cart]")).toBeNull();

    const added: Product[] = [];
    fixture.componentInstance.onProductAddToCart = async (p) => {
      added.push(p);
    };
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const cart = host.querySelector<HTMLElement>("[data-aia-product-cart]");
    expect(cart).toBeTruthy();
    cart?.click();
    await settle();
    expect(added.map((p) => p.id)).toEqual(["a"]);
    expect(fixture.componentInstance.selected).toEqual([]);

    fixture.componentInstance.onProductAddToCart = undefined;
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-product-cart]")).toBeNull();
  });
});
