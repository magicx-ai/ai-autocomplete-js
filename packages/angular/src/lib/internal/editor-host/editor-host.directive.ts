import {
  Directive,
  ElementRef,
  Input,
  inject,
  NgZone,
  type OnChanges,
  type OnDestroy,
  type OnInit,
  Renderer2,
  type SimpleChanges,
} from "@angular/core";
import {
  attachChipRemove,
  cancelStartingHint,
  chipIdFromTap,
  extractPlainText,
  getCursorOffset,
  keepCaretOnChip,
  plainTextLength,
  renderEditableContent,
  setCursorOffset,
  settlePickFocus,
  startingHintOptions,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { Subject, takeUntil } from "rxjs";
import type { AIAutocompleteController } from "../../controller/ai-autocomplete.controller";
import type { AIAutocompleteControllerState } from "../../shared/types";

/**
 * Module-level cache for the one-time plaintext-only feature detection.
 * Mirrors `supportsPlaintextOnly` in useContentEditableEditor.ts.
 */
let plaintextOnlyCache: boolean | undefined;
function supportsPlaintextOnly(): boolean {
  if (plaintextOnlyCache !== undefined) return plaintextOnlyCache;
  if (typeof document === "undefined") return false;
  const probe = document.createElement("div");
  probe.setAttribute("contenteditable", "plaintext-only");
  plaintextOnlyCache = probe.contentEditable === "plaintext-only";
  return plaintextOnlyCache;
}

/**
 * Internal directive that owns every concern specific to running the
 * autocomplete on top of a contentEditable host: composition state, caret
 * tracking, selectionchange handling, `beforeinput` interception, paste
 * sanitization, plaintext-only feature detection, segment rendering,
 * post-promote refocus, and re-edit caret park.
 *
 * Mirrors `packages/react/src/hooks/useContentEditableEditor.ts` one-for-one.
 * Used only by the Tier 1 `<ai-autocomplete>` component — never exported.
 *
 * @internal
 */
@Directive({
  selector: "[aiaEditorHost]",
  standalone: true,
  host: {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-haspopup": "listbox",
    spellcheck: "true",
    enterkeyhint: "send",
    tabindex: "0",
    "(input)": "onInput()",
    "(keydown)": "onKeyDown($event)",
    "(compositionstart)": "onCompositionStart()",
    "(compositionend)": "onCompositionEnd()",
    "(paste)": "onPaste($event)",
    "(click)": "onClick($event)",
    "(focus)": "onFocus()",
    "(blur)": "onBlur()",
  },
})
export class AIAutocompleteEditorHostDirective implements OnInit, OnChanges, OnDestroy {
  @Input("aiaEditorHost") controller!: AIAutocompleteController;
  @Input() autoFocus = true;
  /** Whether completed chips draw the icon of the option that answered them. Default: true. */
  @Input() showChipIcons = true;
  /** Whether completed chips draw the picture of the option that answered them, in place of the icon. Default: true. */
  @Input() showChipImages = true;
  /** Whether chips (completed and identified) end in a faint "×" that removes them. Default: false. */
  @Input() showChipRemove = false;
  /** Pills drawn inline beside the text replace the empty-box hint. */
  @Input() showInlinePills = false;

  private readonly el = inject<ElementRef<HTMLDivElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly zone = inject(NgZone);
  private readonly destroy$ = new Subject<void>();

  private composing = false;
  private lastInputAt = 0;
  private lastSeenParamId = "";
  // The last state rendered, so a toggle of `showChipIcons` can re-render
  // the editor without waiting for the controller's next state tick.
  private lastState: AIAutocompleteControllerState | null = null;
  private lastEditingId = "";
  /**
   * Id of whichever chip the dropdown is currently open on — a completed param
   * being re-edited, or a span the server identified as a date. Either kind
   * counts, otherwise every caret tick inside an open date span would re-enter
   * the pick it is already in.
   */
  private editingParamId: string | null = null;

  private documentSelectionListener?: () => void;
  private beforeInputListener?: (event: Event) => void;
  private detachChipRemove?: () => void;
  private chipRemoveReady = false;
  /** Whether a chip that empties the search draws its "×", which the listeners must then answer. */
  private hasBlockingChips = false;

  ngOnInit(): void {
    if (!this.controller) {
      throw new Error("[aiaEditorHost] requires a controller");
    }

    const el = this.el.nativeElement;
    const ceMode = supportsPlaintextOnly() ? "plaintext-only" : "true";
    this.renderer.setAttribute(el, "contenteditable", ceMode);
    this.renderer.setAttribute(el, "aria-controls", this.controller.listboxId);
    this.renderer.setAttribute(el, "suppress-content-editable-warning", "true");

    // Auto-focus on mount. If the editor already has focus (e.g. from a
    // click that fired before our lifecycle ran), notify the controller
    // instead of stealing focus.
    if (this.autoFocus) {
      queueMicrotask(() => {
        if (typeof document === "undefined") return;
        if (document.activeElement === el) {
          this.controller.setFocused(true);
        } else {
          el.focus();
        }
      });
    }

    this.bindDocumentSelectionListener();
    this.bindBeforeInputListener();
    this.chipRemoveReady = true;
    this.syncChipRemove();
    this.bindStateSubscription();
  }

  ngOnChanges(changes: SimpleChanges): void {
    const toggled =
      (changes["showChipIcons"] ??
        changes["showChipImages"] ??
        changes["showChipRemove"] ??
        changes["showInlinePills"]) !== undefined;
    const first =
      changes["showChipIcons"]?.firstChange ??
      changes["showChipImages"]?.firstChange ??
      changes["showChipRemove"]?.firstChange ??
      changes["showInlinePills"]?.firstChange;
    if (changes["showChipRemove"]) this.syncChipRemove();
    if (toggled && !first && this.lastState) {
      this.renderEditor(this.lastState);
    }
  }

  /**
   * The chips' "×": the listeners shared with the vanilla and React editors,
   * attached only while the option is on or a chip that empties the search
   * draws one (the listeners include a non-passive touchstart).
   */
  private syncChipRemove(): void {
    if (!this.chipRemoveReady) return;
    const listens = this.showChipRemove || this.hasBlockingChips;
    if (listens === (this.detachChipRemove !== undefined)) return;
    this.detachChipRemove?.();
    this.detachChipRemove = listens
      ? this.zone.runOutsideAngular(() =>
          attachChipRemove(this.el.nativeElement, (id) =>
            this.zone.run(() => this.controller.removeParam(id)),
          ),
        )
      : undefined;
  }

  private renderEditor(state: AIAutocompleteControllerState): void {
    this.hasBlockingChips = state.blockingChips.length > 0;
    this.syncChipRemove();
    renderEditableContent({
      input: this.el.nativeElement,
      segments: state.segments,
      newParamId: state.newParamId,
      editingParamId: state.editingParam?.id ?? null,
      placeholderText: state.placeholderText,
      isFocused: state.isFocused,
      showChipIcons: this.showChipIcons,
      showChipImages: this.showChipImages,
      showChipRemove: this.showChipRemove,
      blockingParamIds: state.blockingChips.map((chip) => chip.paramId),
      hintOptions: this.showInlinePills ? [] : startingHintOptions(state.suggestionPills),
    });
  }

  ngOnDestroy(): void {
    cancelStartingHint(this.el.nativeElement);
    this.destroy$.next();
    this.destroy$.complete();
    this.detachChipRemove?.();
    if (this.documentSelectionListener && typeof document !== "undefined") {
      document.removeEventListener("selectionchange", this.documentSelectionListener);
    }
    if (this.beforeInputListener) {
      this.el.nativeElement.removeEventListener("beforeinput", this.beforeInputListener);
    }
  }

  // === Host event handlers ===

  /**
   * A tap on a chip opens *that* chip. Touch browsers place the caret where
   * they see fit (iOS snaps it to a word boundary, and the focusing tap often
   * parks it at the end of the text — inside the last chip when the input ends
   * with one), so the selectionchange path can miss the tapped chip or open
   * the wrong one. The click target is the element actually hit and overrides
   * it; `keepCaretOnChip` then pulls a stray caret onto the tapped chip so the
   * next selectionchange doesn't close or redirect what the tap opened.
   */
  onClick(event: MouseEvent): void {
    const el = this.el.nativeElement;
    const id = chipIdFromTap(el, event.target);
    if (!id) return;
    this.controller.startEditingParam(id);
    keepCaretOnChip(el, id);
  }

  onCompositionStart(): void {
    this.composing = true;
    this.el.nativeElement.setAttribute("data-aia-composing", "true");
  }

  onCompositionEnd(): void {
    this.composing = false;
    this.el.nativeElement.removeAttribute("data-aia-composing");
    this.fireInput();
  }

  onInput(): void {
    this.lastInputAt = performance.now();
    this.fireInput();
    this.controller.handleCaretAfterInput(getCursorOffset(this.el.nativeElement));
  }

  onKeyDown(event: KeyboardEvent): void {
    this.controller.handleKeyDown(event);
  }

  onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const el = this.el.nativeElement;
    const text = (event.clipboardData?.getData("text/plain") ?? "").replace(/\r?\n/g, " ");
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
    this.fireInput();
  }

  onFocus(): void {
    this.controller.setFocused(true);
  }

  onBlur(): void {
    this.controller.setFocused(false);
  }

  // === Internal helpers ===

  private fireInput(): void {
    const el = this.el.nativeElement;
    const raw = extractPlainText(el);
    const shouldCapitalize = raw.length > 0 && raw[0] !== raw[0].toUpperCase();
    const next = shouldCapitalize ? raw[0].toUpperCase() + raw.slice(1) : raw;
    // While composing, the core only previews the text.
    if (this.composing) {
      this.controller.handleCompositionText(next);
      return;
    }
    this.controller.handleTextChange(next);
  }

  private bindDocumentSelectionListener(): void {
    if (typeof document === "undefined") return;
    const el = this.el.nativeElement;
    // selectionchange fires on every keystroke and caret move — run outside
    // Angular's zone (§16.1) and re-enter only when we actually need to
    // notify the controller of a meaningful change.
    this.zone.runOutsideAngular(() => {
      const handler = (): void => {
        const sel = document.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        if (!sel.anchorNode || !el.contains(sel.anchorNode)) return;
        const anchor = sel.anchorNode;
        const startEl =
          anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
        // Only a COLLAPSED selection means "the caret landed in a chip". A
        // range selection (Cmd+A, shift-arrow, drag) anchors at its start,
        // which lands inside the first `<strong>` whenever the input begins
        // with a chip — starting re-edit there parks the caret on that chip
        // and destroys the user's selection.
        const strong = sel.isCollapsed
          ? // Both chip kinds report here. The core decides what a tap means — a
            // completed param re-opens its options, an identified date opens the
            // calendar, anything else is inert.
            startEl?.closest<HTMLElement>("strong[data-param-id]")
          : null;
        // `DOMStringMap` is an index signature; bracket notation is required
        // by `noPropertyAccessFromIndexSignature`.
        const enclosing = strong?.dataset["paramId"] ?? null;
        if (enclosing && enclosing !== this.editingParamId) {
          this.zone.run(() => this.controller.startEditingParam(enclosing));
          return;
        }
        if (performance.now() - this.lastInputAt < 50) return;
        this.zone.run(() => this.controller.handleCaretMove(getCursorOffset(el)));
      };
      this.documentSelectionListener = handler;
      document.addEventListener("selectionchange", handler);
    });
  }

  private bindBeforeInputListener(): void {
    const el = this.el.nativeElement;
    // Native beforeinput — React's synthetic onBeforeInput is wired to the
    // legacy textInput event and doesn't fire reliably for delete* types.
    const handler = (event: Event): void => {
      const inputEvent = event as InputEvent;
      const t = inputEvent.inputType;
      if (t === "insertParagraph" || t === "insertLineBreak" || t === "insertFromDrop") {
        event.preventDefault();
        return;
      }
      if (t.startsWith("insert") || t.startsWith("delete")) {
        const replacement = t.startsWith("delete") ? "" : (inputEvent.data ?? "");
        if (this.controller.replaceEditingRange(replacement)) {
          event.preventDefault();
        }
      }
    };
    this.beforeInputListener = handler;
    el.addEventListener("beforeinput", handler);
  }

  private bindStateSubscription(): void {
    const el = this.el.nativeElement;
    this.controller.state$.pipe(takeUntil(this.destroy$)).subscribe((state) => {
      this.editingParamId = state.editingParam?.id ?? state.editingIdentified?.id ?? null;

      this.lastState = state;
      this.renderEditor(state);

      // Post-promote refocus + caret-after-bold placement (mirrors React's
      // useLayoutEffect on newParamId). Where a pick leaves the editor
      // unfocused (a touch device by default), see `settlePickFocus`.
      const currentParamId = state.newParamId ?? "";
      if (currentParamId && currentParamId !== this.lastSeenParamId) {
        this.lastSeenParamId = currentParamId;
        const desired = state.caretOffset ?? plainTextLength(el);
        settlePickFocus(el, desired, this.controller.focusesInputOnSelect());
      } else if (!currentParamId) {
        this.lastSeenParamId = "";
      }

      // Re-edit caret park (mirrors React's useLayoutEffect on editingParam).
      const editingId = state.editingParam?.id ?? "";
      if (editingId && editingId !== this.lastEditingId && state.editingAnchor != null) {
        this.lastEditingId = editingId;
        setCursorOffset(el, state.editingAnchor);
      } else if (!editingId) {
        this.lastEditingId = "";
      }
    });
  }
}
