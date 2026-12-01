import { CommonModule } from "@angular/common";
import {
  type AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  EventEmitter,
  Input,
  type OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { LocationPlace, LocationView } from "@magicx-eng/ai-autocomplete-vanilla";

// One stable id per mounted field, for the rows' aria-activedescendant.
let fieldSeq = 0;

/**
 * The focused element as seen from `node`'s root. Inside a shadow root
 * `document.activeElement` is the host, so focus checks must ask the
 * element's own root (vanilla's `activeElementFor`).
 */
function activeElementFor(node: Node): Element | null {
  const root = node.getRootNode() as Document | ShadowRoot;
  return root.activeElement ?? null;
}

/** The selection that owns `node`: its shadow root's where the engine has one, else the document's. */
function selectionFor(node: Node): Selection | null {
  const root = node.getRootNode() as (Document | ShadowRoot) & {
    getSelection?: () => Selection | null;
  };
  return root.getSelection?.() ?? document.getSelection();
}

/** The caret inside a contentEditable `el`, to hand back later; null for anything else. */
function captureCaret(el: HTMLElement): Range | null {
  if (!el.isContentEditable) return null;
  const selection = selectionFor(el);
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  return el.contains(range.startContainer) ? range.cloneRange() : null;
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
  const selection = selectionFor(target);
  if (!selection) return;
  let range = saved;
  if (!range || !range.startContainer.isConnected || !target.contains(range.startContainer)) {
    range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * The dropdown's location body, rendered in place of the options grid for a
 * location parameter that came with no options. Angular analogue of vanilla's
 * `renderLocationField` and React's `<LocationField>`: a search field over
 * the server's location search, and the places it returned.
 *
 * The search itself — debounce, cancellation, results, highlight — lives in
 * the core. This component only moves focus: into the field when a saved
 * location is re-edited (a click into it focuses it as any input), and back
 * to the input it came from before an answer, on Escape or backspacing out of
 * an empty field, or when the field goes away.
 *
 * @internal
 */
@Component({
  selector: "aia-location-field",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./location-field.component.html",
  styleUrls: ["./location-field.component.css"],
})
export class LocationFieldComponent implements AfterViewChecked, OnDestroy {
  /** The core's `locationView`: the field's text and the places found for it. */
  @Input() view: LocationView | null = null;
  /** Placeholder and accessible name of the field ("Say a location"). */
  @Input() searchLabel = "";
  /** Shown when a search found nothing ("No places found"). */
  @Input() noResultsLabel = "";
  /** Says Enter answers with the typed text ("Press Enter to use what you typed"). */
  @Input() useTypedLabel = "";
  /**
   * Whether the widget has focus. Opening the field leaves the caret in the
   * input; the field only takes focus on its own for a re-edit (`reediting`),
   * and never pulls focus onto a page the user wasn't typing in.
   */
  @Input() widgetFocused = false;
  /**
   * True while a saved location is being re-edited (its chip tapped): the
   * field takes focus with that answer selected, so typing replaces it.
   * Otherwise the field takes focus only when the user clicks into it.
   */
  @Input() reediting = false;
  /** False while the panel is closed: the field leaves the tab order. */
  @Input() visible = true;
  /**
   * False for the press window after an answer: the answered pill's field is
   * still on screen and must not take a second answer.
   */
  @Input() interactive = true;

  /** The field's text changed — the core's `setLocationQuery`. */
  @Output() readonly query = new EventEmitter<string>();
  /** ArrowDown / ArrowUp — the core's `moveLocationHighlight`. */
  @Output() readonly move = new EventEmitter<number>();
  /** Answer: the place at the index, else the highlighted place, else the typed text — the core's `commitLocation`. */
  @Output() readonly answer = new EventEmitter<number | undefined>();
  /** The field took or let go of focus — the core's `setLocationFieldFocused`. */
  @Output() readonly focusChange = new EventEmitter<boolean>();

  @ViewChild("input", { static: true }) inputRef!: ElementRef<HTMLInputElement>;
  @ViewChild("root", { static: true }) rootRef!: ElementRef<HTMLElement>;
  @ViewChild("field", { static: true }) fieldRef!: ElementRef<HTMLElement>;

  readonly fieldId = `aia-location-${++fieldSeq}`;
  // Where focus goes back to: the input the field took it from.
  private returnTo: HTMLElement | null = null;
  // The caret `returnTo` had when the field took focus; restored on the way back.
  private returnRange: Range | null = null;
  // Set while the field hands focus back, so its own blur isn't read as leaving.
  private returning = false;
  // The user left the field for the input; don't pull focus back until the
  // widget loses focus altogether.
  private declined = false;
  // Whether the last check was a re-edit; a re-edit starting clears `declined`.
  private wasReediting = false;
  private focusQueued = false;
  // Whether the core was last told the field holds focus. A field that goes
  // away while this is set must release the claim, or the widget counts as
  // focused with nothing focused.
  private claimed = false;

  get trimmedQuery(): string {
    return this.view?.query.trim() ?? "";
  }

  get activeDescendant(): string | null {
    const view = this.view;
    if (!view || view.highlighted < 0 || view.highlighted >= view.places.length) return null;
    return this.rowId(view.highlighted);
  }

  rowId(index: number): string {
    return `${this.fieldId}-row-${index}`;
  }

  trackPlace(_index: number, place: LocationPlace): string {
    return place.id;
  }

  ngAfterViewChecked(): void {
    // A re-edit starting clears an earlier decline: with two location questions
    // in a row the field never goes away, so a decline left over from the
    // other question would stop the tapped answer from opening. Read only
    // while the widget has focus: the checks of a click back into the input
    // can briefly drop it, and that must not count as a new re-edit.
    if (this.widgetFocused) {
      if (this.reediting && !this.wasReediting) this.declined = false;
      this.wasReediting = this.reediting;
    }
    const input = this.inputRef.nativeElement;
    const view = this.view;
    // Never fight the user's caret: only an outside change (a re-edit opening
    // the field on its answer) writes the text.
    if (view && input.value !== view.query && !this.hasFocus()) {
      input.value = view.query;
    }
    // The panel closed with focus still in the field — the core let go of the
    // location pill (a skip, say) while the field held focus, and the closing
    // panel keeps drawing it to fade out. Focus must not stay in a field
    // nobody can see: hand it back to the input it came from.
    if (!this.visible && this.hasFocus()) {
      this.declined = true;
      this.handBack();
      return;
    }
    if (!this.widgetFocused) {
      // Only once focus has really left the widget. Focus moving straight
      // from the field to the input (a click on it, Tab) blurs the field
      // before the input gains focus, and a check in between sees the widget
      // unfocused; resetting there made the input's focus read as "came back
      // to the widget", and the field took focus straight back. A task, not
      // a microtask: the browser runs microtasks between the blur and the
      // focus of a single click, so only a task sees where focus landed.
      setTimeout(() => {
        if (this.widgetFocused) return;
        const target = this.returnTo;
        if (target && activeElementFor(target) === target) return;
        this.declined = false;
      }, 0);
      return;
    }
    // Only a re-edit moves the caret into the field; a fresh location question
    // leaves it in the input. Not during the press window either: the
    // answered field is on its way out.
    if (
      !this.reediting ||
      this.declined ||
      !this.interactive ||
      this.focusQueued ||
      this.hasFocus()
    ) {
      return;
    }
    // After this check, so the focus events don't land mid change detection.
    this.focusQueued = true;
    queueMicrotask(() => {
      this.focusQueued = false;
      if (
        !input.isConnected ||
        !this.reediting ||
        this.declined ||
        !this.widgetFocused ||
        !this.interactive
      )
        return;
      if (this.hasFocus()) return;
      this.rememberReturn();
      // Claim focus before the input's blur, which would otherwise close the panel.
      this.reportFocus(true);
      input.focus({ preventScroll: true });
      // focus() can be refused (a field still hidden by the panel's
      // transition, say). No blur follows a focus that never arrived, so
      // release the claim here or the widget counts as focused forever.
      // Stop trying until the widget next gains focus: releasing the claim
      // re-runs change detection, and a retry on every check would loop forever.
      if (!this.hasFocus()) {
        this.declined = true;
        this.reportFocus(false);
        return;
      }
      // A re-edit opens the field on its answer: selected, so typing replaces it.
      if (input.value) input.select();
    });
  }

  /**
   * The field can go away while it holds focus — the dropdown withholds it
   * while a request is in flight (a skip that fetches, say). Angular removes
   * the node before this hook runs, so focus may already have fallen to the
   * body: hand it back to the input it came from, and release the claim.
   */
  ngOnDestroy(): void {
    if (!this.claimed) return;
    this.claimed = false;
    this.restoreAfterRemoval();
    this.focusChange.emit(false);
  }

  /**
   * A press anywhere on the field (the input, its search icon, its padding —
   * the label focuses the input for all of them) must reach it: the dropdown
   * root cancels every mousedown inside it, so this one stops here — and
   * claims focus before the editor's blur, which would otherwise close the
   * panel.
   */
  onPress(event: MouseEvent): void {
    if (!(event.target instanceof Node) || !this.fieldRef.nativeElement.contains(event.target)) {
      return;
    }
    event.stopPropagation();
    this.rememberReturn();
    this.reportFocus(true);
  }

  onInput(): void {
    this.query.emit(this.inputRef.nativeElement.value);
  }

  onFocus(event?: FocusEvent): void {
    this.rememberKeyboardReturn(event?.relatedTarget ?? null);
    this.reportFocus(true);
  }

  onBlur(): void {
    if (this.returning) return;
    this.declined = true;
    this.reportFocus(false);
    // A blur fired by the field's own removal (some engines fire one) leaves
    // focus on the body; once the removal is done, hand it back.
    queueMicrotask(() => this.restoreAfterRemoval());
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        this.move.emit(event.key === "ArrowDown" ? 1 : -1);
        return;
      case "Enter":
        event.preventDefault();
        if (!this.interactive) return;
        this.handBack(true);
        this.answer.emit(undefined);
        return;
      // Tab is left to the browser. The dropdown sits before the input in
      // the DOM, so the field is the input's previous tab stop: Tab goes
      // forward to the input, Shift+Tab to whatever precedes the widget.
      case "Escape":
        // Back to the input, the pill left as it was.
        event.preventDefault();
        event.stopPropagation();
        this.declined = true;
        this.handBack();
        return;
      case "Backspace":
        // Backspacing past the start of an empty field goes back to the input.
        if (this.inputRef.nativeElement.value !== "") return;
        event.preventDefault();
        this.declined = true;
        this.handBack();
        return;
    }
  }

  /**
   * Taps on result rows are handled here, on the results container, never by
   * listeners on the rows — rows appear when a search lands, and content that
   * appears mid-tap carrying its own listeners cancels the tap on iOS.
   */
  onResultsClick(event: MouseEvent): void {
    if (!this.interactive || !(event.target instanceof Element)) return;
    const row = event.target.closest<HTMLElement>("[data-aia-location-row]");
    if (!row) return;
    this.handBack(true);
    this.answer.emit(Number(row.getAttribute("data-aia-index")));
  }

  private hasFocus(): boolean {
    const input = this.inputRef.nativeElement;
    return activeElementFor(input) === input;
  }

  private reportFocus(focused: boolean): void {
    this.claimed = focused;
    this.focusChange.emit(focused);
  }

  /** After the field left the document with focus in it: focus back on the input it came from. */
  private restoreAfterRemoval(): void {
    const input = this.inputRef.nativeElement;
    const target = this.returnTo;
    if (input.isConnected || !target?.isConnected) return;
    const active = activeElementFor(target);
    if (active && active !== document.body && active !== input) return;
    focusWithCaret(target, this.returnRange);
  }

  private rememberReturn(): void {
    const active = activeElementFor(this.rootRef.nativeElement);
    const input = this.inputRef.nativeElement;
    if (
      active instanceof HTMLElement &&
      active !== input &&
      active !== document.body &&
      !this.rootRef.nativeElement.contains(active)
    ) {
      this.returnTo = active;
      this.returnRange = captureCaret(active);
    }
  }

  /**
   * Focus arriving without a press (Shift+Tab) records where it came from, so
   * Escape and Backspace can hand it back; a press already recorded it.
   */
  private rememberKeyboardReturn(from: EventTarget | null): void {
    if (!(from instanceof HTMLElement) || from === this.returnTo) return;
    if (from === document.body || this.rootRef.nativeElement.contains(from)) return;
    this.returnTo = from;
    this.returnRange = captureCaret(from);
  }

  /** Hand focus back to the input before an answer, so the field going away never strands it. */
  private handBack(answered = false): void {
    // An answered field stays on screen through the press window; it must not
    // take focus back in that time, or focus is stranded when it goes.
    if (answered) this.declined = true;
    const target = this.returnTo;
    if (target?.isConnected && this.hasFocus()) {
      this.returning = true;
      focusWithCaret(target, this.returnRange);
      this.returning = false;
    }
    this.reportFocus(false);
  }
}
