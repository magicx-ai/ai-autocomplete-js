import { cellIso, isoDate } from "../date/dateGrid";
import { isCalendarFormat } from "../date/formatType";
import { cursorIsAtEnd, getCursorOffset, setCursorOffset } from "../dom/cursorUtils";
import { getElementByIdFor } from "../dom/roots";
import type { AutocompleteResult, SuggestionOption } from "../shared-types";
import type { Store } from "../state";
import { TIME_STEP_MINUTES } from "../time/time";
import type { CoreState } from "../types";

export interface KeyboardContext {
  columns: number;
  listboxId: string;
  /**
   * Returns the submit dispatcher, or undefined when nothing is listening:
   * Enter then submits nothing. `submit` is what calls it.
   */
  getOnSubmit: () => ((result: AutocompleteResult) => boolean) | undefined;
  /**
   * Runs the submit: ends the typed word, hands the result to the dispatcher
   * (after the answer to it arrived, with `awaitAnswerOnSubmit`) and applies
   * Tier 1's reset. Does nothing while a submit is in progress.
   */
  submit: () => void;
  /**
   * Live read of the dropdown's vertical placement. When "above", the vertical
   * arrows are swapped so that pressing toward the dropdown enters/advances and
   * pressing toward the input exits/retreats.
   */
  getOptionsPosition: () => "above" | "below";
  selectOption: (option: SuggestionOption) => void;
  /**
   * Tier 1 only: remove a completed param at the given caret offset, returning
   * true when a param was removed. Tier 2 consumers can omit this — Backspace
   * falls back to the browser default in their own input element.
   */
  removeParamAtCaret?: (offset: number) => boolean;
  /**
   * Tier 1 only: ArrowLeft onto a pill's trailing edge selects that pill —
   * re-edit on, options shown — instead of stepping the caret inside it.
   * Returns true when re-edit started.
   */
  startEditingParamAtCaret?: (offset: number) => boolean;
  /** Tier 1 only: exit re-edit mode (Escape, arrow-key escape). */
  exitEditMode?: () => void;
  /** Abandon a date pick opened on a span the server identified (Escape). */
  exitEditingIdentified?: () => void;
  /**
   * Skip the active pill (ArrowRight at the end of the input). Same action the
   * dropdown's skip button invokes — the core owns the logic so both entry
   * points share one implementation. See AIAutocomplete.skipActivePill.
   */
  skipActivePill: () => void;
  /**
   * Ends the word the user is typing. Returns true when that made a chip or
   * admitted an identified param.
   */
  endTypedWord?: (submit?: boolean) => boolean;
  /** Move the time wheel by `delta` minutes. See AIAutocomplete.stepTime. */
  stepTime?: (delta: number) => void;
  /** Answer the time pill with the time the wheel shows. See AIAutocomplete.commitTime. */
  commitTime?: () => void;
  commitMultiSelect?: () => void;
}

/**
 * Returns true when the caret in the event target sits at the end of its
 * editable content. Works for both `<textarea>`/`<input>` (Tier 2 consumer
 * inputs) and our contentEditable Tier 1 editor.
 */
function isCursorAtEnd(target: EventTarget | null, state?: CoreState): boolean {
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    return target.selectionStart != null && target.selectionStart === target.value.length;
  }
  if (target instanceof HTMLElement && target.hasAttribute("data-aia-input")) {
    return cursorIsAtEnd(target);
  }
  // Headless consumers driving a custom editor (e.g. a Tiptap / ProseMirror
  // document) whose element the core can't introspect: fall back to the
  // plain-text caret offset they report via handleCaretMove /
  // handleCaretAfterInput. This makes arrow-key entry into the dropdown work
  // without requiring the host to tag its editable with `data-aia-input`.
  if (state?.caretOffset != null) {
    return state.caretOffset >= state.text.length;
  }
  return false;
}

function getEditableCaretOffset(target: EventTarget | null): number | null {
  if (target instanceof HTMLElement && target.hasAttribute("data-aia-input")) {
    return getCursorOffset(target);
  }
  return null;
}

export class KeyboardController {
  constructor(
    private store: Store<CoreState>,
    private ctx: KeyboardContext,
  ) {}

  handleKeyDown(e: KeyboardEvent) {
    const before = this.store.get();
    this.handleKey(e);
    if (!before.highlightByPointer) return;
    if (this.store.get().activeDropdownIndex !== before.activeDropdownIndex) {
      this.store.set({ highlightByPointer: false });
    }
  }

