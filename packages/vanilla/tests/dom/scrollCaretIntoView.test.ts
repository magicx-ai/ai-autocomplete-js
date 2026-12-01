import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCursorOffset } from "../../src/dom/cursorUtils";
import { scrollCaretIntoView } from "../../src/dom/scrollCaretIntoView";

/**
 * jsdom has no layout: every rect is zero and `scrollWidth`/`clientWidth` are
 * always 0. These specs therefore stub the geometry and assert the plumbing —
 * which container is picked, which axis moves, and by how much. The real
 * pixel behaviour is verified in a browser (see the PR description).
 */

interface RectInit {
  left: number;
  top: number;
  width: number;
  height: number;
}

function rect({ left, top, width, height }: RectInit): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

/** Give an element the layout jsdom won't compute. */
function stubBox(
  el: HTMLElement,
  box: RectInit,
  scroll: { scrollWidth: number; scrollHeight: number },
): void {
  el.getBoundingClientRect = () => rect(box);
  for (const [prop, value] of [
    ["clientWidth", box.width],
    ["clientHeight", box.height],
    ["clientLeft", 0],
    ["clientTop", 0],
    ["scrollWidth", scroll.scrollWidth],
    ["scrollHeight", scroll.scrollHeight],
  ] as const) {
    Object.defineProperty(el, prop, { value, configurable: true });
  }
  // jsdom's own scrollLeft/scrollTop are hard-wired to 0; back them with real
  // storage so a write is observable.
  let scrollLeft = 0;
  let scrollTop = 0;
  Object.defineProperty(el, "scrollLeft", {
    configurable: true,
    get: () => scrollLeft,
    set: (v: number) => {
      scrollLeft = v;
    },
  });
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = v;
    },
  });
}

/** Make the collapsed caret range measure as `box`. */
function stubCaret(box: RectInit | null): void {
  Range.prototype.getBoundingClientRect = () =>
    box ? rect(box) : rect({ left: 0, top: 0, width: 0, height: 0 });
}

// jsdom implements no Range geometry, so there is usually nothing to restore —
// remove whatever a spec installed rather than leaving `undefined` behind.
const originalRangeRect: (() => DOMRect) | undefined = Range.prototype.getBoundingClientRect;

function restoreRangeRect(): void {
  if (originalRangeRect) Range.prototype.getBoundingClientRect = originalRangeRect;
  else delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
}

/**
 * `<div class="magicx-aia">` → `<div class="magicx-aia-editor">` (the scroll
 * container) → `<div class="magicx-aia-input" contenteditable>` — the Tier 1
 * shape. Returns the editor and the editable.
 */
function buildEditor(text = "a long query that overflows"): {
  container: HTMLElement;
  editor: HTMLElement;
  input: HTMLElement;
} {
  const container = document.createElement("div");
  container.className = "magicx-aia";
  const editor = document.createElement("div");
  editor.className = "magicx-aia-editor";
  // Longhands, not the `overflow` shorthand: jsdom's cssstyle does not expand
  // shorthands, and the walk reads computed `overflow-x` / `overflow-y`.
  editor.style.overflowX = "auto";
  editor.style.overflowY = "auto";
  const input = document.createElement("div");
  input.className = "magicx-aia-input";
  input.setAttribute("contenteditable", "true");
  input.textContent = text;
  editor.appendChild(input);
  container.appendChild(editor);
  document.body.appendChild(container);
  return { container, editor, input };
}

