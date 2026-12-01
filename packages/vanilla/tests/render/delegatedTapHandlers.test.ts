import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDateOptions, cellDay, todayView } from "../../src/date/dateGrid";
import type { DateSelection } from "../../src/date/dateSelection";
import { renderDateGrid } from "../../src/render/renderDateGrid";
import { renderPills } from "../../src/render/renderPills";
import { renderProductStrip } from "../../src/render/renderProductStrip";
import { renderSuggestionGrid } from "../../src/render/renderSuggestionGrid";
import type { Suggestion, SuggestionOption } from "../../src/shared-types";

/**
 * iOS Safari cancels a tap in flight when clickable content appears while it
 * is deciding whether the touch was a tap or a hover — and an element inserted
 * with a click / mousedown / mouseup listener of its own is clickable content
 * appearing. Option rows, pills and calendar cells are re-created on every
 * response, so a response landing during a tap on anything else (a theme's
 * clear button, the submit arrow) cancelled that tap (iOS 18.2 Simulator,
 * 2026-09-25). The containers therefore own the listeners and the items carry
 * none; these tests pin both halves — no listener on the item, and the tap
 * still handled, with the callbacks of the *latest* render.
 */

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "header", is_tappable: false, kind: null },
  { text: "insight", is_tappable: true, kind: "insight" },
];

const enter = (el: Element) => el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));

