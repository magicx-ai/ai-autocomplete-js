import { describe, expect, it } from "vitest";
import {
  attachProductRowWheel,
  type ProductRowMetrics,
  type ProductRowWheel,
  productRowWheelTarget,
} from "../../src/dom/productRowWheel";

/**
 * The strip hides its scrollbar, so a mouse — whose wheel is vertical — had no
 * way to reach the cards past the panel's edge. `productRowWheelTarget` turns
 * a wheel over the row into the row's next scrollLeft, keeps a turn past
 * either end (so the page never scrolls from under the strip), and hands back
 * `null` wherever the browser's own handling is right. jsdom has no layout, so the
 * DOM specs stub the row's metrics and assert the plumbing: the listener moves
 * the row and keeps the page still exactly when the decision says so.
 */

/** A row 300px wide showing 900px of cards: 600px of travel. */
function row(scrollLeft = 0): ProductRowMetrics {
  return { scrollLeft, scrollWidth: 900, clientWidth: 300 };
}

function wheel(props: Partial<ProductRowWheel>): ProductRowWheel {
  return { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...props };
}

describe("productRowWheelTarget", () => {
  it("moves the row by the vertical delta: down is right, up is left", () => {
    expect(productRowWheelTarget(row(100), wheel({ deltaY: 100 }))).toBe(200);
    expect(productRowWheelTarget(row(100), wheel({ deltaY: -60 }))).toBe(40);
  });

  it("clamps the travel to the row's ends", () => {
    expect(productRowWheelTarget(row(550), wheel({ deltaY: 100 }))).toBe(600);
    expect(productRowWheelTarget(row(30), wheel({ deltaY: -100 }))).toBe(0);
  });

  it("keeps a turn past either end: the row stays put and the page does not take it", () => {
    expect(productRowWheelTarget(row(600), wheel({ deltaY: 100 }))).toBe(600);
    expect(productRowWheelTarget(row(0), wheel({ deltaY: -100 }))).toBe(0);
    // The other direction still works from an end.
    expect(productRowWheelTarget(row(600), wheel({ deltaY: -100 }))).toBe(500);
  });

  it("leaves a row with nothing to scroll alone", () => {
    const flat = { scrollLeft: 0, scrollWidth: 300, clientWidth: 300 };
    expect(productRowWheelTarget(flat, wheel({ deltaY: 100 }))).toBeNull();
  });

  it("leaves a sideways or diagonal gesture to the browser: the row scrolls natively on deltaX", () => {
    expect(productRowWheelTarget(row(100), wheel({ deltaX: 40, deltaY: 0 }))).toBeNull();
    expect(productRowWheelTarget(row(100), wheel({ deltaX: 40, deltaY: 30 }))).toBeNull();
    expect(productRowWheelTarget(row(100), wheel({ deltaX: -50, deltaY: 50 }))).toBeNull();
    // Mostly vertical still counts as a wheel turn.
    expect(productRowWheelTarget(row(100), wheel({ deltaX: 5, deltaY: 50 }))).toBe(150);
  });

  it("treats ctrl+wheel as a zoom, not a scroll", () => {
    expect(productRowWheelTarget(row(100), wheel({ deltaY: 100, ctrlKey: true }))).toBeNull();
  });

  it("normalises line and page delta modes to pixels", () => {
    // Firefox: three lines a notch.
    expect(productRowWheelTarget(row(0), wheel({ deltaY: 3, deltaMode: 1 }))).toBe(96);
    // A page is the row's visible width.
    expect(productRowWheelTarget(row(0), wheel({ deltaY: 1, deltaMode: 2 }))).toBe(300);
  });
});

/** Give a row the layout jsdom won't compute, with a writable scrollLeft. */
function stubRow(scrollLeft = 0): HTMLElement {
  const el = document.createElement("div");
  let left = scrollLeft;
  Object.defineProperty(el, "scrollLeft", { get: () => left, set: (v: number) => (left = v) });
  Object.defineProperty(el, "scrollWidth", { get: () => 900 });
  Object.defineProperty(el, "clientWidth", { get: () => 300 });
  return el;
}

function turn(el: HTMLElement, deltaY: number): WheelEvent {
  const e = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
}

describe("attachProductRowWheel", () => {
  it("scrolls the row on a wheel turn and keeps the page still", () => {
    const el = stubRow(100);
    attachProductRowWheel(el);
    const e = turn(el, 100);
    expect(el.scrollLeft).toBe(200);
    expect(e.defaultPrevented).toBe(true);
  });

  it("keeps the page still on a turn past the end", () => {
    const el = stubRow(600);
    attachProductRowWheel(el);
    const e = turn(el, 100);
    expect(el.scrollLeft).toBe(600);
    expect(e.defaultPrevented).toBe(true);
  });

  it("still lets a row with nothing to scroll through to the page", () => {
    const el = document.createElement("div");
    Object.defineProperty(el, "scrollWidth", { get: () => 300 });
    Object.defineProperty(el, "clientWidth", { get: () => 300 });
    attachProductRowWheel(el);
    expect(turn(el, 100).defaultPrevented).toBe(false);
  });

  it("hears a wheel from a card inside the row", () => {
    const el = stubRow(0);
    const card = document.createElement("a");
    el.appendChild(card);
    attachProductRowWheel(el);
    turn(card, 50);
    expect(el.scrollLeft).toBe(50);
  });

  it("detaches", () => {
    const el = stubRow(0);
    const detach = attachProductRowWheel(el);
    detach();
    const e = turn(el, 100);
    expect(el.scrollLeft).toBe(0);
    expect(e.defaultPrevented).toBe(false);
  });
});