/** Put a collapsed selection somewhere inside `input` so a range exists. */
function placeSelection(input: HTMLElement): void {
  const range = document.createRange();
  range.setStart(input.firstChild as Text, 1);
  range.collapse(true);
  const sel = document.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

describe("scrollCaretIntoView", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    restoreRangeRect();
    vi.restoreAllMocks();
  });

  it("scrolls horizontally when the caret sits past the right edge", () => {
    const { editor, input } = buildEditor();
    // Editor box spans x 0..300; content is 900 wide, so it overflows in x.
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    placeSelection(input);
    // Caret 110px past the right edge — the measured regression.
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    // 410 - 300 + 2px margin.
    expect(editor.scrollLeft).toBe(112);
    expect(editor.scrollTop).toBe(0);
  });

  it("scrolls horizontally back when the caret sits before the left edge", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 100, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    editor.scrollLeft = 500;
    placeSelection(input);
    stubCaret({ left: 60, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    // 500 - (100 - 60) - 2px margin.
    expect(editor.scrollLeft).toBe(458);
  });

  it("scrolls vertically when the caret's line is below the bottom edge", () => {
    const { editor, input } = buildEditor();
    // Five-row cap: 100px tall box over 400px of content.
    stubBox(
      editor,
      { left: 0, top: 50, width: 300, height: 100 },
      {
        scrollWidth: 300,
        scrollHeight: 400,
      },
    );
    placeSelection(input);
    stubCaret({ left: 10, top: 170, width: 0, height: 20 });

    scrollCaretIntoView(input);

    // caret bottom 190 - view bottom 150 + 2px margin.
    expect(editor.scrollTop).toBe(42);
    expect(editor.scrollLeft).toBe(0);
  });

  it("leaves a caret that is already visible alone", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 900,
        scrollHeight: 400,
      },
    );
    editor.scrollLeft = 120;
    editor.scrollTop = 30;
    placeSelection(input);
    stubCaret({ left: 150, top: 40, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(120);
    expect(editor.scrollTop).toBe(30);
  });

  it("bails on a caret with no box rather than scrolling back to the start", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 900,
        scrollHeight: 400,
      },
    );
    editor.scrollLeft = 400;
    editor.scrollTop = 80;
    placeSelection(input);
    // A range with no box reads as sitting at the viewport origin.
    stubCaret(null);

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(400);
    expect(editor.scrollTop).toBe(80);
  });

  it("does not touch the axis that does not overflow", () => {
    const { editor, input } = buildEditor();
    // Overflows vertically only; the caret is out of view on both axes.
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 300,
        scrollHeight: 400,
      },
    );
    placeSelection(input);
    stubCaret({ left: 500, top: 180, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(0);
    expect(editor.scrollTop).toBe(102);
  });

  it("skips the geometry work entirely when nothing overflows", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 300,
        scrollHeight: 100,
      },
    );
    placeSelection(input);
    const caretRect = vi.fn(() => rect({ left: 500, top: 0, width: 0, height: 20 }));
    Range.prototype.getBoundingClientRect = caretRect;

    scrollCaretIntoView(input);

    // The caret is never even measured when there is no box to scroll.
    expect(caretRect).not.toHaveBeenCalled();
    expect(editor.scrollLeft).toBe(0);
    expect(editor.scrollTop).toBe(0);
  });

  it("never scrolls past the widget's own container", () => {
    const { container, editor, input } = buildEditor();
    const page = document.createElement("div");
    page.style.overflowX = "auto";
    page.style.overflowY = "auto";
    stubBox(
      page,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 2000,
        scrollHeight: 2000,
      },
    );
    document.body.appendChild(page);
    page.appendChild(container);
    // Nothing inside the widget scrolls: the editor fits its content and the
    // widget container is not a scroll box.
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 300,
        scrollHeight: 100,
      },
    );
    stubBox(
      container,
      { left: 0, top: 0, width: 300, height: 100 },
      {
        scrollWidth: 300,
        scrollHeight: 100,
      },
    );
    placeSelection(input);
    stubCaret({ left: 900, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(page.scrollLeft).toBe(0);
    expect(page.scrollTop).toBe(0);
  });

  it("finds a scroll container the consumer put around the editable", () => {
    // Tier 2 / Tier 3: no `magicx-aia` container, consumer owns the box.
    const outer = document.createElement("div");
    outer.style.overflowX = "auto";
    outer.style.overflowY = "auto";
    const input = document.createElement("div");
    input.setAttribute("contenteditable", "true");
    input.textContent = "a long query that overflows";
    outer.appendChild(input);
    document.body.appendChild(outer);
    stubBox(
      outer,
      { left: 0, top: 0, width: 200, height: 40 },
      {
        scrollWidth: 800,
        scrollHeight: 40,
      },
    );
    placeSelection(input);
    stubCaret({ left: 260, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(outer.scrollLeft).toBe(62);
  });

  it("ignores an overflowing ancestor that cannot scroll", () => {
    const { container, editor, input } = buildEditor();
    // The editable itself overflows but is `overflow: visible` — the editor
    // above it is the real scroll container.
    input.style.overflowX = "visible";
    input.style.overflowY = "visible";
    stubBox(
      input,
      { left: 0, top: 0, width: 900, height: 40 },
      {
        scrollWidth: 1800,
        scrollHeight: 40,
      },
    );
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    stubBox(
      container,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 300,
        scrollHeight: 40,
      },
    );
    placeSelection(input);
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(input.scrollLeft).toBe(0);
    expect(editor.scrollLeft).toBe(112);
  });

  it("corrects both axes when the caret is out of view on each", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 50, width: 300, height: 100 },
      {
        scrollWidth: 900,
        scrollHeight: 400,
      },
    );
    placeSelection(input);
    stubCaret({ left: 410, top: 170, width: 0, height: 20 });

    scrollCaretIntoView(input);

    // 410 - 300 + 2, and 190 - 150 + 2.
    expect(editor.scrollLeft).toBe(112);
    expect(editor.scrollTop).toBe(42);
  });

  it("scrolls an `overflow: hidden` box — no scrollbar, but scriptable offsets", () => {
    // The wrapper above the editor is `overflow: hidden` in all three
    // packages. Nothing inside the widget can currently overflow past the
    // editor, but a Tier 2/3 consumer's box can — and the browser scrolls a
    // hidden box to reveal the caret too, so this stays in the walk on
    // purpose. Pinned so dropping "hidden" from `isScrollableOverflow` is a
    // deliberate change rather than a silent one.
    const { editor, input } = buildEditor();
    editor.style.overflowX = "hidden";
    editor.style.overflowY = "hidden";
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    placeSelection(input);
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(112);
  });

  it("leaves a selection that spans a range alone", () => {
    // Only a collapsed caret is chased: scrolling to one end of a drag
    // selection would fight the user mid-gesture.
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    editor.scrollLeft = 300;
    const range = document.createRange();
    range.setStart(input.firstChild as Text, 1);
    range.setEnd(input.firstChild as Text, 5);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(300);
  });

  it("ignores a selection that sits outside the editable", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    editor.scrollLeft = 300;
    const outside = document.createElement("p");
    outside.textContent = "elsewhere on the page";
    document.body.appendChild(outside);
    const range = document.createRange();
    range.setStart(outside.firstChild as Text, 2);
    range.collapse(true);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(300);
  });

  it("stops at the editor, never the `overflow: hidden` wrapper above it", () => {
    // The production nesting is four deep — `.magicx-aia` >
    // `.magicx-aia-input-wrapper` > `.magicx-aia-editor` > `.magicx-aia-input`
    // — and the wrapper is `overflow: hidden` in all three packages
    // (styles.css, AIAutocomplete.module.css, ai-autocomplete.component.css).
    // Scrolling it would displace the row with no way for the user to scroll
    // back, and it is unreachable only because the editor is the nearer
    // ancestor and the walk returns on first match. Pinned here so a CSS
    // change that lets the wrapper overflow fails loudly instead of quietly
    // shifting the input.
    const container = document.createElement("div");
    container.className = "magicx-aia";
    const wrapper = document.createElement("div");
    wrapper.className = "magicx-aia-input-wrapper";
    wrapper.style.overflowX = "hidden";
    wrapper.style.overflowY = "hidden";
    const editor = document.createElement("div");
    editor.className = "magicx-aia-editor";
    editor.style.overflowX = "auto";
    editor.style.overflowY = "auto";
    const input = document.createElement("div");
    input.className = "magicx-aia-input";
    input.setAttribute("contenteditable", "true");
    input.textContent = "a long query that overflows";
    editor.appendChild(input);
    wrapper.appendChild(editor);
    container.appendChild(wrapper);
    document.body.appendChild(container);

    // Both boxes overflow horizontally. The editor is nearer, so it wins.
    stubBox(
      wrapper,
      { left: 0, top: 0, width: 300, height: 44 },
      {
        scrollWidth: 900,
        scrollHeight: 44,
      },
    );
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    placeSelection(input);
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    scrollCaretIntoView(input);

    expect(editor.scrollLeft).toBe(112);
    expect(wrapper.scrollLeft).toBe(0);
  });
});

describe("setCursorOffset — scroll-to-caret plumbing", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    restoreRangeRect();
  });

  it("scrolls the caret into view after placing it", () => {
    const { editor, input } = buildEditor();
    stubBox(
      editor,
      { left: 0, top: 0, width: 300, height: 40 },
      {
        scrollWidth: 900,
        scrollHeight: 40,
      },
    );
    stubCaret({ left: 410, top: 0, width: 0, height: 20 });

    setCursorOffset(input, 10);

    expect(document.getSelection()?.anchorOffset).toBe(10);
    expect(editor.scrollLeft).toBe(112);
  });
});
