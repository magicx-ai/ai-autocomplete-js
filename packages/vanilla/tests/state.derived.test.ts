import { describe, expect, it, vi } from "vitest";
import { createDerivedStore, createStore } from "../src/state";

interface Inputs {
  count: number;
  text: string;
}
interface Derived {
  doubled: number;
}

describe("createDerivedStore", () => {
  it("merges derive() output onto get()", () => {
    const base = createStore<Inputs>({ count: 2, text: "" });
    const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
    expect(store.get()).toEqual({ count: 2, text: "", doubled: 4 });
  });

  it("memoizes derive by input identity (same inputs → no recompute)", () => {
    const base = createStore<Inputs>({ count: 1, text: "" });
    const derive = vi.fn((i: Inputs): Derived => ({ doubled: i.count * 2 }));
    const store = createDerivedStore<Inputs, Derived>(base, derive);
    store.get();
    store.get();
    store.get();
    expect(derive).toHaveBeenCalledTimes(1);
  });

  it("recomputes after set (state identity changes on every set)", () => {
    const base = createStore<Inputs>({ count: 1, text: "" });
    const derive = vi.fn((i: Inputs): Derived => ({ doubled: i.count * 2 }));
    const store = createDerivedStore<Inputs, Derived>(base, derive);
    store.get();
    store.set({ count: 5 });
    store.get();
    expect(derive).toHaveBeenCalledTimes(2);
    expect(store.get().doubled).toBe(10);
  });

  it("delivers next + prev with full merged shapes to subscribers", () => {
    const base = createStore<Inputs>({ count: 1, text: "" });
    const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
    const listener = vi.fn();
    store.subscribe(listener);
    store.set({ count: 3 });
    expect(listener).toHaveBeenCalledOnce();
    const [next, prev] = listener.mock.calls[0];
    expect(next).toEqual({ count: 3, text: "", doubled: 6 });
    expect(prev).toEqual({ count: 1, text: "", doubled: 2 });
  });

  it("function-form set receives the full (input + derived) state, not just inputs", () => {
    const base = createStore<Inputs>({ count: 4, text: "hi" });
    const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
    let observed: { doubled?: number; text?: string } = {};
    store.set((s) => {
      observed = { doubled: s.doubled, text: s.text };
      return { count: s.doubled };
    });
    expect(observed.doubled).toBe(8); // derived field is present, not undefined
    expect(observed.text).toBe("hi"); // input field passes through
    expect(store.get().count).toBe(8);
  });

  it("subscribe reuses the cached derived for `prev` on consecutive notifications", () => {
    const base = createStore<Inputs>({ count: 0, text: "" });
    const derive = vi.fn((i: Inputs): Derived => ({ doubled: i.count * 2 }));
    const store = createDerivedStore<Inputs, Derived>(base, derive);
    store.subscribe(() => {});

    derive.mockClear();
    store.set({ count: 1 }); // first notification: derive prev (new inputs ref) + next (new inputs ref) = 2
    const firstCallCount = derive.mock.calls.length;
    store.set({ count: 2 }); // second: prev === last next → cache hit; only next is fresh
    const secondCallDelta = derive.mock.calls.length - firstCallCount;
    expect(secondCallDelta).toBe(1);
  });

  it("forwards set() with empty patch — no-op input change still invalidates cache (matches createStore semantics)", () => {
    const base = createStore<Inputs>({ count: 1, text: "" });
    const derive = vi.fn((i: Inputs): Derived => ({ doubled: i.count * 2 }));
    const store = createDerivedStore<Inputs, Derived>(base, derive);
    store.get();
    expect(derive).toHaveBeenCalledTimes(1);
    store.set({});
    store.get();
    // Empty-patch set still bumps state identity (`{ ...state, ... }`), which invalidates the memo.
    expect(derive).toHaveBeenCalledTimes(2);
  });

  describe("peek", () => {
    it("computes derived state for a hypothetical patch without mutating or notifying", () => {
      const base = createStore<Inputs>({ count: 2, text: "hi" });
      const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
      const listener = vi.fn();
      store.subscribe(listener);

      const peeked = store.peek({ count: 10 });
      expect(peeked).toEqual({ count: 10, text: "hi", doubled: 20 });
      // Store is untouched and no subscriber fired.
      expect(store.get()).toEqual({ count: 2, text: "hi", doubled: 4 });
      expect(listener).not.toHaveBeenCalled();
    });

    it("does not pollute the memo — a later get() reflects committed state, not the peek", () => {
      const base = createStore<Inputs>({ count: 1, text: "" });
      const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
      store.peek({ count: 99 });
      expect(store.get().doubled).toBe(2);
    });
  });
  describe("set() from inside a subscriber", () => {
    it("delivers derived pairs in order, never a superseded state last", () => {
      // Every real consumer subscribes through this wrapper, so the ordering
      // guarantee has to survive the derive layer, not just the base store.
      const base = createStore<Inputs>({ count: 0, text: "" });
      const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
      store.subscribe((next) => {
        if (next.count === 1) store.set({ count: 2 });
      });
      const pairs: [number, number][] = [];
      store.subscribe((next, prev) => pairs.push([prev.doubled, next.doubled]));

      store.set({ count: 1 });

      expect(pairs).toEqual([
        [0, 2],
        [2, 4],
      ]);
    });

    it("keeps derived get() current inside a not-yet-notified subscriber", () => {
      const base = createStore<Inputs>({ count: 0, text: "" });
      const store = createDerivedStore<Inputs, Derived>(base, (i) => ({ doubled: i.count * 2 }));
      store.subscribe((next) => {
        if (next.count === 1) store.set({ count: 2 });
      });
      const seen: number[] = [];
      store.subscribe(() => seen.push(store.get().doubled));

      store.set({ count: 1 });

      expect(seen).toEqual([4, 4]);
    });
  });
});
