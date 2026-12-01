import type { LocationView } from "@magicx-eng/ai-autocomplete-vanilla";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import styles from "./LocationField.module.css";

export interface LocationFieldProps {
  /** The core's `locationView`: the field's text and the places found for it. */
  view: LocationView;
  /** Placeholder and accessible name of the field ("Say a location"). */
  searchLabel: string;
  /** Shown when a search found nothing ("No places found"). */
  noResultsLabel: string;
  /** Says Enter answers with the typed text ("Press Enter to use what you typed"). */
  useTypedLabel: string;
  /**
   * Whether the widget has focus. Opening the field leaves the caret in the
   * input; the field only takes focus on its own for a re-edit (`reediting`),
   * and never pulls focus onto a page the user wasn't typing in.
   */
  widgetFocused: boolean;
  /**
   * True while a saved location is being re-edited (its chip tapped): the
   * field takes focus with that answer selected, so typing replaces it.
   * Otherwise the field takes focus only when the user clicks into it.
   */
  reediting?: boolean;
  /** False while the panel is closed: the field leaves the tab order. */
  visible?: boolean;
  /**
   * False for the press window after an answer: the answered pill's field is
   * still on screen and must not take a second answer.
   */
  interactive?: boolean;
  /** The field's text changed — the core's `setLocationQuery`. */
  onQuery: (query: string) => void;
  /** ArrowDown / ArrowUp — the core's `moveLocationHighlight`. */
  onMove: (delta: number) => void;
  /** Answer: the place at `index`, else the highlighted place, else the typed text — the core's `commitLocation`. */
  onCommit: (index?: number) => void;
  /** The field took or let go of focus — the core's `setLocationFieldFocused`. */
  onFocusChange: (focused: boolean) => void;
}

// React 17 has no useId; one stable id per mounted field is all this needs.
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

