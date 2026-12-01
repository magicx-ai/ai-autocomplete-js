import { describe, expect, it, vi } from "vitest";
import { createStore } from "../src/state";

describe("createStore", () => {
  it("returns initial state via get()", () => {
    const store = createStore({ count: 0, name: "test" });
    expect(store.get()).toEqual({ count: 0, name: "test" });
  });

  it("updates state with a partial object", () => {
    const store = createStore({ count: 0, name: "test" });
    store.set({ count: 1 });
    expect(store.get()).toEqual({ count: 1, name: "test" });
  });

  it("updates state with a function", () => {
    const store = createStore({ count: 0 });
    store.set((s) => ({ count: s.count + 5 }));
    expect(store.get()).toEqual({ count: 5 });
  });

  it("notifies subscribers on set()", () => {
    const store = createStore({ count: 0 });
    const listener = vi.fn();
    store.subscribe(listener);

    store.set({ count: 1 });

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith({ count: 1 }, { count: 0 });
  });

  it("supports multiple subscribers", () => {
    const store = createStore({ count: 0 });
    const a = vi.fn();
    const b = vi.fn();
    store.subscribe(a);
    store.subscribe(b);

    store.set({ count: 1 });

    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("unsubscribes correctly", () => {
    const store = createStore({ count: 0 });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    store.set({ count: 1 });
    expect(listener).toHaveBeenCalledOnce();

    unsub();
    store.set({ count: 2 });
    expect(listener).toHaveBeenCalledOnce(); // not called again
  });

  it("passes prev and next to listener", () => {
    const store = createStore({ a: 1, b: 2 });
    const listener = vi.fn();
    store.subscribe(listener);

    store.set({ a: 10 });

    const [next, prev] = listener.mock.calls[0];
    expect(prev).toEqual({ a: 1, b: 2 });
    expect(next).toEqual({ a: 10, b: 2 });
  });
});

describe("createStore — set() from inside a listener", () => {
  it("never delivers a superseded state after a newer one", () => {
    // The core registers reconcilers (identified params, pending span) that
    // set() in response to another field changing. Delivering that set inline
    // would finish the listener set for the newer state and then resume the
    // outer loop, so every listener registered after the reconciler would see
    // the OLD state last and act on it.
    const store = createStore({ count: 0 });
    store.subscribe((next) => {
      if (next.count === 1) store.set({ count: 2 });
    });
    const later = vi.fn();
    store.subscribe(later);

    store.set({ count: 1 });

    expect(later.mock.calls.map(([next, prev]) => [prev.count, next.count])).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it("keeps get() current inside the listener that has not been notified yet", () => {
    // The queue defers the NOTIFICATION, never the state write — subscribers
    // such as maybeExitReEditOnNoMatch read store.get() directly and must see
    // what an earlier listener just wrote.
    const store = createStore({ count: 0 });
    store.subscribe((next) => {
      if (next.count === 1) store.set({ count: 2 });
    });
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.get().count));

    store.set({ count: 1 });

    expect(seen).toEqual([2, 2]);
    expect(store.get()).toEqual({ count: 2 });
  });

  it("delivers a chain of nested sets in order, each pair contiguous", () => {
    const store = createStore({ count: 0 });
    store.subscribe((next) => {
      if (next.count < 3) store.set({ count: next.count + 1 });
    });
    const pairs: [number, number][] = [];
    store.subscribe((next, prev) => pairs.push([prev.count, next.count]));

    store.set({ count: 1 });

    expect(pairs).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
  });

  it("recovers after a listener throws, dropping the aborted queue", () => {
    const store = createStore({ count: 0 });
    store.subscribe((next) => {
      if (next.count === 1) store.set({ count: 2 });
    });
    const unsubThrower = store.subscribe(() => {
      throw new Error("listener blew up");
    });
    const later = vi.fn();
    store.subscribe(later);

    expect(() => store.set({ count: 1 })).toThrow("listener blew up");
    // The write still landed even though delivery aborted.
    expect(store.get()).toEqual({ count: 2 });

    // The store is not wedged, and the abandoned (2, 1) pair is not replayed
    // later against a state it no longer describes.
    unsubThrower();
    store.set({ count: 9 });
    expect(later.mock.calls.map(([next, prev]) => [prev.count, next.count])).toEqual([[2, 9]]);
  });

  it("surfaces a downstream throw at the outermost set(), not the nested one", () => {
    // Knock-on of queueing: the nested set() returns before delivering, so a
    // listener can no longer try/catch around its own set() to contain a
    // failure raised by a listener downstream of it.
    const store = createStore({ count: 0 });
    let caughtInside: unknown = "not caught";
    store.subscribe((next) => {
      if (next.count !== 1) return;
      try {
        store.set({ count: 2 });
      } catch (err) {
        caughtInside = err;
      }
    });
    store.subscribe((next) => {
      if (next.count === 2) throw new Error("downstream blew up");
    });

    expect(() => store.set({ count: 1 })).toThrow("downstream blew up");
    expect(caughtInside).toBe("not caught");
  });

  it("throws instead of spinning when a listener sets on every notification", () => {
    // Unconditional set() used to die with a RangeError from recursion. The
    // drain loop is flat, so without a cap the same bug would hang the tab.
    const store = createStore({ count: 0 });
    store.subscribe((next) => store.set({ count: next.count + 1 }));

    expect(() => store.set({ count: 1 })).toThrow(/did not settle/);
    // Not wedged: the throwing listener is the problem, not the store.
    expect(store.get().count).toBeGreaterThan(1);
  });
});
