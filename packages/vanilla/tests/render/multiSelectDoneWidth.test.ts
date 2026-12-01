import { afterEach, describe, expect, it, vi } from "vitest";
import { PANEL_GHOST_CLASS } from "../../src/render/ghost";
import {
  findMultiSelectDone,
  fitMultiSelectDone,
  MULTI_DONE_FIT_VAR,
} from "../../src/render/multiSelectDoneWidth";

function rect(left: number, right: number): DOMRect {
  return {
    left,
    right,
    width: right - left,
    top: 0,
    bottom: 20,
    height: 20,
    x: left,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

/** Two options whose text ends at the given right edges; Done starts at x=100. */
function mount(textRights: number[], padding = "12px") {
  const root = document.createElement("div");
  for (const right of textRights) {
    const option = document.createElement("div");
    option.setAttribute("data-aia-option", "");
    option.style.paddingLeft = padding;
    option.innerHTML = `<span class="magicx-aia-option-text">x${right}</span>`;
    root.append(option);
  }
  const button = document.createElement("button");
  root.append(button);
  document.body.append(root);
  vi.spyOn(button, "getBoundingClientRect").mockReturnValue(rect(100, 600));
  // jsdom has no layout: give Range a measurement of its text ("x260" ends at 260).
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Range) {
      return rect(130, Number(this.startContainer.textContent?.slice(1)));
    },
  });
  return { root, button };
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  document.body.innerHTML = "";
});

describe("fitMultiSelectDone", () => {
  it("sizes Done to the widest option's text plus the row's start padding", () => {
    const { root, button } = mount([180, 260]);
    fitMultiSelectDone(root, button);
    // 260 - 100 = 160, + 12px mirrored padding.
    expect(button.style.getPropertyValue(MULTI_DONE_FIT_VAR)).toBe("172px");
  });

  it("clears the width when there are no options, leaving Done full width", () => {
    const { root, button } = mount([]);
    button.style.setProperty(MULTI_DONE_FIT_VAR, "50px");
    fitMultiSelectDone(root, button);
    expect(button.style.getPropertyValue(MULTI_DONE_FIT_VAR)).toBe("");
  });

  it("does nothing without a connected button", () => {
    const { root } = mount([200]);
    expect(() => fitMultiSelectDone(root, null)).not.toThrow();
  });

  it("ignores the previous question's rows in the crossfade ghost", () => {
    const { root, button } = mount([180]);
    const ghost = document.createElement("div");
    ghost.className = PANEL_GHOST_CLASS;
    ghost.innerHTML =
      '<div data-aia-option style="padding-left:12px"><span>x900</span></div><button data-aia-multi-done></button>';
    root.prepend(ghost);
    fitMultiSelectDone(root, button);
    // Only the live 180 row counts: 180 - 100 + 12.
    expect(button.style.getPropertyValue(MULTI_DONE_FIT_VAR)).toBe("92px");
  });
});

describe("findMultiSelectDone", () => {
  it("returns the live Done button, not the ghost's copy", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div class="${PANEL_GHOST_CLASS}"><button data-aia-multi-done id="old"></button></div><button data-aia-multi-done id="live"></button>`;
    expect(findMultiSelectDone(root)?.id).toBe("live");
  });

  it("returns null when only the ghost has one", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div class="${PANEL_GHOST_CLASS}"><button data-aia-multi-done></button></div>`;
    expect(findMultiSelectDone(root)).toBeNull();
  });
});
