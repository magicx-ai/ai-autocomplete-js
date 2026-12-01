import { isTouchPrimary } from "../dom/pickFocus";
import type { DerivedStore } from "../state";
import type { CoreDerivedState, CoreInputState } from "../types";

/**
 * Keeps the open dropdown on screen when a touch device's keyboard goes away.
 *
 * On a phone, the shopper often dismisses the keyboard to see what it was
 * covering: a tap on the page, or the keyboard's own done / hide control.
 * Either one blurs the field, and the dropdown closed with it, taking the
 * options and the product strip away at the moment the shopper was trying to
 * see them (2026-10-26, from a Shopify storefront). So on a touch-primary
 * device the dropdown survives that blur, and the next tap outside the widget
 * closes it.
 *
 * - `dropdownHeld` latches on while the panel is open and the field is focused
 *   on a touch-primary device, and the derived focus gate reads
 *   `isFocused || dropdownHeld` (derive/dropdown.ts). The blur therefore
 *   changes nothing on screen in the same notification it arrives in. Written
 *   before the blur, never by a subscriber reacting to it, which would close
 *   the panel for a frame (see the lessons.md entry on subscriber-written
 *   flags).
 * - It latches off whenever the panel closes for any other reason, so a hold
 *   never re-opens a panel that had already closed.
 * - A press outside the widget on something the shopper acts on — a link, a
 *   button, another field: a theme's close button for its search drawer — is
 *   not a keyboard dismissal. The latch is dropped at `pointerdown`, before
 *   the blur that press causes, so the panel closes with the blur as it always
 *   has, and never lingers (with the page dimmed behind it) in a drawer that
 *   is closing. A press on plain page content keeps the latch.
 * - While the panel is held and the field is not focused, the next tap
 *   outside the widget releases it. A touch that turns into a scroll is not a
 *   tap (the browser cancels the pointer), so scrolling the page leaves the
 *   panel up.
 *
 * - A declined press that turns out not to blur the field (a Tier 2
 *   consumer's own input, tapped to move the caret; a button iOS doesn't move
 *   focus to) is not a decision about the panel. RELEASE_DELAY_MS after it,
 *   when any blur it caused would have arrived (on touch the blur follows
 *   `pointerup`), a field that is still focused re-latches.
 *
 * - A pick is one step for the latch (`through`). Answering or skipping the
 *   last question on screen leaves the panel with nothing to show until the
 *   request that pick fires starts loading, a moment later in the same call.
 *   A field that is focused re-latches then; a field that is not (the shopper
 *   put the keyboard away, and a pick on a touch device does not focus it;
 *   or the pick itself is about to blur it)
 *   has nothing to re-latch it, so the latch is kept across that gap and
 *   judged once the pick is done.
 *
 * The release waits RELEASE_DELAY_MS and is dropped if the field has been
 * focused in the meantime. A tap on a field the SDK doesn't mark (a Tier 2
 * consumer's own input) lands outside, and its focus arrives just after the
 * pointer is released. Closing the panel in between would flash it shut and
 * open again.
 */
