import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimerScheduler } from "../../src/util/TimerScheduler";

describe("TimerScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires a scheduled callback after the delay", () => {
    const scheduler = new TimerScheduler();
    const fn = vi.fn();
    scheduler.schedule("a", fn, 100);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("re-scheduling the same key replaces the prior timer", () => {
    const scheduler = new TimerScheduler();
    const first = vi.fn();
    const second = vi.fn();
    scheduler.schedule("a", first, 100);
    vi.advanceTimersByTime(50);
    scheduler.schedule("a", second, 100);
    vi.advanceTimersByTime(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it("clear() cancels a pending timer", () => {
    const scheduler = new TimerScheduler();
    const fn = vi.fn();
    scheduler.schedule("a", fn, 100);
    scheduler.clear("a");
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
  });

  it("clearAll() cancels every pending timer", () => {
    const scheduler = new TimerScheduler();
    const a = vi.fn();
    const b = vi.fn();
    scheduler.schedule("a", a, 100);
    scheduler.schedule("b", b, 200);
    scheduler.clearAll();
    vi.advanceTimersByTime(500);
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it("re-scheduling under the same key after firing is independent", () => {
    const scheduler = new TimerScheduler();
    const fn = vi.fn();
    scheduler.schedule("a", fn, 100);
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledOnce();
    scheduler.schedule("a", fn, 100);
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
