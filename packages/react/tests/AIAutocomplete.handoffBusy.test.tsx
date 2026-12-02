import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { createRef } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AIAutocompleteHandle, AIAutocompleteProps } from "../src/types";
import { server } from "./mocks/server";
import { untilDom } from "./untilDom";

/**
 * A submit and a product tap hand the shopper off to the store's own page,
 * which can take seconds to load. Until it does, the control that was pressed
 * shows a spinner and a repeat press is ignored. End to end through the real
 * core, which owns the state.
 */
const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "colour",
        text: "colour",
        required: true,
        options: [{ text: "black", is_tappable: true, kind: null }],
      },
    ],
    custom_fields: {
      applied_filters: [],
      dropped_filters: [],
      items: {
        total: 2,
        matched: [
          { source_id: "item-1", title: "Merino Crew" },
          { source_id: "item-2", title: "House Blend" },
        ],
      },
    },
  },
  meta: { request_id: "handoff", request_at: "2026-11-20T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

/** The safety timeout, as documented: 8 seconds. */
const HANDOFF_BUSY_TIMEOUT_MS = 8000;

type Props = Partial<AIAutocompleteProps> & { ref?: React.Ref<AIAutocompleteHandle> };

function widget(props: Props) {
  return (
    <AIAutocomplete
      onSubmit={vi.fn()}
      autoFocus={false}
      seeAllResults={true}
      resetOnSubmit={false}
      value="sweater"
      {...props}
    />
  );
}

const seeAll = () => screen.getByRole("button", { name: "See all results" });
const arrow = () => screen.getByRole("button", { name: "Submit" });
const cards = () => Array.from(document.querySelectorAll<HTMLElement>("[data-aia-product]"));

/**
 * The widget holding "sweater", its panel open on the products and the button
 * armed. The clock is faked only from here on, so the hand-off's own timeout
 * is the one timer a test moves.
 */
async function open(props: Props = {}) {
  const view = render(widget(props));
  fireEvent.focus(screen.getByRole("combobox"));
  await untilDom(() => expect(cards()).toHaveLength(2));
  await untilDom(() => expect(seeAll()).not.toBeDisabled());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return view;
}

/** Lets a settled promise's handlers and the render they cause run. */
const flush = () => act(() => vi.advanceTimersByTimeAsync(0));

function pageShow(persisted: boolean) {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  act(() => {
    window.dispatchEvent(event);
  });
}

/** A press or a key somewhere on the page, as the browser would dispatch it. */
function press(target: EventTarget) {
  act(() => {
    target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
  });
}
async function typeKey(target: EventTarget, key = "a") {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true }));
  await flush();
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

