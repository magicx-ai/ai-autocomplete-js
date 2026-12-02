import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { optionsEntranceDurationMs } from "../../src/derive/optionsEntrance";
import { PANEL_GHOST_CLASS } from "../../src/render/ghost";
import {
  attachScrollArrow,
  createScrollArrowButton,
  SCROLL_ARROW_ATTR,
  SCROLL_ARROW_BOTTOM_VAR,
  SCROLL_ARROW_CLASS,
  SCROLL_ARROW_FADE_MS,
  SCROLL_ARROW_SCROLL_IDLE_MS,
  SCROLL_ARROW_VISIBLE_ATTR,
  SCROLL_TRACK_RIGHT_VAR,
  type ScrollArrowController,
} from "../../src/render/scrollArrow";

/** jsdom has no layout: fake the scroll geometry the controller reads. */
function fakeScrollBox(
  grid: HTMLElement,
  { scrollHeight, clientHeight }: { scrollHeight: number; clientHeight: number },
) {
  Object.defineProperty(grid, "scrollHeight", { configurable: true, get: () => scrollHeight });
  Object.defineProperty(grid, "clientHeight", { configurable: true, get: () => clientHeight });
}

function addOptions(grid: HTMLElement, count: number, loading = false) {
  grid.replaceChildren();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.setAttribute("data-aia-option", "");
    if (loading) el.setAttribute("data-aia-loading", "");
    grid.appendChild(el);
  }
}

