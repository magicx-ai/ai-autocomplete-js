import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HANDOFF_BUSY_TIMEOUT_MS,
  HandoffHold,
  handoffProductsKey,
  handoffQueryKey,
} from "../src/util/handoffHold";
import { TimerScheduler } from "../src/util/TimerScheduler";

/** A hold whose control is any `[data-control]` element in the document. */
function makeHold(onEnd: () => void = vi.fn(), ownsKey: (event: Event) => boolean = () => false) {
  return new HandoffHold({
    timers: new TimerScheduler(),
    name: "test",
    controls: "[data-control]",
    document: () => document,
    ownsKey,
    onEnd,
  });
}

function fire(target: EventTarget, type: string, init: KeyboardEventInit = {}) {
  const event =
    type === "keydown"
      ? new KeyboardEvent(type, { bubbles: true, composed: true, ...init })
      : new Event(type, { bubbles: true, composed: true });
  target.dispatchEvent(event);
  return event;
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

function pageShow(persisted: boolean) {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
}

/** A promise settled from outside, and a tick that lets its handlers run. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

describe("HandoffHold", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("is active from start until it ends, and reports the end once", () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    expect(hold.active).toBe(false);

    hold.start("q", []);
    expect(hold.active).toBe(true);
    expect(onEnd).not.toHaveBeenCalled();

    hold.end();
    hold.end();
    expect(hold.active).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("ends after the safety timeout when nothing else ends it", () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    hold.start("q", [undefined]);

    vi.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS - 1);
    expect(hold.active).toBe(true);

    vi.advanceTimersByTime(1);
    expect(hold.active).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("uses an 8 second safety timeout", () => {
    expect(HANDOFF_BUSY_TIMEOUT_MS).toBe(8000);
  });

  it("ends when a returned promise resolves", async () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    const work = deferred();
    hold.start("q", [work.promise]);

    await flush();
    expect(hold.active).toBe(true);

    work.resolve();
    await flush();
    expect(hold.active).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("ends when a returned promise rejects, and the rejection still reaches the page", async () => {
    const rejections = captureUnhandledRejections();
    try {
      const onEnd = vi.fn();
      const hold = makeHold(onEnd);
      const work = deferred();
      const failure = new Error("navigation failed");
      hold.start("q", [work.promise]);

      work.reject(failure);
      await flush();
      await nextTask();

      expect(hold.active).toBe(false);
      expect(onEnd).toHaveBeenCalledTimes(1);
      // Watching the promise must not mark it handled: an error monitor
      // listening for unhandled rejections still hears this one.
      expect(rejections.seen).toEqual([failure]);
    } finally {
      rejections.restore();
    }
  });

  it("leaves a rejection the integration catches itself to its own handler", async () => {
    const rejections = captureUnhandledRejections();
    try {
      const hold = makeHold();
      const work = deferred();
      const caught = vi.fn();
      work.promise.catch(caught);
      hold.start("q", [work.promise]);

      work.reject(new Error("handled by the page"));
      await flush();
      await nextTask();

      // Its own handler runs as before. (The reason is also raised once more
      // on the promise the hold creates: a promise cannot be watched without
      // either hiding its rejection or repeating it, and hiding is worse.)
      expect(caught).toHaveBeenCalledTimes(1);
      expect(hold.active).toBe(false);
    } finally {
      rejections.restore();
    }
  });

  it("waits for every returned promise, ignoring what is not one", async () => {
    const hold = makeHold();
    const first = deferred();
    const second = deferred();
    hold.start("q", [first.promise, undefined, "done", second.promise]);

    first.resolve();
    await flush();
    expect(hold.active).toBe(true);

    second.resolve();
    await flush();
    expect(hold.active).toBe(false);
  });

  it("is not ended by a promise from an earlier hold", async () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    const earlier = deferred();
    hold.start("q", [earlier.promise]);
    hold.end();
    hold.start("q", []);

    earlier.resolve();
    await flush();
    expect(hold.active).toBe(true);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("ends once its key is no longer the current one", () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    hold.start("q", []);

    hold.sync("q");
    expect(hold.active).toBe(true);

    hold.sync("q2");
    expect(hold.active).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("ends when the page is shown again from the back/forward cache", () => {
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    hold.start("q", []);

    // A first load's pageshow is not a return to the page.
    pageShow(false);
    expect(hold.active).toBe(true);

    pageShow(true);
    expect(hold.active).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  describe("the shopper doing something else", () => {
    let control: HTMLElement;
    let inner: HTMLElement;
    let elsewhere: HTMLElement;
    beforeEach(() => {
      document.body.innerHTML =
        '<button data-control=""><span id="inner"></span></button><div id="elsewhere"></div>';
      control = document.querySelector("[data-control]") as HTMLElement;
      inner = document.getElementById("inner") as HTMLElement;
      elsewhere = document.getElementById("elsewhere") as HTMLElement;
    });
    afterEach(() => {
      document.body.innerHTML = "";
    });

    it("ends on a pointerdown outside the control, at once", () => {
      const onEnd = vi.fn();
      const hold = makeHold(onEnd);
      hold.start("q", []);

      fire(elsewhere, "pointerdown");

      expect(hold.active).toBe(false);
      expect(onEnd).toHaveBeenCalledTimes(1);
    });

    it("stays on a pointerdown on the control or anything inside it", () => {
      const hold = makeHold();
      hold.start("q", []);

      fire(control, "pointerdown");
      fire(inner, "pointerdown");

      expect(hold.active).toBe(true);
    });

    it("sees a pointerdown the page stops from bubbling", () => {
      const hold = makeHold();
      hold.start("q", []);
      elsewhere.addEventListener("pointerdown", (event) => event.stopPropagation());

      fire(elsewhere, "pointerdown");

      expect(hold.active).toBe(false);
    });

    it("judges a control inside an open shadow root by the composed path", () => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = '<button data-control=""><i></i></button><p></p>';
      const hold = makeHold();
      hold.start("q", []);

      fire(root.querySelector("i") as Element, "pointerdown");
      expect(hold.active).toBe(true);

      fire(root.querySelector("p") as Element, "pointerdown");
      expect(hold.active).toBe(false);
    });

    it("ends on a keydown outside the control, once the key has been handled", () => {
      const onEnd = vi.fn();
      const hold = makeHold(onEnd);
      hold.start("q", []);

      fire(elsewhere, "keydown", { key: "a" });
      // Not yet: the widget's own input may still claim the key.
      expect(hold.active).toBe(true);

      vi.advanceTimersByTime(0);
      expect(hold.active).toBe(false);
      expect(onEnd).toHaveBeenCalledTimes(1);
    });

    it("stays on a keydown on the control", () => {
      const hold = makeHold();
      hold.start("q", []);

      fire(control, "keydown", { key: "Enter" });
      vi.advanceTimersByTime(0);

      expect(hold.active).toBe(true);
    });

    it("stays on a key the widget's own input handled", () => {
      const owned = new WeakSet<Event>();
      const hold = makeHold(vi.fn(), (event) => owned.has(event));
      hold.start("q", []);
      elsewhere.addEventListener("keydown", (event) => owned.add(event));

      fire(elsewhere, "keydown", { key: "Enter" });
      vi.advanceTimersByTime(0);

      expect(hold.active).toBe(true);
    });

    it.each(["Shift", "Control", "Alt", "Meta"])("stays on a bare %s", (key) => {
      const hold = makeHold();
      hold.start("q", []);

      fire(elsewhere, "keydown", { key });
      vi.advanceTimersByTime(0);

      expect(hold.active).toBe(true);
    });

    it("listens on the document only while active", () => {
      const add = vi.spyOn(document, "addEventListener");
      const remove = vi.spyOn(document, "removeEventListener");
      const hold = makeHold();
      expect(add).not.toHaveBeenCalled();

      hold.start("q", []);
      const added = add.mock.calls.map(([type, listener, options]) => ({
        type,
        listener,
        options,
      }));
      expect(added.map((call) => call.type).sort()).toEqual(["keydown", "pointerdown"]);
      expect(added.every((call) => call.options === true)).toBe(true);

      hold.end();
      for (const call of added) {
        expect(remove).toHaveBeenCalledWith(call.type, call.listener, true);
      }
      // And nothing is left to end it a second time.
      fire(elsewhere, "pointerdown");
      fire(elsewhere, "keydown", { key: "a" });
      expect(vi.getTimerCount()).toBe(0);
    });

    it("drops its document listeners and pending key check on dispose", () => {
      const add = vi.spyOn(document, "addEventListener");
      const remove = vi.spyOn(document, "removeEventListener");
      const onEnd = vi.fn();
      const hold = makeHold(onEnd);
      hold.start("q", []);
      fire(elsewhere, "keydown", { key: "a" });

      hold.dispose();

      for (const [type, listener] of add.mock.calls) {
        expect(remove).toHaveBeenCalledWith(type, listener, true);
      }
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(0);
      expect(onEnd).not.toHaveBeenCalled();
    });
  });

  it("listens for pageshow only while active", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const hold = makeHold();
    expect(add.mock.calls.filter(([type]) => type === "pageshow")).toHaveLength(0);

    hold.start("q", []);
    const added = add.mock.calls.filter(([type]) => type === "pageshow");
    expect(added).toHaveLength(1);

    hold.end();
    expect(remove).toHaveBeenCalledWith("pageshow", added[0][1]);
  });

  it("drops its timer and listener on dispose, without reporting an end", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const onEnd = vi.fn();
    const hold = makeHold(onEnd);
    hold.start("q", []);
    const listener = add.mock.calls.find(([type]) => type === "pageshow")?.[1];

    hold.dispose();
    expect(remove).toHaveBeenCalledWith("pageshow", listener);
    expect(vi.getTimerCount()).toBe(0);

    pageShow(true);
    vi.advanceTimersByTime(HANDOFF_BUSY_TIMEOUT_MS);
    expect(onEnd).not.toHaveBeenCalled();
    expect(hold.active).toBe(false);
  });
});

describe("hand-off keys", () => {
  const base = { text: "black sweater", completedParams: [{ id: "a" }], products: [{ id: "p1" }] };

  it("changes with the text and with the pills", () => {
    expect(handoffQueryKey({ ...base })).toBe(handoffQueryKey({ ...base }));
    expect(handoffQueryKey({ ...base, text: "black" })).not.toBe(handoffQueryKey(base));
    expect(handoffQueryKey({ ...base, completedParams: [] })).not.toBe(handoffQueryKey(base));
    expect(handoffQueryKey({ ...base, completedParams: [{ id: "b" }] })).not.toBe(
      handoffQueryKey(base),
    );
  });

  it("changes with the products too, for a product selection", () => {
    expect(handoffProductsKey({ ...base })).toBe(handoffProductsKey({ ...base }));
    expect(handoffProductsKey({ ...base, products: [{ id: "p2" }] })).not.toBe(
      handoffProductsKey(base),
    );
    expect(handoffProductsKey({ ...base, text: "white" })).not.toBe(handoffProductsKey(base));
  });
});
