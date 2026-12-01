/**
 * Plain-text caret utilities for contentEditable elements.
 *
 * Offsets are measured in plain-text characters that come from the editable
 * region only — subtrees inside `[contenteditable="false"]` (e.g. pills)
 * contribute zero characters. Callers can think in string offsets without
 * touching DOM Ranges directly.
 */

import { documentOf, getCaretFor, rootOf, setCaretFor } from "./roots";
import { scrollCaretIntoView } from "./scrollCaretIntoView";

const NON_EDITABLE_SELECTOR = '[contenteditable="false"]';
/** A completed/identified param rendered as a chip (see renderEditable.ts). */
const CHIP_SELECTOR = "strong[data-param-id]";

interface GraphemeSegmenter {
  segment(input: string): Iterable<{ index: number; segment: string }>;
}

let segmenter: GraphemeSegmenter | null | undefined;
function getGraphemeSegmenter(): GraphemeSegmenter | null {
  if (segmenter !== undefined) return segmenter;
  // Intl.Segmenter is ES2022; lib target is ES2020. Access via globalThis to
  // avoid a hard compile dependency on the newer lib.
  const Segmenter = (globalThis as { Intl: typeof Intl & { Segmenter?: unknown } }).Intl
    .Segmenter as undefined | (new (locale?: string, options?: object) => GraphemeSegmenter);
  if (!Segmenter) {
    segmenter = null;
    return null;
  }
  try {
    segmenter = new Segmenter(undefined, { granularity: "grapheme" });
  } catch {
    segmenter = null;
  }
  return segmenter ?? null;
}

function isInsideNonEditable(node: Node, root: HTMLElement): boolean {
  let n: Node | null = node;
  while (n && n !== root) {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      if (el.matches(NON_EDITABLE_SELECTOR)) return true;
    }
    n = n.parentNode;
  }
  return false;
}

function createTextWalker(root: HTMLElement): TreeWalker {
  return documentOf(root).createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isInsideNonEditable(node, root) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
}

export function extractPlainText(root: HTMLElement): string {
  const walker = createTextWalker(root);
  let out = "";
  let node = walker.nextNode() as Text | null;
  while (node) {
    out += node.data;
    node = walker.nextNode() as Text | null;
  }
  return out;
}

export function plainTextLength(root: HTMLElement): number {
  const walker = createTextWalker(root);
  let total = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    total += node.data.length;
    node = walker.nextNode() as Text | null;
  }
  return total;
}

/**
 * Read the current caret offset (in plain-text characters) within `root`.
 * Returns null when no selection is anchored inside `root`.
 */
export function getCursorOffset(root: HTMLElement): number | null {
  const caret = getCaretFor(root);
  if (!caret) return null;
  const anchorNode = caret.node;
  const anchorOffset = caret.offset;
  if (!root.contains(anchorNode)) return null;

  // When the anchor is the editable itself (or an element child), interpret
  // anchorOffset as a child index and sum text lengths up to that child.
  if (anchorNode.nodeType === Node.ELEMENT_NODE) {
    const el = anchorNode as Element;
    if (isInsideNonEditable(el, root) && el !== root) return null;
    let offset = 0;
    for (let i = 0; i < anchorOffset && i < el.childNodes.length; i++) {
      offset += plainTextLengthOfSubtree(el.childNodes[i], root);
    }
    // Add lengths of previous siblings + ancestors up to root.
    return offset + offsetBeforeNode(el, root);
  }

  if (anchorNode.nodeType !== Node.TEXT_NODE) return null;
  if (isInsideNonEditable(anchorNode, root)) return null;

  return offsetBeforeNode(anchorNode, root) + anchorOffset;
}

function plainTextLengthOfSubtree(node: Node, root: HTMLElement): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return isInsideNonEditable(node, root) ? 0 : (node as Text).data.length;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return 0;
  const el = node as HTMLElement;
  if (el.matches(NON_EDITABLE_SELECTOR)) return 0;
  let total = 0;
  for (const child of Array.from(el.childNodes)) {
    total += plainTextLengthOfSubtree(child, root);
  }
  return total;
}

function offsetBeforeNode(target: Node, root: HTMLElement): number {
  const walker = createTextWalker(root);
  let total = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (node === target) return total;
    // If target is an ancestor element of this text node, we've already passed it.
    if (target.nodeType === Node.ELEMENT_NODE && (target as Element).contains(node)) {
      return total;
    }
    total += node.data.length;
    node = walker.nextNode() as Text | null;
  }
  return total;
}

