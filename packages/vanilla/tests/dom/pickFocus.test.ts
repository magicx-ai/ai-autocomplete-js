import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCursorOffset } from "../../src/dom/cursorUtils";
import {
  focusEditorFromTap,
  focusesInputOnSelect,
  isTouchPrimary,
  settlePickFocus,
} from "../../src/dom/pickFocus";

/**
 * Where focus goes after a pick, at the DOM level. The flows around it are in
 * AIAutocomplete.touchPick.test.ts.
 */
let touchPrimary = true;
const realMatchMedia = window.matchMedia;

function editor(text = "Black shoes ") {
  const el = document.createElement("div");
  el.setAttribute("contenteditable", "true");
  el.tabIndex = 0;
  el.textContent = text;
  document.body.appendChild(el);
  return el;
}

/** A caret left in the editor from before it lost focus. */
function leaveCaretIn(el: HTMLElement, offset: number) {
  const node = el.firstChild;
  if (!node) throw new Error("empty editor");
  document.getSelection()?.collapse(node, offset);
}

const caretIsIn = (el: HTMLElement) => {
  const selection = document.getSelection();
  return Boolean(selection && selection.rangeCount > 0 && el.contains(selection.anchorNode));
};

beforeEach(() => {
  touchPrimary = true;
  window.matchMedia = ((query: string) => ({
    // Live, as a real MediaQueryList is: the list is created once and read often.
    get matches() {
      return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
    },
    media: query,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
  document.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
});

describe("focusesInputOnSelect", () => {
  it('"auto" (and unset) focuses where the pointer hovers, not on a touch device', () => {
    expect(focusesInputOnSelect(undefined)).toBe(false);
    expect(focusesInputOnSelect("auto")).toBe(false);
    touchPrimary = false;
    expect(focusesInputOnSelect(undefined)).toBe(true);
    expect(focusesInputOnSelect("auto")).toBe(true);
  });

  it('"always" and "never" hold on every device', () => {
    expect(focusesInputOnSelect("always")).toBe(true);
    expect(focusesInputOnSelect("never")).toBe(false);
    touchPrimary = false;
    expect(focusesInputOnSelect("always")).toBe(true);
    expect(focusesInputOnSelect("never")).toBe(false);
  });
});

describe("settlePickFocus", () => {
  it("without refocus, leaves an unfocused editor unfocused and takes its stale caret out", () => {
    const el = editor();
    leaveCaretIn(el, 3);
    expect(caretIsIn(el)).toBe(true);

    settlePickFocus(el, 12, false);

    expect(document.activeElement).not.toBe(el);
    // A caret left inside would be collapsed to the front by the editor's
    // rebuild and reported as a caret move to 0, closing the dropdown.
    expect(caretIsIn(el)).toBe(false);
  });

  it("without refocus, leaves a selection elsewhere on the page alone", () => {
    const el = editor();
    const other = document.createElement("p");
    other.textContent = "page text";
    document.body.appendChild(other);
    document.getSelection()?.collapse(other.firstChild, 2);

    settlePickFocus(el, 12, false);

    expect(document.getSelection()?.anchorNode).toBe(other.firstChild);
  });

  it("without refocus, an editor that still holds focus (a keyboard pick) keeps it and gets its caret", () => {
    const el = editor();
    el.focus();

    settlePickFocus(el, 6, false);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).toBe(6);
  });

  it("without refocus, takes focus back from the location search field (a keyboard pick there)", () => {
    const el = editor();
    const field = document.createElement("div");
    field.setAttribute("data-aia-location", "");
    const search = document.createElement("input");
    field.appendChild(search);
    document.body.appendChild(field);
    search.focus();

    settlePickFocus(el, 6, false);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).toBe(6);
  });

  it("with refocus, focuses and places the caret, focused or not", () => {
    const el = editor();

    settlePickFocus(el, 6, true);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).toBe(6);
  });
});

describe("focusEditorFromTap", () => {
  it("puts the caret at the end of an editor that held none, on a touch device", () => {
    const el = editor();

    focusEditorFromTap(el);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).toBe("Black shoes ".length);
  });

  it("keeps the caret the tap already placed", () => {
    const el = editor();
    // A real tap focuses the editor and places the caret before its click
    // arrives (and jsdom resets the selection when focus() lands on an
    // unfocused contentEditable).
    el.focus();
    leaveCaretIn(el, 3);

    focusEditorFromTap(el);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).toBe(3);
  });

  it("only focuses where the pointer hovers", () => {
    touchPrimary = false;
    const el = editor();

    focusEditorFromTap(el);

    expect(document.activeElement).toBe(el);
    expect(getCursorOffset(el)).not.toBe("Black shoes ".length);
  });
});

describe("isTouchPrimary", () => {
  it("follows the media query at call time", () => {
    expect(isTouchPrimary()).toBe(true);
    touchPrimary = false;
    expect(isTouchPrimary()).toBe(false);
  });

  it("asks matchMedia once and reads the list live afterwards", () => {
    let calls = 0;
    let matches = true;
    window.matchMedia = ((query: string) => {
      calls++;
      return {
        media: query,
        get matches() {
          return matches;
        },
      };
    }) as unknown as typeof window.matchMedia;

    expect(isTouchPrimary()).toBe(true);
    matches = false;
    expect(isTouchPrimary()).toBe(false);
    expect(isTouchPrimary()).toBe(false);
    expect(calls).toBe(1);
  });

  it("asks again when window.matchMedia is replaced", () => {
    expect(isTouchPrimary()).toBe(true);
    window.matchMedia = ((query: string) => ({
      media: query,
      matches: false,
    })) as unknown as typeof window.matchMedia;
    expect(isTouchPrimary()).toBe(false);
  });

  it("is false when matchMedia is missing", () => {
    (window as { matchMedia?: unknown }).matchMedia = undefined;
    expect(isTouchPrimary()).toBe(false);
    expect(focusesInputOnSelect("auto")).toBe(true);
  });

  it("is false when matchMedia throws", () => {
    window.matchMedia = (() => {
      throw new Error("matchMedia is not supported");
    }) as unknown as typeof window.matchMedia;
    expect(isTouchPrimary()).toBe(false);
    expect(focusesInputOnSelect("auto")).toBe(true);
  });
});
