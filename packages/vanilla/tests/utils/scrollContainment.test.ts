import { afterEach, describe, expect, it } from "vitest";
import { createDropdown } from "../../src/render/renderDropdown";
import { containScroll } from "../../src/utils/scrollContainment";

// jsdom has no layout, so scroll geometry is stubbed per element.
function geometry(
  el: HTMLElement,
  g: { scrollHeight?: number; clientHeight?: number; scrollWidth?: number; clientWidth?: number },
) {
  for (const [key, value] of Object.entries(g)) {
    Object.defineProperty(el, key, { configurable: true, value });
  }
}

function wheel(target: Element, init: WheelEventInit): boolean {
  const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e.defaultPrevented;
}

function touchMove(target: Element, from: [number, number], to: [number, number]) {
  const touch = (x: number, y: number) => ({ clientX: x, clientY: y }) as Touch;
  const start = new Event("touchstart", { bubbles: true }) as TouchEvent;
  Object.defineProperty(start, "touches", { value: [touch(...from)] });
  target.dispatchEvent(start);
  const move = new Event("touchmove", { bubbles: true, cancelable: true }) as TouchEvent;
  Object.defineProperty(move, "touches", { value: [touch(...to)] });
  target.dispatchEvent(move);
  return move.defaultPrevented;
}

describe("containScroll", () => {
  let release: (() => void) | undefined;
  afterEach(() => {
    release?.();
    release = undefined;
    document.body.innerHTML = "";
  });

  function setup() {
    const root = document.createElement("div");
    const list = document.createElement("div");
    const row = document.createElement("div");
    list.style.overflowY = "auto";
    list.appendChild(row);
    root.appendChild(list);
    document.body.appendChild(root);
    release = containScroll(root);
    return { root, list, row };
  }

  // The regression: a dropdown with nothing to scroll let the wheel scroll the page.
  it("cancels the wheel when nothing under the pointer can scroll", () => {
    const { row } = setup();
    expect(wheel(row, { deltaY: 40 })).toBe(true);
    expect(wheel(row, { deltaY: -40 })).toBe(true);
    expect(wheel(row, { deltaX: 40 })).toBe(true);
  });

  it("lets the wheel through while the list can still scroll that way", () => {
    const { list, row } = setup();
    geometry(list, { scrollHeight: 400, clientHeight: 200 });
    list.scrollTop = 100;
    expect(wheel(row, { deltaY: 40 })).toBe(false);
    expect(wheel(row, { deltaY: -40 })).toBe(false);
  });

  it("cancels the wheel at either end of the list instead of chaining to the page", () => {
    const { list, row } = setup();
    geometry(list, { scrollHeight: 400, clientHeight: 200 });
    list.scrollTop = 0;
    expect(wheel(row, { deltaY: -40 })).toBe(true);
    list.scrollTop = 200;
    expect(wheel(row, { deltaY: 40 })).toBe(true);
  });

  it("ignores overflowing boxes that aren't scroll containers", () => {
    const { list, row } = setup();
    list.style.overflowY = "hidden";
    geometry(list, { scrollHeight: 400, clientHeight: 200 });
    expect(wheel(row, { deltaY: 40 })).toBe(true);
  });

  it("lets a horizontal strip take a sideways wheel", () => {
    const { list, row } = setup();
    list.style.overflowX = "auto";
    geometry(list, { scrollWidth: 600, clientWidth: 300 });
    expect(wheel(row, { deltaX: 40 })).toBe(false);
    expect(wheel(row, { deltaX: -40 })).toBe(true);
  });

  it("leaves pinch-zoom (ctrl+wheel) to the browser", () => {
    const { row } = setup();
    expect(wheel(row, { deltaY: 40, ctrlKey: true })).toBe(false);
  });

  it("cancels a touch drag the dropdown can't use, and allows one it can", () => {
    const { list, row } = setup();
    expect(touchMove(row, [10, 100], [10, 60])).toBe(true);
    geometry(list, { scrollHeight: 400, clientHeight: 200 });
    // Finger moves up → content scrolls down, which the list has room for.
    expect(touchMove(row, [10, 100], [10, 60])).toBe(false);
  });

  it("stops listening once released", () => {
    const { row } = setup();
    release?.();
    release = undefined;
    expect(wheel(row, { deltaY: 40 })).toBe(false);
  });

  it("is applied to every vanilla dropdown", () => {
    const dropdown = createDropdown("lb");
    document.body.appendChild(dropdown);
    expect(wheel(dropdown, { deltaY: 40 })).toBe(true);
  });
});