describe("<AIAutocomplete /> a submit in progress", () => {
  it("shows a spinner on See all results and on the arrow the moment it is pressed", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });
    const focused = document.activeElement;

    fireEvent.click(seeAll());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(seeAll()).toHaveAttribute("data-aia-see-all-state", "busy");
    expect(seeAll()).toHaveAttribute("aria-busy", "true");
    expect(seeAll()).toHaveTextContent("See all results");
    expect(arrow()).toHaveAttribute("data-aia-submit-state", "busy");
    expect(arrow()).toHaveAttribute("aria-busy", "true");
    expect(arrow()).not.toBeDisabled();
    expect(document.activeElement).toBe(focused);
  });

  it("shows both busy when the arrow is the one pressed", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });

    fireEvent.click(arrow());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(arrow()).toHaveAttribute("data-aia-submit-state", "busy");
    expect(seeAll()).toHaveAttribute("data-aia-see-all-state", "busy");
  });

  it("shows both busy when Enter submits", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(arrow()).toHaveAttribute("data-aia-submit-state", "busy");
    expect(seeAll()).toHaveAttribute("data-aia-see-all-state", "busy");
  });

  it("ignores a second submit by any route", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });

    fireEvent.click(seeAll());
    fireEvent.click(seeAll());
    fireEvent.click(arrow());
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("ends when the promise onSubmit returned resolves, and submits again after", async () => {
    const work = deferred();
    const onSubmit = vi.fn(() => work.promise);
    await open({ onSubmit });

    fireEvent.click(seeAll());
    await flush();
    expect(seeAll()).toHaveAttribute("aria-busy", "true");

    work.resolve();
    await flush();
    expect(seeAll()).not.toHaveAttribute("data-aia-see-all-state");
    expect(seeAll()).not.toHaveAttribute("aria-busy");
    expect(arrow()).not.toHaveAttribute("data-aia-submit-state");
    expect(arrow()).not.toHaveAttribute("aria-busy");

    fireEvent.click(seeAll());
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("ends when the promise Enter's onSubmit returned rejects, and still reports the rejection", async () => {
    const rejections = captureUnhandledRejections();
    try {
      const work = deferred();
      const failure = new Error("no results page");
      await open({ onSubmit: () => work.promise });

      fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
      expect(arrow()).toHaveAttribute("aria-busy", "true");

      work.reject(failure);
      await flush();
      await nextTask();
      expect(arrow()).not.toHaveAttribute("aria-busy");
      expect(rejections.seen).toEqual([failure]);
    } finally {
      rejections.restore();
    }
  });

  it("ends when the shopper presses somewhere else on the page", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });
    fireEvent.click(seeAll());
    expect(arrow()).toHaveAttribute("aria-busy", "true");

    press(document.body);

    expect(arrow()).not.toHaveAttribute("aria-busy");
    expect(seeAll()).not.toHaveAttribute("data-aia-see-all-state");
    fireEvent.click(seeAll());
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("ends when the shopper types somewhere else on the page", async () => {
    await open();
    const other = document.body.appendChild(document.createElement("input"));
    fireEvent.click(arrow());

    await typeKey(other);

    expect(arrow()).not.toHaveAttribute("aria-busy");
    other.remove();
  });

  it("stays through a press on either submit control, and through keys in its own input", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit });
    fireEvent.click(seeAll());

    for (const control of [seeAll(), arrow()]) {
      press(control);
      fireEvent.click(control);
    }
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await flush();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(arrow()).toHaveAttribute("aria-busy", "true");
  });

  it("ends when the handle's endSubmitProgress() is called", async () => {
    const ref = createRef<AIAutocompleteHandle>();
    await open({ ref });
    fireEvent.click(seeAll());
    expect(seeAll()).toHaveAttribute("aria-busy", "true");

    act(() => ref.current?.endSubmitProgress());

    expect(seeAll()).not.toHaveAttribute("aria-busy");
    expect(arrow()).not.toHaveAttribute("aria-busy");
  });

  it("ends when the input changes", async () => {
    const { rerender } = await open();
    fireEvent.click(seeAll());
    expect(arrow()).toHaveAttribute("aria-busy", "true");

    rerender(widget({ value: "sweaters" }));
    await flush();

    expect(arrow()).not.toHaveAttribute("aria-busy");
    expect(seeAll()).not.toHaveAttribute("data-aia-see-all-state");
  });

  it("ends when the page is shown again from the back/forward cache", async () => {
    await open();
    fireEvent.click(seeAll());

    pageShow(false);
    expect(seeAll()).toHaveAttribute("aria-busy", "true");

    pageShow(true);
    expect(seeAll()).not.toHaveAttribute("aria-busy");
    expect(arrow()).not.toHaveAttribute("data-aia-submit-state");
  });

  it("ends after the safety timeout when onSubmit returns nothing", async () => {
    await open();
    fireEvent.click(seeAll());

    act(() => {
      vi.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS - 1);
    });
    expect(seeAll()).toHaveAttribute("aria-busy", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(seeAll()).not.toHaveAttribute("aria-busy");
    expect(arrow()).not.toHaveAttribute("aria-busy");
  });

  it("removes its pageshow listener on unmount", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = await open();
    const docAdd = vi.spyOn(document, "addEventListener");
    const docRemove = vi.spyOn(document, "removeEventListener");
    fireEvent.click(seeAll());
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
    expect(listener).toBeDefined();

    unmount();

    expect(remove).toHaveBeenCalledWith("pageshow", listener);
    expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
    for (const [type, handler] of docAdd.mock.calls) {
      expect(docRemove).toHaveBeenCalledWith(type, handler, true);
    }
  });

  it.each([
    ["See all results", () => fireEvent.click(seeAll())],
    ["the arrow", () => fireEvent.click(arrow())],
    ["Enter", () => fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })],
  ])("is never started when %s clears the field (resetOnSubmit, the default)", async (_, submit) => {
    const onSubmit = vi.fn();
    const written: (string | null)[] = [];
    const observer = new MutationObserver((records) => {
      written.push(...records.map((record) => record.attributeName));
    });
    await open({ onSubmit, resetOnSubmit: true });
    observer.observe(document.body, { subtree: true, attributes: true, childList: true });

    submit();
    await flush();
    observer.disconnect();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("combobox").textContent).toBe("");
    // No spinner was ever drawn, and nothing is left in progress.
    expect(written).not.toContain("aria-busy");
    expect(document.querySelector("[aria-busy]")).toBeNull();
  });
});

