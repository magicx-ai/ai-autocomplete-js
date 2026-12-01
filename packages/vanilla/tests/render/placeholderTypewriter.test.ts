import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelPlaceholderTypewriter,
  PLACEHOLDER_FADE_OUT_MS,
  PLACEHOLDER_LEAVING_ATTR,
  PLACEHOLDER_SWAP_GAP_MS,
  PLACEHOLDER_TYPE_MS,
  PLACEHOLDER_WORD_PAUSE_MS,
  syncPlaceholder,
} from "../../src/render/placeholderTypewriter";
import { renderEditableContent } from "../../src/render/renderEditable";

function mount(): { root: HTMLElement; input: HTMLElement } {
  const root = document.createElement("div");
  root.className = "magicx-aia";
  const input = document.createElement("div");
  root.appendChild(input);
  document.body.appendChild(root);
  return { root, input };
}

describe("placeholder typewriter", () => {
  let root: HTMLElement;
  let input: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    ({ root, input } = mount());
  });

  afterEach(() => {
    cancelPlaceholderTypewriter(input);
    root.remove();
    vi.useRealTimers();
  });

  it("types the phrase in one character at a time", () => {
    syncPlaceholder(input, "Find");
    expect(input.dataset.placeholder).toBe("");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("F");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("Fi");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 2);
    expect(input.dataset.placeholder).toBe("Find");
    // Complete: no more timers, the phrase stays.
    vi.advanceTimersByTime(1000);
    expect(input.dataset.placeholder).toBe("Find");
  });

  it("holds a beat after a word boundary", () => {
    syncPlaceholder(input, "a b");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 2); // "a", then " "
    expect(input.dataset.placeholder).toBe("a ");
    // The space just typed buys the next character the word pause.
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("a ");
    vi.advanceTimersByTime(PLACEHOLDER_WORD_PAUSE_MS);
    expect(input.dataset.placeholder).toBe("a b");
  });

  it("re-syncing the same phrase mid-type neither restarts nor stutters it", () => {
    syncPlaceholder(input, "Create a");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 3);
    expect(input.dataset.placeholder).toBe("Cre");
    syncPlaceholder(input, "Create a");
    syncPlaceholder(input, "Create a");
    expect(input.dataset.placeholder).toBe("Cre");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("Crea");
  });

  it("clears instantly when the placeholder goes away (the user typed)", () => {
    syncPlaceholder(input, "Create a");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 3);
    syncPlaceholder(input, "");
    expect(input.hasAttribute("data-placeholder")).toBe(false);
    // No stray timer writes the rest of the phrase back later.
    vi.advanceTimersByTime(2000);
    expect(input.hasAttribute("data-placeholder")).toBe(false);
  });

  it("types from scratch again when the placeholder returns", () => {
    syncPlaceholder(input, "Create a");
    vi.advanceTimersByTime(5000);
    expect(input.dataset.placeholder).toBe("Create a");
    syncPlaceholder(input, "");
    syncPlaceholder(input, "Create a");
    expect(input.dataset.placeholder).toBe("");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("C");
  });

  it("fades the old phrase out, waits a beat, then types the new one from nothing", () => {
    syncPlaceholder(input, "Find");
    vi.advanceTimersByTime(5000);
    expect(input.dataset.placeholder).toBe("Find");

    syncPlaceholder(input, "Order");
    // Outgoing: still reads the old phrase, flagged as leaving for the CSS fade.
    expect(input.dataset.placeholder).toBe("Find");
    expect(input.hasAttribute(PLACEHOLDER_LEAVING_ATTR)).toBe(true);

    vi.advanceTimersByTime(PLACEHOLDER_FADE_OUT_MS + PLACEHOLDER_SWAP_GAP_MS - 1);
    expect(input.dataset.placeholder).toBe("Find");
    vi.advanceTimersByTime(1);
    expect(input.hasAttribute(PLACEHOLDER_LEAVING_ATTR)).toBe(false);
    expect(input.dataset.placeholder).toBe("");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("O");
  });

  it("does not fade when nothing was on screen yet (swap mid-blank types immediately)", () => {
    syncPlaceholder(input, "Find");
    // Nothing typed yet: swapping the target is just a retarget.
    syncPlaceholder(input, "Order");
    expect(input.hasAttribute(PLACEHOLDER_LEAVING_ATTR)).toBe(false);
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS);
    expect(input.dataset.placeholder).toBe("O");
  });

  it("shows the whole phrase at once when the SDK's animations are off", () => {
    root.dataset.animations = "off";
    syncPlaceholder(input, "Create a");
    expect(input.dataset.placeholder).toBe("Create a");
  });

  it("shows the whole phrase at once under prefers-reduced-motion", () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      syncPlaceholder(input, "Create a");
      expect(input.dataset.placeholder).toBe("Create a");
    } finally {
      window.matchMedia = original;
    }
  });

  it("stops quietly when the input is detached mid-phrase", () => {
    syncPlaceholder(input, "Create a");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 2);
    input.remove();
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
    expect(input.dataset.placeholder).toBe("Cr");
  });
});

describe("renderEditableContent drives the typewriter", () => {
  let root: HTMLElement;
  let input: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    ({ root, input } = mount());
  });

  afterEach(() => {
    cancelPlaceholderTypewriter(input);
    root.remove();
    vi.useRealTimers();
  });

  it("types the server placeholder into an empty editor and clears it once there is content", () => {
    renderEditableContent({
      input,
      segments: [],
      newParamId: null,
      editingParamId: null,
      placeholderText: "Create a",
      isFocused: false,
    });
    expect(input.dataset.aiaEmpty).toBe("true");
    expect(input.dataset.placeholder).toBe("");
    vi.advanceTimersByTime(PLACEHOLDER_TYPE_MS * 4);
    expect(input.dataset.placeholder).toBe("Crea");

    renderEditableContent({
      input,
      segments: [{ type: "text", value: "C" }],
      newParamId: null,
      editingParamId: null,
      placeholderText: "Create a",
      isFocused: false,
    });
    expect(input.dataset.aiaEmpty).toBe("false");
    expect(input.hasAttribute("data-placeholder")).toBe(false);
  });
});
