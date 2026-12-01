import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Product } from "@magicx-eng/ai-autocomplete-vanilla";
import { ProductStripComponent } from "../../src/lib/internal/product-strip/product-strip.component";

const FULL: Product = {
  id: "p1",
  title: "Merino Runner",
  url: "https://shop.test/products/merino-runner",
  imageUrl: "https://cdn.test/merino.jpg",
  price: "$120.00",
  vendor: "Allbirds",
};

@Component({
  standalone: true,
  imports: [ProductStripComponent],
  // The wrapper carries data-aia-dropdown so the card's blur handler can tell
  // "focus moved to another card" from "focus left the panel".
  template: `<div data-aia-dropdown="">
    <aia-product-strip
      [products]="products"
      [listboxId]="listboxId"
      [focusable]="focusable"
      [layout]="layout"
      [imageFallback]="imageFallback"
      [showVendor]="showVendor"
      (select)="selected.push($event)"
      (focusChange)="focusEvents.push($event)"
    ></aia-product-strip>
  </div>`,
})
class HostComponent {
  products: Product[] = [FULL];
  listboxId = "lb";
  focusable = true;
  layout: "row" | "list" = "row";
  imageFallback: "image" | "initial" = "image";
  showVendor = true;
  selected: Product[] = [];
  focusEvents: boolean[] = [];
}

