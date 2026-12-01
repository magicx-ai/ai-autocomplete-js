import { dateSelectionFor } from "../date/dateSelection";
import { dropdownPillsFor } from "../derive/dropdownPills";
import { attachChipRemove } from "../dom/chipRemove";
import {
  caretEscapedChip,
  chipIdFromTap,
  extractPlainText,
  getCursorOffset,
  keepCaretOnChip,
  setCursorOffset,
} from "../dom/cursorUtils";
import { watchEditorHeight } from "../dom/editorHeight";
import {
  type FocusInputOnSelect,
  focusEditorFromTap,
  focusesInputOnSelect,
  settlePickFocus,
} from "../dom/pickFocus";
import { documentOf, getCaretFor, getSelectionRangeFor, setCaretFor } from "../dom/roots";
import type {
  AutocompleteResult,
  ProductImageFallback,
  ProductsLayout,
  Suggestion,
} from "../shared-types";
import type { Store } from "../state";
import type { CoreState } from "../types";
import { identifiedParamLabel } from "../utils/paramType";
import {
  editingSuggestion,
  withoutTraditionalAutocomplete,
} from "../utils/traditionalAutocompleteSuggestion";
import { type UIStrings, uiStringsFor } from "../utils/uiStrings";
import { setBusy } from "./busyState";
import { createDropdown, renderDropdown } from "./renderDropdown";
import { renderEditableContent } from "./renderEditable";
import { clearPills, renderPills } from "./renderPills";
import { createSubmitButton } from "./renderSubmitButton";
import { startingHintOptions } from "./startingHint";

interface RenderInputOptions {
  strings?: UIStrings;
  store: Store<CoreState>;
  listboxId: string;
  pillPlacement: "inline" | "dropdown" | "hidden";
  /** Whether the dropdown's pill bar ends in the "skip" trailing button. */
  showSkipButton: boolean;
  /** Whether option rows draw their `icon_svg`. Default: true. */
  showOptionIcons?: boolean;
  /** Whether option rows draw their `image_url` as a thumbnail. Default: true. */
  showOptionImages?: boolean;
  /** Whether option rows show their `item_count`. Default: true. */
  showOptionCounts?: boolean;
  /** How the product strip lays its cards out. Default: "row". */
  productsLayout?: ProductsLayout;
  productImageFallback?: ProductImageFallback;
  /** Whether product cards draw the vendor line above the title. Default: true. */
  showProductVendor?: boolean;
  /** Set when the integration adds to cart: each card that is not sold out draws a cart button. */
  addProductToCart?: (product: import("../shared-types").Product) => Promise<void>;
  /** Whether completed chips draw the icon of the option that answered them. Default: true. */
  showChipIcons?: boolean;
  /** Whether completed chips draw the picture of the option that answered them. Default: true. */
  showChipImages?: boolean;
  /** Whether chips (completed and identified) end in a faint "×" that removes them. Default: false. */
  showChipRemove?: boolean;
  /** Whether a pick puts focus in the editor. See `CoreOptions.focusInputOnSelect`. */
  focusInputOnSelect?: FocusInputOnSelect;
  /** Which side of the input the dropdown opens on. Default: "below". */
  optionsPosition?: "above" | "below";
  autoFocus?: boolean;
  /** Submit dispatcher, present while something listens for a submit. `submit` is what calls it. */
  onSubmit?: (result: AutocompleteResult) => boolean;
  /**
   * Runs the submit as Enter does: ends the typed word, hands the result to
   * the submit handlers (after the answer to it arrived, with
   * `awaitAnswerOnSubmit`), then resets if they all completed. Does nothing
   * while a submit is in progress.
   */
  submit?: () => void;
  submitButton?: HTMLElement | null;
  /** End the dropdown in a full-width "See all results" button that submits. Default: false. */
  seeAllResults?: boolean;
  selectOption: (
    option: import("../shared-types").SuggestionOption,
    how?: import("../utils/multiSelectTap").SelectOptionOptions,
  ) => void;
  setActivePill: (index: number) => void;
  /** Skip the active pill — the dropdown's skip button routes here. */
  skipActivePill: () => void;
  selectProduct: (product: import("../shared-types").Product) => void;
  showPreviousMonth: () => void;
  showNextMonth: () => void;
  /** Turn the time wheel. See AIAutocomplete.setTime. */
  setTime: (minutes: number) => void;
  /** The time wheel's Done. See AIAutocomplete.commitTime. */
  commitTime: () => void;
  commitMultiSelect: () => void;
  /** The location field's text. See AIAutocomplete.setLocationQuery. */
  setLocationQuery: (query: string) => void;
  /** ArrowDown / ArrowUp in the location field. See AIAutocomplete.moveLocationHighlight. */
  moveLocationHighlight: (delta: number) => void;
  /** Answer the location pill. See AIAutocomplete.commitLocation. */
  commitLocation: (index?: number) => void;
  /** The location field took or let go of focus. See AIAutocomplete.setLocationFieldFocused. */
  setLocationFieldFocused: (focused: boolean) => void;
  handleKeyDown: (e: KeyboardEvent) => void;
  handleChange: (value: string) => void;
  /** The text while an IME composes. See AIAutocomplete.handleCompositionText. */
  handleCompositionText: (value: string) => void;
  /** Re-edit entry: triggered when caret enters a bold completed param. */
  startEditingParam: (paramId: string) => void;
  /** The chip's "×" was tapped. See AIAutocomplete.removeParam. */
  removeParam: (paramId: string) => void;
  /** Re-edit caret-tracking after an input event (extends edit tail). */
  handleCaretAfterInput: (offset: number | null) => void;
  /** Re-edit caret-tracking on selection-only moves (may exit edit mode). */
  handleCaretMove: (offset: number | null) => void;
  /** Re-edit beforeinput intercept: replace the editing range atomically. */
  replaceEditingRange: (replacement: string) => boolean;
}

