import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelStartingHint,
  HINT_ATTR,
  HINT_EL_ATTR,
  HINT_HOLD_MS,
  hintTokens,
  startingHintOptions,
  syncStartingHint,
} from "../../src/render/startingHint";

const OPTIONS = [{ text: "a jacket" }, { text: "a gift idea" }, { text: "trending sneakers" }];

function mount(): { root: HTMLElement; input: HTMLElement } {
  const root = document.createElement("div");
  root.className = "magicx-aia";
  const input = document.createElement("div");
  input.className = "magicx-aia-input";
  root.appendChild(input);
  document.body.appendChild(root);
  return { root, input };
}

function hintOf(root: HTMLElement): HTMLElement | null {
  return root.querySelector(`[${HINT_EL_ATTR}]`);
}

/** The words the hint shows now, leaving words excluded. */
function shown(root: HTMLElement): string {
  const el = hintOf(root);
  if (!el) return "";
  return Array.from(el.children)
    .filter((c) => (c as HTMLElement).dataset.leaving === undefined)
    .map((c) => c.textContent)
    .join(" ");
}

describe("starting hint", () => {
  let root: HTMLElement;
  let input: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    ({ root, input } = mount());
  });

  afterEach(() => {
    cancelStartingHint(input);
    root.remove();
    vi.useRealTimers();
  });

  it("shows the lead word and the first option beside the input, hiding the placeholder", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    const el = hintOf(root);
    expect(el).not.toBeNull();
    expect(el?.nextElementSibling).toBe(input);
    expect(el?.getAttribute("aria-hidden")).toBe("true");
    expect(input.hasAttribute(HINT_ATTR)).toBe(true);
    expect(input.contains(el)).toBe(false);
    expect(shown(root)).toBe("Find a jacket");
  });

  it("cycles through the first three options, then loops", () => {
    syncStartingHint(input, true, "Find", [...OPTIONS, { text: "brunch" }]);
    vi.advanceTimersByTime(HINT_HOLD_MS);
    expect(shown(root)).toBe("Find a gift idea");
    vi.advanceTimersByTime(HINT_HOLD_MS);
    expect(shown(root)).toBe("Find trending sneakers");
    vi.advanceTimersByTime(HINT_HOLD_MS);
    expect(shown(root)).toBe("Find a jacket");
  });

  it("keeps the words both lines share as the same elements", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    const lead = hintOf(root)?.children[0];
    const article = hintOf(root)?.children[1];
    vi.advanceTimersByTime(HINT_HOLD_MS);
    expect(hintOf(root)?.children[0]).toBe(lead);
    expect(hintOf(root)?.children[1]).toBe(article);
  });

  it("is removed once the box has text", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    syncStartingHint(input, false, "Find", OPTIONS);
    expect(hintOf(root)).toBeNull();
    expect(input.hasAttribute(HINT_ATTR)).toBe(false);
  });

  it("does not show with fewer than two options", () => {
    syncStartingHint(input, true, "Find", [{ text: "a jacket" }, { text: "  " }]);
    expect(hintOf(root)).toBeNull();
    expect(input.hasAttribute(HINT_ATTR)).toBe(false);
  });

  it("holds on the first option with animations off", () => {
    root.dataset.animations = "off";
    syncStartingHint(input, true, "Find", OPTIONS);
    vi.advanceTimersByTime(HINT_HOLD_MS * 3);
    expect(shown(root)).toBe("Find a jacket");
  });

  it("is idempotent for the same options and restarts for new ones", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    const el = hintOf(root);
    syncStartingHint(input, true, "Find", OPTIONS);
    expect(hintOf(root)).toBe(el);
    syncStartingHint(input, true, "Book", [{ text: "a flight" }, { text: "a hotel" }]);
    expect(root.querySelectorAll(`[${HINT_EL_ATTR}]`)).toHaveLength(1);
    expect(shown(root)).toBe("Book a flight");
  });

  it("names the empty field while it shows, and drops the name when removed", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    expect(input.getAttribute("aria-placeholder")).toBe("Find");
    syncStartingHint(input, false, "Find", OPTIONS);
    expect(input.hasAttribute("aria-placeholder")).toBe(false);
  });

  it("re-places itself when the editor resizes", () => {
    const callbacks: ResizeObserverCallback[] = [];
    const observed: Element[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: ResizeObserverCallback) {
          callbacks.push(cb);
        }
        observe(target: Element) {
          observed.push(target);
        }
        disconnect = disconnect;
        unobserve() {}
      },
    );
    try {
      root.dataset.animations = "off";
      syncStartingHint(input, true, "Find", OPTIONS);
      expect(observed).toEqual([root]);
      const el = hintOf(root) as HTMLElement;
      el.style.left = "999px";
      callbacks[0]([], {} as ResizeObserver);
      expect(el.style.left).not.toBe("999px");
      cancelStartingHint(input);
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stops when the input leaves the page", () => {
    syncStartingHint(input, true, "Find", OPTIONS);
    input.remove();
    vi.advanceTimersByTime(HINT_HOLD_MS);
    expect(hintOf(root)).toBeNull();
  });
});

describe("hintTokens", () => {
  it("splits off the lead and an article, and drops a repeated lead", () => {
    expect(hintTokens({ text: "Find a gift idea" }, "Find").map((t) => t.text)).toEqual([
      "Find",
      "a",
      "gift idea",
    ]);
    expect(hintTokens({ text: "trending sneakers" }, "Find").map((t) => t.text)).toEqual([
      "Find",
      "trending sneakers",
    ]);
  });

  it.each([
    ["Find a", "a jacket", "Find a jacket"],
    ["Create a", "a logo", "Create a logo"],
    ["Schedule a", "a call", "Schedule a call"],
    ["Women's shoes in", "red", "Women's shoes in red"],
    ["Find a", "an apple", "Find an apple"],
    ["Find a", "some flowers", "Find some flowers"],
    ["Find the", "a jacket", "Find a jacket"],
  ])("keeps one article, the option's own when it has one (%s + %s)", (lead, text, line) => {
    expect(
      hintTokens({ text }, lead)
        .map((t) => t.text)
        .join(" "),
    ).toBe(line);
  });
});

describe("startingHintOptions", () => {
  it("takes the first question's options, skipping a traditional autocomplete answer", () => {
    const options = startingHintOptions([
      { parameter: "q", type: { kind: "traditional_autocomplete" }, options: [{ text: "nope" }] },
      { parameter: "what", options: [{ text: "a jacket", icon_svg: "<svg></svg>" }] },
    ]);
    expect(options).toEqual([{ text: "a jacket", icon_svg: "<svg></svg>" }]);
  });

  it("leaves out options that are not tappable", () => {
    const options = startingHintOptions([
      {
        parameter: "what",
        options: [{ text: "a jacket" }, { text: "hidden", is_tappable: false }],
      },
    ]);
    expect(options).toEqual([{ text: "a jacket" }]);
  });
});