/**
 * Set the caret at the given plain-text offset within `root`.
 *
 * Boundary policy: when the offset falls at the seam between text nodes, the
 * caret is placed at the START of the *following* text node so newly typed
 * characters do not inherit a preceding `<strong>`'s bold styling. When the
 * caret would land at the trailing edge of a text node inside a `<strong>`
 * with no following text node, we use `setStartAfter(strong)` so the caret
 * sits OUTSIDE the bold subtree — otherwise a caret at the end of a strong's
 * text is still "inside" the strong, which would falsely trigger re-edit mode.
 *
 * Also scrolls the caret back into view (see `scrollCaretIntoView`) — this is
 * the single caret-placement choke point, and a scripted caret move does not
 * get the browser's own scroll-to-caret behaviour.
 */
export function setCursorOffset(root: HTMLElement, offset: number): void {
  const doc = documentOf(root);
  const clamped = Math.max(0, Math.min(offset, plainTextLength(root)));
  const walker = createTextWalker(root);
  let cumulative = 0;
  let target: Text | null = null;
  let targetOffset = 0;
  let node = walker.nextNode() as Text | null;
  let lastNode: Text | null = null;

  while (node) {
    const len = node.data.length;
    if (clamped < cumulative + len) {
      target = node;
      targetOffset = clamped - cumulative;
      break;
    }
    if (clamped === cumulative + len) {
      const next = walker.nextNode() as Text | null;
      if (next) {
        // Prefer the start of the following text node so the caret sits past
        // any preceding `<strong>` boundary.
        target = next;
        targetOffset = 0;
      } else {
        target = node;
        targetOffset = len;
      }
      break;
    }
    cumulative += len;
    lastNode = node;
    node = walker.nextNode() as Text | null;
  }

  const range = doc.createRange();
  if (target) {
    // Boundary policy: the caret must never land at the leading or trailing
    // edge of a `<strong>`'s text node — visually it sits AT the boundary
    // but the DOM anchor is still INSIDE the strong, which would falsely
    // trigger re-edit mode. Hop OUT of the strong at those boundaries.
    const strongParent = target.parentElement?.closest<HTMLElement>('strong[data-seg="completed"]');
    if (strongParent && strongParent !== root && root.contains(strongParent)) {
      if (targetOffset === 0) {
        range.setStartBefore(strongParent);
      } else if (targetOffset === target.data.length) {
        range.setStartAfter(strongParent);
      } else {
        range.setStart(target, targetOffset);
      }
    } else {
      range.setStart(target, targetOffset);
    }
  } else if (lastNode) {
    range.setStart(lastNode, lastNode.data.length);
  } else {
    range.setStart(root, 0);
  }
  range.collapse(true);
  // Written through the root-aware setter: `addRange` is silently dropped by
  // WebKit's document selection for a range inside a shadow tree.
  if (!setCaretFor(root, range.startContainer, range.startOffset)) return;
  // Read the caret straight back: an engine that answers with a different
  // position than the one just set has canonicalized it, and the side of a
  // chip boundary the policy above chose is no longer readable from the DOM.
  recordChipBoundary(root, range, clamped);

  // The browser scrolls a scroll container to the caret as the user types, but
  // not when the caret is moved by script — do it ourselves, for every caller.
  scrollCaretIntoView(root);
}

/** The chip enclosing `node`, or null when it sits outside every chip in `root`. */
function chipContaining(node: Node | null, root: HTMLElement): HTMLElement | null {
  if (!node || !root.contains(node)) return null;
  const start = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  const chip = start?.closest<HTMLElement>(CHIP_SELECTOR) ?? null;
  // `closest` walks past the editable into the consumer's markup; a chip found
  // out there belongs to someone else.
  return chip && root.contains(chip) ? chip : null;
}

/**
 * Record a caret the SDK placed OUTSIDE a chip that the engine reports from
 * INSIDE it, as `"<offset>:<chipId>"` on the editable.
 *
 * Chromium answers a shadow root's own `Selection` from the *canonicalized*
 * caret position rather than the one that was set, and the canonical form of
 * "immediately after a chip" is "at the end of the chip's own text node". So
 * the boundary policy above — hop out of the `<strong>` so the caret reads as
 * outside it — is simply not observable inside a shadow root: every position at
 * a chip's edge reads back as a position within the chip, which the
 * `selectionchange` reader would otherwise take for a tap on the chip and
 * answer with re-edit. (Verified in Chromium 149 against a contentEditable in
 * an open shadow root; `document.getSelection()` is no help either — it
 * retargets the anchor to the host.)
 *
 * The light DOM reads back exactly what was set, so nothing is ever recorded
 * there and that path keeps the DOM position as its only source of truth.
 */