  private handleKey(e: KeyboardEvent) {
    // The IME owns these keys while it composes text.
    if (e.isComposing || e.keyCode === 229) return;

    const state = this.store.get();
    const { listboxId, getOnSubmit } = this.ctx;
    // The event target roots every id lookup below: the listbox and its
    // options live in the same root as the input the key was pressed in, and
    // `document.getElementById` cannot see into a shadow root. A Tier 2/3
    // consumer could in principle put their input in a different root than the
    // dropdown, in which case the lookups miss and each caller falls back the
    // way it does when the dropdown hasn't rendered yet — the configured
    // column count, and selectOption() instead of clicking the option element.
    const from = e.target instanceof Node ? e.target : null;
    const columns = this.getEffectiveColumns(from);
    const onSubmit = getOnSubmit();
    const tappableIndices = this.getTappableIndices(columns);

    // Modifier + arrow means the user wants native text-navigation / selection
    // behavior: Shift extends selection (all platforms), Cmd jumps to line/doc
    // edge (Mac), Ctrl jumps word-by-word (Windows/Linux), Alt/Option jumps
    // word-by-word (Mac). Bail before the switch so the browser handles it.
    if (
      (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) &&
      (e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight")
    ) {
      return;
    }

    // The "toward dropdown" arrow key opens the dropdown from the input. When
    // the dropdown sits below (default), that's ArrowDown; when it sits above,
    // that's ArrowUp. Within-grid navigation always follows visual direction —
    // ArrowDown moves the highlight down through the grid, ArrowUp moves it
    // up — regardless of where the dropdown is positioned.
    const above = this.ctx.getOptionsPosition() === "above";

    if (state.multiSelectView && state.isDropdownOpen) {
      const option = state.highlightByPointer
        ? undefined
        : state.filteredOptions[state.activeDropdownIndex];
      if (e.key === " " && !state.optionQuery && option?.is_tappable) {
        e.preventDefault();
        this.ctx.selectOption(option);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (state.multiSelectView.picked.length === 0 && option?.is_tappable)
          this.ctx.selectOption(option);
        this.ctx.commitMultiSelect?.();
        return;
      }
    }
    if (this.handleTimeWheelKey(e, state)) return;

    switch (e.key) {
      case "ArrowDown": {
        const cursorAtEnd = isCursorAtEnd(e.target, state);
        // While re-editing a bold param, the dropdown is showing cached
        // options for it — ArrowDown should descend into them regardless of
        // whether the caret is "at end" of the input.
        const inEditMode = !!state.editingParam;
        if (!cursorAtEnd && !inEditMode && state.activeDropdownIndex < 0) break;

        // Open from the input only when the dropdown sits below. When it's
        // above, the ArrowUp branch handles opening.
        if (state.activeDropdownIndex < 0) {
          if (above) break;
          e.preventDefault();
          const entry = isCalendarFormat(state.activeFormatType)
            ? this.dateEntryIndex(state, false)
            : (tappableIndices[0] ?? 0);
          if (!state.isDropdownOpen && state.actionableSuggestions.length > 0) {
            this.store.set({ pillTapped: true, activeDropdownIndex: entry });
            break;
          }
          if (tappableIndices.length === 0) return;
          this.store.set({ activeDropdownIndex: entry });
          break;
        }

        e.preventDefault();
        if (tappableIndices.length === 0) return;
        // One row down a calendar is one week, always. The generic traversal
        // below only coincides with that while a month's columns are evenly
        // filled, and diverges at both ends of it.
        if (isCalendarFormat(state.activeFormatType)) {
          this.stepDateWeek(state, 7);
          break;
        }
        // Exit past the bottom (last) row of the visual grid back to the
        // input, mirroring the ArrowUp top-row exit below.
        if (state.filteredOptions.length > 0) {
          const lastRow = Math.floor((state.filteredOptions.length - 1) / columns);
          const currentRow = Math.floor(state.activeDropdownIndex / columns);
          if (currentRow === lastRow) {
            this.store.set({ activeDropdownIndex: -1 });
            break;
          }
        }
        const currentPos = tappableIndices.indexOf(state.activeDropdownIndex);
        const nextPos = currentPos < tappableIndices.length - 1 ? currentPos + 1 : 0;
        this.store.set({ activeDropdownIndex: tappableIndices[nextPos] });
        break;
      }
      case "ArrowUp": {
        // Open from the input only when the dropdown sits above.
        if (state.activeDropdownIndex < 0) {
          if (!above) break;
          const cursorAtEnd = isCursorAtEnd(e.target, state);
          const inEditMode = !!state.editingParam;
          if (!cursorAtEnd && !inEditMode) break;
          e.preventDefault();
          // Land on the option closest to the input — the first tappable in
          // the bottom (last) row of the visual grid. Mirrors how ArrowDown +
          // dropdown-below lands on the top-left (also closest to the input).
          const initialIdx = isCalendarFormat(state.activeFormatType)
            ? this.dateEntryIndex(state, true)
            : (this.firstTappableInBottomRow(columns) ?? tappableIndices[0] ?? 0);
          if (!state.isDropdownOpen && state.actionableSuggestions.length > 0) {
            this.store.set({ pillTapped: true, activeDropdownIndex: initialIdx });
            break;
          }
          if (tappableIndices.length === 0) return;
          this.store.set({ activeDropdownIndex: initialIdx });
          break;
        }
        if (tappableIndices.length === 0) break;
        e.preventDefault();
        if (isCalendarFormat(state.activeFormatType)) {
          this.stepDateWeek(state, -7);
          break;
        }
        if (state.activeDropdownIndex < columns) {
          this.store.set({ activeDropdownIndex: -1 });
          break;
        }
        const currentPos = tappableIndices.indexOf(state.activeDropdownIndex);
        const prevPos = currentPos > 0 ? currentPos - 1 : tappableIndices.length - 1;
        this.store.set({ activeDropdownIndex: tappableIndices[prevPos] });
        break;
      }
      case "ArrowRight": {
        // When a dropdown option is highlighted, arrows navigate the grid
        // only — the caret in the editor stays put. Always preventDefault so
        // a press at the rightmost column doesn't fall through to caret
        // movement.
        if (state.activeDropdownIndex >= 0) {
          e.preventDefault();
          // A calendar row is a week, so the day after Saturday is the next
          // row's Sunday — the column stop that makes sense for a grid of
          // independent options would strand the caret at each week's end.
          if (isCalendarFormat(state.activeFormatType)) {
            this.stepDateDay(state, 1);
            break;
          }
          const col = state.activeDropdownIndex % columns;
          if (col < columns - 1) {
            const rightNeighbor = state.activeDropdownIndex + 1;
            if (
              rightNeighbor < state.filteredOptions.length &&
              state.filteredOptions[rightNeighbor]?.is_tappable
            ) {
              this.store.set({ activeDropdownIndex: rightNeighbor });
            }
          }
          break;
        }
        // No highlight → arrow keys move the caret. In re-edit mode that
        // means collapse the highlight to the param's trailing edge and exit.
        if (state.editingParam && e.target instanceof HTMLElement && state.editingTail != null) {
          e.preventDefault();
          const editor = e.target.closest<HTMLElement>("[data-aia-input]") ?? e.target;
          const tail = state.editingTail;
          this.ctx.exitEditMode?.();
          setCursorOffset(editor, tail);
          break;
        }
        const atEnd = isCursorAtEnd(e.target, state);
        if (atEnd && state.actionableSuggestions.length >= 1) {
          e.preventDefault();
          this.ctx.skipActivePill();
        }
        break;
      }
      case "ArrowLeft": {
        // When a dropdown option is highlighted, arrows navigate the grid
        // only — the caret stays put. Always preventDefault so a press at
        // the leftmost column doesn't fall through to caret movement.
        if (state.activeDropdownIndex >= 0) {
          e.preventDefault();
          // Mirror of ArrowRight above — and it also keeps the column-0 branch
          // below out of reach on a calendar, where every Sunday sits in column
          // 0 and would otherwise drop the user into re-editing the previous
          // param mid-navigation.
          if (isCalendarFormat(state.activeFormatType)) {
            this.stepDateDay(state, -1);
            break;
          }
          if (state.activeDropdownIndex % columns > 0) {
            const leftNeighbor = state.activeDropdownIndex - 1;
            if (leftNeighbor >= 0 && state.filteredOptions[leftNeighbor]?.is_tappable) {
              this.store.set({ activeDropdownIndex: leftNeighbor });
            }
            break;
          }
          // At the grid's left edge there's nowhere left to go, so rather than
          // swallow the press, use it to select the pill the caret sits
          // against — merely hovering an option sets the highlight, so this is
          // a common state to be in. Only that: it deliberately does NOT fall
          // into the caret-movement branches below, because ArrowLeft from
          // column 0 while re-editing (reachable via ArrowLeft → ArrowDown
          // into the grid) would otherwise collapse the edit session the user
          // is browsing options for.
          if (!state.editingParam && this.ctx.startEditingParamAtCaret) {
            const caret = getEditableCaretOffset(e.target);
            if (caret != null) this.ctx.startEditingParamAtCaret(caret);
          }
          break;
        }
        // No highlight → arrow keys move the caret.
        if (state.editingParam && e.target instanceof HTMLElement && state.editingAnchor != null) {
          e.preventDefault();
          const editor = e.target.closest<HTMLElement>("[data-aia-input]") ?? e.target;
          const anchor = state.editingAnchor;
          this.ctx.exitEditMode?.();
          setCursorOffset(editor, anchor);
          break;
        }
        // A pill is atomic: pressing left while the caret already sits at its
        // trailing edge selects the whole pill (re-edit + its options) rather
        // than moving the caret into it. The caret offset is read before the
        // key takes effect, so from one character further right this is the
        // second press, not the first. preventDefault keeps the caret outside
        // the `<strong>`.
        if (this.ctx.startEditingParamAtCaret) {
          const offset = getEditableCaretOffset(e.target);
          if (offset != null && this.ctx.startEditingParamAtCaret(offset)) {
            e.preventDefault();
          }
        }
        break;
      }
      case "Backspace": {
        // In re-edit mode the entire bold param is selected; the browser's
        // default Backspace handles deletion of the selected range. Skip
        // removeParamAtCaret so we don't double-handle.
        if (state.editingParam) break;
        if (!this.ctx.removeParamAtCaret) break;
        const offset = getEditableCaretOffset(e.target);
        if (offset == null) break;
        if (this.ctx.removeParamAtCaret(offset)) {
          e.preventDefault();
        }
        break;
      }
      case "Enter": {
        e.preventDefault();
        if (
          state.activeDropdownIndex >= 0 &&
          state.filteredOptions[state.activeDropdownIndex]?.is_tappable
        ) {
          this.clickOrSelect(state.activeDropdownIndex, state.filteredOptions, listboxId, from);
        } else if (onSubmit) {
          this.ctx.submit();
        }
        break;
      }
      case "Tab": {
        if (this.ctx.endTypedWord?.()) {
          e.preventDefault();
          break;
        }
        // Tab picks: the highlighted option, or the first one when nothing is
        // highlighted, as Enter or a tap on it would. Shift+Tab moves the
        // highlight back through the options without picking, wrapping at the
        // start. A calendar keeps Tab moving through its days, since its first
        // cell is no likelier answer than any other. This holds even while a
        // placeholder is visible: Tab picks an option rather than filling the
        // placeholder text.
        const tappableOptionIndices = state.filteredOptions
          .map((o, i) => (o.is_tappable ? i : -1))
          .filter((i) => i !== -1);
        if (tappableOptionIndices.length === 0) break;

        // Closed dropdown → the first Tab opens it (like ArrowDown) and lands
        // on the first option (or last, for Shift+Tab).
        if (!state.isDropdownOpen) {
          if (state.actionableSuggestions.length === 0) break;
          e.preventDefault();
          const firstIdx = e.shiftKey
            ? tappableOptionIndices[tappableOptionIndices.length - 1]
            : tappableOptionIndices[0];
          this.store.set({
            pillTapped: true,
            activeDropdownIndex: firstIdx,
          });
          break;
        }

        e.preventDefault();
        const currentPos = tappableOptionIndices.indexOf(state.activeDropdownIndex);
        // A calendar and a checkbox list keep Tab walking their rows: a
        // calendar's days are not options to pick blind, and on a checkbox
        // list a pick only ticks the row, so a second Tab would untick it.
        if (!e.shiftKey && !isCalendarFormat(state.activeFormatType) && !state.multiSelectView) {
          // Nothing highlighted, Tab accepts the likeliest answer: the first
          // option that answers, not the All row, which would skip.
          const pick =
            currentPos >= 0
              ? tappableOptionIndices[currentPos]
              : tappableOptionIndices.find((i) => !state.filteredOptions[i]?.selectsAll);
          if (pick === undefined) break;
          this.clickOrSelect(pick, state.filteredOptions, listboxId, from);
          break;
        }
        let nextPos: number;
        if (currentPos < 0) {
          // Open but nothing highlighted — land on the first (or last, Shift).
          nextPos = e.shiftKey ? tappableOptionIndices.length - 1 : 0;
        } else {
          const delta = e.shiftKey ? -1 : 1;
          nextPos =
            (currentPos + delta + tappableOptionIndices.length) % tappableOptionIndices.length;
        }
        this.store.set({
          activeDropdownIndex: tappableOptionIndices[nextPos],
        });
        break;
      }
      case "Escape": {
        // A half-picked range backs out one step at a time: the first Escape
        // drops the start the user chose, leaving the calendar up so they can
        // start the span again. Anything else would make a mis-tapped first
        // date cost the whole pick.
        if (state.dateRangeStart) {
          this.store.set({ pendingRangeStart: null });
          break;
        }
        // Escape backs out of a date pick the same way it backs out of a
        // re-edit, leaving the span's own words untouched.
        if (state.editingIdentified) {
          this.ctx.exitEditingIdentified?.();
          this.store.set({ activeDropdownIndex: -1 });
          break;
        }
        if (state.editingParam && e.target instanceof HTMLElement && state.editingTail != null) {
          const editor = e.target.closest<HTMLElement>("[data-aia-input]") ?? e.target;
          const tail = state.editingTail;
          this.ctx.exitEditMode?.();
          setCursorOffset(editor, tail);
        }
        this.store.set({ activeDropdownIndex: -1 });
        break;
      }
    }
  }

  /**
   * Keys for an open time wheel. Returns true when the key was handled.
   *
   * The wheel is not a list — it has no rows the highlight walks by index — so
   * the vertical arrows move the time a step (down is later, the way the wheel
   * reads, wherever the dropdown sits) and Enter commits it. Enter commits only
   * once the wheel has been moved: until then it is showing a suggestion, and
   * Enter keeps meaning "submit", as it does for a list with nothing
   * highlighted. Escape puts a moved wheel back on its suggestion first.
   */
  private handleTimeWheelKey(e: KeyboardEvent, state: CoreState): boolean {
    const view = state.timeView;
    if (state.activeFormatType !== "time" || !view || !state.isDropdownOpen) return false;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        // Mid-text the arrows still move the caret between lines, as they do
        // for an options list.
        if (!isCursorAtEnd(e.target, state) && !state.editingParam) return false;
        e.preventDefault();
        this.ctx.stepTime?.(e.key === "ArrowDown" ? TIME_STEP_MINUTES : -TIME_STEP_MINUTES);
        return true;
      }
      case "Enter": {
        if (!view.touched) return false;
        e.preventDefault();
        this.ctx.commitTime?.();
        return true;
      }
      case "Escape": {
        if (!view.touched) return false;
        this.store.set({ timeDraft: null });
        return true;
      }
      default:
        return false;
    }
  }

  /**
   * Index of the first tappable option in the bottom (last) row of the visual
   * grid, or null if no tappable option lives in that row. Used when opening
   * the dropdown from the input while it sits above the input — the highlight
   * should land on the row closest to the input.
   */
  private firstTappableInBottomRow(columns: number): number | null {
    const state = this.store.get();
    if (state.filteredOptions.length === 0) return null;
    const lastRow = Math.floor((state.filteredOptions.length - 1) / columns);
    const bottomRowStart = lastRow * columns;
    for (let i = bottomRowStart; i < state.filteredOptions.length; i++) {
      if (state.filteredOptions[i]?.is_tappable) return i;
    }
    return null;
  }

  /**
   * Where the highlight lands when the user arrows into a calendar: the
   * earliest day the question takes when it has one (the start of the range
   * whose end is asked), else today if the visible month holds it, otherwise
   * the month's first or last day depending on which edge the press came from. The grid's own entry point
   * (`tappableIndices[0]`) is column-major, so on a calendar it would land on
   * an arbitrary day in the first column rather than anywhere meaningful.
   */
  private dateEntryIndex(state: CoreState, fromBottom: boolean): number {
    if (state.dateFloor) {
      const floorIdx = state.filteredOptions.findIndex((o) => cellIso(o) === state.dateFloor);
      if (floorIdx >= 0) return floorIdx;
    }
    const today = isoDate(new Date());
    const todayIdx = state.filteredOptions.findIndex((o) => cellIso(o) === today);
    if (todayIdx >= 0) return todayIdx;
    const days = state.filteredOptions
      .map((o, i) => (o.is_tappable ? i : -1))
      .filter((i) => i !== -1);
    return (fromBottom ? days[days.length - 1] : days[0]) ?? 0;
  }

  /**
   * Move the highlight by whole days, skipping the padding cells that stand in
   * for the days before the 1st and after the last. Stops at the month's edges
   * rather than wrapping — a wrap would silently jump the user four weeks
   * across a calendar they are reading positionally.
   */
  private stepDateDay(state: CoreState, delta: number): void {
    for (
      let i = state.activeDropdownIndex + delta;
      i >= 0 && i < state.filteredOptions.length;
      i += delta
    ) {
      if (state.filteredOptions[i]?.is_tappable) {
        this.store.set({ activeDropdownIndex: i });
        return;
      }
    }
  }

  /**
   * Move the highlight one week, which on a 7-column grid is exactly ±7 cells.
   * Landing outside the month returns to the input — the same escape the
   * options grid offers at its top and bottom rows, so a calendar is never a
   * trap the user can only leave with Escape.
   */
  private stepDateWeek(state: CoreState, delta: number): void {
    const next = state.activeDropdownIndex + delta;
    this.store.set({
      activeDropdownIndex: state.filteredOptions[next]?.is_tappable ? next : -1,
    });
  }

  private getTappableIndices(columns: number): number[] {
    const state = this.store.get();
    const tappable = state.filteredOptions
      .map((o, i) => (o.is_tappable ? i : -1))
      .filter((i) => i !== -1);
    const buckets: number[][] = Array.from({ length: columns }, () => []);
    for (const i of tappable) buckets[i % columns].push(i);
    return buckets.flat();
  }

  /**
   * The grid uses a container query to switch between 1 and 2 columns based on
   * width, so the prop value can disagree with what's actually rendered. Read
   * the live column count from the grid; fall back to the prop if unavailable.
   *
   * Walks up from the first option, skipping any ancestor whose
   * `gridTemplateColumns` is the default `"none"` (e.g. framework wrapper
   * components — Angular renders each option inside an `<aia-suggestion-item>`
   * tag between the `<div>` and the actual grid container). Without the walk,
   * the wrapper would silently collapse left/right navigation to a single
   * column even when the actual grid renders multiple.
   *
   * The walk is bounded by the listbox element itself: any grid further up the
   * tree is unrelated (e.g. a CSS Grid page layout). Without the bound, a page
   * wrapper with `grid-template-columns` set would be picked up first and break
   * left/right navigation in the dropdown.
   */
  private getEffectiveColumns(from: Node | null): number {
    const listbox = getElementByIdFor(from, this.ctx.listboxId);
    // No listbox in the DOM yet (e.g. the dropdown's *ngIf hasn't resolved on
    // the first tick) — there's no grid to measure, and without a valid
    // boundary the walk below would climb to the document root and could pick
    // up an unrelated page-level CSS grid. Fall back to the configured columns.
    if (!listbox) return this.store.get().multiSelectView ? 1 : this.ctx.columns;
    const firstOption = getElementByIdFor(from, `${this.ctx.listboxId}-option-0`);
    let el: HTMLElement | null = firstOption?.parentElement ?? null;
    while (el) {
      const gtc = getComputedStyle(el).gridTemplateColumns;
      if (gtc && gtc !== "none") {
        const tracks = gtc.split(" ").filter(Boolean).length;
        if (tracks > 0) return tracks;
      }
      if (el === listbox) break;
      el = el.parentElement;
    }
    return this.ctx.columns;
  }

  private clickOrSelect(
    index: number,
    options: SuggestionOption[],
    listboxId: string,
    from: Node | null,
  ) {
    const optionEl = getElementByIdFor(from, `${listboxId}-option-${index}`);
    if (optionEl) {
      optionEl.click();
    } else {
      this.ctx.selectOption(options[index]);
    }
  }
}
