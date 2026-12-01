import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chipIdFromTap, getCursorOffset, keepCaretOnChip } from "../../src/dom/cursorUtils";

/**
 * Tap handling for chips. The editor renders params as `<strong
 * data-param-id>` runs; these decide when a tap means "the user chose this
 * chip", independently of where the browser put the caret, and keep the caret
 * on the chip the tap chose.
 */
describe("completed-chip hit-testing", () => {
  let root: HTMLElement;
  let first: HTMLElement;
  let last: HTMLElement;

  beforeEach(() => {
    root = document.createElement("div");
    root.innerHTML =
      '<strong data-seg="completed" data-param-id="p1">Shoes</strong> for ' +
      '<strong data-seg="identified" data-param-id="i1">men</strong> ' +
      '<strong data-seg="completed" data-param-id="p2">running</strong>';
    document.body.appendChild(root);
    const chips = root.querySelectorAll<HTMLElement>('strong[data-seg="completed"]');
    first = chips[0];
    last = chips[1];
  });

  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    root.remove();
  });

  const placeCaret = (node: Node, offset: number) => {
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    sel?.addRange(range);
  };

  describe("chipIdFromTap", () => {
    it("returns the chip when the tap targets the chip element", () => {
      expect(chipIdFromTap(root, first)).toBe("p1");
    });

    it("returns the chip when the tap targets the chip's text node", () => {
      expect(chipIdFromTap(root, last.firstChild)).toBe("p2");
    });

    it("returns the tapped chip regardless of where the caret ended up", () => {
      placeCaret(last.firstChild as Node, "running".length);
      expect(chipIdFromTap(root, first)).toBe("p1");
    });

    it("ignores taps on plain text and the root", () => {
      expect(chipIdFromTap(root, first.nextSibling)).toBeNull();
      expect(chipIdFromTap(root, root)).toBeNull();
    });

    // Matches the selectionchange path: both chip kinds report, and the core
    // decides what a tap on each means.
    it("reports identified chips too", () => {
      const identified = root.querySelector('strong[data-seg="identified"]');
      expect(chipIdFromTap(root, identified)).toBe("i1");
    });

    it("ignores a null or non-node target", () => {
      expect(chipIdFromTap(root, null)).toBeNull();
      expect(chipIdFromTap(root, window)).toBeNull();
    });

    it("ignores a chip outside the root", () => {
      const outside = document.createElement("strong");
      outside.dataset.seg = "completed";
      outside.dataset.paramId = "x";
      document.body.appendChild(outside);
      expect(chipIdFromTap(root, outside)).toBeNull();
      outside.remove();
    });

    it("ignores a drag-select that ends on a chip", () => {
      const sel = document.getSelection();
      sel?.removeAllRanges();
      sel?.setBaseAndExtent(first.firstChild as Node, 1, last.firstChild as Node, 3);
      expect(chipIdFromTap(root, last)).toBeNull();
    });
  });

  describe("keepCaretOnChip", () => {
    // "Shoes for men running": p1 = [0,5], i1 = [10,13], p2 = [14,21].
    it("moves a caret parked in another chip onto the tapped chip's start", () => {
      placeCaret(last.firstChild as Node, "running".length);
      keepCaretOnChip(root, "p1");
      expect(getCursorOffset(root)).toBe(0);
    });

    it("moves a caret in plain text onto the tapped chip's start", () => {
      placeCaret(first.nextSibling as Node, 2);
      keepCaretOnChip(root, "p2");
      expect(getCursorOffset(root)).toBe("Shoes for men ".length);
    });

    it("leaves a caret already inside the tapped chip where it is", () => {
      placeCaret(last.firstChild as Node, 3);
      keepCaretOnChip(root, "p2");
      expect(getCursorOffset(root)).toBe("Shoes for men ".length + 3);
    });

    it("leaves a caret on the tapped chip's trailing edge where it is", () => {
      placeCaret(last.firstChild as Node, "running".length);
      keepCaretOnChip(root, "p2");
      expect(getCursorOffset(root)).toBe("Shoes for men running".length);
    });

    it("places a caret when there is no selection", () => {
      document.getSelection()?.removeAllRanges();
      keepCaretOnChip(root, "p1");
      expect(getCursorOffset(root)).toBe(0);
    });

    it("does nothing for an unknown chip", () => {
      placeCaret(first.nextSibling as Node, 2);
      keepCaretOnChip(root, "nope");
      expect(getCursorOffset(root)).toBe("Shoes".length + 2);
    });
  });
});
