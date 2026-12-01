import { afterEach, describe, expect, it } from "vitest";
import {
  documentOf,
  getCaretFor,
  getElementByIdFor,
  getSelectionFor,
  getSelectionRangeFor,
  rootOf,
  setCaretFor,
} from "../../src/dom/roots";
import { WebKitDocumentSelection } from "../mocks/shadowSelection";

/**
 * The root helpers every DOM-touching path in the SDK goes through, so that a
 * widget mounted inside a shadow root asks its own root — not the document —
 * for its selection and its elements.
 */

const hosts: HTMLElement[] = [];

function shadowHost(): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  hosts.push(host);
  return { host, root: host.attachShadow({ mode: "open" }) };
}

afterEach(() => {
  for (const host of hosts.splice(0)) host.remove();
});

describe("rootOf", () => {
  it("returns the document for a light-DOM node", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    expect(rootOf(el)).toBe(document);
    el.remove();
  });

  it("returns the shadow root for a node inside one", () => {
    const { root } = shadowHost();
    const el = document.createElement("div");
    root.appendChild(el);
    expect(rootOf(el)).toBe(root);
  });

  it("falls back to the owning document for a detached node", () => {
    // `getRootNode()` on a detached subtree is a bare element, which owns
    // neither stylesheets nor a selection.
    const orphan = document.createElement("div");
    orphan.appendChild(document.createElement("span"));
    expect(rootOf(orphan.firstChild as Node)).toBe(document);
  });
});

describe("documentOf", () => {
  it("crosses the shadow boundary to the owning document", () => {
    const { root } = shadowHost();
    const el = document.createElement("div");
    root.appendChild(el);
    expect(documentOf(el)).toBe(document);
  });
});

describe("getSelectionFor", () => {
  it("uses the document's selection in the light DOM", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    expect(getSelectionFor(el)).toBe(document.getSelection());
    el.remove();
  });

  it("prefers the shadow root's own selection when the engine has one", () => {
    // Chromium and WebKit give each shadow root a `Selection`; WebKit's
    // document-level one retargets its anchor to the host, so reading that
    // would report the caret on the host instead of the text node it's in.
    const { root } = shadowHost();
    const el = document.createElement("div");
    root.appendChild(el);
    const shadowSelection = {} as Selection;
    Object.defineProperty(root, "getSelection", { value: () => shadowSelection });

    expect(getSelectionFor(el)).toBe(shadowSelection);
  });

  it("falls back to the document's selection where a shadow root has none", () => {
    // WebKit and Firefox: no `ShadowRoot.getSelection()`. Firefox's document
    // selection reports nodes inside an open shadow tree directly; WebKit's
    // retargets them to the host, which `getCaretFor` sees through.
    const { root } = shadowHost();
    const el = document.createElement("div");
    root.appendChild(el);

    expect(getSelectionFor(el)).toBe(document.getSelection());
  });
});

/** A shadow root with no selection of its own, read through a WebKit-shaped document selection. */
function webkitShadow(): {
  root: ShadowRoot;
  editor: HTMLElement;
  text: Text;
  selection: WebKitDocumentSelection;
  restore(): void;
} {
  const { root } = shadowHost();
  const editor = document.createElement("div");
  editor.textContent = "Tube";
  root.appendChild(editor);
  const selection = new WebKitDocumentSelection(root);
  const original = document.getSelection;
  document.getSelection = () => selection as unknown as Selection;
  return {
    root,
    editor,
    text: editor.firstChild as Text,
    selection,
    restore() {
      document.getSelection = original;
    },
  };
}

describe("getCaretFor", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
  });

  it("reports the document selection's anchor in the light DOM", () => {
    const el = document.createElement("div");
    el.textContent = "Tube";
    document.body.appendChild(el);
    const range = document.createRange();
    range.setStart(el.firstChild as Text, 2);
    range.collapse(true);
    document.getSelection()?.addRange(range);

    expect(getCaretFor(el)).toEqual({ node: el.firstChild, offset: 2, collapsed: true });
    el.remove();
  });

  it("reports the shadow root's own selection where the engine has one (Chromium)", () => {
    const { root } = shadowHost();
    const el = document.createElement("div");
    el.textContent = "Tube";
    root.appendChild(el);
    const own = {
      rangeCount: 1,
      anchorNode: el.firstChild,
      anchorOffset: 3,
      isCollapsed: true,
    } as unknown as Selection;
    Object.defineProperty(root, "getSelection", { value: () => own });

    expect(getCaretFor(el)).toEqual({ node: el.firstChild, offset: 3, collapsed: true });
  });

  it("reads through getComposedRanges where the document selection retargets to the host (WebKit)", () => {
    const w = webkitShadow();
    w.selection.collapse(w.text, 3);

    // What the document selection says on its own — the host's parent.
    expect(w.editor.contains(w.selection.anchorNode)).toBe(false);
    expect(getCaretFor(w.editor)).toEqual({ node: w.text, offset: 3, collapsed: true });
    w.restore();
  });

  it("reports a range selection as not collapsed", () => {
    const w = webkitShadow();
    w.selection.setBaseAndExtent(w.text, 1, w.text, 3);

    expect(getCaretFor(w.editor)).toEqual({ node: w.text, offset: 1, collapsed: false });
    w.restore();
  });

  it("falls back to the rest-parameter form of getComposedRanges (Safari 17–18)", () => {
    const w = webkitShadow();
    w.selection.signature = "legacy";
    w.selection.collapse(w.text, 1);

    expect(getCaretFor(w.editor)).toEqual({ node: w.text, offset: 1, collapsed: true });
    w.restore();
  });

  it("returns null with no selection at all", () => {
    const w = webkitShadow();
    expect(getCaretFor(w.editor)).toBeNull();
    w.restore();
  });
});