function recordChipBoundary(root: HTMLElement, range: Range, offset: number): void {
  const reported = chipContaining(getCaretFor(root)?.node ?? null, root);
  if (reported && reported !== chipContaining(range.startContainer, root)) {
    root.dataset.aiaCaretEscapedChip = `${offset}:${reported.dataset.paramId}`;
    return;
  }
  delete root.dataset.aiaCaretEscapedChip;
}

/**
 * True when the engine reports the caret inside chip `chipId`, but the SDK put
 * it there on purpose *outside* that chip's boundary — see `recordChipBoundary`.
 *
 * Callers asking "is the caret in a chip?" from the DOM anchor must consult
 * this, or they will read the SDK's own caret park as a tap on the chip.
 *
 * Only ever true inside a shadow root, and only at the exact offset the SDK
 * last parked at: a caret anywhere else in the chip — which is every ordinary
 * tap on one — still reads as inside it.
 */
export function caretEscapedChip(root: HTMLElement, chipId: string): boolean {
  const record = root.dataset.aiaCaretEscapedChip;
  if (!record) return false;
  const offset = getCursorOffset(root);
  return offset !== null && record === `${offset}:${chipId}`;
}

/**
 * Whether `root` is the element with focus in its own tree — the shadow root's
 * `activeElement` inside one, since the document's retargets to the host.
 */
export function hasFocusWithinRoot(root: HTMLElement): boolean {
  return rootOf(root).activeElement === root;
}

/**
 * The chip a tap or click landed on, or null.
 *
 * Re-edit otherwise starts only from `selectionchange`, i.e. from wherever
 * the browser put the caret — which on touch devices is frequently not the
 * chip the finger was on. iOS Safari snaps a tap's caret to a word boundary
 * and, on the tap that focuses the field, commonly parks it at the end of the
 * text: inside the last chip when the input ends with one. The event target
 * is the element actually hit, so a tap anywhere on the chip, edges and
 * padding included, selects it.
 *
 * Both chip kinds report, matching the selectionchange path: the core decides
 * what a tap means (a completed param re-opens its options, an identified date
 * opens the calendar, anything else is inert).
 *
 * Returns null when the gesture left a range selection (a drag-select that
 * ends on a chip is a selection, not a tap).
 */
export function chipIdFromTap(root: HTMLElement, target: EventTarget | null): string | null {
  if (!target || (target as Node).nodeType === undefined) return null;
  const node = target as Node;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  // The chip's remove "×" is not the chip: a press on it removes, never opens.
  if (el?.closest("[data-aia-chip-remove]")) return null;
  const chip = el?.closest<HTMLElement>(CHIP_SELECTOR);
  if (!chip || !root.contains(chip)) return null;
  const caret = getCaretFor(root);
  if (caret && !caret.collapsed) return null;
  return chip.dataset.paramId ?? null;
}

/**
 * After a tap on a chip, make sure the caret is on that chip.
 *
 * The browser may have put the tap's caret somewhere else entirely (see
 * `chipIdFromTap`). Left there, the next `selectionchange` reads it as the
 * caret leaving the chip — or entering a different one — and closes or
 * redirects what the tap just opened. A caret already within the chip's
 * bounds (edges included) is left alone; otherwise it moves to the chip's
 * start, which every edit range includes.
 */
export function keepCaretOnChip(root: HTMLElement, paramId: string): void {
  let chip: HTMLElement | null = null;
  for (const el of root.querySelectorAll<HTMLElement>(CHIP_SELECTOR)) {
    if (el.dataset.paramId === paramId) {
      chip = el;
      break;
    }
  }
  if (!chip) return;
  const start = offsetBeforeNode(chip, root);
  const end = start + plainTextLengthOfSubtree(chip, root);
  const caret = getCursorOffset(root);
  if (caret != null && caret >= start && caret <= end) return;
  setCursorOffset(root, start);
}

/**
 * True when the caret offset equals the editable's plain-text length —
 * meaning the only content to the right is non-editable (e.g. trailing pills).
 */
export function cursorIsAtEnd(root: HTMLElement): boolean {
  const offset = getCursorOffset(root);
  if (offset == null) return false;
  return offset >= plainTextLength(root);
}

/**
 * Step back one grapheme from a plain-text offset, falling back to one UTF-16
 * code unit when Intl.Segmenter is unavailable. Used by Backspace handling so
 * emoji and combining marks are deleted as a single user-perceived character.
 */
export function previousGraphemeBoundary(text: string, offset: number): number {
  if (offset <= 0) return 0;
  const seg = getGraphemeSegmenter();
  if (!seg) return offset - 1;
  const slice = text.slice(0, offset);
  let last = 0;
  for (const { index } of seg.segment(slice)) {
    if (index < offset) last = index;
  }
  return last;
}
