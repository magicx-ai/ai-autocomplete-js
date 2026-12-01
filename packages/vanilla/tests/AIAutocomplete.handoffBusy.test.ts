import fs from "node:fs";
import path from "node:path";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, CoreOptions } from "../src/shared-types";
import { HANDOFF_BUSY_TIMEOUT_MS } from "../src/util/handoffHold";
import { server } from "./mocks/server";

/**
 * A submit and a product tap hand the shopper off to the store's own page,
 * which can take seconds to load. Until it does, the control that was pressed
 * shows a spinner and a repeat press is ignored.
 */
const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

/** Every answer carries two products, so the strip is on screen throughout. */
const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "size",
        text: "size",
        required: true,
        options: [{ text: "M", is_tappable: true, kind: null }],
      },
    ],
    custom_fields: {
      applied_filters: [],
      dropped_filters: [],
      items: {
        total: 2,
        matched: [
          { source_id: "item-1", title: "Merino Crew", handle: "merino-crew" },
          { source_id: "item-2", title: "House Blend" },
        ],
      },
    },
  },
  meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
};

const instances: AIAutocomplete[] = [];

function build(opts: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
    resetOnSubmit: false,
    ...opts,
  } as CoreOptions);
  instances.push(instance);
  return { el, instance };
}

/** Past both debounce windows, the answer in, and the batched render drawn. */
async function settle(instance: AIAutocomplete) {
  await vi.advanceTimersByTimeAsync(450);
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
  await vi.advanceTimersByTimeAsync(0);
}

/** A widget holding "black sweater", its panel open on the products. */
async function typed(opts: Partial<CoreOptions> = {}) {
  const built = build(opts);
  await settle(built.instance);
  built.instance.setFocused(true);
  built.instance.handleTextChange("black sweater");
  await settle(built.instance);
  await vi.waitFor(() => expect(built.el.querySelectorAll("[data-aia-product]")).toHaveLength(2));
  return built;
}

const render = () => vi.advanceTimersByTimeAsync(0);
const seeAll = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".magicx-aia-see-all");
const arrow = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".magicx-aia-submit");
const input = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-aia-input]");
const cards = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLAnchorElement>("[data-aia-product]"));
const pressEnter = (el: HTMLElement) =>
  input(el)?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
  );

function pageShow(persisted: boolean) {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
}

/** A press or a key somewhere on the page, as the browser would dispatch it. */
function press(target: EventTarget) {
  target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
}
function typeKey(target: EventTarget, key = "a") {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true }));
}