describe("getSelectionRangeFor", () => {
  it("hands back the live range where the engine reports shadow content directly", () => {
    const el = document.createElement("div");
    el.textContent = "Tube";
    document.body.appendChild(el);
    const range = document.createRange();
    range.setStart(el.firstChild as Text, 2);
    range.collapse(true);
    document.getSelection()?.addRange(range);

    expect(getSelectionRangeFor(el)).toBe(document.getSelection()?.getRangeAt(0));
    document.getSelection()?.removeAllRanges();
    el.remove();
  });

  it("builds a range inside the shadow tree from the composed range (WebKit)", () => {
    const w = webkitShadow();
    w.selection.setBaseAndExtent(w.text, 1, w.text, 3);

    const range = getSelectionRangeFor(w.editor);
    expect(range?.startContainer).toBe(w.text);
    expect(range?.startOffset).toBe(1);
    expect(range?.endOffset).toBe(3);
    expect(range?.collapsed).toBe(false);
    w.restore();
  });
});

describe("setCaretFor", () => {
  it("places the caret with addRange in the light DOM", () => {
    const el = document.createElement("div");
    el.textContent = "Tube";
    document.body.appendChild(el);

    setCaretFor(el, el.firstChild as Text, 2);

    const sel = document.getSelection();
    expect(sel?.rangeCount).toBe(1);
    expect(sel?.anchorNode).toBe(el.firstChild);
    expect(sel?.anchorOffset).toBe(2);
    sel?.removeAllRanges();
    el.remove();
  });

  it("places the caret with collapse() where addRange would be dropped (WebKit shadow root)", () => {
    const w = webkitShadow();
    // The engine's own behaviour for the path the SDK used to take:
    const dropped = document.createRange();
    dropped.setStart(w.text, 2);
    dropped.collapse(true);
    w.selection.addRange(dropped);
    expect(w.selection.rangeCount).toBe(0);

    setCaretFor(w.editor, w.text, 2);

    expect(w.selection.rangeCount).toBe(1);
    expect(getCaretFor(w.editor)).toEqual({ node: w.text, offset: 2, collapsed: true });
    w.restore();
  });
});

describe("getElementByIdFor", () => {
  it("finds an element in the shadow root that document.getElementById cannot see", () => {
    // Regression: the keyboard controller looked its own listbox up with
    // `document.getElementById`, which cannot cross a shadow boundary — the
    // live column count silently fell back to the configured value, collapsing
    // left/right navigation.
    const { root } = shadowHost();
    const listbox = document.createElement("div");
    listbox.id = ":ac-shadow:";
    root.appendChild(listbox);

    expect(document.getElementById(":ac-shadow:")).toBeNull();
    expect(getElementByIdFor(listbox, ":ac-shadow:")).toBe(listbox);
  });

  it("resolves ids in the light DOM unchanged", () => {
    const el = document.createElement("div");
    el.id = ":ac-light:";
    document.body.appendChild(el);
    expect(getElementByIdFor(el, ":ac-light:")).toBe(el);
    el.remove();
  });

  it("searches the document when there is no node to root the lookup", () => {
    const el = document.createElement("div");
    el.id = ":ac-nonode:";
    document.body.appendChild(el);
    expect(getElementByIdFor(null, ":ac-nonode:")).toBe(el);
    el.remove();
  });

  it("returns null for an id that isn't in the node's root", () => {
    const { root } = shadowHost();
    const inside = document.createElement("div");
    root.appendChild(inside);
    const outside = document.createElement("div");
    outside.id = ":ac-outside:";
    document.body.appendChild(outside);

    // A page element with the same id is not the widget's listbox.
    expect(getElementByIdFor(inside, ":ac-outside:")).toBeNull();
    outside.remove();
  });
});
