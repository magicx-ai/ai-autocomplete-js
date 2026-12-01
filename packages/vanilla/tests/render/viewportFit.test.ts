import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { destroyPanelMorph, settlePanelMorph } from "../../src/render/panelMorph";
import {
  attachViewportFit,
  VIEWPORT_FIT_ATTR,
  VIEWPORT_FIT_HEIGHT_VAR,
  type ViewportFitController,
} from "../../src/render/viewportFit";

/**
 * The fit controller against stubbed geometry: jsdom lays nothing out, so the
 * panel's height, its offset parent's position and the visual viewport are
 * set by hand. The layout the attribute switches on is CSS (the fit block in
 * each appearance copy, pinned by viewportFitStyles.test.ts) and was checked
 * in Chromium against the built bundle — a phone-sized page, the viewport
 * shrunk to a keyboard's worth, light DOM and a shadow root, both positions.
 */

class FakeVisualViewport extends EventTarget {
  height = 900;
  offsetTop = 0;
}

let vv: FakeVisualViewport;
let container: HTMLElement;
let dropdown: HTMLElement;
let stack: HTMLElement;
let grid: HTMLElement;
let open: boolean;
let panelHeight: number;
let controller: ViewportFitController | null;

/** The panel's container sits `top` px down the layout viewport. */
function placeContainer(top: number) {
  container.getBoundingClientRect = () => ({ top, bottom: top, left: 0, right: 0 }) as DOMRect;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function attach() {
  controller = attachViewportFit({ dropdown, isOpen: () => open });
  return controller;
}

beforeEach(() => {
  vv = new FakeVisualViewport();
  Object.defineProperty(window, "visualViewport", { configurable: true, value: vv });
  container = document.createElement("div");
  container.className = "magicx-aia";
  dropdown = document.createElement("div");
  dropdown.setAttribute("data-aia-dropdown", "");
  stack = document.createElement("div");
  stack.className = "aia-stack";
  grid = document.createElement("div");
  grid.className = "aia-grid";
  grid.setAttribute("data-aia-group", "type colour");
  stack.appendChild(grid);
  dropdown.appendChild(stack);
  container.appendChild(dropdown);
  document.body.appendChild(container);
  // The dropdown sits 13px under a 60px field at the top of the page.
  placeContainer(100);
  Object.defineProperty(dropdown, "offsetParent", { configurable: true, get: () => container });
  Object.defineProperty(dropdown, "offsetTop", { configurable: true, get: () => 73 });
  panelHeight = 400;
  Object.defineProperty(dropdown, "offsetHeight", { configurable: true, get: () => panelHeight });
  open = true;
  controller = null;
});

afterEach(() => {
  controller?.destroy();
  container.remove();
  Reflect.deleteProperty(window, "visualViewport");
});

describe("attachViewportFit", () => {
  it("leaves a panel that fits alone", () => {
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("");
  });

  it("caps a panel that runs past the visible viewport at the space left above its edge", () => {
    // The keyboard is up: 520px visible, the panel's top at 173 → 347 left, less the 8px gap.
    vv.height = 520;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("339px");
  });

  it("measures against the visual viewport, so a keyboard opening after the panel fits it", async () => {
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    vv.height = 520;
    vv.dispatchEvent(new Event("resize"));
    await nextFrame();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("339px");
  });

  it("counts a visual viewport scrolled down the page", () => {
    vv.height = 520;
    vv.offsetTop = 40;
    attach();
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("379px");
  });

  it("re-measures when the page scrolls the panel", async () => {
    // Taller than the space even after the scroll, so it stays fitted.
    panelHeight = 600;
    vv.height = 520;
    attach();
    placeContainer(20);
    window.dispatchEvent(new Event("scroll"));
    await nextFrame();
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("419px");
  });

  it("never caps below the floor", () => {
    vv.height = 250;
    attach();
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("160px");
  });

  it("measures from the panel's bottom edge when it opens above the field", () => {
    container.setAttribute("data-options-position", "above");
    panelHeight = 600;
    // Above: the panel ends where the container starts (its bottom at 100), so 92px is left.
    Object.defineProperty(dropdown, "offsetTop", { configurable: true, get: () => -panelHeight });
    vv.offsetTop = 0;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("160px");
    placeContainer(500);
    controller?.update();
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("492px");
  });

  it("goes back to the normal layout once that fits again, and decides afresh on the next opening", () => {
    vv.height = 520;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    // Fewer options: the normal layout fits now.
    panelHeight = 200;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("");

    // Closing keeps the layout the panel fades out in.
    panelHeight = 400;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    open = false;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);

    open = true;
    vv.height = 900;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("");
  });

  // Regression (2026-11-04): a page fitted at 100% zoom and then
  // zoomed out to 50% kept its fitted panel. Fitting lifts the grid's row cap,
  // so the long option list stayed drawn in full and the product strip sat
  // below the fold of a window with plenty of room for the normal layout.
  it("drops the fit when the viewport grows while the panel is open", async () => {
    vv.height = 520;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    vv.height = 1200;
    vv.dispatchEvent(new Event("resize"));
    await nextFrame();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("");
  });

  it("measures the normal layout, not the fitted one", () => {
    // The fitted panel is no taller than its cap; the normal one is 400px.
    Object.defineProperty(dropdown, "offsetHeight", {
      configurable: true,
      get: () => (dropdown.hasAttribute(VIEWPORT_FIT_ATTR) ? 300 : panelHeight),
    });
    vv.height = 520;
    attach();
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
  });

  it("keeps a still-fitted panel's scroll position through the measurement", () => {
    vv.height = 520;
    attach();
    stack.scrollTop = 120;
    // A grown viewport that still can't hold the normal layout.
    vv.height = 540;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    expect(stack.scrollTop).toBe(120);
  });

  it("measures the normal layout once per content, not on every frame", () => {
    vv.height = 520;
    attach();
    // Read synchronously with takeRecords(); the callback never runs.
    const observer = new MutationObserver(() => {});
    observer.observe(dropdown, { attributes: true, attributeFilter: [VIEWPORT_FIT_ATTR] });
    controller?.update();
    placeContainer(90);
    controller?.update();
    // The first update while fitted measures (remove + restore); the second
    // only moved the panel, so it reuses that height.
    expect(observer.takeRecords()).toHaveLength(2);

    Object.defineProperty(stack, "scrollHeight", { configurable: true, get: () => 999 });
    controller?.update();
    expect(observer.takeRecords()).toHaveLength(2);
    observer.disconnect();
  });

  it("compares the glide's target height mid-glide, so a passing height is never fitted or cached", async () => {
    // A glide from 400px to 300px runs; Web Animations stubbed, since jsdom has none.
    let finish = () => {};
    let running = false;
    const animate = vi.fn(() => {
      running = true;
      const finished = new Promise<void>((resolve) => {
        finish = () => {
          running = false;
          resolve();
        };
      });
      return { finished, cancel: () => {}, playState: "running" } as unknown as Animation;
    });
    (dropdown as { animate: unknown }).animate = animate;
    dropdown.getBoundingClientRect = () => ({ height: panelHeight }) as DOMRect;
    settlePanelMorph(dropdown, "Type", { visible: true });
    grid.textContent = "fewer rows";
    panelHeight = 300;
    settlePanelMorph(dropdown, "Type", { visible: true });
    expect(animate).toHaveBeenCalledTimes(1);
    expect(running).toBe(true);

    // Mid-glide the panel reads its animated height, taller than the 339px
    // left above the keyboard; it settles at 300px, which fits.
    panelHeight = 380;
    vv.height = 520;
    attach();
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);

    panelHeight = 300;
    finish();
    await Promise.resolve();
    await nextFrame();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    // Measured now, and fitted once it really runs past.
    panelHeight = 360;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    destroyPanelMorph(dropdown);
  });

  // Regression: each keystroke's render restarts the glide, so waiting for a
  // glide to land left a growing panel uncapped behind the keyboard for as
  // long as the typing lasted. Mid-glide the fit compares the glide's target.
  it("fits a growing panel mid-glide, across a burst of settles that each restart the glide", () => {
    // While a glide pins the panel its rect reads the animated height
    // (panelHeight); cancelled, the height the content settles at.
    let pinned = false;
    const animate = vi.fn(() => {
      pinned = true;
      return {
        finished: new Promise(() => {}),
        cancel: () => {
          pinned = false;
        },
        playState: "running",
      } as unknown as Animation;
    });
    (dropdown as { animate: unknown }).animate = animate;
    let settled = 200;
    dropdown.getBoundingClientRect = () => ({ height: pinned ? panelHeight : settled }) as DOMRect;
    panelHeight = 200;
    // The keyboard is up: 339px left.
    vv.height = 520;
    attach();
    settlePanelMorph(dropdown, "Type", { visible: true });

    // A keystroke adds rows: the glide heads for 300px, which fits.
    grid.textContent = "more rows";
    settled = 300;
    settlePanelMorph(dropdown, "Type", { visible: true });
    panelHeight = 230;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);

    // Another restarts it for 420px, past the keyboard, while the panel still
    // reads a height it is passing through.
    grid.textContent = "many more rows";
    settled = 420;
    settlePanelMorph(dropdown, "Type", { visible: true });
    panelHeight = 260;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("339px");

    // And a third, still mid-glide: the panel stays fitted.
    grid.textContent = "even more rows";
    settled = 480;
    settlePanelMorph(dropdown, "Type", { visible: true });
    controller?.update();
    expect(animate).toHaveBeenCalledTimes(3);
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    destroyPanelMorph(dropdown);
  });

  it("keeps a fitted panel fitted mid-glide when the normal layout was never measured, and decides once it lands", async () => {
    let finish = () => {};
    const animate = vi.fn(() => {
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { finished, cancel: () => {}, playState: "running" } as unknown as Animation;
    });
    (dropdown as { animate: unknown }).animate = animate;
    dropdown.getBoundingClientRect = () => ({ height: panelHeight }) as DOMRect;
    vv.height = 520;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    settlePanelMorph(dropdown, "Type", { visible: true });
    grid.textContent = "fewer rows";
    panelHeight = 300;
    settlePanelMorph(dropdown, "Type", { visible: true });

    // The keyboard closes mid-glide. Dropping the attribute now would read the
    // animated height, so the panel stays fitted until the glide lands.
    const observer = new MutationObserver(() => {});
    observer.observe(dropdown, { attributes: true, attributeFilter: [VIEWPORT_FIT_ATTR] });
    vv.height = 900;
    controller?.update();
    expect(observer.takeRecords()).toHaveLength(0);
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);
    observer.disconnect();

    finish();
    await Promise.resolve();
    await nextFrame();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
    destroyPanelMorph(dropdown);
  });

  it("hands a height it fits outside a render to the panel morph, so the next glide starts there", () => {
    const animate = vi.fn(
      () =>
        ({
          finished: new Promise(() => {}),
          cancel: () => {},
          playState: "running",
        }) as unknown as Animation,
    );
    (dropdown as { animate: unknown }).animate = animate;
    dropdown.getBoundingClientRect = () =>
      ({
        height: dropdown.hasAttribute(VIEWPORT_FIT_ATTR) ? Math.min(panelHeight, 339) : panelHeight,
      }) as DOMRect;
    attach();
    settlePanelMorph(dropdown, "Type", { visible: true });

    // The keyboard opens: the fit caps the panel at 339px with no render.
    vv.height = 520;
    controller?.update();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(true);

    // A shorter question: its glide starts from the 339px on screen, not the
    // 400px the last settle saw.
    grid.textContent = "fewer rows";
    panelHeight = 300;
    settlePanelMorph(dropdown, "Type", { visible: true });
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]).toEqual([
      [{ height: "339px" }, { height: "300px" }],
      expect.anything(),
    ]);
    destroyPanelMorph(dropdown);
  });

  it("does nothing while the panel is closed", () => {
    open = false;
    vv.height = 300;
    attach();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
  });

  it("scrolls a fitted panel back to the top for a new question, and only then", () => {
    vv.height = 520;
    attach();
    stack.scrollTop = 120;
    controller?.update();
    expect(stack.scrollTop).toBe(120);
    grid.setAttribute("data-aia-group", "size size");
    controller?.update();
    expect(stack.scrollTop).toBe(0);
  });

  // Regression: noting the panel's new height took over the `else` of the
  // fitted check, so a question that arrived with a new cap (the input grew a
  // line as the answer committed) kept the last question's scroll offset.
  it("scrolls a fitted panel back to the top for a new question even when its cap moves in the same update", () => {
    vv.height = 520;
    attach();
    stack.scrollTop = 120;
    vv.height = 500;
    grid.setAttribute("data-aia-group", "size size");
    controller?.update();
    expect(dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR)).toBe("319px");
    expect(stack.scrollTop).toBe(0);
  });

  it("stops listening once destroyed", async () => {
    attach();
    controller?.destroy();
    vv.height = 520;
    vv.dispatchEvent(new Event("resize"));
    await nextFrame();
    expect(dropdown.hasAttribute(VIEWPORT_FIT_ATTR)).toBe(false);
  });
});

describe("VIEWPORT_FIT_ATTR", () => {
  it("is the attribute panelMorph checks by name (it cannot import it without a cycle)", () => {
    expect(VIEWPORT_FIT_ATTR).toBe("data-aia-fit");
  });
});
