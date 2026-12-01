import { plainTextLength, setCursorOffset } from "./cursorUtils";
import { activeElementFor, getCaretFor, getSelectionFor } from "./roots";

/** A device whose main pointer is a finger: its keyboard is on screen, over the page. */
export const TOUCH_PRIMARY_QUERY = "(hover: none) and (pointer: coarse)";

/**
 * The one answer to "is this a touch-primary device?": the held-open panel
 * and the focus rule after a pick both ask here, so they cannot disagree.
 * Its answer is live, so a device that changes its main pointer is followed.
 * An engine that cannot say (no `matchMedia`, or one that throws, as some
 * embedded webviews do) is not touch: everything then behaves as on a desktop.
 */
export function isTouchPrimary(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const matchMedia = window.matchMedia;
    if (typeof matchMedia !== "function") return false;
    // Asked on every store notification (the held-open panel), so the list is
    // made once and its live `matches` read from then on. A replaced
    // `window.matchMedia` (a polyfill installed late, a test's mock) gets a
    // new list.
    if (touchList?.source !== matchMedia) {
      touchList = { source: matchMedia, list: window.matchMedia(TOUCH_PRIMARY_QUERY) };
    }
    return touchList.list.matches === true;
  } catch {
    return false;
  }
}

/**
 * The widget holds the keyboard: focus is in the editor, or in the location
 * search field the dropdown draws.
 */
function widgetHoldsKeyboard(input: HTMLElement): boolean {
  const active = activeElementFor(input);
  return active === input || Boolean(active?.closest("[data-aia-location]"));
}

/**
 * Take the selection out of an editor that does not hold focus. The editor is
 * rebuilt when a pick lands, and a rebuild collapses a selection left inside
 * it to the front of the text. `selectionchange` would then report the caret
 * at 0, and the dropdown, which opens only with the caret at the end, would
 * close under a shopper who never moved it.
 */
export function dropCaretIn(editor: HTMLElement): void {
  const caret = getCaretFor(editor);
  if (caret && editor.contains(caret.node)) getSelectionFor(editor)?.removeAllRanges();
}

let touchList: { source: unknown; list: MediaQueryList } | null = null;

/** `focusInputOnSelect`: whether a pick puts focus in the field. */
export type FocusInputOnSelect = "auto" | "always" | "never";

/**
 * Resolve `focusInputOnSelect`. `"auto"` (the default) focuses the field
 * where the pointer hovers and not on a touch-primary device, whose keyboard
 * would come up over the next question's options.
 */
export function focusesInputOnSelect(mode: FocusInputOnSelect | undefined): boolean {
  if (mode === "always") return true;
  if (mode === "never") return false;
  return !isTouchPrimary();
}

/**
 * Where focus goes once a picked option has become a chip. Shared by the
 * three Tier 1 editors (vanilla `renderInput`, React
 * `useContentEditableEditor`, Angular `aiaEditorHost`).
 *
 * With `refocus` (see `focusesInputOnSelect`) the editor takes focus and the
 * caret goes to `offset`, right after the new chip. Without it the editor is
 * left as it is: a tapped pick has already had its field blurred by the core,
 * so the keyboard is away and stays away. No caret is placed either, since
 * setting a selection inside a contentEditable focuses it (Chrome). An editor
 * that still holds focus was answered from the keyboard (Enter on an option),
 * which the shopper is using: it keeps focus and gets its caret.
 */
export function settlePickFocus(input: HTMLElement, offset: number, refocus: boolean): void {
  if (!refocus && !widgetHoldsKeyboard(input)) {
    dropCaretIn(input);
    return;
  }
  input.focus();
  setCursorOffset(input, offset);
}

/**
 * Focus the editor for a click on its wrapper. On a touch-primary device an
 * editor that held no caret gets it at the end of the text: after a pick that left
 * the keyboard away the editor has none (see `dropCaretIn`), and a bare
 * `focus()` on a contentEditable puts it at the start. A tap on the text
 * itself has already placed the caret by the time the click arrives, and
 * keeps it.
 */
export function focusEditorFromTap(input: HTMLElement): void {
  const caret = getCaretFor(input);
  const hadCaret = caret !== null && input.contains(caret.node);
  input.focus();
  if (!hadCaret && isTouchPrimary()) setCursorOffset(input, plainTextLength(input));
}
