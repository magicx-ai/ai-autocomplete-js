import { Component } from "@angular/core";
import {
  type ComponentFixture,
  fakeAsync,
  flushMicrotasks,
  TestBed,
  tick,
} from "@angular/core/testing";
import { type Product, uiStringsFor } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject, firstValueFrom } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { ProductStripComponent } from "../../src/lib/internal/product-strip/product-strip.component";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";
import { installFetchStub } from "../mocks/fetch";

const RUNNER: Product = { id: "p1", title: "Merino Runner", url: "https://shop.test/p1" };
const SOLD_OUT: Product = { id: "p2", title: "Wool Loafer", available: false };

type AddToCart = ((product: Product) => void | PromiseLike<unknown>) | null;

@Component({
  standalone: true,
  imports: [ProductStripComponent],
  template: `<div data-aia-dropdown="">
    <aia-product-strip
      [products]="products"
      listboxId="lb"
      [layout]="layout"
      [strings]="strings"
      [addToCart]="addToCart"
      (select)="selected.push($event)"
      (focusChange)="focusEvents.push($event)"
    ></aia-product-strip>
  </div>`,
})
class StripHostComponent {
  products: Product[] = [RUNNER, SOLD_OUT];
  layout: "row" | "list" = "row";
  strings = uiStringsFor();
  addToCart: AddToCart = null;
  selected: Product[] = [];
  focusEvents: boolean[] = [];
}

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

