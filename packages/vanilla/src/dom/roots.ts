/**
 * Root resolution for a widget that may be mounted inside a shadow root.
 *
 * Everything the SDK touches outside its own subtree — the stylesheet it
 * injects, the selection it reads, the option elements it looks up by id —
 * belongs to a *root*, and that root is the document only when the widget is
 * mounted in the light DOM. Inside a shadow root the document is the wrong
 * root: its stylesheets don't reach the shadow tree, `document.getElementById`
 * can't see shadow content at all, and (in WebKit) `document.getSelection()`
 * retargets its anchor to the host, which silently destroys caret positioning.
 *
 * So: never reach for `document` directly. Resolve the root from a node the
 * widget owns, and ask that.
 */

/** A root that can own stylesheets, a selection and ids: document or shadow root. */
export type WidgetRoot = Document | ShadowRoot;

/**
 * `getSelection()` is on `Document` in every engine and on `ShadowRoot` in
 * Chromium only. WebKit and Firefox have no `ShadowRoot.getSelection()`.
 */
interface RootWithSelection {
  getSelection?: () => Selection | null;
}

/** `getElementById` comes from `NonElementParentNode` — `Document` and `DocumentFragment`. */
interface RootWithGetElementById {
  getElementById?: (id: string) => HTMLElement | null;
}

function isWidgetRoot(node: Node): node is Node & WidgetRoot {
  if (node.nodeType === Node.DOCUMENT_NODE) return true;
  // A ShadowRoot is a DocumentFragment with a host; a plain fragment (a
  // detached node's root) is neither, and its owner document is the right
  // answer for it.
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && "host" in node;
}

/**
 * The document or shadow root that owns `node`.
 *
 * Falls back to the owning document for a detached node (whose `getRootNode()`
 * is a bare element or fragment) and for DOM shims without `getRootNode`.
 */
export function rootOf(node: Node): WidgetRoot {
  const root = typeof node.getRootNode === "function" ? node.getRootNode() : null;
  if (root && isWidgetRoot(root)) return root;
  return node.ownerDocument ?? (node as unknown as Document);
}

/**
 * The focused element as seen from `node`'s root. Inside a shadow root
 * `document.activeElement` is the host, never the element inside it, so any
 * "does this element have focus?" check must ask the element's own root.
 * Null when focus is outside that root.
 */
export function activeElementFor(node: Node): Element | null {
  return rootOf(node).activeElement ?? null;
}

/** The document owning `node`, whichever root it lives under. */
export function documentOf(node: Node): Document {
  return node.ownerDocument ?? (node as unknown as Document);
}

/**
 * `Selection.getComposedRanges()` (Safari 17+, Chrome 137+, Firefox 141+):
 * the selection's boundaries *inside* the listed shadow roots, where the
 * document selection's own `anchorNode` / `getRangeAt()` are retargeted to the
 * host. Safari 17–18 shipped the original signature, which took the shadow
 * roots as rest parameters; the current one takes an options object.
 */
interface SelectionWithComposedRanges {
  getComposedRanges?: (
    ...args: [{ shadowRoots: ShadowRoot[] }] | ShadowRoot[]
  ) => ArrayLike<StaticRange>;
}

/**
 * A selection boundary as it sits inside the widget's own tree.
 *
 * `node` / `offset` are the selection's anchor (its start, where the anchor is
 * not readable — see `getCaretFor`), so for a collapsed selection they are the
 * caret. Offsets follow the DOM's convention: a character index in a text node,
 * a child index in an element.
 */
export interface CaretPosition {
  node: Node;
  offset: number;
  collapsed: boolean;
}

function isShadowRoot(root: WidgetRoot): root is ShadowRoot {
  return root.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
}

/**
 * The shadow root `node` lives in when that root has no `Selection` of its
 * own and the document's has to stand in for it — WebKit and Firefox. Null
 * in the light DOM and in Chromium, whose shadow roots own a `Selection`.
 */
function documentOwnedShadowRoot(node: Node): ShadowRoot | null {
  const root = rootOf(node);
  if (!isShadowRoot(root)) return null;
  if (typeof (root as RootWithSelection).getSelection === "function") return null;
  return root;
}

/**
 * The shadow root whose selection has to be read *through* the document's
 * `getComposedRanges()`, or null when `node`'s root reports its selection
 * directly (or the engine has no way to see through it at all).
 *
 * That is WebKit, which gives a shadow root no `Selection` of its own and
 * retargets the document selection's anchor to the shadow host — the caret
 * then reads as "not in the editor" and every caret restore is skipped, which
 * is how typing into a shadow-mounted editor came out reversed in Safari.
 * Chromium's shadow roots own a `Selection` and never come through here;
 * neither does the light DOM.
 */
function composedRoot(node: Node): ShadowRoot | null {
  const root = documentOwnedShadowRoot(node);
  if (!root) return null;
  const selection = documentOf(node).getSelection?.() as
    | (Selection & SelectionWithComposedRanges)
    | null
    | undefined;
  if (!selection || typeof selection.getComposedRanges !== "function") return null;
  return root;
}

function composedRange(selection: Selection, root: ShadowRoot): StaticRange | null {
  const sel = selection as Selection & Required<SelectionWithComposedRanges>;
  let ranges: ArrayLike<StaticRange>;
  try {
    ranges = sel.getComposedRanges({ shadowRoots: [root] });
  } catch {
    // Safari 17–18: the options object is not a ShadowRoot, so the rest-
    // parameter form throws — ask it the way it expects.
    ranges = sel.getComposedRanges(root);
  }
  return ranges.length > 0 ? ranges[0] : null;
}