/** Swaps the process's unhandled-rejection listeners for a spy, for one test. */
function captureUnhandledRejections() {
  const existing = process.listeners("unhandledRejection");
  const seen: unknown[] = [];
  const spy = (reason: unknown) => {
    seen.push(reason);
  };
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", spy);
  return {
    seen,
    restore() {
      process.off("unhandledRejection", spy);
      for (const listener of existing) process.on("unhandledRejection", listener);
    },
  };
}
/** Node reports an unhandled rejection after the microtask queue drains. */
const nextTask = () => new Promise<void>((resolve) => setImmediate(resolve));

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
});
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  document.body.innerHTML = "";
  server.resetHandlers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("a submit in progress", () => {
  it("shows a spinner on See all results the moment it is pressed", async () => {
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit });
    const focused = document.activeElement;

    seeAll(el)?.click();
    await render();

    const button = seeAll(el);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(instance.getState().isSubmitting).toBe(true);
    expect(button?.getAttribute("data-aia-see-all-state")).toBe("busy");
    expect(button?.getAttribute("aria-busy")).toBe("true");
    // Same name, still enabled, focus where it was.
    expect(button?.textContent).toBe("See all results");
    expect(button?.disabled).toBe(false);
    expect(document.activeElement).toBe(focused);
  });

  it("shows the arrow button busy as well, whichever route submitted", async () => {
    const { el } = await typed({ seeAllResults: true, onSubmit: vi.fn() });

    pressEnter(el);
    await render();

    expect(arrow(el)?.getAttribute("data-aia-submit-state")).toBe("busy");
    expect(arrow(el)?.getAttribute("aria-busy")).toBe("true");
    expect(arrow(el)?.getAttribute("aria-label")).toBe("Submit");
    expect(arrow(el)?.disabled).toBe(false);
    expect(seeAll(el)?.getAttribute("data-aia-see-all-state")).toBe("busy");
  });

  it("marks the arrow button busy when it is the one pressed", async () => {
    const onSubmit = vi.fn();
    const { el } = await typed({ onSubmit });

    arrow(el)?.click();
    await render();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(arrow(el)?.getAttribute("data-aia-submit-state")).toBe("busy");
  });

  it("marks a submit button the integration supplied, so it can show the state too", async () => {
    const custom = document.createElement("button");
    custom.textContent = "Go";
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ onSubmit, submitButton: custom });
    expect(el.contains(custom)).toBe(true);

    custom.click();
    await render();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(custom.getAttribute("data-aia-submit-state")).toBe("busy");
    expect(custom.getAttribute("aria-busy")).toBe("true");
    expect(custom.disabled).toBe(false);

    // A repeat press is ignored, and the element says why.
    press(custom);
    custom.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(custom.getAttribute("data-aia-submit-state")).toBe("busy");

    instance.endSubmitProgress();
    await render();
    expect(custom.hasAttribute("data-aia-submit-state")).toBe(false);
    expect(custom.hasAttribute("aria-busy")).toBe(false);
  });

  it("ignores a second submit by any route", async () => {
    const onSubmit = vi.fn();
    const { el } = await typed({ seeAllResults: true, onSubmit });

    seeAll(el)?.click();
    seeAll(el)?.click();
    await render();
    seeAll(el)?.click();
    arrow(el)?.click();
    pressEnter(el);
    await render();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(seeAll(el)?.getAttribute("data-aia-see-all-state")).toBe("busy");
  });

  it("ends when the promise onSubmit returned resolves", async () => {
    const work = deferred();
    const onSubmit = vi.fn(() => work.promise);
    const { el, instance } = await typed({ seeAllResults: true, onSubmit });

    seeAll(el)?.click();
    await render();
    expect(seeAll(el)?.hasAttribute("aria-busy")).toBe(true);

    work.resolve();
    await render();
    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
    expect(seeAll(el)?.hasAttribute("aria-busy")).toBe(false);
    expect(arrow(el)?.hasAttribute("data-aia-submit-state")).toBe(false);
    expect(arrow(el)?.hasAttribute("aria-busy")).toBe(false);

    // And the next press submits again.
    seeAll(el)?.click();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("ends when the promise onSubmit returned rejects, and still reports the rejection", async () => {
    const rejections = captureUnhandledRejections();
    try {
      const work = deferred();
      const failure = new Error("no results page");
      const { el, instance } = await typed({ seeAllResults: true, onSubmit: () => work.promise });

      seeAll(el)?.click();
      work.reject(failure);
      await render();
      await nextTask();

      expect(instance.getState().isSubmitting).toBe(false);
      expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
      // An async onSubmit that throws still reaches the page's error monitor.
      expect(rejections.seen).toEqual([failure]);
    } finally {
      rejections.restore();
    }
  });

  it("ends when the shopper presses somewhere else on the page", async () => {
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit });
    const elsewhere = document.body.appendChild(document.createElement("div"));
    seeAll(el)?.click();
    await render();

    press(elsewhere);
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
    expect(arrow(el)?.hasAttribute("aria-busy")).toBe(false);
    // The page did not leave, so the next press is a new submit.
    seeAll(el)?.click();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("ends when the shopper types somewhere else on the page", async () => {
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    const other = document.body.appendChild(document.createElement("input"));
    seeAll(el)?.click();
    await render();

    typeKey(other);
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(arrow(el)?.hasAttribute("data-aia-submit-state")).toBe(false);
  });

  it("stays through a press on either submit control, and through keys in its own input", async () => {
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit });
    seeAll(el)?.click();
    await render();

    // The whole of a repeat tap, as the browser sends it: press, then click.
    for (const control of [seeAll(el), arrow(el)]) {
      if (!control) throw new Error("missing submit control");
      press(control);
      control.click();
    }
    typeKey(input(el) as HTMLElement, "ArrowLeft");
    pressEnter(el);
    await render();

    expect(instance.getState().isSubmitting).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("ends on endSubmitProgress()", async () => {
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    seeAll(el)?.click();
    await render();

    instance.endSubmitProgress();
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the promise a handler passed to holdSubmit() itself", async () => {
    const work = deferred();
    let instance!: AIAutocomplete;
    const built = await typed({
      seeAllResults: true,
      // What an integration without a return value to give (an event emitter,
      // an Angular output) does instead.
      onSubmit: () => {
        instance.holdSubmit(work.promise);
      },
    });
    instance = built.instance;

    seeAll(built.el)?.click();
    await render();
    expect(instance.getState().isSubmitting).toBe(true);

    work.resolve();
    await render();
    expect(instance.getState().isSubmitting).toBe(false);
  });

  it("ends when the typed text changes", async () => {
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    seeAll(el)?.click();
    await render();

    instance.handleTextChange("black sweaters");
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
    expect(arrow(el)?.hasAttribute("data-aia-submit-state")).toBe(false);
  });

  it("ends on reset()", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    seeAll(el)?.click();
    await render();
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];

    instance.reset();
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(arrow(el)?.hasAttribute("data-aia-submit-state")).toBe(false);
    // Nothing from the old submit is left listening.
    expect(remove).toHaveBeenCalledWith("pageshow", listener);
  });

  it("ends when the page is shown again from the back/forward cache", async () => {
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    seeAll(el)?.click();
    await render();

    pageShow(false);
    expect(instance.getState().isSubmitting).toBe(true);

    pageShow(true);
    await render();
    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
  });

  it("ends after the safety timeout when onSubmit returns nothing", async () => {
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    seeAll(el)?.click();
    await render();

    await vi.advanceTimersByTimeAsync(HANDOFF_BUSY_TIMEOUT_MS - 1);
    expect(instance.getState().isSubmitting).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
  });

  it("removes its pageshow listener and timer on destroy", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { el, instance } = await typed({ seeAllResults: true, onSubmit: vi.fn() });
    const docAdd = vi.spyOn(document, "addEventListener");
    const docRemove = vi.spyOn(document, "removeEventListener");
    seeAll(el)?.click();
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
    expect(listener).toBeDefined();

    instance.destroy();

    expect(remove).toHaveBeenCalledWith("pageshow", listener);
    for (const [type, handler] of docAdd.mock.calls) {
      expect(docRemove).toHaveBeenCalledWith(type, handler, true);
    }
    expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["See all results", (el: HTMLElement) => seeAll(el)?.click()],
    ["the arrow", (el: HTMLElement) => arrow(el)?.click()],
    ["Enter", (el: HTMLElement) => pressEnter(el)],
  ])("is never started when %s clears the field (resetOnSubmit, the default)", async (_, submit) => {
    const onSubmit = vi.fn();
    const add = vi.spyOn(document, "addEventListener");
    const { el, instance } = await typed({ seeAllResults: true, onSubmit, resetOnSubmit: true });
    const written: (string | null)[] = [];
    const observer = new MutationObserver((records) => {
      written.push(...records.map((record) => record.attributeName));
    });
    observer.observe(el, { subtree: true, attributes: true });
    const states: boolean[] = [];
    const unsubscribe = instance.subscribe((state) => states.push(state.isSubmitting));
    add.mockClear();

    submit(el);
    await render();
    observer.disconnect();
    unsubscribe();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(instance.getState().text).toBe("");
    // Not written and taken back in one task: never written at all.
    expect(states).not.toContain(true);
    expect(written).not.toContain("aria-busy");
    expect(written).not.toContain("data-aia-submit-state");
    expect(add.mock.calls.map(([type]) => type)).not.toContain("pointerdown");
    expect(seeAll(el)).toBeNull();
  });

  it("marks nothing in progress when onSubmit throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, instance } = await typed({
      seeAllResults: true,
      onSubmit: () => {
        throw new Error("boom");
      },
    });

    seeAll(el)?.click();
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(seeAll(el)?.hasAttribute("data-aia-see-all-state")).toBe(false);
  });

  it("draws no See all results button without seeAllResults, busy or not", async () => {
    const { el } = await typed({ onSubmit: vi.fn() });
    expect(seeAll(el)).toBeNull();

    pressEnter(el);
    await render();
    expect(seeAll(el)).toBeNull();
    expect(el.querySelector("[data-aia-see-all-state]")).toBeNull();
  });

  it("holdSubmit() marks a submit the integration ran from its own button", async () => {
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit });
    const work = deferred();

    instance.holdSubmit(work.promise);
    await render();
    expect(seeAll(el)?.getAttribute("data-aia-see-all-state")).toBe("busy");

    pressEnter(el);
    expect(onSubmit).not.toHaveBeenCalled();

    work.resolve();
    await render();
    expect(instance.getState().isSubmitting).toBe(false);
  });
});