describe("<AIAutocomplete /> a custom submit button", () => {
  it("marks the slot it sits in, so it can show the state too", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit, submitButton: <button type="button">Go</button> });
    const slot = document.querySelector<HTMLElement>("[data-aia-submit-slot]");
    if (!slot) throw new Error("no submit slot");

    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(slot).toHaveAttribute("data-aia-submit-state", "busy");
    expect(slot).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector('[data-aia-submit][data-aia-submit-state="busy"]')).toBe(slot);

    press(slot);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    pageShow(true);
    expect(slot).not.toHaveAttribute("data-aia-submit-state");
    expect(slot).not.toHaveAttribute("aria-busy");
  });
});

describe("<AIAutocomplete /> a product selection in progress", () => {
  it("shows the tapped card busy, and only that card", async () => {
    const onProductSelect = vi.fn();
    await open({ onProductSelect });
    const [first, second] = cards();

    fireEvent.click(first);

    expect(onProductSelect).toHaveBeenCalledTimes(1);
    expect(first).toHaveAttribute("data-aia-product-state", "busy");
    expect(first).toHaveAttribute("aria-busy", "true");
    expect(second).not.toHaveAttribute("data-aia-product-state");
    expect(second).not.toHaveAttribute("aria-busy");
  });

  it("ignores a repeat tap on the same card", async () => {
    const onProductSelect = vi.fn();
    await open({ onProductSelect });
    const [first] = cards();

    fireEvent.click(first);
    press(first);
    fireEvent.click(first);
    fireEvent.keyDown(first, { key: "Enter" });
    await flush();

    expect(onProductSelect).toHaveBeenCalledTimes(1);
    expect(first).toHaveAttribute("data-aia-product-state", "busy");
  });

  it("lets a tap on a different card through, and that card becomes the busy one", async () => {
    const onProductSelect = vi.fn();
    await open({ onProductSelect });
    const [first, second] = cards();
    fireEvent.click(first);

    press(second);
    fireEvent.click(second);

    expect(onProductSelect).toHaveBeenCalledTimes(2);
    expect(onProductSelect.mock.calls[1][0].id).toBe("item-2");
    expect(first).not.toHaveAttribute("data-aia-product-state");
    expect(first).not.toHaveAttribute("aria-busy");
    expect(second).toHaveAttribute("data-aia-product-state", "busy");
    expect(second).toHaveAttribute("aria-busy", "true");
  });

  it("ends when the shopper presses somewhere else: a quick view the handler opened, say", async () => {
    await open({ onProductSelect: vi.fn() });
    fireEvent.click(cards()[0]);
    expect(cards()[0]).toHaveAttribute("aria-busy", "true");

    press(document.body);

    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
    expect(cards()[0]).not.toHaveAttribute("aria-busy");
  });

  it("ends when the shopper types somewhere else", async () => {
    await open({ onProductSelect: vi.fn() });
    const other = document.body.appendChild(document.createElement("input"));
    fireEvent.click(cards()[0]);

    await typeKey(other);

    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
    other.remove();
  });

  it("ends when the handle's endSubmitProgress() is called", async () => {
    const ref = createRef<AIAutocompleteHandle>();
    await open({ ref, onProductSelect: vi.fn() });
    fireEvent.click(cards()[0]);

    act(() => ref.current?.endSubmitProgress());

    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends when the promise onProductSelect returned settles", async () => {
    const work = deferred();
    const onProductSelect = vi.fn(() => work.promise);
    await open({ onProductSelect });
    const [first, second] = cards();

    fireEvent.click(first);
    await flush();
    expect(first).toHaveAttribute("aria-busy", "true");

    work.resolve();
    await flush();
    expect(first).not.toHaveAttribute("data-aia-product-state");
    expect(first).not.toHaveAttribute("aria-busy");

    fireEvent.click(second);
    expect(onProductSelect).toHaveBeenCalledTimes(2);
  });

  it("ends when the input changes", async () => {
    const { rerender } = await open({ onProductSelect: vi.fn() });
    fireEvent.click(cards()[0]);
    expect(document.querySelector("[data-aia-product-state]")).not.toBeNull();

    rerender(widget({ onProductSelect: vi.fn(), value: "sweaters" }));
    await flush();

    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends when the page is shown again from the back/forward cache", async () => {
    await open({ onProductSelect: vi.fn() });
    fireEvent.click(cards()[0]);

    pageShow(true);

    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
  });

  it("ends after the safety timeout when onProductSelect returns nothing", async () => {
    await open({ onProductSelect: vi.fn() });
    fireEvent.click(cards()[0]);

    act(() => {
      vi.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS - 1);
    });
    expect(cards()[0]).toHaveAttribute("aria-busy", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(cards()[0]).not.toHaveAttribute("aria-busy");
  });

  it("removes its pageshow listener on unmount", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = await open({ onProductSelect: vi.fn() });
    const docAdd = vi.spyOn(document, "addEventListener");
    const docRemove = vi.spyOn(document, "removeEventListener");
    fireEvent.click(cards()[0]);
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];
    expect(listener).toBeDefined();

    unmount();

    expect(remove).toHaveBeenCalledWith("pageshow", listener);
    expect(docAdd.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
    for (const [type, handler] of docAdd.mock.calls) {
      expect(docRemove).toHaveBeenCalledWith(type, handler, true);
    }
  });

  it("marks nothing when the integration handles no selection", async () => {
    // Given no onProductSelect: a tap on a card has nothing to open
    await open();
    const [first, second] = cards();

    // When a card is tapped, then tapped again
    const notPrevented = fireEvent.click(first);
    fireEvent.click(first);
    await flush();

    // Then no card spins for a tap that does nothing; the click itself is
    // intercepted as before
    expect(notPrevented).toBe(false);
    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
    expect(first).not.toHaveAttribute("aria-busy");
    expect(second).not.toHaveAttribute("aria-busy");
  });

  it("starts marking once a handler is supplied", async () => {
    const { rerender } = await open();
    fireEvent.click(cards()[0]);
    expect(document.querySelector("[data-aia-product-state]")).toBeNull();

    const onProductSelect = vi.fn();
    rerender(widget({ onProductSelect }));
    fireEvent.click(cards()[0]);

    expect(onProductSelect).toHaveBeenCalledTimes(1);
    expect(cards()[0]).toHaveAttribute("data-aia-product-state", "busy");
  });

  it("leaves a click that opens the product elsewhere to the browser", async () => {
    const onProductSelect = vi.fn();
    await open({ onProductSelect });

    const notPrevented = fireEvent.click(cards()[0], { metaKey: true });

    expect(notPrevented).toBe(true);
    expect(onProductSelect).not.toHaveBeenCalled();
    expect(document.querySelector("[data-aia-product-state]")).toBeNull();
  });
});