describe("ProductStripComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  function render(products: Product[], focusable = true): void {
    fixture.componentInstance.products = products;
    fixture.componentInstance.focusable = focusable;
    fixture.detectChanges();
  }

  function cards(): HTMLElement[] {
    return Array.from(host.querySelectorAll<HTMLElement>("[data-aia-product]"));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => fixture.destroy());

  it.each([
    undefined,
    null,
    "",
    "   ",
  ])("renders a decorative initial for missing URL %s", (imageUrl) => {
    fixture.componentInstance.imageFallback = "initial";
    render([{ ...FULL, title: "  slack", imageUrl }]);
    const initial = host.querySelector("[data-aia-product-initial]");
    expect(initial?.textContent?.trim()).toBe("S");
    expect(initial?.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector("[data-aia-product-placeholder]")).toBeNull();
    expect(host.querySelector("img")).toBeNull();
  });

  // The media fill is the placeholder until the photo paints; the CSS drops
  // it on this attribute.
  it("marks the media tile once its photo loads", () => {
    render([FULL]);
    const media = host.querySelector(".aia-product-media");
    expect(media?.hasAttribute("data-aia-image-loaded")).toBe(false);
    host.querySelector("img")?.dispatchEvent(new Event("load"));
    fixture.detectChanges();
    expect(media?.hasAttribute("data-aia-image-loaded")).toBe(true);
  });

  it.each([
    "image",
    "initial",
  ] as const)("uses the %s fallback on error and retries a changed URL", (imageFallback) => {
    fixture.componentInstance.imageFallback = imageFallback;
    render([FULL]);
    const img = host.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(FULL.imageUrl);
    img.dispatchEvent(new Event("error"));
    fixture.detectChanges();
    expect(host.querySelector("img")).toBeNull();
    const selector =
      imageFallback === "initial" ? "[data-aia-product-initial]" : "[data-aia-product-placeholder]";
    expect(host.querySelector(selector)).toBeTruthy();
    render([{ ...FULL }]);
    expect(host.querySelector("img")).toBeNull();
    render([{ ...FULL, imageUrl: "https://cdn.test/new.png" }]);
    expect(host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/new.png");
    expect(host.querySelector(selector)).toBeNull();
    render([FULL]);
    expect(host.querySelector("img")?.getAttribute("src")).toBe(FULL.imageUrl);
  });

  it("falls back from a Shopify thumbnail to the original before the placeholder", () => {
    const original = "https://cdn.shopify.com/s/files/1/0618/files/merino.png?v=3";
    render([{ ...FULL, imageUrl: original }]);
    expect(host.querySelector("img")?.getAttribute("src")).toBe(
      `${original}&width=360&format=pjpg`,
    );
    host.querySelector("img")!.dispatchEvent(new Event("error"));
    fixture.detectChanges();
    expect(host.querySelector("img")?.getAttribute("src")).toBe(original);
    expect(host.querySelector("[data-aia-product-placeholder]")).toBeNull();
    host.querySelector("img")!.dispatchEvent(new Event("error"));
    fixture.detectChanges();
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
  });

  it("changes fallback mode after a load failure without retrying the failed image", () => {
    host.querySelector("img")!.dispatchEvent(new Event("error"));
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    fixture.componentInstance.imageFallback = "initial";
    render([{ ...FULL, title: "10x Science" }]);
    expect(host.querySelector("[data-aia-product-initial]")?.textContent?.trim()).toBe("1");
    expect(host.querySelector("img")).toBeNull();
    fixture.componentInstance.imageFallback = "image";
    fixture.detectChanges();
    expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
  });

  describe("showVendor", () => {
    it("draws the vendor line above the title by default", () => {
      const vendor = host.querySelector(".aia-product-vendor");
      expect(vendor?.textContent).toBe("Allbirds");
      expect(vendor?.nextElementSibling?.className).toBe("aia-product-title");
    });

    it("removes and restores the line on the same card when the input changes", () => {
      const [card] = cards();
      fixture.componentInstance.showVendor = false;
      fixture.detectChanges();
      expect(host.querySelector(".aia-product-vendor")).toBeNull();
      expect(host.querySelector(".aia-product-title")?.textContent).toBe("Merino Runner");
      expect(host.querySelector(".aia-product-price")?.textContent).toBe("$120.00");
      expect(cards()[0]).toBe(card);
      fixture.componentInstance.showVendor = true;
      fixture.detectChanges();
      expect(host.querySelector(".aia-product-vendor")?.textContent).toBe("Allbirds");
      expect(cards()[0]).toBe(card);
    });

    it("leaves a product without a vendor unchanged either way", () => {
      const { vendor: _vendor, ...noVendor } = FULL;
      render([noVendor]);
      const shown = cards()[0].querySelector(".aia-product-body")?.textContent;
      expect(host.querySelector(".aia-product-vendor")).toBeNull();
      fixture.componentInstance.showVendor = false;
      fixture.detectChanges();
      expect(host.querySelector(".aia-product-vendor")).toBeNull();
      expect(cards()[0].querySelector(".aia-product-body")?.textContent).toBe(shown);
    });
  });

  it("marks a sold-out product with a badge assistive tech reads", () => {
    render([{ ...FULL, available: false }]);
    const [card] = cards();
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(true);
    const badge = card.querySelector(".aia-product-badge");
    expect(badge?.textContent?.trim()).toBe("Sold out");
    // In the text column, not the aria-hidden media tile, so it is announced.
    expect(badge?.closest("[aria-hidden]")).toBeNull();
  });

  it.each([true, undefined])("shows no badge when available is %s", (available) => {
    render([{ ...FULL, available }]);
    const [card] = cards();
    expect(card.hasAttribute("data-aia-product-sold-out")).toBe(false);
    expect(card.querySelector(".aia-product-badge")).toBeNull();
  });

  it("re-renders a card whose availability changed", () => {
    render([FULL]);
    render([{ ...FULL, available: false }]);
    expect(cards()[0].querySelector(".aia-product-badge")).not.toBeNull();
  });

  it("renders nothing when there are no products", () => {
    render([]);
    expect(host.querySelector("[data-aia-products]")).toBeNull();
  });

  it("lays the cards out as a row unless told otherwise, and marks the list layout", () => {
    render([FULL]);
    const section = host.querySelector("[data-aia-products]");
    expect(section?.getAttribute("data-aia-products-layout")).toBe("row");

    fixture.componentInstance.layout = "list";
    fixture.detectChanges();
    expect(section?.getAttribute("data-aia-products-layout")).toBe("list");
  });

  it("labels the section and points the group at that label", () => {
    render([FULL]);
    const section = host.querySelector("[data-aia-products]");
    expect(section?.getAttribute("role")).toBe("group");
    expect(section?.getAttribute("aria-labelledby")).toBe("lb-products-label");
    expect(host.querySelector("#lb-products-label")?.textContent?.trim()).toBe("Items");
  });

  it("renders a full card with image, vendor, title and price", () => {
    render([FULL]);
    const card = cards()[0];
    expect(card.querySelector("img")?.getAttribute("src")).toBe(FULL.imageUrl);
    expect(card.textContent).toContain("Allbirds");
    expect(card.textContent).toContain("Merino Runner");
    expect(card.textContent).toContain("$120.00");
  });

  describe("a price before a markdown", () => {
    it("strikes it through after the price", () => {
      render([{ ...FULL, compareAtPrice: "$160.00" }]);
      const price = cards()[0].querySelector(".aia-product-price");

      expect(price?.querySelector("s.aia-product-compare-at")?.textContent).toBe("$160.00");
      expect(price?.firstChild?.textContent).toBe("$120.00");
    });

    it("renders no struck price when the product has none", () => {
      render([FULL]);
      expect(host.querySelector(".aia-product-compare-at")).toBeNull();
    });

    it("renders no struck price without a price to stand beside", () => {
      render([{ ...FULL, price: undefined, compareAtPrice: "$160.00" }]);
      expect(host.querySelector(".aia-product-compare-at")).toBeNull();
    });
  });

  describe("optional fields — the card reflows rather than leaving a gap", () => {
    it("renders the placeholder tile when there is no image", () => {
      for (const imageUrl of [undefined, null]) {
        render([{ ...FULL, id: `no-image-${String(imageUrl)}`, imageUrl }]);
        expect(host.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
        expect(host.querySelector("img")).toBeNull();
      }
    });

    it("emits no vendor element when vendor is missing", () => {
      render([{ ...FULL, vendor: undefined }]);
      expect(host.querySelector(".aia-product-vendor")).toBeNull();
      expect(host.querySelector(".aia-product-title")?.textContent).toContain("Merino Runner");
    });

    it("emits no price element when price is missing", () => {
      render([{ ...FULL, price: undefined }]);
      expect(host.querySelector(".aia-product-price")).toBeNull();
    });

    it("renders a title-only product with no empty boxes at all", () => {
      render([{ id: "bare", title: "Bare", url: "https://shop.test/bare" }]);
      expect(host.querySelector(".aia-product-title")?.textContent).toContain("Bare");
      expect(host.querySelector(".aia-product-vendor")).toBeNull();
      expect(host.querySelector(".aia-product-price")).toBeNull();
      expect(host.querySelector("img")).toBeNull();
    });

    it("renders a product without a url as a card with no href (never href='null') that still emits", () => {
      const bare: Product = { id: "bare", title: "Bare" };
      render([bare]);
      const card = cards()[0];
      expect(card.hasAttribute("href")).toBe(false);

      card.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(fixture.componentInstance.selected).toEqual([bare]);
    });
  });

  describe("selection emits, it does not navigate", () => {
    it("emits select and prevents the link's navigation", () => {
      render([FULL]);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      cards()[0].dispatchEvent(event);

      expect(fixture.componentInstance.selected).toEqual([FULL]);
      expect(event.defaultPrevented).toBe(true);
    });

    it("keeps a real href so cmd-click and copy-link-address still work", () => {
      render([FULL]);
      expect(cards()[0].getAttribute("href")).toBe(FULL.url);
    });

    it("leaves modifier clicks to the browser and does not emit", () => {
      render([FULL]);
      for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) {
        const event = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          [modifier]: true,
        });
        cards()[0].dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(fixture.componentInstance.selected).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it("cards are in the tab order and carry the option role", () => {
      render([FULL]);
      const card = cards()[0];
      expect(card.getAttribute("tabindex")).toBe("0");
      expect(card.getAttribute("role")).toBe("option");
      expect(card.getAttribute("aria-selected")).toBe("false");
    });

    it("activates on Enter and on Space", () => {
      render([FULL]);
      for (const key of ["Enter", " "]) {
        cards()[0].dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      }
      expect(fixture.componentInstance.selected).toEqual([FULL, FULL]);
    });

    it("ignores other keys so typing still reaches the editor", () => {
      render([FULL]);
      cards()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      expect(fixture.componentInstance.selected).toEqual([]);
    });

    // The closed dropdown keeps its last content for the fade — focusable
    // cards inside it would still answer Tab.
    it("leaves the tab order when the panel is not focusable", () => {
      render([FULL, { ...FULL, id: "p2" }], false);
      expect(cards().map((c) => c.getAttribute("tabindex"))).toEqual(["-1", "-1"]);
    });
  });

  describe("focus reporting keeps the panel open", () => {
    it("reports focused when a card takes focus", () => {
      render([FULL]);
      cards()[0].dispatchEvent(new FocusEvent("focus"));
      expect(fixture.componentInstance.focusEvents).toContain(true);
    });

    it("reports blurred when focus leaves the dropdown entirely", () => {
      render([FULL]);
      const outside = document.createElement("button");
      document.body.appendChild(outside);
      cards()[0].dispatchEvent(new FocusEvent("blur", { relatedTarget: outside }));

      expect(fixture.componentInstance.focusEvents).toContain(false);
      outside.remove();
    });

    it("stays focused when focus moves between cards", () => {
      render([FULL, { ...FULL, id: "p2" }]);
      const [first, second] = cards();
      first.dispatchEvent(new FocusEvent("blur", { relatedTarget: second }));

      expect(fixture.componentInstance.focusEvents).not.toContain(false);
    });
  });

  it("indexes card ids off the listbox id", () => {
    render([FULL, { ...FULL, id: "p2" }]);
    expect(cards().map((c) => c.id)).toEqual(["lb-product-0", "lb-product-1"]);
  });

  it("renders many products as a single scroll row", () => {
    render(Array.from({ length: 40 }, (_, i) => ({ ...FULL, id: `p${i}` })));
    expect(host.querySelectorAll("[data-aia-products-row]").length).toBe(1);
    expect(cards().length).toBe(40);
  });

  describe("wheel scrolling", () => {
    // jsdom has no layout: give the row the metrics of 900px of cards in a 300px box.
    function stubRow(row: HTMLElement): void {
      let left = 0;
      Object.defineProperty(row, "scrollLeft", { get: () => left, set: (v: number) => (left = v) });
      Object.defineProperty(row, "scrollWidth", { get: () => 900 });
      Object.defineProperty(row, "clientWidth", { get: () => 300 });
    }

    function rowEl(): HTMLElement {
      const row = host.querySelector<HTMLElement>("[data-aia-products-row]");
      if (!row) throw new Error("no row");
      return row;
    }

    it("scrolls the row sideways on a wheel turn over a card and keeps the page still", () => {
      render([FULL, { ...FULL, id: "p2" }]);
      const row = rowEl();
      stubRow(row);

      const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
      cards()[1].dispatchEvent(e);

      expect(row.scrollLeft).toBe(100);
      expect(e.defaultPrevented).toBe(true);
    });

    it("keeps the page still on a turn past the end", () => {
      render([FULL]);
      const row = rowEl();
      stubRow(row);
      row.scrollLeft = 600;

      const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
      row.dispatchEvent(e);

      expect(row.scrollLeft).toBe(600);
      expect(e.defaultPrevented).toBe(true);
    });

    it("rebinds on a row that comes back after the products went away", () => {
      render([]);
      expect(host.querySelector("[data-aia-products-row]")).toBeNull();
      render([FULL]);
      const row = rowEl();
      stubRow(row);

      const e = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
      row.dispatchEvent(e);

      expect(row.scrollLeft).toBe(100);
    });
  });
});