export interface DOMRefs {
  input: HTMLDivElement;
  /** Non-editable inline pill list rendered as a sibling of the editable. */
  inlinePillContainer: HTMLSpanElement;
  dropdown: HTMLElement;
  /** The default built-in button when no `submitButton` was provided. Null when consumer passed `null` or a custom element. */
  submitButton: HTMLButtonElement | null;
  /**
   * Whatever submits on a click: the built-in button, or the element the
   * consumer passed as `submitButton`. Null when they passed `null`.
   */
  submitTarget: HTMLElement | null;
  /** Aborts all listeners attached during buildDOM. */
  abort: AbortController;
  /** Attaches or detaches the chips' "×" listeners: on with `showChipRemove` or while a chip empties the search. */
  syncChipRemove: (hasBlockingChips: boolean) => void;
}

/** Whether a click on a submit control has something to submit. */
function canSubmitFrom(opts: Pick<RenderInputOptions, "store" | "onSubmit">): boolean {
  const state = opts.store.get();
  return (!!state.text || state.completedParams.length > 0) && !!opts.onSubmit;
}

function supportsPlaintextOnly(): boolean {
  const probe = document.createElement("div");
  probe.setAttribute("contenteditable", "plaintext-only");
  return probe.contentEditable === "plaintext-only";
}

/**
 * Toggles `data-aia-pill-wrapped` on the pill list container when it has
 * wrapped to its own line (no preceding text on the same line). CSS uses the
 * attribute to drop the 8px left margin — that margin would otherwise appear
 * as a stray indent at the start of the wrapped line.
 *
 * Wrap detection compares the inner pill row's top with the editor's bottom.
 * If the pill row sits on (or above) the editor's last line, it's NOT
 * wrapped — keep the margin. This holds whether the editor has typed text or
 * just a placeholder; the placeholder still occupies the editor's line box,
 * so pills sitting alongside it should retain the visible gap.
 */
function measurePillWrap(input: HTMLElement, container: HTMLElement): void {
  const inner = container.firstElementChild as HTMLElement | null;
  if (!inner) {
    container.removeAttribute("data-aia-pill-wrapped");
    return;
  }
  const cRect = inner.getBoundingClientRect();
  const eRect = input.getBoundingClientRect();
  const wrapped = cRect.top >= eRect.bottom - 2;
  if (wrapped) container.setAttribute("data-aia-pill-wrapped", "");
  else container.removeAttribute("data-aia-pill-wrapped");
}