describe("a product selection in progress", () => {
  it("shows the tapped card busy, and only that card", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ onProductSelect });
    const [first, second] = cards(el);

    first.click();
    await render();

    expect(onProductSelect).toHaveBeenCalledTimes(1);
    expect(instance.getState().selectingProductId).toBe("item-1");
    expect(first.getAttribute("data-aia-product-state")).toBe("busy");
    expect(first.getAttribute("aria-busy")).toBe("true");
    expect(second.hasAttribute("data-aia-product-state")).toBe(false);
    expect(second.hasAttribute("aria-busy")).toBe(false);
  });

  it("ignores a repeat tap on the same card", async () => {
    const onProductSelect = vi.fn();
    const { el } = await typed({ onProductSelect });
    const [first] = cards(el);

    first.click();
    first.click();
    await render();
    // The whole of a repeat tap, as the browser sends it: press, then click.
    press(first);
    first.click();
    first.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }),
    );
    await render();

    expect(onProductSelect).toHaveBeenCalledTimes(1);
    expect(first.getAttribute("data-aia-product-state")).toBe("busy");
  });

  it("lets a tap on a different card through, and that card becomes the busy one", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ onProductSelect });
    const [first, second] = cards(el);
    first.click();
    await render();

    press(second);
    second.click();
    await render();

    expect(onProductSelect).toHaveBeenCalledTimes(2);
    expect(onProductSelect.mock.calls[1][0].id).toBe("item-2");
    expect(instance.getState().selectingProductId).toBe("item-2");
    expect(first.hasAttribute("data-aia-product-state")).toBe(false);
    expect(first.hasAttribute("aria-busy")).toBe(false);
    expect(second.getAttribute("data-aia-product-state")).toBe("busy");
    expect(second.getAttribute("aria-busy")).toBe("true");
  });

  it("lets a different card through from the keyboard too", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ onProductSelect });
    const [first, second] = cards(el);
    first.click();
    await render();

    second.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }),
    );
    await render();

    expect(onProductSelect).toHaveBeenCalledTimes(2);
    expect(instance.getState().selectingProductId).toBe("item-2");
  });

  it("ends when the shopper presses somewhere else: a quick view the handler opened, say", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    const modal = document.body.appendChild(document.createElement("div"));
    const [first] = cards(el);
    first.click();
    await render();

    press(modal);
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(first.hasAttribute("data-aia-product-state")).toBe(false);
    expect(first.hasAttribute("aria-busy")).toBe(false);
  });

  it("ends when the shopper types somewhere else", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    const other = document.body.appendChild(document.createElement("input"));
    cards(el)[0].click();
    await render();

    typeKey(other);
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends on endSubmitProgress()", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    cards(el)[0].click();
    await render();

    instance.endSubmitProgress();
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends when the promise onProductSelect returned settles", async () => {
    const work = deferred();
    const onProductSelect = vi.fn(() => work.promise);
    const { el, instance } = await typed({ onProductSelect });
    const [first, second] = cards(el);

    first.click();
    await render();
    expect(first.hasAttribute("aria-busy")).toBe(true);

    work.resolve();
    await render();
    expect(instance.getState().selectingProductId).toBeNull();
    expect(first.hasAttribute("data-aia-product-state")).toBe(false);
    expect(first.hasAttribute("aria-busy")).toBe(false);

    second.click();
    expect(onProductSelect).toHaveBeenCalledTimes(2);
  });

  it("ends when the input changes", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    cards(el)[0].click();
    await render();

    instance.handleTextChange("black sweaters");
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends when the products change", async () => {
    const { el, instance } = await typed({
      onProductSelect: vi.fn(),
      mapProducts: (products) => products,
    });
    cards(el)[0].click();
    await render();
    expect(instance.getState().selectingProductId).toBe("item-1");

    instance.update({ mapProducts: (products) => products.slice(1) });
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends when the page is shown again from the back/forward cache", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    cards(el)[0].click();
    await render();

    pageShow(true);
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends after the safety timeout when onProductSelect returns nothing", async () => {
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    cards(el)[0].click();
    await render();

    await vi.advanceTimersByTimeAsync(HANDOFF_BUSY_TIMEOUT_MS - 1);
    expect(instance.getState().selectingProductId).toBe("item-1");

    await vi.advanceTimersByTimeAsync(1);
    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("removes its pageshow listener and timer on destroy", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { el, instance } = await typed({ onProductSelect: vi.fn() });
    const docAdd = vi.spyOn(document, "addEventListener");
    const docRemove = vi.spyOn(document, "removeEventListener");
    cards(el)[0].click();
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
    expect(listener).toBeDefined();

    instance.destroy();

    expect(remove).toHaveBeenCalledWith("pageshow", listener);
    for (const [type, handler] of docAdd.mock.calls) {
      expect(docRemove).toHaveBeenCalledWith(type, handler, true);
    }
    expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves a click that opens the product elsewhere to the browser", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ onProductSelect });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });

    // The card without a link: jsdom cannot follow one.
    cards(el)[1].dispatchEvent(click);
    await render();

    expect(click.defaultPrevented).toBe(false);
    expect(onProductSelect).not.toHaveBeenCalled();
    expect(instance.getState().selectingProductId).toBeNull();
  });

  it("marks nothing in progress when nothing handles the selection", async () => {
    const { el, instance } = await typed();
    cards(el)[0].click();
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("leaves the add-to-cart button and option taps alone", async () => {
    const onProductAddToCart = vi.fn(() => new Promise<void>(() => {}));
    const { el, instance } = await typed({ onProductSelect: vi.fn(), onProductAddToCart });

    el.querySelector<HTMLElement>("[data-aia-product-cart]")?.click();
    await render();

    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("shows the busy card in the dropdown-only tier too", async () => {
    const { el, instance } = await typed({ renderMode: "dropdown", onProductSelect: vi.fn() });
    const [first] = cards(el);

    first.click();
    await render();

    expect(first.getAttribute("data-aia-product-state")).toBe("busy");
    expect(first.getAttribute("aria-busy")).toBe("true");
    expect(instance.getState().selectingProductId).toBe("item-1");
  });
});

describe("the dropdown-only tier's Enter", () => {
  it("marks the submit in progress and ignores a second Enter", async () => {
    const onSubmit = vi.fn();
    const { instance } = await typed({ renderMode: "dropdown", onSubmit });
    const enter = () =>
      instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));

    enter();
    enter();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(instance.getState().isSubmitting).toBe(true);
  });
});