describe("ProductStripComponent — add-to-cart button", () => {
  let fixture: ComponentFixture<StripHostComponent>;
  let host: HTMLElement;

  function render(addToCart: AddToCart): void {
    fixture.componentInstance.addToCart = addToCart;
    fixture.detectChanges();
  }

  function cards(): HTMLElement[] {
    return Array.from(host.querySelectorAll<HTMLElement>("[data-aia-product]"));
  }

  function cart(): HTMLElement {
    return cards()[0].querySelector<HTMLElement>("[data-aia-product-cart]") as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [StripHostComponent] });
    fixture = TestBed.createComponent(StripHostComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => fixture.destroy());

  it("puts the photo's fill on the card when it loads, and drops it when the image goes", () => {
    fixture.componentInstance.products = [{ ...RUNNER, imageUrl: "https://cdn.test/tall.jpg" }];
    render(jest.fn());
    const img = cards()[0].querySelector("img") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 300 });
    Object.defineProperty(img, "naturalHeight", { value: 400 });
    img.dispatchEvent(new Event("load"));
    fixture.detectChanges();
    expect(cards()[0].style.getPropertyValue("--aia-product-photo-fill-x")).toBe("0.75");
    expect(cards()[0].style.getPropertyValue("--aia-product-photo-fill-y")).toBe("1");

    fixture.componentInstance.products = [{ ...RUNNER, imageUrl: undefined }];
    fixture.detectChanges();
    expect(cards()[0].style.getPropertyValue("--aia-product-photo-fill-x")).toBe("");
  });

  it("draws no button without a handler", () => {
    render(null);
    expect(host.querySelector("[data-aia-product-cart]")).toBeNull();
    expect(host.querySelector("[data-aia-product-has-cart]")).toBeNull();
  });

  it("draws the button on available cards only, as a direct child of the card", () => {
    render(jest.fn());
    const [available, soldOut] = cards();
    const button = cart();
    expect(button).toBeTruthy();
    expect(button.parentElement).toBe(available);
    expect(button.tagName).toBe("SPAN");
    expect(button.getAttribute("role")).toBe("button");
    expect(button.getAttribute("tabindex")).toBe("0");
    expect(button.getAttribute("aria-label")).toBe("Add to cart: Merino Runner");
    expect(button.classList.contains("aia-product-cart")).toBe(true);
    expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(available.hasAttribute("data-aia-product-has-cart")).toBe(true);
    expect(soldOut.querySelector("[data-aia-product-cart]")).toBeNull();
    expect(soldOut.hasAttribute("data-aia-product-has-cart")).toBe(false);
  });

  it("names the button in the widget language", () => {
    fixture.componentInstance.strings = uiStringsFor("es");
    render(jest.fn());
    expect(cart().getAttribute("aria-label")).toBe("Añadir al carrito: Merino Runner");
  });

  it("a click calls the handler with the product and never selects the card", () => {
    const addToCart = jest.fn();
    render(addToCart);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    cart().dispatchEvent(click);
    expect(addToCart).toHaveBeenCalledTimes(1);
    expect(addToCart).toHaveBeenCalledWith(RUNNER);
    expect(fixture.componentInstance.selected).toEqual([]);
    expect(click.defaultPrevented).toBe(true);
  });

  it.each(["Enter", " "])("%j on the button adds without selecting", (key) => {
    const addToCart = jest.fn();
    render(addToCart);
    cart().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    expect(addToCart).toHaveBeenCalledWith(RUNNER);
    expect(fixture.componentInstance.selected).toEqual([]);
  });

  it("is adding while the promise is pending, ignores presses, then keeps added", fakeAsync(() => {
    const pending = deferred();
    const addToCart = jest.fn(() => pending.promise);
    render(addToCart);

    cart().click();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("adding");
    expect(cart().getAttribute("aria-busy")).toBe("true");
    // The stylesheet swaps the cart for this arc while adding.
    expect(cart().querySelector(".aia-product-cart-spinner")).not.toBeNull();
    cart().click();
    expect(addToCart).toHaveBeenCalledTimes(1);

    pending.resolve();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");
    expect(cart().hasAttribute("aria-busy")).toBe(false);

    tick(60_000);
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");
  }));

  it("adds again from added: adding, then added again", fakeAsync(() => {
    let pending = deferred();
    const addToCart = jest.fn(() => pending.promise);
    render(addToCart);
    cart().click();
    pending.resolve();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");

    pending = deferred();
    cart().click();
    fixture.detectChanges();
    expect(addToCart).toHaveBeenCalledTimes(2);
    expect(cart().getAttribute("data-aia-cart-state")).toBe("adding");
    expect(cart().getAttribute("aria-busy")).toBe("true");
    pending.resolve();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");
    expect(cart().hasAttribute("aria-busy")).toBe(false);
  }));

  it("goes back to rest from added when a later add rejects", fakeAsync(() => {
    let pending = deferred();
    render(() => pending.promise);
    cart().click();
    pending.resolve();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");
    pending = deferred();
    cart().click();
    pending.reject(new Error("out of stock"));
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
  }));

  it("keeps added through a price-only change and drops it when the product changes", fakeAsync(() => {
    const app = fixture.componentInstance;
    const press = () => {
      cart().click();
      flushMicrotasks();
      fixture.detectChanges();
      expect(cart().getAttribute("data-aia-cart-state")).toBe("added");
    };
    app.products = [RUNNER];
    render(() => Promise.resolve());
    press();

    app.products = [{ ...RUNNER, price: "$99.00" }];
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("added");

    app.products = [{ ...RUNNER, title: "Merino Runner II" }];
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);

    press();
    app.products = [{ id: "p3", title: "Wool Lounger" }];
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
    // The first product coming back starts at rest too.
    app.products = [{ ...RUNNER, title: "Merino Runner II" }];
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
  }));

  it("drops a pending add's result when the product changes before it settles", fakeAsync(() => {
    const pending = deferred();
    const app = fixture.componentInstance;
    app.products = [RUNNER];
    render(() => pending.promise);
    cart().click();
    fixture.detectChanges();
    expect(cart().getAttribute("data-aia-cart-state")).toBe("adding");
    app.products = [{ ...RUNNER, title: "Merino Runner II" }];
    fixture.detectChanges();
    pending.resolve();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
  }));

  it("goes back to rest when the handler rejects or throws", fakeAsync(() => {
    const pending = deferred();
    render(() => pending.promise);
    cart().click();
    pending.reject(new Error("out of stock"));
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
    expect(cart().hasAttribute("aria-busy")).toBe(false);

    render(() => {
      throw new Error("boom");
    });
    cart().click();
    flushMicrotasks();
    fixture.detectChanges();
    expect(cart().hasAttribute("data-aia-cart-state")).toBe(false);
  }));

  it("reports focus moving onto the button, and blur out of the panel", () => {
    render(jest.fn());
    cart().dispatchEvent(new FocusEvent("focus"));
    expect(fixture.componentInstance.focusEvents).toEqual([true]);
    cart().dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
    expect(fixture.componentInstance.focusEvents).toEqual([true, false]);
  });
});