export function buildDOM(container: HTMLElement, opts: RenderInputOptions): DOMRefs {
  const { listboxId } = opts;

  const dropdown = createDropdown(listboxId);
  container.appendChild(dropdown);

  const inputWrapper = document.createElement("div");
  inputWrapper.className = "magicx-aia-input-wrapper";
  // One of the two roots the consumer-isolation reset in appearance.css scopes
  // to (the dropdown is the other).
  inputWrapper.setAttribute("data-aia-input-wrapper", "");
  container.appendChild(inputWrapper);

  const editor = document.createElement("div");
  editor.className = "magicx-aia-editor";
  editor.setAttribute("data-aia-editor", "");
  inputWrapper.appendChild(editor);

  const input = document.createElement("div");
  input.className = "magicx-aia-input";
  input.setAttribute("data-aia-input", "");
  input.setAttribute("contenteditable", supportsPlaintextOnly() ? "plaintext-only" : "true");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-haspopup", "listbox");
  input.setAttribute("aria-controls", listboxId);
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("spellcheck", "true");
  input.setAttribute("enterkeyhint", "send");
  editor.appendChild(input);

  // Pills sit as a sibling of the editable — they're never inside a
  // contentEditable subtree, so there's no risk of them becoming part of the
  // typing surface. Layout (CSS) keeps them visually adjacent to the text.
  const inlinePillContainer = document.createElement("span");
  inlinePillContainer.className = "magicx-aia-pill-list-container";
  inlinePillContainer.setAttribute("data-aia-pill-list-container", "");
  editor.appendChild(inlinePillContainer);

  let submitButton: HTMLButtonElement | null = null;
  let submitTarget: HTMLElement | null = null;
  if (opts.submitButton === undefined) {
    submitButton = createSubmitButton(opts.strings);
    inputWrapper.appendChild(submitButton);
    submitTarget = submitButton;
  } else if (opts.submitButton !== null) {
    submitTarget = opts.submitButton;
    if (!submitTarget.hasAttribute("data-aia-submit")) {
      submitTarget.setAttribute("data-aia-submit", "");
    }
    // The consumer's element: the isolation reset leaves it and its subtree to
    // the consumer's own stylesheet.
    submitTarget.setAttribute("data-aia-submit-slot", "");
    inputWrapper.appendChild(submitTarget);
  }

  const abort = new AbortController();
  const { signal } = abort;

  let composing = false;
  // Tracks when an input event has just fired so the immediately-following
  // selectionchange knows to extend the edit tail rather than treat the
  // caret move as a navigation event.
  let lastInputAt = 0;

  const readValue = () => {
    const raw = extractPlainText(input);
    const shouldCapitalize = raw.length > 0 && raw[0] !== raw[0].toUpperCase();
    return shouldCapitalize ? raw[0].toUpperCase() + raw.slice(1) : raw;
  };

  const fireInput = () => opts.handleChange(readValue());

  const findEnclosingParamId = (): string | null => {
    const anchor = getCaretFor(input)?.node ?? null;
    if (!anchor || !input.contains(anchor)) return null;
    const startEl =
      anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
    // Both chip kinds report here. The core decides what a tap means — a
    // completed param re-opens its options, an identified date opens the
    // calendar, anything else is inert — so this stays a pure "what was
    // tapped" lookup rather than encoding the rule three times over.
    const strong = startEl?.closest<HTMLElement>("strong[data-param-id]");
    const paramId = strong?.dataset.paramId ?? null;
    // Inside a shadow root the engine reports the caret from the canonicalized
    // position, and the canonical form of "just outside a chip" is a position
    // within the chip's own text — so the caret the SDK parks at a chip's edge
    // (after promoting typed text, after a pick) reads here as a tap on that
    // chip. `caretEscapedChip` is that park's receipt; without it, promoting
    // exactly-typed text drops straight into re-editing what it just completed.
    if (paramId && caretEscapedChip(input, paramId)) return null;
    return paramId;
  };

  inputWrapper.addEventListener(
    "click",
    (e) => {
      // Clicking a pill button should activate the pill, not steal focus.
      if ((e.target as HTMLElement | null)?.closest("[data-aia-pill]")) return;
      // Tapping a location chip re-opens the location field, which takes focus
      // during the tap; the click that ends the tap must not take it back.
      const active = (input.getRootNode() as Document | ShadowRoot).activeElement;
      if (active?.closest("[data-aia-location]")) return;
      focusEditorFromTap(input);
    },
    { signal },
  );

  // The chips' "×": delegated on the editable, shared with the React and
  // Angular editors. Listening only while the option is on or a chip that
  // empties the search draws one: the listeners include a non-passive touchstart.
  let detachChipRemove: (() => void) | null = null;
  const syncChipRemove = (hasBlockingChips: boolean) => {
    const on = (opts.showChipRemove ?? false) || hasBlockingChips;
    if (on === (detachChipRemove !== null)) return;
    detachChipRemove?.();
    detachChipRemove = on ? attachChipRemove(input, (id) => opts.removeParam(id)) : null;
  };
  syncChipRemove(false);
  signal.addEventListener("abort", () => {
    detachChipRemove?.();
    detachChipRemove = null;
  });

  input.addEventListener(
    "input",
    () => {
      // While composing, the core only previews the text.
      if (composing) {
        opts.handleCompositionText(readValue());
        return;
      }
      lastInputAt = performance.now();
      fireInput();
      // After typing, extend the edit tail to the new caret position so the
      // user can keep typing past the param's original end without exiting.
      opts.handleCaretAfterInput(getCursorOffset(input));
    },
    { signal },
  );

  // selectionchange fires on the document (Selection API doesn't bubble to
  // elements). Filter to selections anchored inside our editor, then route
  // the caret state into the core. A short cooldown after `input` events
  // avoids treating the post-typing caret position as a "move" that would
  // exit edit mode.
  //
  // The document stays the listener target inside a shadow root: the event is
  // dispatched at the document only — not composed, not bubbling out of the
  // shadow root, and not dispatched at the shadow root at all (verified in
  // Chromium against a contenteditable in an open shadow root). Only the
  // *reading* of the selection has to be root-aware, which `getCaretFor`
  // handles.
  const doc = documentOf(input);
  doc.addEventListener(
    "selectionchange",
    () => {
      const caret = getCaretFor(input);
      if (!caret || !input.contains(caret.node)) return;
      // Only a COLLAPSED selection means "the caret landed in a chip". A range
      // selection (Cmd+A, shift-arrow, drag) anchors at its start, which lands
      // inside the first `<strong>` whenever the input begins with a chip —
      // starting re-edit there parks the caret on that chip and destroys the
      // user's selection.
      const enclosing = caret.collapsed ? findEnclosingParamId() : null;
      const editState = opts.store.get();
      // Either kind counts as "already open on this chip" — without the
      // identified id here, every caret tick inside a date span would re-enter
      // the pick it is already in.
      const editingId = editState.editingParam?.id ?? editState.editingIdentified?.id ?? null;
      if (enclosing && enclosing !== editingId) {
        opts.startEditingParam(enclosing);
        return;
      }
      if (performance.now() - lastInputAt < 50) {
        // Just-typed: caret move handled by handleCaretAfterInput above.
        return;
      }
      opts.handleCaretMove(getCursorOffset(input));
    },
    { signal },
  );

  // A tap on a chip opens *that* chip. The selectionchange path above can't be
  // relied on for this: touch browsers place the caret where they see fit (iOS
  // snaps it to a word boundary, and the focusing tap often parks it at the
  // end of the text — inside the last chip when the input ends with one,
  // which opens the wrong param). The click target is the element actually
  // hit, so it overrides whatever the caret did; `keepCaretOnChip` then pulls
  // a stray caret onto the tapped chip so the next selectionchange doesn't
  // close or redirect what the tap opened.
  input.addEventListener(
    "click",
    (e) => {
      const id = chipIdFromTap(input, e.target);
      if (!id) return;
      opts.startEditingParam(id);
      keepCaretOnChip(input, id);
    },
    { signal },
  );

  input.addEventListener(
    "compositionstart",
    () => {
      composing = true;
      input.setAttribute("data-aia-composing", "true");
    },
    { signal },
  );
  input.addEventListener(
    "compositionend",
    () => {
      composing = false;
      input.removeAttribute("data-aia-composing");
      fireInput();
    },
    { signal },
  );

  input.addEventListener(
    "beforeinput",
    (e) => {
      const inputEvent = e as InputEvent;
      const t = inputEvent.inputType;
      if (t === "insertParagraph" || t === "insertLineBreak" || t === "insertFromDrop") {
        e.preventDefault();
        return;
      }
      // Re-edit mode atomic-replace: while the edited param's `<strong>` is
      // still in the DOM, swap the whole thing for whatever the user is
      // about to insert (or empty, for deletes). Without this, typing or
      // backspace would land inside the bold span instead of replacing it.
      if (t.startsWith("insert") || t.startsWith("delete")) {
        const replacement = t.startsWith("delete") ? "" : (inputEvent.data ?? "");
        if (opts.replaceEditingRange(replacement)) {
          e.preventDefault();
        }
      }
    },
    { signal },
  );

  input.addEventListener(
    "paste",
    (e) => {
      e.preventDefault();
      const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\r?\n/g, " ");
      if (!text) return;
      const doc = documentOf(input);
      const range = getSelectionRangeFor(input);
      if (!range || !input.contains(range.startContainer)) return;
      range.deleteContents();
      const node = doc.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node);
      setCaretFor(input, range.startContainer, range.startOffset);
      fireInput();
    },
    { signal },
  );

  input.addEventListener("keydown", (e) => opts.handleKeyDown(e), { signal });

  input.addEventListener("focus", () => opts.store.set({ isFocused: true }), { signal });
  input.addEventListener("blur", () => opts.store.set({ isFocused: false }), { signal });

  if (submitTarget) {
    submitTarget.addEventListener(
      "click",
      (e) => {
        if (!canSubmitFrom(opts)) return;
        e.stopPropagation();
        opts.submit?.();
      },
      { signal },
    );
  }

  if (opts.autoFocus !== false) {
    input.focus();
    // Focusing an empty contentEditable doesn't always create a selection
    // Range, so no caret blinks until the user clicks. Place a collapsed caret
    // at the start so the field is visibly ready immediately.
    const caret = getCaretFor(input);
    if (!caret || !input.contains(caret.node)) setCaretFor(input, input, 0);
  }

  // Width changes on the editor (window resize, container resize) can flip
  // whether the inline pill list still fits on the editor's last line. Re-run
  // the measurement so the margin attribute stays in sync without typing.
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => measurePillWrap(input, inlinePillContainer));
    ro.observe(input);
    abort.signal.addEventListener("abort", () => ro.disconnect(), { once: true });
  }
  // A new line opens smoothly rather than popping in (dom/editorHeight.ts).
  const stopGrowing = watchEditorHeight(editor);
  abort.signal.addEventListener("abort", stopGrowing, { once: true });

  return {
    input,
    inlinePillContainer,
    dropdown,
    submitButton,
    submitTarget,
    abort,
    syncChipRemove,
  };
}