describe("option rows are handled by the grid, not by themselves", () => {
  let parent: HTMLElement;
  beforeEach(() => {
    parent = document.createElement("div");
  });

  it("gives the row no listener of its own", () => {
    renderSuggestionGrid(parent, options, -1, vi.fn(), vi.fn(), "lb", false);
    for (const row of parent.querySelectorAll<HTMLElement>("[data-aia-option]")) {
      expect(row.onclick).toBeNull();
      expect(row.onmouseenter).toBeNull();
      expect(row.onmousedown).toBeNull();
    }
  });

  it("still selects on click and highlights on mouseenter, tappable rows only", () => {
    const onSelect = vi.fn();
    const onHighlight = vi.fn();
    renderSuggestionGrid(parent, options, -1, onSelect, onHighlight, "lb", false);
    const rows = parent.querySelectorAll<HTMLElement>("[data-aia-option]");
    rows[2]
      ?.querySelector(".magicx-aia-option-text")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith(options[2]);
    expect(rows[2]?.classList.contains("magicx-aia-option--pressed")).toBe(true);
    enter(rows[0] as Element);
    expect(onHighlight).toHaveBeenCalledWith(0);
    rows[1]?.click();
    enter(rows[1] as Element);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onHighlight).toHaveBeenCalledTimes(1);
  });

  it("ignores taps while loading", () => {
    const onSelect = vi.fn();
    renderSuggestionGrid(parent, options, -1, onSelect, vi.fn(), "lb", true);
    parent.querySelector<HTMLElement>("[data-aia-option]")?.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("answers with the latest render's callbacks, never a stale closure", () => {
    const first = vi.fn();
    const second = vi.fn();
    renderSuggestionGrid(parent, options, -1, first, vi.fn(), "lb", false);
    renderSuggestionGrid(parent, options, -1, second, vi.fn(), "lb", false);
    parent.querySelector<HTMLElement>("[data-aia-option]")?.click();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(options[0]);
  });
});

describe("pills are handled by their list", () => {
  const pills: Suggestion[] = [
    { parameter: "goal", text: "goal", required: true, options: [] },
    { parameter: "audience", text: "audience", required: true, options: [] },
  ];
  let container: HTMLElement;
  beforeEach(() => {
    container = document.createElement("div");
  });

  it("gives the pill button no listener of its own and still selects by index", () => {
    const onSelectPill = vi.fn();
    renderPills(container, pills, 0, onSelectPill);
    const buttons = container.querySelectorAll<HTMLButtonElement>("[data-aia-pill]");
    expect(buttons.length).toBe(2);
    for (const b of buttons) {
      expect(b.onclick).toBeNull();
      expect(b.onmousedown).toBeNull();
    }
    buttons[1]?.click();
    expect(onSelectPill).toHaveBeenCalledWith(1);
  });

  it("keeps the editor focused: mousedown inside the list is default-prevented", () => {
    renderPills(container, pills, 0, vi.fn());
    const e = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    container.querySelector("[data-aia-pill]")?.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it("does nothing while loading", () => {
    const onSelectPill = vi.fn();
    renderPills(container, pills, 0, onSelectPill, false, true);
    const b = container.querySelector<HTMLButtonElement>("[data-aia-pill]");
    expect(b?.disabled).toBe(true);
    // A disabled button swallows real clicks; simulate the event reaching the
    // list anyway to prove the handler itself declines.
    b?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelectPill).not.toHaveBeenCalled();
  });
});

describe("the datepicker is handled by the picker", () => {
  it("gives cells and month buttons no listeners of their own, yet routes every tap", () => {
    const view = todayView();
    const days = buildDateOptions(view);
    const parent = document.createElement("div");
    const callbacks = {
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      onPreviousMonth: vi.fn(),
      onNextMonth: vi.fn(),
    };
    const unanswered: DateSelection = { selectedIso: null, selectedRange: null, rangeStart: null };
    renderDateGrid(parent, days, -1, "lb", view, unanswered, callbacks);
    const prev = parent.querySelector<HTMLButtonElement>("[data-aia-date-prev]");
    const next = parent.querySelector<HTMLButtonElement>("[data-aia-date-next]");
    const first = days.findIndex((o) => cellDay(o) === 1);
    const second = days.findIndex((o) => cellDay(o) === 2);
    const cellOf = (index: number) => parent.querySelector<HTMLElement>(`#lb-option-${index}`);
    for (const el of [cellOf(first), cellOf(second), prev, next]) {
      expect(el).toBeTruthy();
      expect(el?.onclick).toBeNull();
      expect(el?.onmousedown).toBeNull();
    }
    // A tap lands on the day number inside the cell; the picker still resolves it.
    cellOf(second)
      ?.querySelector(".magicx-aia-date-cell-number")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callbacks.onSelect).toHaveBeenCalledWith(days[second]);
    enter(cellOf(first) as Element);
    expect(callbacks.onHighlight).toHaveBeenCalledWith(first);
    prev?.click();
    next?.click();
    expect(callbacks.onPreviousMonth).toHaveBeenCalledTimes(1);
    expect(callbacks.onNextMonth).toHaveBeenCalledTimes(1);
  });
});

describe("the renderers never attach a tap listener to an item", () => {
  const ROOT = path.resolve(__dirname, "../../src/render");
  it.each([
    "renderSuggestionGrid.ts",
    "renderPills.ts",
    "renderDateGrid.ts",
    "renderDropdown.ts",
  ])("%s has no per-element click, mousedown or mouseup wiring", (file) => {
    const src = fs
      .readFileSync(path.join(ROOT, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toMatch(/\.onclick\s*=/);
    expect(src).not.toMatch(/\.onmousedown\s*=/);
    expect(src).not.toMatch(/\.onmouseup\s*=/);
    // The dropdown root's own mousedown guard is the one allowed listener:
    // it is created once per instance, never re-inserted on a response.
    const perElement = src
      .split("\n")
      .filter((l) => /addEventListener\("(click|mousedown|mouseup)"/.test(l))
      .filter((l) => !l.includes("dropdown.addEventListener"));
    expect(perElement).toEqual([]);
  });
});

describe("the press window after an answer takes no second answer", () => {
  it("the option grid ignores taps while interactive is false", () => {
    const parent = document.createElement("div");
    const onSelect = vi.fn();
    const onHighlight = vi.fn();
    renderSuggestionGrid(
      parent,
      options,
      -1,
      onSelect,
      onHighlight,
      "lb",
      false,
      "",
      "below",
      true,
      true,
      true,
      false,
    );
    const row = parent.querySelector<HTMLElement>("[data-aia-option]");
    row?.click();
    enter(row as Element);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onHighlight).not.toHaveBeenCalled();
    // The next render reopens the gate on the same elements.
    renderSuggestionGrid(
      parent,
      options,
      -1,
      onSelect,
      onHighlight,
      "lb",
      false,
      "",
      "below",
      true,
      true,
      true,
      true,
    );
    row?.click();
    expect(onSelect).toHaveBeenCalledWith(options[0]);
  });

  it("the datepicker ignores day taps while interactive is false", () => {
    const parent = document.createElement("div");
    const view = todayView();
    const days = buildDateOptions(view);
    const callbacks = {
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      onPreviousMonth: vi.fn(),
      onNextMonth: vi.fn(),
    };
    const unanswered: DateSelection = { selectedIso: null, selectedRange: null, rangeStart: null };
    renderDateGrid(parent, days, -1, "lb", view, unanswered, callbacks, false);
    const first = days.findIndex((o) => cellDay(o) === 1);
    parent.querySelector<HTMLElement>(`#lb-option-${first}`)?.click();
    expect(callbacks.onSelect).not.toHaveBeenCalled();
    renderDateGrid(parent, days, -1, "lb", view, unanswered, callbacks, true);
    parent.querySelector<HTMLElement>(`#lb-option-${first}`)?.click();
    expect(callbacks.onSelect).toHaveBeenCalledWith(days[first]);
  });
});

describe("native buttons and links are armed only after their first style resolution", () => {
  // A native <button> that is not disabled, or an <a href>, is clickable content
  // the moment it is inserted, and iOS cancels a tap in flight over it. Each is
  // inserted inert, flushed, then armed in the same task (settleBeforeArming).
  // The spies catch the element on its way into the document.
  it("pill buttons enter disabled and end enabled", () => {
    const seen: boolean[] = [];
    const spy = vi.spyOn(Node.prototype, "insertBefore").mockImplementation(function (
      this: Node,
      node,
    ) {
      if (node instanceof HTMLButtonElement && node.hasAttribute("data-aia-pill")) {
        seen.push(node.disabled);
      }
      return Node.prototype.appendChild.call(this, node);
    } as never);
    try {
      const container = document.createElement("div");
      renderPills(
        container,
        [{ parameter: "goal", text: "goal", required: true, options: [] }],
        0,
        vi.fn(),
      );
      expect(seen).toEqual([true]);
      expect(container.querySelector<HTMLButtonElement>("[data-aia-pill]")?.disabled).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it("the datepicker's month buttons enter disabled and end enabled", () => {
    const seen: boolean[][] = [];
    const realAppend = Node.prototype.appendChild;
    const spy = vi.spyOn(Node.prototype, "appendChild").mockImplementation(function (
      this: Node,
      node,
    ) {
      if (node instanceof HTMLElement && node.hasAttribute("data-aia-datepicker")) {
        seen.push(
          [...node.querySelectorAll<HTMLButtonElement>(".magicx-aia-datepicker-nav")].map(
            (b) => b.disabled,
          ),
        );
      }
      return realAppend.call(this, node);
    } as never);
    try {
      const parent = document.createElement("div");
      const view = todayView();
      renderDateGrid(
        parent,
        buildDateOptions(view),
        -1,
        "lb",
        view,
        {
          selectedIso: null,
          selectedRange: null,
          rangeStart: null,
        },
        { onSelect: vi.fn(), onHighlight: vi.fn(), onPreviousMonth: vi.fn(), onNextMonth: vi.fn() },
      );
      expect(seen).toEqual([[true, true]]);
      for (const b of parent.querySelectorAll<HTMLButtonElement>(".magicx-aia-datepicker-nav")) {
        expect(b.disabled).toBe(false);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it("product cards enter without an href and end linked and clickable", () => {
    const seen: (string | null)[] = [];
    const spy = vi.spyOn(Node.prototype, "insertBefore").mockImplementation(function (
      this: Node,
      node,
    ) {
      if (node instanceof HTMLElement && node.hasAttribute("data-aia-product")) {
        seen.push(node.getAttribute("href"));
      }
      return Node.prototype.appendChild.call(this, node);
    } as never);
    try {
      const parent = document.createElement("div");
      const onSelect = vi.fn();
      const product = { id: "p1", title: "Tee", url: "https://shop.example/tee" };
      renderProductStrip(parent, [product], "lb", onSelect, vi.fn());
      expect(seen).toEqual([null]);
      const card = parent.querySelector<HTMLAnchorElement>("[data-aia-product]");
      expect(card?.getAttribute("href")).toBe(product.url);
      card?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(onSelect).toHaveBeenCalledWith(product);
    } finally {
      spy.mockRestore();
    }
  });
});
