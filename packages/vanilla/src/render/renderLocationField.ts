import { activeElementFor, documentOf, getSelectionFor, getSelectionRangeFor } from "../dom/roots";
import type { LocationView } from "../location/location";
import type { UIStrings } from "../utils/uiStrings";
import { type DelegatedHandlers, delegate } from "./delegatedEvents";
import { renderLocationRows } from "./renderLocationRows";

export interface LocationFieldCallbacks {
  /** The field's text changed. See AIAutocomplete.setLocationQuery. */
  onLocationQuery: (query: string) => void;
  /** ArrowDown / ArrowUp in the field. See AIAutocomplete.moveLocationHighlight. */
  onLocationMove: (delta: number) => void;
  /**
   * Answer the pill: with the place at `index` (a tapped row), else the
   * highlighted place, else the typed text. See AIAutocomplete.commitLocation.
   */
  onLocationCommit: (index?: number) => void;
  /** The field took or let go of focus. See AIAutocomplete.setLocationFieldFocused. */
  onLocationFocusChange: (focused: boolean) => void;
}

interface FieldContext {
  view: LocationView;
  callbacks: LocationFieldCallbacks;
  /** False for the press window after an answer, as for the options grid. */
  interactive: boolean;
}

interface FieldRefs {
  input: HTMLInputElement;
  field: HTMLElement;
  results: HTMLElement;
  /** Where focus goes back to when the field is done: the input it came from. */
  returnTo: HTMLElement | null;
  /** The caret `returnTo` had when the field took focus; restored on the way back. */
  returnRange: Range | null;
  /** Set while the field hands focus back, so its own blur isn't read as leaving. */
  returning: boolean;
  /**
   * The user left the field for the input (Escape, Tab, backspacing out, or a
   * click). The field then doesn't pull focus back until the widget loses
   * focus altogether, so the input stays usable while the pill is open.
   */
  declined: boolean;
  /** Whether the widget had focus at the last render; read by the deferred `declined` reset. */
  widgetFocused: boolean;
  /** Whether the last render was a re-edit; a re-edit starting clears `declined`. */
  wasReediting: boolean;
}

const contexts = new WeakMap<HTMLElement, FieldContext>();
let fieldSeq = 0;
const refs = new WeakMap<HTMLElement, FieldRefs>();

const SEARCH_SVG =
  '<svg class="magicx-aia-location-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

/** Whether the field's input holds focus — asked of its own root, so it holds in a shadow root. */
const fieldHasFocus = (r: FieldRefs): boolean => activeElementFor(r.input) === r.input;

/** Remember the element focus came from, and its caret, so the field can hand both back. */
function rememberReturn(root: HTMLElement, r: FieldRefs): void {
  const active = activeElementFor(root);
  if (
    active instanceof HTMLElement &&
    active !== r.input &&
    active !== documentOf(root).body &&
    !root.contains(active)
  ) {
    r.returnTo = active;
    r.returnRange = null;
    if (active.isContentEditable) {
      const range = getSelectionRangeFor(active);
      if (range && active.contains(range.startContainer)) r.returnRange = range.cloneRange();
    }
  }
}

/**
 * Focus arriving without a press (Shift+Tab) records where it came from, so Escape
 * and Backspace can hand it back; a press already recorded it.
 */
function rememberKeyboardReturn(root: HTMLElement, r: FieldRefs, from: EventTarget | null): void {
  if (!(from instanceof HTMLElement) || from === r.returnTo || root.contains(from)) return;
  if (from === documentOf(root).body) return;
  r.returnTo = from;
  r.returnRange = null;
  if (from.isContentEditable) {
    const range = getSelectionRangeFor(from);
    if (range && from.contains(range.startContainer)) r.returnRange = range.cloneRange();
  }
}

/**
 * Focus `target` with its caret where it was. `focus()` on a contentEditable
 * puts the caret at its start in Chrome, so the user's next keystroke would
 * land before everything they wrote. The saved caret is used while its nodes
 * are still in the input (a re-render replaces them); otherwise the end.
 */