// --- The dropdown draws the buttons off the controller ---

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller"></ai-autocomplete-dropdown>`,
})
class DropdownHostComponent {
  controller!: AIAutocompleteController;
}

function dropdownState(
  overrides: Partial<AIAutocompleteDropdownState>,
): AIAutocompleteDropdownState {
  return {
    suggestions: [],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [RUNNER],
    isEditing: false,
    optionsPosition: "below",
    ...overrides,
  };
}

describe("AIAutocompleteDropdownComponent — add-to-cart", () => {
  function render(state: AIAutocompleteDropdownState) {
    const addProductToCart = jest.fn(() => Promise.resolve());
    const selectProduct = jest.fn();
    const controller = {
      listboxId: "fake-listbox",
      dropdown$: new BehaviorSubject(state),
      setActivePill: jest.fn(),
      selectOption: jest.fn(),
      setActiveDropdownIndex: jest.fn(),
      setFocused: jest.fn(),
      selectProduct,
      addProductToCart,
    } as unknown as AIAutocompleteController;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [DropdownHostComponent] });
    const fixture = TestBed.createComponent(DropdownHostComponent);
    fixture.componentInstance.controller = controller;
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement, addProductToCart, selectProduct };
  }

  it("draws no button while the controller has no handler", () => {
    const { fixture, host } = render(dropdownState({}));
    expect(host.querySelector("[data-aia-product-cart]")).toBeNull();
    fixture.destroy();
  });

  it("routes a press to controller.addProductToCart, not selectProduct", () => {
    const { fixture, host, addProductToCart, selectProduct } = render(
      dropdownState({ hasProductAddToCart: true }),
    );
    host.querySelector<HTMLElement>("[data-aia-product-cart]")?.click();
    expect(addProductToCart).toHaveBeenCalledWith(RUNNER);
    expect(selectProduct).not.toHaveBeenCalled();
    fixture.destroy();
  });
});

// --- The controller holds the handler ---

describe("AIAutocompleteController — onProductAddToCart", () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    installFetchStub();
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => warnSpy.mockRestore());

  function makeController(onProductAddToCart?: (product: Product) => unknown) {
    return new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      onProductAddToCart: onProductAddToCart as never,
    });
  }

  it("without a handler, reports none and adding does nothing", async () => {
    const controller = makeController();
    expect(controller.hasProductAddToCart()).toBe(false);
    expect((await firstValueFrom(controller.dropdown$)).hasProductAddToCart).toBe(false);
    await expect(controller.addProductToCart(RUNNER)).resolves.toBeUndefined();
    controller.destroy();
  });

  it("calls the handler and settles with it", async () => {
    const handler = jest.fn(() => Promise.reject(new Error("nope")));
    const controller = makeController(handler);
    expect(controller.hasProductAddToCart()).toBe(true);
    expect((await firstValueFrom(controller.dropdown$)).hasProductAddToCart).toBe(true);
    await expect(controller.addProductToCart(RUNNER)).rejects.toThrow("nope");
    expect(handler).toHaveBeenCalledWith(RUNNER);
    controller.destroy();
  });

  it("update() swaps or removes the handler, and dropdown$ follows", async () => {
    const first = jest.fn();
    const second = jest.fn();
    const controller = makeController(first);
    controller.update({ onProductAddToCart: second });
    await controller.addProductToCart(RUNNER);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(RUNNER);

    controller.update({ onProductAddToCart: undefined });
    expect(controller.hasProductAddToCart()).toBe(false);
    expect((await firstValueFrom(controller.dropdown$)).hasProductAddToCart).toBe(false);
    // An update that doesn't name it leaves it alone.
    controller.update({ onProductAddToCart: first });
    controller.update({ showProducts: true });
    expect(controller.hasProductAddToCart()).toBe(true);
    controller.destroy();
  });
});
