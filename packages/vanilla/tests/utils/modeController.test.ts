import { afterEach, describe, expect, it, vi } from "vitest";
import { ModeController } from "../../src/utils/modeController";

function createMockMatchMedia(matches: boolean) {
  const listeners: Array<(e: MediaQueryListEvent) => void> = [];
  const mql = {
    matches,
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn((_, cb: (e: MediaQueryListEvent) => void) => {
      listeners.push(cb);
    }),
    removeEventListener: vi.fn((_, cb: (e: MediaQueryListEvent) => void) => {
      const idx = listeners.indexOf(cb);
      if (idx >= 0) listeners.splice(idx, 1);
    }),
    dispatchEvent: () => false,
  };
  const matchMedia = vi.fn().mockReturnValue(mql);
  return { matchMedia, mql, listeners };
}

describe("ModeController", () => {
  let container: HTMLElement;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("sets data-mode to light when constructed with mode light", () => {
    container = document.createElement("div");
    const ctrl = new ModeController(container, "light");

    expect(container.dataset.mode).toBe("light");
    ctrl.destroy();
  });

  it("sets data-mode to dark when constructed with mode dark", () => {
    container = document.createElement("div");
    const ctrl = new ModeController(container, "dark");

    expect(container.dataset.mode).toBe("dark");
    ctrl.destroy();
  });

  it("resolves auto to light when prefers-color-scheme is light", () => {
    const { matchMedia } = createMockMatchMedia(false);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container, "auto");

    expect(container.dataset.mode).toBe("light");
    ctrl.destroy();
  });

  it("resolves auto to dark when prefers-color-scheme is dark", () => {
    const { matchMedia } = createMockMatchMedia(true);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container, "auto");

    expect(container.dataset.mode).toBe("dark");
    ctrl.destroy();
  });

  it("defaults to auto mode when no mode is provided", () => {
    const { matchMedia } = createMockMatchMedia(false);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container);

    expect(container.dataset.mode).toBe("light");
    ctrl.destroy();
  });

  it("setMode updates the data-mode attribute", () => {
    container = document.createElement("div");
    const ctrl = new ModeController(container, "light");

    expect(container.dataset.mode).toBe("light");

    ctrl.setMode("dark");
    expect(container.dataset.mode).toBe("dark");

    ctrl.destroy();
  });

  it("setMode from auto to explicit removes media query listener", () => {
    const { matchMedia, mql } = createMockMatchMedia(false);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container, "auto");

    expect(mql.addEventListener).toHaveBeenCalledTimes(1);

    ctrl.setMode("dark");

    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);
    expect(container.dataset.mode).toBe("dark");

    ctrl.destroy();
  });

  it("destroy removes the media query listener", () => {
    const { matchMedia, mql } = createMockMatchMedia(false);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container, "auto");

    expect(mql.addEventListener).toHaveBeenCalledTimes(1);

    ctrl.destroy();

    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("responds to system color scheme changes in auto mode", () => {
    const { matchMedia, listeners } = createMockMatchMedia(false);
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia;

    container = document.createElement("div");
    const ctrl = new ModeController(container, "auto");

    expect(container.dataset.mode).toBe("light");

    // Simulate system change to dark
    for (const listener of listeners) {
      listener({ matches: true } as MediaQueryListEvent);
    }

    expect(container.dataset.mode).toBe("dark");

    ctrl.destroy();
  });
});
