import {
  attachChipRemove,
  type CompletedParamState,
  cancelStartingHint,
  chipIdFromTap,
  extractPlainText,
  type FocusInputOnSelect,
  focusesInputOnSelect,
  getCursorOffset,
  keepCaretOnChip,
  plainTextLength,
  renderEditableContent,
  type Segment,
  type Suggestion,
  setCursorOffset,
  settlePickFocus,
  startingHintOptions,
} from "@magicx-eng/ai-autocomplete-vanilla";
import {
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

let plaintextOnlyCache: boolean | undefined;
function supportsPlaintextOnly(): boolean {
  if (plaintextOnlyCache !== undefined) return plaintextOnlyCache;
  if (typeof document === "undefined") return false;
  const probe = document.createElement("div");
  probe.setAttribute("contenteditable", "plaintext-only");
  plaintextOnlyCache = probe.contentEditable === "plaintext-only";
  return plaintextOnlyCache;
}

export interface UseContentEditableEditorOptions {
  /** Derived segments (text + bold completed-param runs) for the editor body. */
  segments: readonly Segment[];
  /** The most recently promoted param — shimmer + post-promote refocus key. */
  newParamId: string | null;
  /** The bold param currently being re-edited (or null). */
  editingParam: CompletedParamState | null;
  /** Set while picking a date for a span the server identified as one. */
  editingIdentified: { id: string } | null;
  /** Plain-text offset where re-edit started; caret parks here on entry. */
  editingAnchor: number | null;
  /** Live caret offset within the editor, used by post-promote refocus. */
  caretOffset: number | null;
  /** Server-suggested placeholder (rendered via ::before when empty). */
  placeholderText: string;
  /** The suggestions whose first question's options the empty box's hint
   * cycles through ("Find a jacket" → "Find a gift idea"). */
  hintSuggestions?: readonly Suggestion[];
  /** Whether the editor currently has focus — passes through to segment renderer. */
  isFocused: boolean;
  /** ARIA `aria-expanded` value for the input. */
  isDropdownOpen: boolean;
  /** ARIA `aria-controls` value pointing at the listbox. */
  listboxId: string;
  /** ARIA `aria-activedescendant` value pointing at the highlighted option (or undefined). */
  activeDescendantId: string | undefined;
  /** Focus the editor on mount (Tier 1 default). */
  autoFocus: boolean;
  /** Forwarded to the core whenever the plain-text content changes. */
  handleTextChange: (value: string) => void;
  /** Forwarded to the core while an IME composes, in place of `handleTextChange`. */
  handleCompositionText: (value: string) => void;
  /** Forwarded to the core for keyboard handling. */
  handleKeyDown: (e: ReactKeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => void;
  /** Forwarded to the core after each input event (extends edit tail, etc.). */
  handleCaretAfterInput: (offset: number | null) => void;
  /** Forwarded to the core on selectionchange (exits re-edit when caret leaves). */
  handleCaretMove: (offset: number | null) => void;
  /** Forwarded to the core when the caret lands inside a bold param's strong. */
  startEditingParam: (id: string) => void;
  /** Forwarded to the core during a `beforeinput` — atomic re-edit replacement. */
  replaceEditingRange: (replacement: string) => boolean;
  /** Forwarded to the core on native focus/blur. */
  setFocused: (focused: boolean) => void;
  /** Whether completed chips draw the icon of the option that answered them. Default: true. */
  showChipIcons?: boolean;
  /** Whether completed chips draw the picture of the option that answered them, in place of the icon. Default: true. */
  showChipImages?: boolean;
  /** Whether chips (completed and identified) end in a faint "×" that removes them. Default: false. */
  showChipRemove?: boolean;
  /** Chips whose removal finds items when the search found none. */
  blockingParamIds?: readonly string[];
  /** Whether a pick puts focus in the editor. Default: "auto" (not on a touch device). */
  focusInputOnSelect?: FocusInputOnSelect;
  /** Forwarded to the core when a chip's "×" is pressed. */
  removeParam?: (id: string) => void;
}

export interface UseContentEditableEditorReturn {
  inputRef: React.RefObject<HTMLDivElement>;
  // Spread onto the contentEditable element; consumer supplies className.
  editorProps: {
    ref: React.RefObject<HTMLDivElement>;
    contentEditable: boolean;
    suppressContentEditableWarning: true;
    tabIndex: 0;
    role: "combobox";
    "aria-autocomplete": "list";
    "aria-haspopup": "listbox";
    "aria-controls": string;
    "aria-expanded": boolean;
    "aria-activedescendant": string | undefined;
    spellCheck: true;
    enterKeyHint: "send";
    onInput: () => void;
    onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>) => void;
    onCompositionStart: () => void;
    onCompositionEnd: () => void;
    onPaste: (e: ReactClipboardEvent<HTMLDivElement>) => void;
    onFocus: () => void;
    onBlur: () => void;
  };
  /** Current plain-text content of the editor (used by submit). */
  getPlainText: () => string;
  /** Imperative focus / blur (used by the parent's imperative handle). */
  focus: () => void;
  blur: () => void;
}

/**
 * Owns every concern that's specific to running the autocomplete on top of a
 * contentEditable host: composition state, caret tracking, selectionchange,
 * `beforeinput` interception, paste sanitization, plaintext-only feature
 * detection, segment rendering, post-promote refocus, and re-edit caret park.
 *
 * The hook stays React-agnostic above the contentEditable adapter — see
 * `core/render/renderEditable.ts` for the underlying DOM mutations. Callers
 * spread `editorProps` onto a `<div>` (className is theirs to provide).
 */
export function useContentEditableEditor(
  opts: UseContentEditableEditorOptions,
): UseContentEditableEditorReturn {
  const {
    segments,
    showChipIcons = true,
    showChipImages = true,
    showChipRemove = false,
    blockingParamIds,
    focusInputOnSelect,
    removeParam,
    newParamId,
    editingParam,
    editingIdentified,
    editingAnchor,
    caretOffset,
    placeholderText,
    hintSuggestions,
    isFocused,
    isDropdownOpen,
    listboxId,
    activeDescendantId,
    autoFocus,
    handleTextChange,
    handleCompositionText,
    handleKeyDown,
    handleCaretAfterInput,
    handleCaretMove,
    startEditingParam,
    replaceEditingRange,
    setFocused,
  } = opts;

  const inputRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const lastSeenParamIdRef = useRef("");
  const lastEditingIdRef = useRef("");
  const caretOffsetRef = useRef<number | null>(null);
  // Set in the input event handler; selectionchange suppresses post-input
  // caret-move tracking within this window so typing doesn't get treated
  // as navigation.
  const lastInputAtRef = useRef(0);

  caretOffsetRef.current = caretOffset;
  const focusModeRef = useRef(focusInputOnSelect);
  focusModeRef.current = focusInputOnSelect;

  // Auto-focus on mount once the host element is mounted.
  useEffect(() => {
    if (!autoFocus) return;
    const el = inputRef.current;
    if (!el) return;
    if (document.activeElement === el) {
      setFocused(true);
    } else {
      el.focus();
    }
    // Focusing an empty contentEditable doesn't always create a selection
    // Range, so no caret blinks until the user clicks. Place a collapsed caret
    // at the start so the field is visibly ready immediately. Skip if the caret
    // already sits inside the editor (e.g. the user clicked before this ran).
    const doc = el.ownerDocument ?? document;
    const sel = doc.getSelection();
    const caretInside = sel && sel.rangeCount > 0 && el.contains(sel.anchorNode);
    if (sel && !caretInside) {
      const range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }, [autoFocus, setFocused]);

  // `selectionchange` is the canonical signal for "caret moved" in
  // contentEditable land. Anchored inside the editor: a caret that lands
  // inside a `<strong>` triggers re-edit mode; a caret that leaves the
  // current editing region exits it.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const doc = el.ownerDocument ?? document;
    const onSelectionChange = () => {
      const sel = doc.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      if (!sel.anchorNode || !el.contains(sel.anchorNode)) return;
      const anchor = sel.anchorNode;
      const startEl =
        anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
      // Only a COLLAPSED selection means "the caret landed in a chip". A range
      // selection (Cmd+A, shift-arrow, drag) anchors at its start, which lands
      // inside the first `<strong>` whenever the input begins with a chip —
      // starting re-edit there parks the caret on that chip and destroys the
      // user's selection.
      const strong = sel.isCollapsed
        ? // Both chip kinds report here. The core decides what a tap means — a
          // completed param re-opens its options, an identified date opens the
          // calendar, anything else is inert.
          startEl?.closest<HTMLElement>("strong[data-param-id]")
        : null;
      const enclosing = strong?.dataset.paramId ?? null;
      // Either kind counts as "already open on this chip" — without the
      // identified id here, every caret tick inside a date span would re-enter
      // the pick it is already in.
      const openChipId = editingParam?.id ?? editingIdentified?.id ?? null;
      if (enclosing && enclosing !== openChipId) {
        startEditingParam(enclosing);
        return;
      }
      if (performance.now() - lastInputAtRef.current < 50) return;
      handleCaretMove(getCursorOffset(el));
    };
    doc.addEventListener("selectionchange", onSelectionChange);
    return () => doc.removeEventListener("selectionchange", onSelectionChange);
  }, [editingParam, editingIdentified, startEditingParam, handleCaretMove]);

  // A tap on a chip opens *that* chip. Touch browsers place the caret where
  // they see fit (iOS snaps it to a word boundary, and the focusing tap often
  // parks it at the end of the text — inside the last chip when the input ends
  // with one), so the selectionchange path above can miss the tapped chip or
  // open the wrong one. The click target is the element actually hit and
  // overrides it; `keepCaretOnChip` then pulls a stray caret onto the tapped
  // chip so the next selectionchange doesn't close or redirect what the tap
  // opened.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const id = chipIdFromTap(el, e.target);
      if (!id) return;
      startEditingParam(id);
      keepCaretOnChip(el, id);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [startEditingParam]);

  // The chips' "×": the listeners shared with the vanilla and Angular editors,
  // attached only while the option is on or a chip that empties the search
  // draws one (the listeners include a non-passive touchstart).
  const listensForChipRemove = showChipRemove || (blockingParamIds?.length ?? 0) > 0;
  useEffect(() => {
    const el = inputRef.current;
    if (!el || !removeParam || !listensForChipRemove) return;
    return attachChipRemove(el, removeParam);
  }, [removeParam, listensForChipRemove]);

  // Render segments imperatively into the contentEditable. useLayoutEffect
  // runs before paint so the caret is restored without a one-frame flicker.
  // MUST run before the post-promote refocus + re-edit caret park effects
  // below — keep this declaration order.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    renderEditableContent({
      input: el,
      segments: segments as Segment[],
      newParamId,
      editingParamId: editingParam?.id ?? null,
      placeholderText: placeholderText ?? "",
      isFocused,
      showChipIcons,
      showChipImages,
      showChipRemove,
      blockingParamIds,
      hintOptions: startingHintOptions(hintSuggestions ?? []),
    });
  }, [
    segments,
    newParamId,
    editingParam,
    placeholderText,
    hintSuggestions,
    isFocused,
    showChipIcons,
    showChipImages,
    showChipRemove,
    blockingParamIds,
  ]);

  // The empty box's hint keeps a timer; drop it with the editor.
  useEffect(() => {
    const el = inputRef.current;
    return () => {
      if (el) cancelStartingHint(el);
    };
  }, []);

  // After a fresh option selection (newParamId changed), refocus the editor
  // and place the caret at the end of the just-promoted segment. Mirrors the
  // vanilla core's `justSelected` logic in renderInput.ts, including where a
  // pick leaves the editor unfocused (a touch device by default,
  // `focusInputOnSelect`): see `settlePickFocus`.
  useLayoutEffect(() => {
    const previous = lastSeenParamIdRef.current;
    const current = newParamId ?? "";
    lastSeenParamIdRef.current = current;
    if (!current || current === previous) return;
    const el = inputRef.current;
    if (!el) return;
    // Every promote path stamps `caretOffset` with the position right after
    // the new param's trailing space, so use it. Read via ref so the effect
    // stays gated on newParamId (not every caret-move).
    const desired = caretOffsetRef.current ?? plainTextLength(el);
    settlePickFocus(el, desired, focusesInputOnSelect(focusModeRef.current));
  }, [newParamId]);

  // On re-edit-mode entry, park the caret just BEFORE the bold strong so
  // typing/backspace via the `beforeinput` intercept replaces the param
  // cleanly (instead of inserting mid-letter inside the bold span).
  useLayoutEffect(() => {
    const previous = lastEditingIdRef.current;
    const current = editingParam?.id ?? "";
    lastEditingIdRef.current = current;
    if (!current || current === previous || editingAnchor == null) return;
    const el = inputRef.current;
    if (!el) return;
    setCursorOffset(el, editingAnchor);
  }, [editingParam, editingAnchor]);

  const fireInput = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const raw = extractPlainText(el);
    const shouldCapitalize = raw.length > 0 && raw[0] !== raw[0].toUpperCase();
    const next = shouldCapitalize ? raw[0].toUpperCase() + raw.slice(1) : raw;
    // While composing, the core only previews the text.
    if (composingRef.current) {
      handleCompositionText(next);
      return;
    }
    handleTextChange(next);
  }, [handleTextChange, handleCompositionText]);

  const handleInputEvent = useCallback(() => {
    lastInputAtRef.current = performance.now();
    fireInput();
    const el = inputRef.current;
    if (el) handleCaretAfterInput(getCursorOffset(el));
  }, [fireInput, handleCaretAfterInput]);

  // React's synthetic `onBeforeInput` is wired to the legacy `textInput`
  // event and doesn't reliably fire for `delete*` input types, so we attach
  // a native `beforeinput` listener directly on the editor.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onBeforeInput = (e: Event) => {
      const inputEvent = e as InputEvent;
      const t = inputEvent.inputType;
      if (t === "insertParagraph" || t === "insertLineBreak" || t === "insertFromDrop") {
        e.preventDefault();
        return;
      }
      if (t.startsWith("insert") || t.startsWith("delete")) {
        const replacement = t.startsWith("delete") ? "" : (inputEvent.data ?? "");
        if (replaceEditingRange(replacement)) {
          e.preventDefault();
        }
      }
    };
    el.addEventListener("beforeinput", onBeforeInput);
    return () => el.removeEventListener("beforeinput", onBeforeInput);
  }, [replaceEditingRange]);

  const handleCompositionStart = useCallback(() => {
    composingRef.current = true;
    inputRef.current?.setAttribute("data-aia-composing", "true");
  }, []);

  const handleCompositionEnd = useCallback(() => {
    composingRef.current = false;
    inputRef.current?.removeAttribute("data-aia-composing");
    fireInput();
  }, [fireInput]);

  const handlePaste = useCallback(
    (e: ReactClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const el = inputRef.current;
      if (!el) return;
      const text = (e.clipboardData.getData("text/plain") ?? "").replace(/\r?\n/g, " ");
      if (!text) return;
      const doc = el.ownerDocument ?? document;
      const sel = doc.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.startContainer)) return;
      range.deleteContents();
      const node = doc.createTextNode(text);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      fireInput();
    },
    [fireInput],
  );

  const handleKeyDownReact = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => handleKeyDown(e),
    [handleKeyDown],
  );

  const handleFocus = useCallback(() => setFocused(true), [setFocused]);
  const handleBlur = useCallback(() => setFocused(false), [setFocused]);

  const focus = useCallback(() => inputRef.current?.focus(), []);
  const blur = useCallback(() => inputRef.current?.blur(), []);
  const getPlainText = useCallback(() => {
    const el = inputRef.current;
    return el ? extractPlainText(el) : "";
  }, []);

  const ceMode = supportsPlaintextOnly() ? "plaintext-only" : "true";

  return {
    inputRef,
    editorProps: {
      ref: inputRef,
      contentEditable: ceMode as unknown as boolean,
      suppressContentEditableWarning: true,
      tabIndex: 0,
      role: "combobox",
      "aria-autocomplete": "list",
      "aria-haspopup": "listbox",
      "aria-controls": listboxId,
      "aria-expanded": isDropdownOpen,
      "aria-activedescendant": activeDescendantId,
      spellCheck: true,
      enterKeyHint: "send",
      onInput: handleInputEvent,
      onKeyDown: handleKeyDownReact,
      onCompositionStart: handleCompositionStart,
      onCompositionEnd: handleCompositionEnd,
      onPaste: handlePaste,
      onFocus: handleFocus,
      onBlur: handleBlur,
    },
    getPlainText,
    focus,
    blur,
  };
}
