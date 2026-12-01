import { Component, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type {
  AutocompleteResult,
  Product,
  ProductsConfig,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

/**
 * A submit and a product tap hand the shopper off to the store's own page,
 * which can take seconds to load. Until it does, the control that was pressed
 * shows a spinner and a repeat press is ignored. End to end through the real
 * core, which owns the state.
 */
/** The safety timeout, as documented: 8 seconds. */
const HANDOFF_BUSY_TIMEOUT_MS = 8000;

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

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [products]="products"
    [resetOnSubmit]="resetOnSubmit"
    [submitProgress]="submitProgress"
    (submitted)="submitted.push($event)"
    (productSelect)="selected.push($event)"
  ></ai-autocomplete>`,
})
class HostComponent {
  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  resetOnSubmit = false;
  submitProgress = true;
  // A stable reference, as the input's docs require.
  products: ProductsConfig = {
    fetch: async () => [
      { id: "a", title: "Merino Runner" },
      { id: "b", title: "Wool Loafer" },
    ],
    transform: (raw) => raw as Product[],
  };
  submitted: AutocompleteResult[] = [];
  selected: Product[] = [];
}

function pageShow(persisted: boolean): void {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
}

describe("<ai-autocomplete> — a hand-off in progress", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;
  let instance: HostComponent;

  const arrow = () => host.querySelector<HTMLButtonElement>("[data-aia-submit]");
  const editor = () => host.querySelector<HTMLElement>("[data-aia-input]");
  const cards = () => Array.from(host.querySelectorAll<HTMLElement>("[data-aia-product]"));
  const click = (el: Element | null | undefined) =>
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const pressEnter = () =>
    editor()?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  /** Draw what the core now holds, once any key just pressed has been judged. */
  const draw = async () => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 4; i++) await Promise.resolve();
    fixture.detectChanges();
  };
  /** A press or a key somewhere on the page, as the browser would dispatch it. */
  const press = (target: EventTarget | null | undefined) =>
    target?.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
  const typeKey = (target: EventTarget, key = "a") =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true }));

  /**
   * The widget holding "running shoes", its panel open on two products. The
   * clock is faked only from here on (timeouts alone), so the hand-off's own
   * timeout is the one timer a test moves.
   */
  beforeEach(async () => {
    installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    instance = fixture.componentInstance;
    await settle();
    instance.ac.controller?.setFocused(true);
    instance.ac.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();
    expect(cards()).toHaveLength(2);
    jest.useFakeTimers({
      doNotFake: [
        "Date",
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("a submit", () => {
    it("shows the arrow button busy the moment it is pressed", async () => {
      const focused = document.activeElement;
      click(arrow());
      await draw();

      expect(instance.submitted).toHaveLength(1);
      expect(arrow()?.getAttribute("data-aia-submit-state")).toBe("busy");
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");
      expect(arrow()?.getAttribute("aria-label")).toBe("Submit");
      expect(arrow()?.disabled).toBe(false);
      expect(document.activeElement).toBe(focused);
    });

    it("shows the arrow button busy when Enter submits", async () => {
      pressEnter();
      await draw();

      expect(instance.submitted).toHaveLength(1);
      expect(arrow()?.getAttribute("data-aia-submit-state")).toBe("busy");
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");
    });

    it("ignores a second submit by either route", async () => {
      click(arrow());
      click(arrow());
      await draw();
      pressEnter();
      click(arrow());
      await draw();

      expect(instance.submitted).toHaveLength(1);
    });

    it("ignores the arrow after Enter", async () => {
      pressEnter();
      click(arrow());
      await draw();

      expect(instance.submitted).toHaveLength(1);
    });

    it("ends when the input changes, and submits again after", async () => {
      click(arrow());
      await draw();

      instance.ac.controller?.handleTextChange("running shoe");
      await draw();
      expect(arrow()?.hasAttribute("data-aia-submit-state")).toBe(false);
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);

      click(arrow());
      expect(instance.submitted).toHaveLength(2);
    });

    it("ends when the page is shown again from the back/forward cache", async () => {
      click(arrow());
      await draw();

      pageShow(false);
      await draw();
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");

      pageShow(true);
      await draw();
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
      expect(arrow()?.hasAttribute("data-aia-submit-state")).toBe(false);
    });

    it("ends when the shopper presses somewhere else on the page", async () => {
      click(arrow());
      await draw();

      press(document.body);
      await draw();

      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
      click(arrow());
      expect(instance.submitted).toHaveLength(2);
    });

    it("ends when the shopper types somewhere else on the page", async () => {
      const other = document.body.appendChild(document.createElement("input"));
      click(arrow());
      await draw();

      typeKey(other);
      await draw();

      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
      other.remove();
    });

    it("stays through a press on the arrow, and through keys in its own input", async () => {
      click(arrow());
      await draw();

      press(arrow());
      click(arrow());
      const field = editor();
      if (!field) throw new Error("no editor");
      typeKey(field, "ArrowLeft");
      pressEnter();
      await draw();

      expect(instance.submitted).toHaveLength(1);
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");
    });

    it("ends on controller.endSubmitProgress()", async () => {
      click(arrow());
      await draw();

      instance.ac.controller?.endSubmitProgress();
      await draw();

      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
    });

    it.each([
      ["the arrow", () => click(arrow())],
      ["Enter", () => pressEnter()],
    ])("keeps the promise a (submitted) handler passes to holdSubmit(), by %s", async (_n, submit) => {
      let done!: () => void;
      const subscription = instance.ac.submitted.subscribe(() => {
        instance.ac.controller?.holdSubmit(new Promise<void>((resolve) => (done = resolve)));
      });

      submit();
      await draw();
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");

      done();
      await draw();
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
      subscription.unsubscribe();
    });

    it("ends after the safety timeout", async () => {
      click(arrow());
      await draw();

      jest.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS - 1);
      await draw();
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");

      jest.advanceTimersByTime(1);
      await draw();
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
    });

    it("ends when holdSubmit() is handed a promise that settles", async () => {
      let done!: () => void;
      instance.ac.controller?.holdSubmit(new Promise<void>((resolve) => (done = resolve)));
      await draw();
      expect(arrow()?.getAttribute("aria-busy")).toBe("true");

      done();
      await draw();
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
    });

    it("removes its pageshow listener on destroy", async () => {
      const add = jest.spyOn(window, "addEventListener");
      const remove = jest.spyOn(window, "removeEventListener");
      const docAdd = jest.spyOn(document, "addEventListener");
      const docRemove = jest.spyOn(document, "removeEventListener");
      click(arrow());
      const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
      expect(listener).toBeDefined();

      fixture.destroy();

      expect(remove).toHaveBeenCalledWith("pageshow", listener);
      expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
      for (const [type, handler] of docAdd.mock.calls) {
        expect(docRemove).toHaveBeenCalledWith(type, handler, true);
      }
    });

    it.each([
      ["the arrow", () => click(arrow())],
      ["Enter", () => pressEnter()],
    ])("is never started when %s clears the field (resetOnSubmit)", async (_name, submit) => {
      instance.resetOnSubmit = true;
      fixture.detectChanges();
      const states: boolean[] = [];
      const subscription = instance.ac.controller?.isSubmitting$.subscribe((v) => states.push(v));
      const docAdd = jest.spyOn(document, "addEventListener");

      submit();
      await draw();
      subscription?.unsubscribe();

      expect(instance.submitted).toHaveLength(1);
      expect(instance.ac.controller?.getState().text).toBe("");
      // Not written and taken back in one task: never written at all.
      expect(states).not.toContain(true);
      expect(docAdd.mock.calls.map(([type]) => type)).not.toContain("pointerdown");
      expect(arrow()?.hasAttribute("data-aia-submit-state")).toBe(false);
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
    });
  });

  describe("a product selection", () => {
    it("shows the tapped card busy, and only that card", async () => {
      const [first, second] = cards();
      click(first);
      await draw();

      expect(instance.selected.map((p) => p.id)).toEqual(["a"]);
      expect(first.getAttribute("data-aia-product-state")).toBe("busy");
      expect(first.getAttribute("aria-busy")).toBe("true");
      expect(second.hasAttribute("data-aia-product-state")).toBe(false);
      expect(second.hasAttribute("aria-busy")).toBe(false);
    });

    it("ignores a repeat tap on the same card", async () => {
      const [first] = cards();
      click(first);
      click(first);
      await draw();
      press(first);
      click(first);
      first.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }),
      );
      await draw();

      expect(instance.selected.map((p) => p.id)).toEqual(["a"]);
      expect(first.getAttribute("data-aia-product-state")).toBe("busy");
    });

    it("lets a tap on a different card through, and that card becomes the busy one", async () => {
      const [first, second] = cards();
      click(first);
      await draw();

      press(second);
      click(second);
      await draw();

      expect(instance.selected.map((p) => p.id)).toEqual(["a", "b"]);
      expect(first.hasAttribute("data-aia-product-state")).toBe(false);
      expect(first.hasAttribute("aria-busy")).toBe(false);
      expect(second.getAttribute("data-aia-product-state")).toBe("busy");
      expect(second.getAttribute("aria-busy")).toBe("true");
    });

    it("ends when the shopper presses somewhere else: a quick view the handler opened, say", async () => {
      click(cards()[0]);
      await draw();

      press(document.body);
      await draw();

      expect(host.querySelector("[data-aia-product-state]")).toBeNull();
      expect(host.querySelector("[data-aia-product][aria-busy]")).toBeNull();
    });

    it("ends when the shopper types somewhere else", async () => {
      const other = document.body.appendChild(document.createElement("input"));
      click(cards()[0]);
      await draw();

      typeKey(other);
      await draw();

      expect(host.querySelector("[data-aia-product-state]")).toBeNull();
      other.remove();
    });

    it("ends on controller.endSubmitProgress()", async () => {
      click(cards()[0]);
      await draw();

      instance.ac.controller?.endSubmitProgress();
      await draw();

      expect(host.querySelector("[data-aia-product-state]")).toBeNull();
    });

    it("ends when the input changes, and selects again after", async () => {
      click(cards()[0]);
      await draw();

      instance.ac.controller?.handleTextChange("running shoe");
      await draw();
      expect(host.querySelector("[data-aia-product-state]")).toBeNull();

      click(cards()[1]);
      expect(instance.selected.map((p) => p.id)).toEqual(["a", "b"]);
    });

    it("ends when the page is shown again from the back/forward cache", async () => {
      click(cards()[0]);
      await draw();

      pageShow(true);
      await draw();

      expect(host.querySelector("[data-aia-product-state]")).toBeNull();
      expect(host.querySelector("[data-aia-product][aria-busy]")).toBeNull();
    });

    it("ends after the safety timeout", async () => {
      click(cards()[0]);
      await draw();

      jest.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS - 1);
      await draw();
      expect(cards()[0].getAttribute("aria-busy")).toBe("true");

      jest.advanceTimersByTime(1);
      await draw();
      expect(cards()[0].hasAttribute("aria-busy")).toBe(false);
    });

    it("removes its pageshow listener on destroy", async () => {
      const add = jest.spyOn(window, "addEventListener");
      const remove = jest.spyOn(window, "removeEventListener");
      const docAdd = jest.spyOn(document, "addEventListener");
      const docRemove = jest.spyOn(document, "removeEventListener");
      click(cards()[0]);
      const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
      expect(listener).toBeDefined();

      fixture.destroy();

      expect(remove).toHaveBeenCalledWith("pageshow", listener);
      expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
      for (const [type, handler] of docAdd.mock.calls) {
        expect(docRemove).toHaveBeenCalledWith(type, handler, true);
      }
    });

    it("leaves a click that opens the product elsewhere to the browser", async () => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
      cards()[0].dispatchEvent(event);
      await draw();

      expect(event.defaultPrevented).toBe(false);
      expect(instance.selected).toHaveLength(0);
      expect(host.querySelector("[data-aia-product-state]")).toBeNull();
    });
  });

  it("ends on the component's own endSubmitProgress()", async () => {
    click(arrow());
    click(cards()[0]);
    await draw();
    expect(arrow()?.getAttribute("aria-busy")).toBe("true");
    expect(cards()[0].getAttribute("aria-busy")).toBe("true");

    instance.ac.endSubmitProgress();
    await draw();

    expect(host.querySelector("[aria-busy]")).toBeNull();
  });

  // The documented way to restyle or hide the spinners, the same in every package.
  it("matches the documented attribute selectors while busy", async () => {
    click(arrow());
    click(cards()[0]);
    await draw();

    expect(host.querySelector('[data-aia-submit][data-aia-submit-state="busy"]')).toBe(arrow());
    expect(
      host.querySelector(
        '[data-aia-product][data-aia-product-state="busy"] [data-aia-product-media]',
      ),
    ).toBe(cards()[0].firstElementChild);
  });

  describe("[submitProgress]=false", () => {
    beforeEach(() => {
      instance.submitProgress = false;
      fixture.detectChanges();
    });

    it("submits again on every press, by either route, and marks nothing", async () => {
      click(arrow());
      click(arrow());
      pressEnter();
      await draw();

      expect(instance.submitted).toHaveLength(3);
      expect(instance.ac.controller?.getState().isSubmitting).toBe(false);
      expect(host.querySelector("[aria-busy], [data-aia-submit-state]")).toBeNull();
    });

    it("selects a product on every tap and marks no card", async () => {
      const [first, second] = cards();
      click(first);
      click(first);
      click(second);
      await draw();

      expect(instance.selected.map((p) => p.id)).toEqual(["a", "a", "b"]);
      expect(host.querySelector("[data-aia-product-state], [aria-busy]")).toBeNull();
    });

    it("makes holdSubmit() a no-op", async () => {
      instance.ac.controller?.holdSubmit();
      await draw();

      expect(instance.ac.controller?.getState().isSubmitting).toBe(false);
      expect(arrow()?.hasAttribute("aria-busy")).toBe(false);
    });
  });

  it("ends what is in progress when [submitProgress] turns false, and comes back on", async () => {
    click(arrow());
    click(cards()[0]);
    await draw();
    expect(arrow()?.getAttribute("aria-busy")).toBe("true");
    expect(cards()[0].getAttribute("aria-busy")).toBe("true");

    instance.submitProgress = false;
    fixture.detectChanges();
    await draw();

    expect(host.querySelector("[aria-busy]")).toBeNull();
    click(arrow());
    click(arrow());
    expect(instance.submitted).toHaveLength(3);

    instance.submitProgress = true;
    fixture.detectChanges();
    click(arrow());
    click(arrow());
    await draw();
    expect(instance.submitted).toHaveLength(4);
    expect(arrow()?.getAttribute("aria-busy")).toBe("true");
  });
});

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
      [apiConfig]="apiConfig"
      [autoFocus]="false"
      [products]="products"
      [resetOnSubmit]="false"
      [submitButton]="go"
      (submitted)="submitted.push($event)"
    ></ai-autocomplete>
    <ng-template #go><button type="button" id="go">Go</button></ng-template>`,
})
class BareHostComponent {
  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  products: ProductsConfig = {
    fetch: async () => [{ id: "a", title: "Merino Runner" }],
    transform: (raw) => raw as Product[],
  };
  submitted: AutocompleteResult[] = [];
}