describe("submitProgress: false", () => {
  it("submits again on every press, by every route, and marks nothing", async () => {
    const onSubmit = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit, submitProgress: false });

    seeAll(el)?.click();
    seeAll(el)?.click();
    arrow(el)?.click();
    pressEnter(el);
    await render();

    expect(onSubmit).toHaveBeenCalledTimes(4);
    expect(instance.getState().isSubmitting).toBe(false);
    expect(el.querySelector("[aria-busy]")).toBeNull();
    expect(el.querySelector("[data-aia-see-all-state], [data-aia-submit-state]")).toBeNull();
  });

  it("selects a product on every tap and marks no card", async () => {
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ onProductSelect, submitProgress: false });
    const [first, second] = cards(el);

    first.click();
    first.click();
    second.click();
    await render();

    expect(onProductSelect).toHaveBeenCalledTimes(3);
    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[data-aia-product-state], [aria-busy]")).toBeNull();
  });

  it("listens for nothing and starts no timer", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const { el } = await typed({
      onSubmit: vi.fn(),
      onProductSelect: vi.fn(),
      submitProgress: false,
    });
    const timers = vi.getTimerCount();

    arrow(el)?.click();
    cards(el)[0].click();

    expect(add.mock.calls.filter(([type]) => type === "pageshow")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(timers);
  });

  it("makes holdSubmit() a no-op", async () => {
    const { el, instance } = await typed({ onSubmit: vi.fn(), submitProgress: false });

    instance.holdSubmit(new Promise(() => {}));
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(arrow(el)?.hasAttribute("aria-busy")).toBe(false);
  });

  it("ends what is in progress when turned off through update(), and comes back on", async () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const onSubmit = vi.fn();
    const onProductSelect = vi.fn();
    const { el, instance } = await typed({ seeAllResults: true, onSubmit, onProductSelect });
    seeAll(el)?.click();
    cards(el)[0].click();
    await render();
    expect(instance.getState().isSubmitting).toBe(true);
    expect(instance.getState().selectingProductId).toBe("item-1");

    remove.mockClear();
    instance.update({ submitProgress: false });
    await render();

    expect(instance.getState().isSubmitting).toBe(false);
    expect(instance.getState().selectingProductId).toBeNull();
    expect(el.querySelector("[aria-busy]")).toBeNull();
    expect(remove.mock.calls.filter(([type]) => type === "pageshow")).toHaveLength(2);
    seeAll(el)?.click();
    seeAll(el)?.click();
    expect(onSubmit).toHaveBeenCalledTimes(3);

    instance.update({ submitProgress: true });
    seeAll(el)?.click();
    seeAll(el)?.click();
    await render();
    expect(onSubmit).toHaveBeenCalledTimes(4);
    expect(seeAll(el)?.getAttribute("data-aia-see-all-state")).toBe("busy");
  });
});