const PIN = (
  <svg
    className={styles.icon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
);

const SEARCH = (
  <svg
    className={styles.icon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

/**
 * The dropdown's location body, rendered in place of the options grid for a
 * location parameter that came with no options. React analogue of vanilla's
 * `renderLocationField`: a search field over the server's location search,
 * and the places it returned.
 *
 * The search itself — debounce, cancellation, results, highlight — lives in
 * the core. This component only moves focus: into the field when a saved
 * location is re-edited (a click into it focuses it as any input), and back
 * to the input it came from before an answer, on Escape or backspacing out of
 * an empty field, or when the field goes away.
 */
export function LocationField({
  view,
  searchLabel,
  noResultsLabel,
  useTypedLabel,
  widgetFocused,
  reediting = false,
  visible = true,
  interactive = true,
  onQuery,
  onMove,
  onCommit,
  onFocusChange,
}: LocationFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLLabelElement>(null);
  // Where focus goes back to: the input the field took it from.
  const returnTo = useRef<HTMLElement | null>(null);
  // The caret `returnTo` had when the field took focus; restored on the way back.
  const returnRange = useRef<Range | null>(null);
  // Set while the field hands focus back, so its own blur isn't read as leaving.
  const returning = useRef(false);
  // The user left the field for the input; don't pull focus back until the
  // widget loses focus altogether.
  const declined = useRef(false);
  // Whether the last render was a re-edit; a re-edit starting clears `declined`.
  const wasReediting = useRef(false);
  // Whether the core was last told the field holds focus. A field that goes
  // away while this is set must release the claim, or the widget counts as
  // focused with nothing focused.
  const claimed = useRef(false);
  const widgetFocusedRef = useRef(widgetFocused);
  widgetFocusedRef.current = widgetFocused;
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;
  const reportFocus = (focused: boolean) => {
    claimed.current = focused;
    onFocusChange(focused);
  };
  const hasFocus = () => {
    const input = inputRef.current;
    return input != null && activeElementFor(input) === input;
  };
  const rememberReturn = () => {
    const root = rootRef.current;
    if (!root) return;
    const active = activeElementFor(root);
    if (
      active instanceof HTMLElement &&
      active !== inputRef.current &&
      active !== document.body &&
      !root.contains(active)
    ) {
      returnTo.current = active;
      returnRange.current = captureCaret(active);
    }
  };
  // Focus arriving without a press (Shift+Tab) records where it came from, so
  // Escape and Backspace can hand it back; a press already recorded it.
  const rememberKeyboardReturn = (from: EventTarget | null) => {
    const root = rootRef.current;
    if (!root || !(from instanceof HTMLElement) || from === returnTo.current) return;
    if (from === document.body || root.contains(from)) return;
    returnTo.current = from;
    returnRange.current = captureCaret(from);
  };
  const fieldId = useRef<string | null>(null);
  if (fieldId.current === null) fieldId.current = `aia-location-${++fieldSeq}`;
  const rowIdPrefix = `${fieldId.current}-row-`;

  // Never fight the user's caret: only an outside change (a re-edit opening
  // the field on its answer) writes the text.
  useEffect(() => {
    const input = inputRef.current;
    if (input && input.value !== view.query && activeElementFor(input) !== input) {
      input.value = view.query;
    }
  }, [view.query]);

  useEffect(() => {
    // A re-edit starting clears an earlier decline: with two location questions
    // in a row the field never goes away, so a decline left over from the
    // other question would stop the tapped answer from opening. Read only
    // while the widget has focus: the renders of a click back into the input
    // can briefly drop it, and that must not count as a new re-edit.
    if (widgetFocused) {
      if (reediting && !wasReediting.current) declined.current = false;
      wasReediting.current = reediting;
    }
    const input = inputRef.current;
    if (!input) return;
    // The panel closed with focus still in the field — the core let go of the
    // location pill (a skip, say) while the field held focus, and the closing
    // panel keeps drawing it to fade out. Focus must not stay in a field
    // nobody can see: hand it back to the input it came from.
    if (!visible && hasFocus()) {
      declined.current = true;
      handBack();
      return;
    }
    if (!widgetFocused) {
      // Only once focus has really left the widget. Focus moving straight
      // from the field to the input (a click on it, Tab) blurs the field
      // before the input gains focus, and a render in between sees the widget
      // unfocused; resetting there made the input's focus read as "came back
      // to the widget", and the field took focus straight back. A task, not
      // a microtask: the browser runs microtasks between the blur and the
      // focus of a single click, so only a task sees where focus landed.
      setTimeout(() => {
        if (widgetFocusedRef.current) return;
        const target = returnTo.current;
        if (target && activeElementFor(target) === target) return;
        declined.current = false;
      }, 0);
      return;
    }
    // Only a re-edit moves the caret into the field; a fresh location question
    // leaves it in the input. Not during the press window either: the
    // answered field is on its way out.
    if (!reediting || declined.current || !interactive || hasFocus()) return;
    rememberReturn();
    // Claim focus before the input's blur, which would otherwise close the panel.
    reportFocus(true);
    input.focus({ preventScroll: true });
    // focus() can be refused (a field still hidden by the panel's transition,
    // say). No blur follows a focus that never arrived, so release the claim
    // here or the widget counts as focused forever.
    // Stop trying until the widget next gains focus: releasing the claim
    // re-renders, and a retry on every render would loop forever.
    if (!hasFocus()) {
      declined.current = true;
      reportFocus(false);
      return;
    }
    // A re-edit opens the field on its answer: selected, so typing replaces it.
    if (input.value) input.select();
  });

  // The field can go away while it holds focus — the dropdown withholds it
  // while a request is in flight (a skip that fetches, say). Hand focus back
  // and release the claim before the node is removed: a layout-effect cleanup
  // runs while the input is still in the document, a passive one doesn't.
  useLayoutEffect(
    () => () => {
      if (!claimed.current) return;
      const input = inputRef.current;
      const target = returnTo.current;
      if (target?.isConnected && input && activeElementFor(input) === input) {
        returning.current = true;
        focusWithCaret(target, returnRange.current);
        returning.current = false;
      }
      claimed.current = false;
      onFocusChangeRef.current(false);
    },
    [],
  );

  const handBack = (answered = false) => {
    // An answered field stays on screen through the press window; it must not
    // take focus back in that time, or focus is stranded when it goes.
    if (answered) declined.current = true;
    const target = returnTo.current;
    if (target?.isConnected && hasFocus()) {
      returning.current = true;
      focusWithCaret(target, returnRange.current);
      returning.current = false;
    }
    reportFocus(false);
  };

  const trimmed = view.query.trim();
  const highlightedId =
    view.highlighted >= 0 && view.highlighted < view.places.length
      ? `${rowIdPrefix}${view.highlighted}`
      : undefined;

  let body: ReactNode = null;
  if (view.places.length > 0) {
    body = view.places.map((place, index) => (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the field drives the list from the keyboard (ArrowUp/ArrowDown/Enter).
      // biome-ignore lint/a11y/useFocusableInteractive: rows are never focused; the field points at the highlighted one with aria-activedescendant.
      <div
        key={place.id}
        id={`${rowIdPrefix}${index}`}
        role="option"
        aria-selected={index === view.highlighted}
        className={index === view.highlighted ? `${styles.row} ${styles.highlighted}` : styles.row}
        data-aia-location-row=""
        data-aia-index={index}
        onClick={() => {
          if (!interactive) return;
          handBack(true);
          onCommit(index);
        }}
      >
        <span className={styles.pin}>{PIN}</span>
        <span className={styles.text}>
          <span className={styles.name}>{place.name}</span>
          {place.secondary && <span className={styles.secondary}>{place.secondary}</span>}
        </span>
      </div>
    ));
  } else if (view.status === "loading") {
    body = (
      <div className={styles.loading} data-aia-location-loading="">
        <span className={styles.loadingBar} />
        <span className={styles.loadingBar} />
        <span className={styles.loadingBar} />
      </div>
    );
  } else if (trimmed) {
    body = (
      <div className={styles.note} data-aia-location-note="">
        {view.status === "done" && <span className={styles.empty}>{noResultsLabel}</span>}
        <span>{useTypedLabel}</span>
      </div>
    );
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only lets a press on the field through the dropdown's mousedown guard; it handles no interaction itself.
    <div
      ref={rootRef}
      className={styles.location}
      data-aia-location=""
      // A press anywhere on the field (the input, its search icon, its
      // padding — the label focuses the input for all of them) must reach it:
      // the dropdown root cancels every mousedown inside it, so this one stops
      // here — and claims focus before the editor's blur, which would
      // otherwise close the panel.
      onMouseDown={(e) => {
        if (!(e.target instanceof Node) || !fieldRef.current?.contains(e.target)) return;
        e.stopPropagation();
        rememberReturn();
        reportFocus(true);
      }}
    >
      <label ref={fieldRef} className={styles.field}>
        {SEARCH}
        <input
          ref={inputRef}
          type="text"
          className={styles.input}
          data-aia-location-input=""
          defaultValue={view.query}
          placeholder={searchLabel}
          aria-label={searchLabel}
          aria-activedescendant={highlightedId}
          autoComplete="off"
          autoCapitalize="words"
          // Enter answers the pill, so mobile keyboards label it "done".
          enterKeyHint="done"
          spellCheck={false}
          tabIndex={visible ? 0 : -1}
          onChange={(e) => onQuery(e.target.value)}
          onFocus={(e) => {
            rememberKeyboardReturn(e.relatedTarget);
            reportFocus(true);
          }}
          onBlur={() => {
            if (returning.current) return;
            declined.current = true;
            reportFocus(false);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            switch (e.key) {
              case "ArrowDown":
              case "ArrowUp":
                e.preventDefault();
                onMove(e.key === "ArrowDown" ? 1 : -1);
                return;
              case "Enter":
                e.preventDefault();
                if (!interactive) return;
                handBack(true);
                onCommit();
                return;
              // Tab is left to the browser. The dropdown sits before the
              // input in the DOM, so the field is the input's previous tab
              // stop: Tab goes forward to the input, Shift+Tab to whatever
              // precedes the widget.
              case "Escape":
                // Back to the input, the pill left as it was.
                e.preventDefault();
                e.stopPropagation();
                declined.current = true;
                handBack();
                return;
              case "Backspace":
                // Backspacing past the start of an empty field goes back to the input.
                if (e.currentTarget.value !== "") return;
                e.preventDefault();
                declined.current = true;
                handBack();
                return;
            }
          }}
        />
      </label>
      <div className={styles.results} data-aia-location-results="" aria-live="polite">
        {body}
      </div>
    </div>
  );
}