describe("<ai-autocomplete> — hand-offs with a custom button and no product handler", () => {
  let fixture: ComponentFixture<BareHostComponent>;
  let host: HTMLElement;
  const draw = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
    fixture.detectChanges();
  };
  const click = (el: Element | null | undefined) =>
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

  beforeEach(async () => {
    installFetchStub();
    TestBed.configureTestingModule({ imports: [BareHostComponent] });
    fixture = TestBed.createComponent(BareHostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    await settle();
    fixture.componentInstance.ac.controller?.setFocused(true);
    fixture.componentInstance.ac.controller?.handleTextChange("running shoes");
    await settleDebounce();
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it("marks the slot a custom submit button sits in, so it can show the state too", async () => {
    const slot = host.querySelector<HTMLElement>("[data-aia-submit-slot]");
    click(host.querySelector("#go"));
    await draw();

    expect(fixture.componentInstance.submitted).toHaveLength(1);
    expect(slot?.getAttribute("data-aia-submit-state")).toBe("busy");
    expect(slot?.getAttribute("aria-busy")).toBe("true");

    click(host.querySelector("#go"));
    expect(fixture.componentInstance.submitted).toHaveLength(1);

    fixture.componentInstance.ac.endSubmitProgress();
    await draw();
    expect(slot?.hasAttribute("data-aia-submit-state")).toBe(false);
    expect(slot?.hasAttribute("aria-busy")).toBe(false);
  });

  it("marks no card when nothing is bound to (productSelect)", async () => {
    const card = host.querySelector("[data-aia-product]");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    card?.dispatchEvent(event);
    click(card);
    await draw();

    // The click is intercepted as before; it just does not spin for nothing.
    expect(event.defaultPrevented).toBe(true);
    expect(host.querySelector("[data-aia-product-state]")).toBeNull();
    expect(card?.hasAttribute("aria-busy")).toBe(false);
  });

  it("marks the card once something subscribes to productSelect", async () => {
    const selected: Product[] = [];
    const subscription = fixture.componentInstance.ac.productSelect.subscribe((p) =>
      selected.push(p),
    );
    const card = host.querySelector("[data-aia-product]");
    click(card);
    await draw();

    expect(selected.map((p) => p.id)).toEqual(["a"]);
    expect(card?.getAttribute("data-aia-product-state")).toBe("busy");
    subscription.unsubscribe();
  });
});