/**
 * The `Selection` object that owns `node`'s tree — for *writing*.
 *
 * Chromium gives each shadow root its own `Selection`; WebKit and Firefox have
 * only the document's. Firefox's reports a shadow-tree caret directly; WebKit's
 * reports it retargeted to the host and drops `addRange()` into a shadow tree.
 * So a `Selection` from here is safe to mutate through `setCaretFor`, but its
 * `anchorNode` / `getRangeAt()` are not safe to read inside a shadow root —
 * read through `getCaretFor` / `getSelectionRangeFor`.
 */
export function getSelectionFor(node: Node): Selection | null {
  const root = rootOf(node);
  const selection = (root as RootWithSelection).getSelection?.();
  if (selection) return selection;
  return documentOf(node).getSelection?.() ?? null;
}

/**
 * The selection's anchor as it sits inside `node`'s tree, or null when there
 * is no selection.
 *
 * Reads the shadow root's own `Selection` where the engine has one (Chromium),
 * the document's where it reports shadow content directly (light DOM, Firefox)
 * and `getComposedRanges()` where the document's retargets to the host
 * (WebKit). The composed range has no anchor/focus, only start/end, so there
 * the start is reported — the same point for a collapsed selection, which is
 * every caret.
 *
 * The node can still be outside `node`'s subtree (the caret is elsewhere on
 * the page, or in a shadow root the engine can only report as its host);
 * callers check containment as they always have.
 */
export function getCaretFor(node: Node): CaretPosition | null {
  const sel = getSelectionFor(node);
  if (!sel || sel.rangeCount === 0) return null;
  const shadow = composedRoot(node);
  if (shadow) {
    const range = composedRange(sel, shadow);
    if (!range) return null;
    return {
      node: range.startContainer,
      offset: range.startOffset,
      collapsed:
        range.startContainer === range.endContainer && range.startOffset === range.endOffset,
    };
  }
  if (!sel.anchorNode) return null;
  return { node: sel.anchorNode, offset: sel.anchorOffset, collapsed: sel.isCollapsed };
}

/**
 * The selection's first range as it sits inside `node`'s tree, or null when
 * there is none.
 *
 * The live `Range` itself wherever the engine reports shadow content directly;
 * inside a WebKit shadow root a fresh `Range` built from the composed
 * `StaticRange`, since the live one is retargeted to the host. Either can be
 * measured (`getBoundingClientRect`) and mutated; write it back with
 * `setCaretFor`, not `addRange`.
 */
export function getSelectionRangeFor(node: Node): Range | null {
  const sel = getSelectionFor(node);
  if (!sel || sel.rangeCount === 0) return null;
  const shadow = composedRoot(node);
  if (!shadow) return sel.getRangeAt(0);
  const composed = composedRange(sel, shadow);
  if (!composed) return null;
  const range = documentOf(node).createRange();
  range.setStart(composed.startContainer, composed.startOffset);
  range.setEnd(composed.endContainer, composed.endOffset);
  return range;
}

/**
 * Collapse the selection owning `node`'s tree to `(container, offset)`.
 *
 * `removeAllRanges()` + `addRange()` wherever the root reports its own
 * selection — the path every light-DOM and Chromium caller has always taken.
 * Inside a shadow root the document selection stands in for, WebKit silently
 * *drops* an `addRange()` whose range lives in a shadow tree (`rangeCount`
 * stays 0 — the editor is left with no caret and the next keystroke goes
 * nowhere), while `collapse()` places it; verified against WebKit 26.0 and
 * 26.6. That choice does not wait on `getComposedRanges()`: an engine that
 * can't *read* a shadow-tree caret (iOS before 17) still has to be able to
 * write one, or the end-of-text restore in `renderEditable` would be dropped
 * the same way. Returns the `Selection` written to, for callers that read the
 * caret straight back.
 */
export function setCaretFor(node: Node, container: Node, offset: number): Selection | null {
  const sel = getSelectionFor(node);
  if (!sel) return null;
  if (documentOwnedShadowRoot(node)) {
    sel.collapse(container, offset);
    return sel;
  }
  const range = documentOf(node).createRange();
  range.setStart(container, offset);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
  return sel;
}

/**
 * Look up an element by id within `node`'s root.
 *
 * `document.getElementById` cannot see into a shadow tree, so an id lookup for
 * an element the widget rendered has to start from the widget's own root.
 * `ShadowRoot` inherits `getElementById` from `DocumentFragment`.
 */
export function getElementByIdFor(node: Node | null, id: string): HTMLElement | null {
  const root: (WidgetRoot & RootWithGetElementById) | null = node
    ? rootOf(node)
    : typeof document !== "undefined"
      ? document
      : null;
  if (!root) return null;
  if (typeof root.getElementById === "function") return root.getElementById(id);
  // Defensive only: every engine the SDK targets implements
  // `NonElementParentNode.getElementById` on `ShadowRoot`. This branch is for a
  // DOM shim that doesn't — and it searches the document, which for a shadow
  // root is the wrong tree, so it will find nothing rather than the right
  // element. Callers already treat a null lookup as "fall back to the
  // configured value", which is the correct behaviour there.
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}
