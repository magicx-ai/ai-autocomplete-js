/**
 * A stand-in for the `Selection` a shadow root owns, which jsdom has no
 * equivalent of.
 *
 * jsdom implements the shadow DOM *tree* but not its selection scoping: there
 * is no `ShadowRoot.getSelection()`, and `document.getSelection().addRange()`
 * silently drops a range whose nodes live in a shadow tree (`rangeCount` stays
 * 0), so without this there is no caret in a shadow root to assert about at
 * all. Only the members the SDK reads and writes are implemented.
 *
 * It also reproduces the one behaviour that makes shadow-root carets differ
 * from light-DOM ones, and which the SDK has to work around: Chromium answers
 * a shadow root's own selection from the *canonicalized* caret position, not
 * the position that was set. See `canonicalize` below.
 */

/**
 * Chromium's canonicalization of a caret position, as read back from a shadow
 * root's own `Selection`. Measured in Chromium 149 against a contentEditable
 * in an open shadow root holding `<strong>Summarize</strong> sales`:
 *
 * | set                          | read back                   |
 * |------------------------------|-----------------------------|
 * | `(div, 1)` — after the chip  | `(#text "Summarize", 9)`    |
 * | `(div, 0)` — before the chip | `(#text "Summarize", 0)`    |
 * | `(#text " sales", 0)`        | `(#text "Summarize", 9)`    |
 * | `(#text " sales", 3)`        | `(#text " sales", 3)`       |
 * | `(#text "Summarize", 4)`     | `(#text "Summarize", 4)`    |
 *
 * So: a position strictly inside a text node is already canonical; every other
 * position collapses onto the end of the nearest preceding text node, or the
 * start of the following one when there is no preceding one. The *document's*
 * selection does not do this — which is exactly why the SDK's
 * `setStartAfter(strong)` boundary is observable in the light DOM and is not
 * inside a shadow root, and why every position at a chip's edge reads back
 * from within the chip there.
 */
function canonicalize(container: Node, offset: number): { node: Node; offset: number } {
  if (container.nodeType === Node.TEXT_NODE && offset > 0) return { node: container, offset };

  const doc = container.ownerDocument ?? document;
  const point = doc.createRange();
  point.setStart(container, offset);
  point.collapse(true);

  const walker = doc.createTreeWalker(container.getRootNode(), NodeFilter.SHOW_TEXT);
  let preceding: Text | null = null;
  let following: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    // An empty text node has no visible position to collapse onto.
    if (text.data.length === 0) continue;
    if (point.comparePoint(text, text.data.length) <= 0) preceding = text;
    else if (!following) following = text;
  }

  if (preceding) return { node: preceding, offset: preceding.data.length };
  if (following) return { node: following, offset: 0 };
  return { node: container, offset };
}

export class ShadowSelection {
  private ranges: Range[] = [];
  get rangeCount() {
    return this.ranges.length;
  }
  get anchorNode(): Node | null {
    return this.ranges[0]?.startContainer ?? null;
  }
  get anchorOffset(): number {
    return this.ranges[0]?.startOffset ?? 0;
  }
  get isCollapsed(): boolean {
    return this.ranges[0]?.collapsed ?? true;
  }
  getRangeAt(index: number): Range {
    return this.ranges[index];
  }
  removeAllRanges(): void {
    this.ranges = [];
  }
  addRange(range: Range): void {
    if (!range.collapsed) {
      this.ranges = [range];
      return;
    }
    const { node, offset } = canonicalize(range.startContainer, range.startOffset);
    const stored = (range.startContainer.ownerDocument ?? document).createRange();
    stored.setStart(node, offset);
    stored.collapse(true);
    this.ranges = [stored];
  }
}

export interface ShadowMount {
  host: HTMLElement;
  root: ShadowRoot;
  container: HTMLElement;
  selection: ShadowSelection;
}

/** A host in the document with an open shadow root and a container to mount into. */
export function mountPoint(): ShadowMount {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const selection = new ShadowSelection();
  Object.defineProperty(root, "getSelection", { value: () => selection, configurable: true });
  const container = document.createElement("div");
  root.appendChild(container);
  return { host, root, container, selection };
}

/**
 * A stand-in for WebKit's *document* `Selection` as a shadow-mounted editor
 * sees it. WebKit gives a shadow root no `getSelection()` of its own, so the
 * SDK is left with the document's — which owns the caret but reports it
 * retargeted: `anchorNode` is the shadow host (or `<body>`), `getRangeAt(0)`
 * is a range on the host, and `addRange()` with a range inside a shadow tree
 * is silently dropped (`rangeCount` stays 0). Only `collapse()` /
 * `setBaseAndExtent()` write into the shadow tree, and only
 * `getComposedRanges({ shadowRoots })` reads back out of it. Measured against
 * WebKit 26.0 and 26.6 (Playwright builds 2215 and 2359).
 *
 * The range is a live jsdom `Range`, so it collapses to the front of the
 * editor when the editor's children are replaced — exactly as the browser's
 * does, which is the step that turned "Tube" into "ebuT".
 */
