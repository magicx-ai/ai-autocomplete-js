import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { CompletedParamState } from "../../src/shared-types";

/**
 * Regression: Cmd+A collapsed onto the first chip instead of selecting the
 * input. A select-all range anchors at its deepest start position, which is the
 * text node inside the leading `<strong>` when the input begins with a chip —
 * the selectionchange handler read that anchor as "the caret landed in a chip",
 * started re-edit, and the re-edit caret park wiped the selection. Only a
 * COLLAPSED selection means the caret landed somewhere.
 */
const RESPONSE = { data: { input: [], suggestions: [], is_ready: false } };

const PARAM: CompletedParamState = {
  id: "p1",
  placeholder: "",
  parameter: "goal",
  text: "Grow revenue",
  kind: null,
  suggestionParameter: "goal",
  suggestionPlaceholder: "[goal]",
  options: [],
};

describe("renderInput — selectionchange only starts re-edit for a collapsed caret", () => {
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
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "Grow revenue next quarter",
      completedParams: [PARAM],
    });
  });

  afterEach(() => {
    instance.destroy();
    container.remove();
    vi.unstubAllGlobals();
  });

  /** The editor element plus the text node inside its leading chip. */
  const getEditorParts = (): { input: HTMLElement; chipText: Node } => {
    const input = container.querySelector<HTMLElement>("[data-aia-input]");
    const strong = input?.querySelector<HTMLElement>('strong[data-seg="completed"]');
    const chipText = strong?.firstChild;
    expect(strong?.dataset.paramId).toBe("p1");
    if (!input || !chipText) throw new Error("editor did not render the leading chip");
    return { input, chipText };
  };

  it("leaves a select-all range alone when the input starts with a chip", () => {
    const { input, chipText } = getEditorParts();
    const sel = document.getSelection();
    sel?.removeAllRanges();
    // Chrome anchors Cmd+A at the deepest start position — inside the chip.
    sel?.setBaseAndExtent(chipText, 0, input, input.childNodes.length);
    document.dispatchEvent(new Event("selectionchange"));

    expect(instance.getState().editingParam).toBeNull();
    expect(document.getSelection()?.isCollapsed).toBe(false);
  });

  it("still starts re-edit when a collapsed caret lands inside the chip", () => {
    const { chipText } = getEditorParts();
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(chipText, 2);
    range.collapse(true);
    sel?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));

    expect(instance.getState().editingParam?.id).toBe("p1");
  });
});
