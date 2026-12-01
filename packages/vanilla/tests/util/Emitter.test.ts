import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsumerBoundary } from "../../src/util/consumerBoundary";
import { Emitter } from "../../src/util/Emitter";

type Events = {
  ping: [];
  data: [value: number];
  pair: [first: string, second: number];
};

const newEmitter = () => new Emitter<Events>(new ConsumerBoundary());

describe("Emitter", () => {
  it("emits to a registered listener", () => {
    const emitter = newEmitter();
    const fn = vi.fn();
    emitter.on("data", fn);
    emitter.emit("data", 42);
    expect(fn).toHaveBeenCalledWith(42);
  });

  it("fans out to multiple listeners on the same event", () => {
    const emitter = newEmitter();
    const a = vi.fn();
    const b = vi.fn();
    emitter.on("ping", a);
    emitter.on("ping", b);
    emitter.emit("ping");
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("unsubscribe removes only the listener it registered", () => {
    const emitter = newEmitter();
    const a = vi.fn();
    const b = vi.fn();
    const unsubA = emitter.on("ping", a);
    emitter.on("ping", b);
    unsubA();
    emitter.emit("ping");
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledOnce();
  });

  it("emit is a no-op when no listeners are registered", () => {
    const emitter = newEmitter();
    expect(() => emitter.emit("data", 1)).not.toThrow();
  });

  it("hasListeners reflects current registrations", () => {
    const emitter = newEmitter();
    expect(emitter.hasListeners("data")).toBe(false);
    const unsub = emitter.on("data", () => {});
    expect(emitter.hasListeners("data")).toBe(true);
    unsub();
    expect(emitter.hasListeners("data")).toBe(false);
  });

  it("passes multiple args through to listeners", () => {
    const emitter = newEmitter();
    const fn = vi.fn();
    emitter.on("pair", fn);
    emitter.emit("pair", "hello", 7);
    expect(fn).toHaveBeenCalledWith("hello", 7);
  });

  it("registering the same function twice creates two independent slots", () => {
    const emitter = newEmitter();
    const fn = vi.fn();
    const offA = emitter.on("data", fn);
    emitter.on("data", fn);
    emitter.emit("data", 1);
    expect(fn).toHaveBeenCalledTimes(2);
    offA();
    emitter.emit("data", 2);
    // Unsubscribing one slot must leave the other intact.
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("clear() removes all listeners across events", () => {
    const emitter = newEmitter();
    const a = vi.fn();
    const b = vi.fn();
    emitter.on("ping", a);
    emitter.on("data", b);
    emitter.clear();
    emitter.emit("ping");
    emitter.emit("data", 1);
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });
});

/**
 * Regression: listeners are consumer code invoked on the SDK's stack, almost
 * always from inside a `store.set`. One that throws used to unwind the
 * notification drain and strand whatever internal operation triggered it —
 * see `tests/controllers/fetchController.stall.test.ts`.
 */
describe("Emitter — consumer callbacks are contained", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    errorSpy.mockClear();
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("does not let a throwing listener escape emit()", () => {
    const emitter = newEmitter();
    emitter.on("data", () => {
      throw new Error("boom");
    });
    expect(() => emitter.emit("data", 1)).not.toThrow();
  });

  it("still runs the listeners registered after a thrower", () => {
    const emitter = newEmitter();
    const after = vi.fn();
    emitter.on("ping", () => {
      throw new Error("boom");
    });
    emitter.on("ping", after);
    emitter.emit("ping");
    expect(after).toHaveBeenCalledOnce();
  });

  it("reports the event name and the original error", () => {
    const emitter = newEmitter();
    const err = new TypeError("boom");
    emitter.on("data", () => {
      throw err;
    });
    emitter.emit("data", 1);
    expect(errorSpy).toHaveBeenCalledOnce();
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain('"data"');
    expect(errorSpy.mock.calls[0]?.[1]).toBe(err);
  });

  it("reports a repeatedly-throwing listener only once", () => {
    // A listener that throws deterministically throws on every keystroke;
    // hundreds of identical stacks would bury the consumer's own console.
    const emitter = newEmitter();
    emitter.on("data", () => {
      throw new Error("boom");
    });
    for (let i = 0; i < 25; i++) emitter.emit("data", i);
    expect(errorSpy).toHaveBeenCalledOnce();
  });

  it("reports each throwing listener on the same event, not just the first", () => {
    // A shared per-event budget would report the first broken handler and hide
    // every other — the opposite of what the diagnostic is for.
    const emitter = newEmitter();
    emitter.on("ping", () => {
      throw new Error("first");
    });
    emitter.on("ping", () => {
      throw new Error("second");
    });
    emitter.emit("ping");
    expect(errorSpy).toHaveBeenCalledTimes(2);

    // …and each is still capped at one report.
    emitter.emit("ping");
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("reports each event separately", () => {
    const emitter = newEmitter();
    emitter.on("data", () => {
      throw new Error("a");
    });
    emitter.on("ping", () => {
      throw new Error("b");
    });
    emitter.emit("data", 1);
    emitter.emit("ping");
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("reports whether every listener completed", () => {
    const emitter = newEmitter();
    expect(emitter.emit("ping")).toBe(true); // no listeners

    emitter.on("ping", () => {});
    expect(emitter.emit("ping")).toBe(true);

    emitter.on("ping", () => {
      throw new Error("boom");
    });
    expect(emitter.emit("ping")).toBe(false);
  });
});