const RELEASE_DELAY_MS = 150;
/** The two roots the SDK owns — presses on either are inside the widget. */
const INSIDE_SELECTOR = "[data-aia-dropdown], [data-aia-input-wrapper]";
/** What a press outside the widget is aimed at when it is not dismissing the keyboard. */
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  "[contenteditable]:not([contenteditable='false'])",
  "[role='button']",
  "[role='link']",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export class HoldOpenController {
  private readonly unsubscribe: () => void;
  private listening = false;
  /** The press that is about to blur the field was aimed at something else. */
  private declined = false;
  private pressOutside = false;
  /** The current press began while the field was focused — it is the one dismissing the keyboard, not a release. */
  private pressWhileFocused = false;
  private recheckTimer: ReturnType<typeof setTimeout> | null = null;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** Picks in progress (they nest): the latch is not dropped inside one. */
  private picking = 0;

  constructor(
    private store: DerivedStore<CoreInputState, CoreDerivedState>,
    /** The instance's mount element. A press inside it, or on its shadow host, is inside. */
    private container: HTMLElement | null,
  ) {
    this.unsubscribe = store.subscribe(() => this.sync());
  }

  dispose() {
    this.unsubscribe();
    this.listen(false);
    this.cancelRelease();
    if (this.recheckTimer !== null) clearTimeout(this.recheckTimer);
    this.recheckTimer = null;
  }

  /**
   * Run a pick (an answer or a skip, with the request it fires) as one step:
   * a panel that is closed part-way through it keeps its latch, and is judged
   * by the state the pick leaves behind.
   */
  through<T>(pick: () => T): T {
    this.picking++;
    try {
      return pick();
    } finally {
      this.picking--;
      if (this.picking === 0) this.sync();
    }
  }

  /**
   * The field is about to be blurred on purpose (a pick puts the keyboard
   * away): make sure the open panel is latched first. Written here, ahead of
   * the blur, never in reaction to it (see the lessons.md entry on
   * subscriber-written flags). `sync` normally has it latched already; a
   * press it declined a moment ago is the case it has not.
   */
  holdThroughBlur() {
    const s = this.store.get();
    if (!isTouchPrimary() || !s.isDropdownOpen || s.dropdownHeld) return;
    this.declined = false;
    this.store.set({ dropdownHeld: true });
  }

  // Runs as a store subscriber, but only ever writes the latch while the panel
  // is open and focused — ahead of any blur — or once it has already closed;
  // it never reacts to the blur itself (see the lessons.md entry on
  // subscriber-written flags).
  private sync() {
    const s = this.store.get();
    const touch = isTouchPrimary();
    if (!s.isFocused) this.declined = false;
    if (!s.isDropdownOpen) {
      if (s.dropdownHeld && this.picking === 0) this.store.set({ dropdownHeld: false });
    } else if (s.isFocused && !s.dropdownHeld && !this.declined && touch) {
      this.store.set({ dropdownHeld: true });
    }
    const after = this.store.get();
    this.listen(touch && after.isDropdownOpen);
    if (after.isFocused) this.cancelRelease();
  }

  private listen(on: boolean) {
    if (on === this.listening || typeof document === "undefined") return;
    this.listening = on;
    // Capture: a page handler that stops propagation must not hide the press.
    if (on) {
      document.addEventListener("pointerdown", this.onPointerDown, true);
      document.addEventListener("pointerup", this.onPointerUp, true);
      document.addEventListener("pointercancel", this.onPointerCancel, true);
      return;
    }
    document.removeEventListener("pointerdown", this.onPointerDown, true);
    document.removeEventListener("pointerup", this.onPointerUp, true);
    document.removeEventListener("pointercancel", this.onPointerCancel, true);
    this.pressOutside = false;
  }

  private onPointerDown = (e: Event) => {
    const path = e.composedPath();
    const inside = this.isInside(path);
    this.pressOutside = !inside;
    const s = this.store.get();
    this.pressWhileFocused = s.isFocused;
    if (inside || !s.isFocused) return;
    // The field is focused and this press will blur it: decide now, before
    // the blur, whether the panel survives it.
    this.declined = path.some((n) => n instanceof Element && n.matches(INTERACTIVE_SELECTOR));
    if (this.declined && s.dropdownHeld) this.store.set({ dropdownHeld: false });
    else if (!this.declined && !s.dropdownHeld && s.isDropdownOpen) {
      this.store.set({ dropdownHeld: true });
    }
  };

  private onPointerCancel = () => {
    this.pressOutside = false;
    if (this.pressWhileFocused && this.declined) this.scheduleRecheck();
    this.pressWhileFocused = false;
  };

  private onPointerUp = (e: Event) => {
    const tappedOutside = this.pressOutside && !this.isInside(e.composedPath());
    const startedFocused = this.pressWhileFocused;
    this.pressOutside = false;
    this.pressWhileFocused = false;
    if (startedFocused) {
      if (this.declined) this.scheduleRecheck();
      return;
    }
    if (!tappedOutside || this.store.get().isFocused) return;
    this.cancelRelease();
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      const s = this.store.get();
      if (s.dropdownHeld && !s.isFocused) this.store.set({ dropdownHeld: false });
    }, RELEASE_DELAY_MS);
  };

  private scheduleRecheck() {
    if (this.recheckTimer !== null) clearTimeout(this.recheckTimer);
    this.recheckTimer = setTimeout(() => {
      this.recheckTimer = null;
      if (!this.declined || !this.store.get().isFocused) return;
      this.declined = false;
      this.sync();
    }, RELEASE_DELAY_MS);
  }

  private cancelRelease() {
    if (this.releaseTimer === null) return;
    clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
  }

  private isInside(path: EventTarget[]): boolean {
    const container = this.container;
    const root = container?.getRootNode();
    const host = typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot ? root.host : null;
    for (const node of path) {
      if (node === container || node === host) return true;
      if (node instanceof Element && node.matches(INSIDE_SELECTOR)) return true;
    }
    return false;
  }
}