describe("scroll arrow", () => {
  let root: HTMLElement;
  let dropdown: HTMLElement;
  let grid: HTMLElement;
  let button: HTMLButtonElement;
  let controller: ScrollArrowController | null;

  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement("div");
    root.className = "magicx-aia";
    dropdown = document.createElement("div");
    dropdown.setAttribute("data-aia-dropdown", "");
    grid = document.createElement("div");
    grid.className = "aia-grid";
    grid.setAttribute("data-scroll", "");
    grid.dataset.aiaGroup = "type type";
    button = createScrollArrowButton();
    dropdown.append(grid, button);
    root.appendChild(dropdown);
    document.body.appendChild(root);
    controller = null;
  });

  afterEach(() => {
    controller?.destroy();
    root.remove();
    vi.useRealTimers();
  });

  const settle = () => vi.advanceTimersByTime(optionsEntranceDurationMs(9, 1) + 1);

  it("builds a labelled, unfocusable button carrying the styling hooks", () => {
    expect(button.tagName).toBe("BUTTON");
    expect(button.type).toBe("button");
    expect(button.tabIndex).toBe(-1);
    expect(button.classList.contains(SCROLL_ARROW_CLASS)).toBe(true);
    expect(button.hasAttribute(SCROLL_ARROW_ATTR)).toBe(true);
    expect(button.getAttribute("aria-label")).toMatch(/scroll/i);
    expect(button.getAttribute("aria-hidden")).toBe("true");
    expect(button.querySelector("svg path")).not.toBeNull();
    // Inert until shown and faded in — see the next test.
    expect(button.disabled).toBe(true);
  });

  it("stays inert for the length of its fade-in, then takes taps; hiding disarms it again", () => {
    // A native button with a click listener going from opacity 0 to visible
    // cancels an iOS tap in flight under it (the phone log that found this had
    // the arrow flip 16ms after the finger landed on an option). Disabled, it
    // is not clickable while it appears; armed once fully shown, nothing
    // "appears" any more.
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    controller.update();
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    expect(button.disabled).toBe(true);
    // Re-evaluations while showing must not restart the fade clock. (settle()
    // already ran one extra millisecond past the entrance.)
    vi.advanceTimersByTime(SCROLL_ARROW_FADE_MS - 2);
    controller.update();
    expect(button.disabled).toBe(true);
    vi.advanceTimersByTime(1);
    expect(button.disabled).toBe(false);

    grid.dispatchEvent(new Event("scroll"));
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    expect(button.disabled).toBe(true);
  });

  it("stays hidden while a fresh group's rows are rising, then shows when the list overflows", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    // Mid-entrance a scroll event changes nothing.
    grid.dispatchEvent(new Event("scroll"));
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    expect(button.getAttribute("aria-hidden")).toBe("false");
  });

  it("stays hidden when the list fits", () => {
    addOptions(grid, 3);
    fakeScrollBox(grid, { scrollHeight: 142, clientHeight: 142 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
  });

  /** A scroll event, then the quiet period that counts as "stopped". */
  const scrollTo = (top: number) => {
    grid.scrollTop = top;
    grid.dispatchEvent(new Event("scroll"));
  };
  const stopScrolling = () => vi.advanceTimersByTime(SCROLL_ARROW_SCROLL_IDLE_MS);

  it("goes out the moment the list scrolls, and comes back once it stops short of the end", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);

    scrollTo(60);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    expect(button.getAttribute("aria-hidden")).toBe("true");
    vi.advanceTimersByTime(SCROLL_ARROW_SCROLL_IDLE_MS - 1);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    expect(button.getAttribute("aria-hidden")).toBe("false");
  });

  it("stays out while scroll events keep coming", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    for (let top = 10; top <= 100; top += 10) {
      scrollTo(top);
      vi.advanceTimersByTime(SCROLL_ARROW_SCROLL_IDLE_MS / 2);
      expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    }
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("stays out when scrolling stops at the bottom, and returns when scrolled back up", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();

    scrollTo(185); // 364 - 179
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);

    scrollTo(0);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("does not re-judge on a resize or re-render while the list is scrolling", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    scrollTo(60);
    controller.update(); // e.g. a highlight re-render mid-scroll
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("steps aside for a scroll with the SDK's animations off too", () => {
    root.dataset.animations = "off";
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    vi.advanceTimersByTime(0);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    scrollTo(60);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("treats sub-pixel remainder as the bottom", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    scrollTo(182);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
  });

  it("stays hidden over skeleton rows", () => {
    addOptions(grid, 9, true);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
  });

  it("re-hides for the entrance of the next group, then re-judges", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);

    // Next suggestion: three rows, fits.
    grid.dataset.aiaGroup = "audience audience";
    addOptions(grid, 3);
    fakeScrollBox(grid, { scrollHeight: 142, clientHeight: 142 });
    controller.update();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);

    // And one that overflows again.
    grid.dataset.aiaGroup = "style style";
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller.update();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("an update within the same group re-judges without hiding first", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    controller.update(); // e.g. a highlight re-render
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("judges at once when the SDK's animations are off", () => {
    root.dataset.animations = "off";
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    vi.advanceTimersByTime(0);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("scrolls the list a page on click and keeps focus off itself", () => {
    // Motion off → the page-scroll jumps, so the assertion needs no frame clock.
    root.dataset.animations = "off";
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    // Show it (motion off: no entrance wait, no fade) so it is armed to click.
    controller.update();
    vi.advanceTimersByTime(1);
    expect(button.disabled).toBe(false);
    const mousedown = new MouseEvent("mousedown", { cancelable: true, bubbles: true });
    button.dispatchEvent(mousedown);
    expect(mousedown.defaultPrevented).toBe(true);

    // A click is a scroll: the disc steps aside while the page travels and
    // comes back once it has landed and gone quiet. (jsdom fires no scroll
    // event for a scrollTop write; the controller feeds the landing in itself.)
    button.click();
    expect(grid.scrollTop).toBe(179);
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    button.click();
    expect(grid.scrollTop).toBe(358);
    stopScrolling();
    // jsdom doesn't clamp scrollTop; the controller judges by remaining distance.
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
  });

  // With --aia-option-peek the box is a fraction of a row taller than the rows
  // it shows whole. A page that long would cut the peeked row in two across
  // the pages, so the page leaves the peek out: the peeked row lands on top.
  it("pages by the whole rows shown when --aia-option-peek adds part of a row", () => {
    root.dataset.animations = "off";
    addOptions(grid, 9);
    for (const row of Array.from(grid.children)) {
      Object.defineProperty(row, "offsetHeight", { configurable: true, get: () => 37 });
    }
    grid.style.setProperty("--aia-option-peek", "0.5");
    // Four rows and half of the fifth.
    fakeScrollBox(grid, { scrollHeight: 333, clientHeight: 167 });
    controller = attachScrollArrow({ dropdown, grid, button });
    controller.update();
    vi.advanceTimersByTime(1);
    button.click();
    expect(grid.scrollTop).toBeCloseTo(148.5, 5);
  });

  // The stylesheet reads the peek as a unitless number of zero or more: a
  // negative is clamped to zero, and anything else is not a number to it. The
  // page must not read "0.5rem" as its leading 0.5, nor page by NaN.
  it.each([
    "0.5rem",
    "50%",
    "half",
    "-2",
    "Infinity",
    "1e999",
    "NaN",
    "",
  ])("pages the whole box for a peek the stylesheet does not read (%j)", (value) => {
    root.dataset.animations = "off";
    addOptions(grid, 9);
    for (const row of Array.from(grid.children)) {
      Object.defineProperty(row, "offsetHeight", { configurable: true, get: () => 37 });
    }
    grid.style.setProperty("--aia-option-peek", value);
    fakeScrollBox(grid, { scrollHeight: 333, clientHeight: 167 });
    controller = attachScrollArrow({ dropdown, grid, button });
    controller.update();
    vi.advanceTimersByTime(1);
    button.click();
    expect(grid.scrollTop).toBe(167);
  });

  // The cap's peek is a share of --aia-option-row-height, not of whichever row
  // happens to come first: a first option that wraps is taller than the token.
  it("measures the peek in the row height the cap uses, not the first option's", () => {
    root.dataset.animations = "off";
    addOptions(grid, 9);
    const heights = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        if (this.hasAttribute("data-aia-option")) return 58; // wrapped onto two lines
        return this.parentElement === grid ? 37 : 0; // the row-height probe
      });
    grid.style.setProperty("--aia-option-peek", "0.5");
    fakeScrollBox(grid, { scrollHeight: 522, clientHeight: 167 });
    controller = attachScrollArrow({ dropdown, grid, button });
    controller.update();
    vi.advanceTimersByTime(1);
    button.click();
    expect(grid.scrollTop).toBeCloseTo(148.5, 5);
    // The probe is gone again: only the options are left in the grid.
    expect(grid.children.length).toBe(9);
    heights.mockRestore();
  });

  it("eases the page-scroll over frames and re-judges once it lands and goes quiet", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    // Armed only once its fade-in is over.
    vi.advanceTimersByTime(SCROLL_ARROW_FADE_MS);
    expect(button.disabled).toBe(false);

    // jsdom reports the document hidden (where the scroll would rightly jump);
    // pretend it is on screen so the eased path runs.
    const visibility = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    // A synchronous frame clock that advances 100ms per frame.
    const originalRaf = window.requestAnimationFrame;
    const perf = window.performance;
    const originalNow = perf.now;
    let clock = 0;
    perf.now = () => clock;
    // Records scrollTop at the start of each frame (the stub recurses
    // synchronously, so recording after cb() would come out innermost-first).
    const frames: number[] = [];
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      frames.push(grid.scrollTop);
      clock += 100;
      cb(clock);
      return 0;
    }) as typeof window.requestAnimationFrame;
    try {
      grid.scrollTop = 0;
      button.click();
      frames.push(grid.scrollTop);
    } finally {
      window.requestAnimationFrame = originalRaf;
      perf.now = originalNow;
      // biome-ignore lint/performance/noDelete: restoring the prototype getter
      delete (document as unknown as Record<string, unknown>).visibilityState;
      if (visibility) Object.defineProperty(Document.prototype, "visibilityState", visibility);
    }
    // Ease-out: big first step, smaller later ones, exact landing.
    expect(frames.length).toBeGreaterThanOrEqual(4);
    expect(frames[0]).toBe(0);
    expect(frames[1]).toBeGreaterThan(0);
    expect(frames[1]).toBeLessThan(179);
    expect(frames[frames.length - 1]).toBe(179);
    expect(frames[1] - frames[0]).toBeGreaterThan(frames[2] - frames[1]);
    // Landed: out while it travelled, back once quiet — 364 - 179 - 179 = 6 px
    // left → still more to see.
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
  });

  it("rests its bottom edge on the grid's lower edge", () => {
    addOptions(grid, 9);
    // Fake the layout chain: dropdown padding box 220px tall, grid starting
    // 20px in (via a wrapper) and 180px tall → 20px left below the grid.
    const stack = document.createElement("div");
    dropdown.insertBefore(stack, button);
    stack.appendChild(grid);
    Object.defineProperty(dropdown, "clientHeight", { configurable: true, get: () => 220 });
    Object.defineProperty(stack, "offsetTop", { configurable: true, get: () => 12 });
    Object.defineProperty(stack, "offsetParent", { configurable: true, get: () => dropdown });
    Object.defineProperty(grid, "offsetTop", { configurable: true, get: () => 8 });
    Object.defineProperty(grid, "offsetParent", { configurable: true, get: () => stack });
    Object.defineProperty(grid, "offsetHeight", { configurable: true, get: () => 180 });
    // Reserved band present: the disc seats itself right on the border edge.
    grid.style.paddingBottom = "31px";
    controller = attachScrollArrow({ dropdown, grid, button });
    // 220 - (12 + 8 + 180) = 20 — the walk sums offsets across the wrapper.
    expect(button.style.getPropertyValue(SCROLL_ARROW_BOTTOM_VAR)).toBe("20px");
  });

  it("keeps a gap above the grid's edge when there is no reserved band", () => {
    addOptions(grid, 9);
    // Zero bottom padding — the optionsPosition="above" / product-strip
    // layouts, where the band is zeroed and rows run to the grid's edge.
    Object.defineProperty(dropdown, "clientHeight", { configurable: true, get: () => 220 });
    Object.defineProperty(grid, "offsetTop", { configurable: true, get: () => 20 });
    Object.defineProperty(grid, "offsetParent", { configurable: true, get: () => dropdown });
    Object.defineProperty(grid, "offsetHeight", { configurable: true, get: () => 180 });
    controller = attachScrollArrow({ dropdown, grid, button });
    // 220 - (20 + 180) + 8 = 28.
    expect(button.style.getPropertyValue(SCROLL_ARROW_BOTTOM_VAR)).toBe("28px");
  });

  it("centres on the product strip's label row when a strip follows the grid", () => {
    addOptions(grid, 9);
    // The strip zeroes the grid's band, so the grid-edge seat would put the
    // chevron over the last visible option row (Shopify storefront,
    // 2026-09-14). Fake the layout: dropdown padding box 300px tall; the grid
    // 20px in and 180px tall; the strip's 18px label row 8px below the grid
    // (the stack gap), inside a strip section; a 32px button.
    const strip = document.createElement("section");
    const label = document.createElement("div");
    label.setAttribute("data-aia-products-label", "");
    strip.appendChild(label);
    dropdown.insertBefore(strip, button);
    Object.defineProperty(dropdown, "clientHeight", { configurable: true, get: () => 300 });
    Object.defineProperty(grid, "offsetTop", { configurable: true, get: () => 20 });
    Object.defineProperty(grid, "offsetParent", { configurable: true, get: () => dropdown });
    Object.defineProperty(grid, "offsetHeight", { configurable: true, get: () => 180 });
    Object.defineProperty(strip, "offsetTop", { configurable: true, get: () => 208 });
    Object.defineProperty(strip, "offsetParent", { configurable: true, get: () => dropdown });
    Object.defineProperty(label, "offsetTop", { configurable: true, get: () => 0 });
    Object.defineProperty(label, "offsetParent", { configurable: true, get: () => strip });
    Object.defineProperty(label, "offsetHeight", { configurable: true, get: () => 18 });
    Object.defineProperty(button, "offsetHeight", { configurable: true, get: () => 32 });
    controller = attachScrollArrow({ dropdown, grid, button });
    // Label centre = 208 + 9 = 217 from the top; the button's centre lands
    // there: 300 - 217 - 16 = 67 — not 300 - 200 + 8 = 108 (the grid seat).
    expect(button.style.getPropertyValue(SCROLL_ARROW_BOTTOM_VAR)).toBe("67px");
    expect(button.style.getPropertyValue(SCROLL_ARROW_BOTTOM_VAR)).not.toBe("108px");
  });

  it("ignores a products label that is only in the crossfade's leaving copy", () => {
    addOptions(grid, 9);
    // The question fading out had a product strip; the live one has none.
    const ghost = document.createElement("div");
    ghost.className = PANEL_GHOST_CLASS;
    const label = document.createElement("div");
    label.setAttribute("data-aia-products-label", "");
    ghost.appendChild(label);
    dropdown.insertBefore(ghost, button);
    Object.defineProperty(dropdown, "clientHeight", { configurable: true, get: () => 220 });
    Object.defineProperty(grid, "offsetTop", { configurable: true, get: () => 20 });
    Object.defineProperty(grid, "offsetParent", { configurable: true, get: () => dropdown });
    Object.defineProperty(grid, "offsetHeight", { configurable: true, get: () => 180 });
    controller = attachScrollArrow({ dropdown, grid, button });
    // The grid-edge seat, 220 - (20 + 180) + 8 = 28, not one on the ghost's label.
    expect(button.style.getPropertyValue(SCROLL_ARROW_BOTTOM_VAR)).toBe("28px");
  });

  it("re-seats the scrollbar on the panel's right edge when the panel resizes", () => {
    // The panel's width glides while the grid stays pinned, so only the
    // panel resizes: the bar must follow it, not wait for the next render.
    const callbacks: ResizeObserverCallback[] = [];
    const observed: Element[] = [];
    const Original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      addOptions(grid, 9);
      fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
      let panelWidth = 520; // mid-glide, still at the old width
      Object.defineProperty(dropdown, "clientWidth", { configurable: true, get: () => panelWidth });
      Object.defineProperty(grid, "offsetLeft", { configurable: true, get: () => 12 });
      Object.defineProperty(grid, "offsetParent", { configurable: true, get: () => dropdown });
      Object.defineProperty(grid, "offsetWidth", { configurable: true, get: () => 300 });
      controller = attachScrollArrow({ dropdown, grid, button });
      expect(observed).toContain(dropdown);
      expect(button.style.getPropertyValue(SCROLL_TRACK_RIGHT_VAR)).toBe("208px");
      panelWidth = 324; // the glide lands
      for (const cb of callbacks) cb([], {} as ResizeObserver);
      expect(button.style.getPropertyValue(SCROLL_TRACK_RIGHT_VAR)).toBe("12px");
    } finally {
      globalThis.ResizeObserver = Original;
    }
  });

  it("destroy() hides the arrow and stops listening", () => {
    addOptions(grid, 9);
    fakeScrollBox(grid, { scrollHeight: 364, clientHeight: 179 });
    controller = attachScrollArrow({ dropdown, grid, button });
    settle();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(true);
    controller.destroy();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    expect(button.getAttribute("aria-hidden")).toBe("true");
    scrollTo(0);
    stopScrolling();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    controller.update();
    expect(button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)).toBe(false);
    controller = null;
  });
});
