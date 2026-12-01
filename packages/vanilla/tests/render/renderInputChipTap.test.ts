import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { getCursorOffset } from "../../src/dom/cursorUtils";
import type { CompletedParamState } from "../../src/shared-types";

/**
 * Regression: on mobile, tapping a completed param hid the caret and started
 * re-edit on the LAST completed param instead of the tapped one.
 *
 * Re-edit used to start only from `selectionchange` ("the caret entered a
 * chip"). iOS Safari doesn't put a tap's caret under the finger: it snaps to a
 * word boundary and, on the tap that focuses the field, commonly lands at the
 * end of the text — inside the last chip's text node when the input ends with
 * one. That stray caret still starts re-edit on the last chip (selectionchange
 * behaviour is deliberately unchanged); the click on the tapped chip then
 * overrides it. The tests replay that event order: the stray caret's
 * selectionchange, the click, then a trailing selectionchange.
 */
const RESPONSE = { data: { input: [], suggestions: [], is_ready: false } };

const param = (id: string, text: string): CompletedParamState => ({
  id,
  placeholder: "",
  parameter: "goal",
  text,
  kind: null,
  suggestionParameter: "goal",
  suggestionPlaceholder: "[goal]",
  options: [],
});

describe("renderInput — tapping a completed param", () => {
  let container: HTMLElement;
  let instance: AIAutocomplete;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(RESPONSE),
        } as unknown as Response),
      ),
    );
    // Ends with a chip — the shape that exposed the bug.
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "Shoes for trail running",
      completedParams: [param("p1", "Shoes"), param("p2", "trail running")],
    });
  });

  afterEach(() => {
    instance.destroy();
    container.remove();
    vi.unstubAllGlobals();
  });

  const parts = () => {
    const input = container.querySelector<HTMLElement>("[data-aia-input]");
    const chips = input?.querySelectorAll<HTMLElement>('strong[data-seg="completed"]');
    if (!input || !chips || chips.length !== 2) throw new Error("editor did not render both chips");
    return { input, first: chips[0], last: chips[1] };
  };

  const placeCaret = (node: Node, offset: number) => {
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    sel?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  };

  /** iOS: the focusing tap's caret lands at the end of the text, inside the last chip. */
  const strayCaretAtEnd = () => {
    const { last } = parts();
    placeCaret(last.firstChild as Node, "trail running".length);
  };

  const tap = (target: EventTarget) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("re-edits the tapped chip, not the last one", () => {
    strayCaretAtEnd();
    // Unchanged pre-existing behaviour: the stray caret alone selects the last chip.
    expect(instance.getState().editingParam?.id).toBe("p2");
    tap(parts().first);
    expect(instance.getState().editingParam?.id).toBe("p1");
  });

  it("keeps re-editing the tapped chip through a trailing selectionchange", () => {
    strayCaretAtEnd();
    tap(parts().first);
    // The stray caret was pulled onto the tapped chip, so the browser's next
    // selectionchange reads it there rather than at the stray position.
    expect(getCursorOffset(parts().input)).toBe(0);
    document.dispatchEvent(new Event("selectionchange"));
    expect(instance.getState().editingParam?.id).toBe("p1");
  });

  it("re-edits the last chip when that is the one tapped", () => {
    strayCaretAtEnd();
    tap(parts().last);
    expect(instance.getState().editingParam?.id).toBe("p2");
    document.dispatchEvent(new Event("selectionchange"));
    expect(instance.getState().editingParam?.id).toBe("p2");
    // The caret already sat on this chip's trailing edge, inside its edit
    // range, so it stays there.
    expect(getCursorOffset(parts().input)).toBe("Shoes for trail running".length);
  });

  it("switches to another chip when tapped mid re-edit", () => {
    tap(parts().first);
    expect(instance.getState().editingParam?.id).toBe("p1");
    tap(parts().last);
    expect(instance.getState().editingParam?.id).toBe("p2");
  });

  it("marks the tapped chip as editing in the DOM", async () => {
    tap(parts().first);
    await Promise.resolve();
    const { first, last } = parts();
    expect(first.classList.contains("magicx-aia-segment--editing")).toBe(true);
    expect(last.classList.contains("magicx-aia-segment--editing")).toBe(false);
  });

  it("does nothing when plain text is tapped", () => {
    // A click on plain text targets the editor element itself.
    tap(parts().input);
    expect(instance.getState().editingParam).toBeNull();
  });

  it("does not start re-edit when a drag-select ends on a chip", () => {
    const { first, last } = parts();
    document
      .getSelection()
      ?.setBaseAndExtent(first.firstChild as Node, 1, last.firstChild as Node, 3);
    tap(last);
    expect(instance.getState().editingParam).toBeNull();
  });

  it("still starts re-edit when a collapsed caret lands inside a chip", () => {
    placeCaret(parts().last.firstChild as Node, 3);
    expect(instance.getState().editingParam?.id).toBe("p2");
  });

  it("stops listening for taps after destroy", () => {
    const { first } = parts();
    instance.destroy();
    tap(first);
    expect(instance.getState().editingParam).toBeNull();
  });
});