function focusWithCaret(target: HTMLElement, saved: Range | null): void {
  target.focus({ preventScroll: true });
  if (!target.isContentEditable) return;
  const selection = getSelectionFor(target);
  if (!selection) return;
  let range = saved;
  if (!range || !range.startContainer.isConnected || !target.contains(range.startContainer)) {
    range = documentOf(target).createRange();
    range.selectNodeContents(target);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * Taps on result rows are handled by the results container, never by
 * listeners on the rows — rows appear when a search lands, and content that
 * appears mid-tap carrying its own listeners cancels the tap on iOS (see
 * delegatedEvents.ts).
 */
const RESULT_HANDLERS: DelegatedHandlers<FieldContext> = {
  itemSelector: "[data-aia-location-row]",
  onClick: (row, ctx) => {
    if (!ctx.interactive) return;
    const root = row.closest<HTMLElement>("[data-aia-location]");
    if (root) returnFocus(root, true);
    ctx.callbacks.onLocationCommit(Number(row.dataset.aiaIndex));
  },
};

/**
 * Hand focus back to the input the field took it from. Called before an
 * answer, so the field going away never strands focus on the page body.
 */
function returnFocus(root: HTMLElement, answered = false): void {
  const r = refs.get(root);
  const ctx = contexts.get(root);
  if (!r || !ctx) return;
  // An answered field stays on screen through the press window; it must not
  // take focus back in that time, or focus is stranded when it goes.
  if (answered) r.declined = true;
  const target = r.returnTo;
  if (target?.isConnected && fieldHasFocus(r)) {
    r.returning = true;
    focusWithCaret(target, r.returnRange);
    r.returning = false;
  }
  ctx.callbacks.onLocationFocusChange(false);
}

/** Move focus into the field, telling the core first so the input's blur keeps the panel up. */
function takeFocus(root: HTMLElement): void {
  const r = refs.get(root);
  const ctx = contexts.get(root);
  if (!r || !ctx || fieldHasFocus(r)) return;
  rememberReturn(root, r);
  ctx.callbacks.onLocationFocusChange(true);
  r.input.focus({ preventScroll: true });
  // focus() can be refused (a field still hidden by the panel's transition,
  // say). The claim above would then never be released — no blur follows a
  // focus that never arrived — and the widget would count as focused forever.
  // Stop trying until the widget next gains focus: releasing the claim
  // re-renders, and a retry on every render would loop forever.
  if (!fieldHasFocus(r)) {
    r.declined = true;
    ctx.callbacks.onLocationFocusChange(false);
    return;
  }
  // A re-edit opens the field on its answer: selected, so typing replaces it.
  if (r.input.value) r.input.select();
}

function build(root: HTMLElement, strings: UIStrings): FieldRefs {
  root.className = "magicx-aia-location";
  root.setAttribute("data-aia-location", "");
  root.id = `magicx-aia-location-${++fieldSeq}`;

  const field = document.createElement("label");
  field.className = "magicx-aia-location-field";
  field.innerHTML = SEARCH_SVG;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "magicx-aia-location-input";
  input.setAttribute("data-aia-location-input", "");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("autocapitalize", "words");
  // Enter answers the pill, so mobile keyboards label it "done".
  input.setAttribute("enterkeyhint", "done");
  input.spellcheck = false;
  input.placeholder = strings.locationSearch;
  input.setAttribute("aria-label", strings.locationSearch);
  field.appendChild(input);

  const results = document.createElement("div");
  results.className = "magicx-aia-location-results";
  results.setAttribute("data-aia-location-results", "");
  results.setAttribute("aria-live", "polite");

  root.append(field, results);
  const r: FieldRefs = {
    input,
    field,
    results,
    returnTo: null,
    returnRange: null,
    returning: false,
    declined: false,
    widgetFocused: false,
    wasReediting: false,
  };

  // A press anywhere on the field (the input, its search icon, its padding —
  // the label focuses the input for all of them) must reach it: the dropdown
  // root cancels every mousedown inside it (keeping focus in the editor), so
  // this one stops there. It also claims focus before the editor's blur,
  // which would otherwise close the panel the field lives in.
  root.addEventListener("mousedown", (e) => {
    if (!(e.target instanceof Node) || !field.contains(e.target)) return;
    e.stopPropagation();
    rememberReturn(root, r);
    contexts.get(root)?.callbacks.onLocationFocusChange(true);
  });

  input.addEventListener("input", () => contexts.get(root)?.callbacks.onLocationQuery(input.value));
  input.addEventListener("focus", (e) => {
    rememberKeyboardReturn(root, r, e.relatedTarget);
    contexts.get(root)?.callbacks.onLocationFocusChange(true);
  });
  input.addEventListener("blur", () => {
    if (r.returning) return;
    r.declined = true;
    contexts.get(root)?.callbacks.onLocationFocusChange(false);
  });
  input.addEventListener("keydown", (e) => {
    const ctx = contexts.get(root);
    if (!ctx || e.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        ctx.callbacks.onLocationMove(e.key === "ArrowDown" ? 1 : -1);
        return;
      case "Enter":
        e.preventDefault();
        if (!ctx.interactive) return;
        returnFocus(root, true);
        ctx.callbacks.onLocationCommit();
        return;
      case "Escape":
        // Back to the input, the pill left as it was.
        e.preventDefault();
        e.stopPropagation();
        r.declined = true;
        returnFocus(root);
        return;
      // Tab is left to the browser. The dropdown sits before the input in
      // the DOM, so the field is the input's previous tab stop: Tab goes
      // forward to the input, Shift+Tab to whatever precedes the widget. The
      // blur marks the field declined either way.
      case "Backspace":
        // Backspacing past the start of an empty field goes back to the input.
        if (input.value !== "") return;
        e.preventDefault();
        r.declined = true;
        returnFocus(root);
        return;
    }
  });

  refs.set(root, r);
  return r;
}

/**
 * The panel closed with the field still in it (its content is left in place
 * to fade out). The field leaves the tab order, as product cards do, and the
 * user is no longer "in the input instead of the field", so a later re-edit
 * can move focus into it again.
 */
export function idleLocationField(dropdown: HTMLElement): void {
  for (const root of dropdown.querySelectorAll<HTMLElement>("[data-aia-location]")) {
    const r = refs.get(root);
    if (!r) continue;
    // Focus must not stay in a field nobody can see.
    if (fieldHasFocus(r)) returnFocus(root);
    r.declined = false;
    r.input.tabIndex = -1;
  }
}

/**
 * Renders the location search into `parent`, in place of the options grid,
 * for a location parameter that came with no options: a search field over
 * the server's location search, and the places it returned.
 *
 * Opening it leaves the caret in the input: the field takes focus when the
 * user clicks into it, and hands focus back to the input when the user
 * answers, presses Escape, or backspaces out of it. The search itself — its
 * debounce, cancellation and results — lives in the core (`locationView`).
 *
 * `view` null removes it. `inputFocused` is whether the widget has focus.
 * `reediting` is whether the user tapped a location chip to change it: the
 * field then takes focus with the answer selected, unless the user has left
 * it for the input since the widget gained focus. It never pulls focus onto a
 * page the user wasn't typing in.
 */
export function renderLocationField(
  parent: HTMLElement,
  view: LocationView | null,
  strings: UIStrings,
  callbacks: LocationFieldCallbacks,
  options: { interactive?: boolean; inputFocused?: boolean; reediting?: boolean } = {},
): void {
  // Walked rather than queried with `:scope >`: nwsapi (jsdom) misses the
  // existing field inside a shadow root, and a field rebuilt on every render
  // re-takes focus on every render — a focus loop that never ends.
  let root =
    (Array.from(parent.children).find((child) => child.hasAttribute("data-aia-location")) as
      | HTMLElement
      | undefined) ?? null;
  if (!view) {
    if (root) {
      const r = refs.get(root);
      if (r && fieldHasFocus(r)) returnFocus(root);
      root.remove();
    }
    return;
  }

  if (!root) {
    root = document.createElement("div");
    parent.appendChild(root);
  }
  const r = refs.get(root) ?? build(root, strings);
  r.input.tabIndex = 0;
  contexts.set(root, { view, callbacks, interactive: options.interactive ?? true });
  delegate(r.results, RESULT_HANDLERS, contexts.get(root) as FieldContext);
  // Rows keep their default mousedown cancelled (via the dropdown root), so a
  // tap on a result leaves focus in the field until the answer hands it back.

  // Never fight the user's caret: only an outside change (a re-edit opening
  // the field on its answer) writes the text.
  if (r.input.value !== view.query && !fieldHasFocus(r)) {
    r.input.value = view.query;
  }
  const rowId = (index: number) => `${root?.id}-row-${index}`;
  renderLocationRows(r.results, view, strings, rowId);
  if (view.highlighted >= 0 && view.highlighted < view.places.length) {
    r.input.setAttribute("aria-activedescendant", rowId(view.highlighted));
  } else {
    r.input.removeAttribute("aria-activedescendant");
  }

  // A re-edit starting clears an earlier decline: with two location questions
  // in a row the field never goes away, so a decline left over from the
  // other question would stop the tapped answer from opening. Read only
  // while the widget has focus: the renders of a click back into the input
  // can briefly drop it, and that must not count as a new re-edit.
  if (options.inputFocused) {
    const reediting = options.reediting ?? false;
    if (reediting && !r.wasReediting) r.declined = false;
    r.wasReediting = reediting;
  }

  r.widgetFocused = options.inputFocused ?? false;
  if (!options.inputFocused) {
    // Only once focus has really left the widget. Focus moving straight from
    // the field to the input (a click on it, Tab) blurs the field before
    // the input gains focus, and a render in between sees the widget
    // unfocused; resetting there made the input's focus read as "came back to
    // the widget", and the field took focus straight back. A task, not a
    // microtask: the browser runs microtasks between the blur and the focus
    // of a single click, so only a task sees where focus landed.
    const fieldRefs = r;
    setTimeout(() => {
      if (fieldRefs.widgetFocused) return;
      const returnTo = fieldRefs.returnTo;
      if (returnTo && activeElementFor(returnTo) === returnTo) return;
      fieldRefs.declined = false;
    }, 0);
  } else if (
    options.reediting &&
    !r.declined &&
    options.interactive !== false &&
    !fieldHasFocus(r)
  ) {
    // After this render, so the focus events it fires don't land mid-render.
    const target = root;
    queueMicrotask(() => {
      if (target.isConnected && !refs.get(target)?.declined) takeFocus(target);
    });
  }
}