describe("the spinner", () => {
  const css = fs
    .readFileSync(path.resolve(__dirname, "../src/styles.css"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no rule for selector: ${selector}`);
    return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  };
  const SPINNERS = [
    '.magicx-aia-submit:where([data-aia-submit-state="busy"])::after',
    '.magicx-aia-see-all:where([data-aia-see-all-state="busy"])::after',
    '.magicx-aia-product:where([data-aia-product-state="busy"]) .magicx-aia-product-media::before',
  ];

  it.each(SPINNERS)("is the add-to-cart arc, at its speed: %s", (selector) => {
    const body = rule(selector);
    // Today's look is the fallback of each token.
    expect(body).toContain("width: var(--aia-spinner-size, 16px)");
    expect(body).toContain("height: var(--aia-spinner-size, 16px)");
    expect(body).toContain("border: var(--aia-spinner-width, 2px) solid ");
    expect(body).toContain("border-right-color: transparent");
    expect(body).toContain("animation: magicx-aia-product-cart-spin 0.8s linear infinite");
    expect(rule('.magicx-aia-product-cart[data-aia-cart-state="adding"] svg')).toContain(
      "animation: magicx-aia-product-cart-spin 0.8s linear infinite",
    );
  });

  it.each(SPINNERS)("turns slower under reduced motion: %s", (selector) => {
    const reduced = css.split("@media (prefers-reduced-motion: reduce) {").slice(1);
    expect(
      reduced.some((block) => block.startsWith(` ${selector} { animation-duration: 2s; }`)),
    ).toBe(true);
  });

  it("takes no room on See all results at any size, so the label and the button stay put", () => {
    const size = "var(--aia-spinner-size, 16px)";
    // Its width plus the 8px before it, cancelled by the margin after; its
    // height cancelled above and below, so a larger spinner cannot grow the line.
    expect(rule(SPINNERS[1])).toContain(
      `margin: calc(${size} / -2) calc(-8px - ${size}) calc(${size} / -2) 8px`,
    );
    expect(rule(SPINNERS[1])).toContain("vertical-align: middle");
    expect(rule(SPINNERS[1])).toContain("display: inline-block");
  });

  it("replaces the arrow rather than sitting beside it", () => {
    expect(rule('.magicx-aia-submit:where([data-aia-submit-state="busy"]) svg')).toContain(
      "display: none",
    );
  });

  it("takes its colour from a token per place, today's colour behind it", () => {
    expect(rule(SPINNERS[0])).toContain("solid var(--aia-submit-spinner-color, currentColor)");
    expect(rule(SPINNERS[1])).toContain("solid var(--aia-see-all-spinner-color, currentColor)");
    expect(rule(SPINNERS[2])).toContain(
      "solid var(--aia-product-spinner-color, var(--aia-product-cart-color, #1f2328))",
    );
    expect(rule(SPINNERS[2])).toContain(
      "background: var(--aia-product-spinner-bg, var(--aia-product-cart-bg, rgba(255, 255, 255, 0.94)))",
    );
  });

  // The busy state adds no specificity (:where), so each documented selector,
  // built from data attributes alone, outranks the SDK's rule whatever the
  // order the stylesheets load in.
  it("can be restyled or hidden from the page by the documented attribute selectors", async () => {
    for (const selector of SPINNERS) {
      expect(selector.match(/\[data-aia-[a-z-]+-state="busy"\]/g)).toHaveLength(1);
      expect(selector).toContain(":where([data-aia-");
    }
    const { el } = await typed({
      seeAllResults: true,
      onSubmit: vi.fn(),
      onProductSelect: vi.fn(),
    });
    seeAll(el)?.click();
    await render();
    expect(el.querySelector('[data-aia-submit][data-aia-submit-state="busy"]')).toBe(arrow(el));
    expect(el.querySelector('[data-aia-see-all] [data-aia-see-all-state="busy"]')).toBe(seeAll(el));

    pageShow(true);
    cards(el)[0].click();
    await render();
    expect(
      el.querySelector(
        '[data-aia-product][data-aia-product-state="busy"] [data-aia-product-media]',
      ),
    ).toBe(cards(el)[0].querySelector(".magicx-aia-product-media"));
  });
});