export class WebKitDocumentSelection {
  private range: Range | null = null;
  /** Whether the `getComposedRanges` call takes the options object (current) or rest parameters (Safari 17–18). */
  signature: "options" | "legacy" = "options";

  /**
   * @param composedRanges false emulates an engine with no
   * `getComposedRanges()` at all (iOS before 17): the retargeting and the
   * dropped `addRange()` stay, and there is no way to read through them.
   */
  constructor(
    private readonly root: ShadowRoot,
    { composedRanges = true }: { composedRanges?: boolean } = {},
  ) {
    if (!composedRanges) {
      Object.defineProperty(this, "getComposedRanges", { value: undefined });
    }
  }

  private inShadow(node: Node): boolean {
    return node.getRootNode() === this.root;
  }
  private retargeted(): { node: Node; offset: number } | null {
    if (!this.range) return null;
    const { startContainer, startOffset } = this.range;
    if (!this.inShadow(startContainer)) return { node: startContainer, offset: startOffset };
    // WebKit reports the host's parent (typically <body>) at the host's index.
    const host = this.root.host;
    const parent = host.parentNode ?? host;
    return { node: parent, offset: Array.prototype.indexOf.call(parent.childNodes, host) };
  }

  get rangeCount(): number {
    return this.range ? 1 : 0;
  }
  get anchorNode(): Node | null {
    return this.retargeted()?.node ?? null;
  }
  get anchorOffset(): number {
    return this.retargeted()?.offset ?? 0;
  }
  get isCollapsed(): boolean {
    return this.range?.collapsed ?? true;
  }
  getRangeAt(index: number): Range {
    const at = this.retargeted();
    if (index !== 0 || !at) throw new DOMException("index out of range", "IndexSizeError");
    const range = document.createRange();
    range.setStart(at.node, at.offset);
    range.collapse(true);
    return range;
  }
  removeAllRanges(): void {
    this.range = null;
  }
  addRange(range: Range): void {
    if (this.inShadow(range.startContainer)) return; // dropped, as WebKit does
    this.range = range;
  }
  collapse(node: Node, offset: number): void {
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    this.range = range;
  }
  setBaseAndExtent(anchor: Node, anchorOffset: number, focus: Node, focusOffset: number): void {
    const range = document.createRange();
    range.setStart(anchor, anchorOffset);
    range.setEnd(focus, focusOffset);
    this.range = range;
  }
  getComposedRanges(...args: unknown[]): StaticRange[] {
    const first = args[0];
    let roots: ShadowRoot[];
    if (this.signature === "legacy") {
      // Rest parameters: anything that isn't a ShadowRoot is a TypeError, as
      // WebIDL conversion makes it in Safari 17–18.
      for (const arg of args) {
        if (!(arg instanceof ShadowRoot)) throw new TypeError("Argument is not a ShadowRoot");
      }
      roots = args as ShadowRoot[];
    } else {
      roots = (first as { shadowRoots?: ShadowRoot[] } | undefined)?.shadowRoots ?? [];
    }
    if (!this.range) return [];
    const { startContainer, startOffset, endContainer, endOffset } = this.range;
    const visible = !this.inShadow(startContainer) || roots.includes(this.root);
    if (visible) {
      return [new StaticRange({ startContainer, startOffset, endContainer, endOffset })];
    }
    const at = this.retargeted() as { node: Node; offset: number };
    return [
      new StaticRange({
        startContainer: at.node,
        startOffset: at.offset,
        endContainer: at.node,
        endOffset: at.offset,
      }),
    ];
  }
  /** The live range as the engine holds it — where the next keystroke lands. */
  liveRange(): Range | null {
    return this.range;
  }
}

export interface WebKitShadowMount {
  host: HTMLElement;
  root: ShadowRoot;
  container: HTMLElement;
  selection: WebKitDocumentSelection;
  /** Restore `document.getSelection` and remove the host. */
  cleanup(): void;
}

/**
 * A host with an open shadow root that has NO `getSelection()` of its own,
 * with `document.getSelection()` answering with a `WebKitDocumentSelection`
 * for the duration — the shape a shadow-mounted widget meets in Safari.
 */
export function mountPointWebKit(options: { composedRanges?: boolean } = {}): WebKitShadowMount {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const selection = new WebKitDocumentSelection(root, options);
  const original = document.getSelection;
  document.getSelection = () => selection as unknown as Selection;
  const container = document.createElement("div");
  root.appendChild(container);
  return {
    host,
    root,
    container,
    selection,
    cleanup() {
      document.getSelection = original;
      host.remove();
    },
  };
}