export function updateDOM(refs: DOMRefs, state: CoreState, opts: RenderInputOptions) {
  const { input, inlinePillContainer, dropdown, submitButton } = refs;
  const { pillPlacement, setActivePill, selectOption, store } = opts;
  refs.syncChipRemove(state.blockingChips.length > 0);

  input.setAttribute("aria-expanded", String(state.isDropdownOpen));
  const activeDescendant =
    state.activeDropdownIndex >= 0 ? `${opts.listboxId}-option-${state.activeDropdownIndex}` : "";
  if (activeDescendant) {
    input.setAttribute("aria-activedescendant", activeDescendant);
  } else {
    input.removeAttribute("aria-activedescendant");
  }

  if (submitButton) {
    const strings = opts.strings ?? uiStringsFor();
    if (submitButton.getAttribute("aria-label") !== strings.submit) {
      submitButton.setAttribute("aria-label", strings.submit);
    }
    const icon = submitButton.querySelector("svg");
    if (icon && icon.getAttribute("aria-label") !== strings.submit) {
      icon.setAttribute("aria-label", strings.submit);
    }
    const canSubmit = !!state.text || state.completedParams.length > 0;
    submitButton.disabled = !canSubmit;
    // Done: the request is complete, and the button says so (styles.css).
    submitButton.toggleAttribute("data-aia-ready", canSubmit && state.isReady);
  }
  // While a submit is in progress the arrow gives way to a spinner. The
  // button stays enabled, so focus stays where it is; a press is ignored. A
  // button the consumer supplied is marked the same way: its presses are
  // ignored too, and the attribute is what its own stylesheet shows that from.
  if (refs.submitTarget) setBusy(refs.submitTarget, "data-aia-submit-state", state.isSubmitting);

  // Detect a fresh option selection BEFORE renderEditableContent mutates the
  // dataset. `newParamId` is set by selectOption() each time a suggestion
  // becomes a completed param. We compare against the last id the DOM saw so
  // the focus/caret jump only fires once per selection (not on every render
  // during the 650ms shimmer window).
  const previousParamId = input.dataset.newParamId ?? "";
  const justSelected = state.newParamId !== null && state.newParamId !== previousParamId;

  renderEditableContent({
    input,
    segments: state.segments,
    newParamId: state.newParamId,
    editingParamId: state.editingParam?.id ?? null,
    placeholderText: state.placeholderText,
    isFocused: state.isFocused,
    showChipIcons: opts.showChipIcons ?? true,
    showChipImages: opts.showChipImages ?? true,
    hintOptions: pillPlacement === "inline" ? [] : startingHintOptions(state.actionableSuggestions),
    showChipRemove: opts.showChipRemove ?? false,
    blockingParamIds: state.blockingChips.map((chip) => chip.paramId),
  });

  if (pillPlacement === "inline") {
    const inlineLoading = state.isLoading && !state.editingParam && !state.inSelectionAnimation;
    const inlinePills = withoutTraditionalAutocomplete(state.actionableSuggestions);
    if (inlineLoading || inlinePills.length > 0) {
      renderPills(
        inlinePillContainer,
        inlinePills,
        0,
        setActivePill,
        false,
        inlineLoading,
        state.isActivePillSelected,
      );
    } else {
      clearPills(inlinePillContainer);
    }
  } else {
    clearPills(inlinePillContainer);
  }
  // After pill content changes (and text changes via renderEditableContent
  // above), re-evaluate whether the pill list has wrapped to a new line.
  measurePillWrap(input, inlinePillContainer);

  if (justSelected) {
    // After option selection, focus jumped to the clicked dropdown option
    // (or stayed on the editor via the dropdown's mousedown preventDefault).
    // Either way, bring focus to the editable and park the caret at the
    // position the promoter chose — typically right after the new param's
    // trailing space. Falls back to end-of-input for safety. Not where a
    // pick leaves the field unfocused (a touch device by default,
    // `focusInputOnSelect`): see `settlePickFocus`.
    settlePickFocus(
      input,
      state.caretOffset ?? state.text.length,
      focusesInputOnSelect(opts.focusInputOnSelect),
    );
  } else if (state.isFocused) {
    // Controlled-mode setValue / programmatic reset: keep the caret at the
    // end when DOM text diverges from state. Skip when not focused so we
    // don't steal focus on unrelated state churn. While an IME composes, the
    // editor shows text that `state.text` does not hold yet. Moving the caret
    // then would break the composition.
    const domText = extractPlainText(input);
    if (domText !== state.text && !input.hasAttribute("data-aia-composing")) {
      setCursorOffset(input, state.text.length);
    }
  }

  // In re-edit mode, the dropdown's pill bar shows a synthetic pill built
  // from the edited param's cached suggestion metadata (regardless of the
  // latest server suggestions). Inline pills are unaffected — they still
  // reflect the live actionable suggestions.
  const dropdownPill: Suggestion | null = state.editingParam
    ? editingSuggestion(state.editingParam)
    : state.editingIdentified
      ? // Answering a span the user wrote themselves: the pill names the
        // parameter the server matched it to, so the calendar isn't unlabelled.
        {
          parameter: state.editingIdentified.parameter,
          text: identifiedParamLabel(state.editingIdentified.parameter),
          required: true,
          options: [],
        }
      : null;
  const dropdownActivePill =
    state.dropdownSuggestion ?? dropdownPill ?? state.actionableSuggestions[0];
  const dateSelection = dateSelectionFor(state);

  renderDropdown(dropdown, {
    strings: opts.strings,
    suggestions: dropdownActivePill
      ? [{ ...dropdownActivePill, options: state.dropdownOptions }]
      : [],
    filteredOptions: state.dropdownOptions,
    activeIndex: state.activeDropdownIndex,
    isOpen: state.isDropdownOpen,
    isLoading: state.dropdownLoading,
    skeletonExiting: state.skeletonExiting,
    listboxId: opts.listboxId,
    pills: dropdownPillsFor(state.dropdownSuggestion, dropdownPill, state.actionableSuggestions),
    showPills: pillPlacement === "dropdown",
    // Re-edit shows the param being re-edited in the pill bar — an already
    // answered param isn't skippable, so the button hides for the duration.
    showSkipButton: opts.showSkipButton && !state.editingParam && !state.editingIdentified,
    // The isLoading passed above is suppressed during the selection animation,
    // but skipActivePill() no-ops in that window — mirror the guard visually.
    skipDisabled: state.inSelectionAnimation,
    showOptionIcons: opts.showOptionIcons ?? true,
    showOptionImages: opts.showOptionImages ?? true,
    showOptionCounts: opts.showOptionCounts ?? true,
    isActivePillSelected: state.isActivePillSelected,
    isInputEmpty: state.text.trim().length === 0,
    products: state.products,
    productsLayout: opts.productsLayout ?? "row",
    productImageFallback: opts.productImageFallback ?? "image",
    showProductVendor: opts.showProductVendor ?? true,
    onProductAddToCart: opts.addProductToCart,
    formatType: state.activeFormatType,
    dateView: state.dateView,
    selectedDateIso: dateSelection.selectedIso,
    selectedDateRange: dateSelection.selectedRange,
    dateRangeStart: dateSelection.rangeStart,
    dateReferences: dateSelection.references,
    timeView: state.timeView,
    multiSelectView: state.dropdownMultiSelect,
    locationView: state.locationView,
    isReediting: state.editingParam != null,
    isFocused: state.isFocused || state.locationFieldFocused,
    optionsPosition: opts.optionsPosition ?? "below",
    onSelect: selectOption,
    onHighlight: (i, ifCurrently) => {
      if (ifCurrently !== undefined && store.get().activeDropdownIndex !== ifCurrently) return;
      store.set({ activeDropdownIndex: i, highlightByPointer: i >= 0 });
    },
    onPillClick: setActivePill,
    onSkip: opts.skipActivePill,
    onPreviousMonth: opts.showPreviousMonth,
    onNextMonth: opts.showNextMonth,
    onTimeChange: opts.setTime,
    onTimeCommit: opts.commitTime,
    onMultiSelectCommit: opts.commitMultiSelect,
    onLocationQuery: opts.setLocationQuery,
    onLocationMove: opts.moveLocationHighlight,
    onLocationCommit: opts.commitLocation,
    onLocationFocusChange: opts.setLocationFieldFocused,
    onProductSelect: opts.selectProduct,
    // A card taking focus blurs the input, which would otherwise close the
    // panel out from under the card the user just tabbed to.
    onProductFocusChange: (focused) => store.set({ isFocused: focused }),
    // Only once there is typed text to search for: an empty field has no
    // results page to see.
    seeAllBusy: state.isSubmitting,
    busyProductId: state.selectingProductId,
    onSeeAllResults:
      opts.seeAllResults && state.text.trim().length > 0 && canSubmitFrom(opts)
        ? () => opts.submit?.()
        : undefined,
    fullWidth: opts.seeAllResults === true,
  });
}