describe("<AIAutocomplete /> styling hooks", () => {
  // The class names are CSS-module names; these attribute selectors are the
  // documented way to restyle or hide the spinners, the same in every package.
  it("matches the documented attribute selectors while busy", async () => {
    await open({ onProductSelect: vi.fn() });

    fireEvent.click(seeAll());
    expect(document.querySelector('[data-aia-submit][data-aia-submit-state="busy"]')).toBe(arrow());
    expect(document.querySelector('[data-aia-see-all] [data-aia-see-all-state="busy"]')).toBe(
      seeAll(),
    );

    fireEvent.click(cards()[0]);
    expect(
      document.querySelector(
        '[data-aia-product][data-aia-product-state="busy"] [data-aia-product-media]',
      ),
    ).toBe(cards()[0].firstElementChild);
  });
});

describe("<AIAutocomplete /> submitProgress={false}", () => {
  it("submits again on every press, by every route, and marks nothing", async () => {
    const onSubmit = vi.fn();
    await open({ onSubmit, submitProgress: false });

    fireEvent.click(seeAll());
    fireEvent.click(seeAll());
    fireEvent.click(arrow());
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(4);
    expect(document.querySelector("[aria-busy]")).toBeNull();
    expect(document.querySelector("[data-aia-see-all-state], [data-aia-submit-state]")).toBeNull();
  });

  it("selects a product on every tap and marks no card", async () => {
    const onProductSelect = vi.fn();
    await open({ onProductSelect, submitProgress: false });
    const [first, second] = cards();

    fireEvent.click(first);
    fireEvent.click(first);
    fireEvent.click(second);

    expect(onProductSelect).toHaveBeenCalledTimes(3);
    expect(document.querySelector("[data-aia-product-state], [aria-busy]")).toBeNull();
  });

  it("ends what is in progress when the prop turns false, and comes back on", async () => {
    const onSubmit = vi.fn();
    const onProductSelect = vi.fn();
    const { rerender } = await open({ onSubmit, onProductSelect });
    fireEvent.click(seeAll());
    fireEvent.click(cards()[0]);
    expect(seeAll()).toHaveAttribute("aria-busy", "true");
    expect(cards()[0]).toHaveAttribute("aria-busy", "true");

    rerender(widget({ onSubmit, onProductSelect, submitProgress: false }));
    await flush();

    expect(document.querySelector("[aria-busy]")).toBeNull();
    fireEvent.click(seeAll());
    fireEvent.click(seeAll());
    expect(onSubmit).toHaveBeenCalledTimes(3);

    rerender(widget({ onSubmit, onProductSelect, submitProgress: true }));
    await flush();
    fireEvent.click(seeAll());
    fireEvent.click(seeAll());
    expect(onSubmit).toHaveBeenCalledTimes(4);
    expect(seeAll()).toHaveAttribute("aria-busy", "true");
  });
});
