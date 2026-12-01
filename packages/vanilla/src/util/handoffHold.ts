import type { TimerScheduler } from "./TimerScheduler";

/**
 * How long a hand-off to the integration's own page (a submit, a product tap)
 * stays marked in progress when nothing else ends it: the handler neither
 * navigated away nor returned a promise.
 */
export const HANDOFF_BUSY_TIMEOUT_MS = 8000;

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value != null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/**
 * What a framework wrapper's stand-in listener answers when the integration
 * supplied no handler of its own. The wrappers register one listener up
 * front, whatever the integration passed, so the core cannot tell an unhandled
 * selection from a handled one by counting listeners: a hand-off nobody
 * handles marks nothing in progress.
 *
 * @internal for the React and Angular packages.
 */
export const HANDOFF_NOT_HANDLED: unique symbol = Symbol("aia.handoff.not-handled");

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export interface HandoffHoldOptions {
  /** The owner's timers, which it clears on destroy. */
  timers: TimerScheduler;
  /** Names this hold's timers among them. */
  name: string;
  /**
   * Matches the control the hand-off was started from, wherever it is drawn:
   * a press on it is the repeat the hold ignores, not the shopper moving on.
   */
  controls: string;
  /** Where the shopper's next interaction is listened for. */
  document: () => Document | null | undefined;
  /** A key the widget's own input handled: typing there is not moving on. */
  ownsKey: (event: Event) => boolean;
  onEnd: () => void;
  /**
   * False for a hold whose owner bounds it with a timer of its own: it then
   * does not end after {@link HANDOFF_BUSY_TIMEOUT_MS}. Default: true.
   */
  expires?: boolean;
}

/**
 * One hand-off in progress: the time between the integration's handler being
 * called (`onSubmit`, `onProductSelect`) and its page taking over. While it is
 * active the control that started it shows a spinner and a repeat is ignored.
 *
 * It ends at the first of: every promise the handlers returned settling, the
 * key it was started for no longer being the current one (the input or the
 * products changed), the shopper pressing or typing somewhere other than the
 * control (the page did not leave, so the spinner is stale), the page coming
 * back from the back/forward cache (a shopper pressing Back must not find a
 * spinner still turning), and {@link HANDOFF_BUSY_TIMEOUT_MS}.
 */
export class HandoffHold {
  private key: string | null = null;
  /** Tells a promise from an earlier hold apart from the current one. */
  private run = 0;
  /** The document and window the current hold listens on. */
  private listening: { doc: Document; view: Window | null } | null = null;

  constructor(private readonly opts: HandoffHoldOptions) {}

  get active(): boolean {
    return this.key !== null;
  }

  /**
   * @param key what the hold is for; {@link sync} ends it once this changes.
   * @param returned what the handlers returned; the thenables among them end
   * the hold when they have all settled, resolved or rejected.
   */
  start(key: string, returned: readonly unknown[]): void {
    this.stop();
    this.key = key;
    const run = this.run;
    if (this.opts.expires !== false) {
      this.opts.timers.schedule(this.opts.name, () => this.end(), HANDOFF_BUSY_TIMEOUT_MS);
    }
    this.listen();

    const pending = returned.filter(isThenable);
    let left = pending.length;
    const settle = () => {
      left -= 1;
      if (left === 0 && this.run === run) this.end();
    };
    for (const thenable of pending) {
      // Watching a promise marks its rejection handled, which would hide an
      // integration's failed handler from the page's error monitoring. Raise
      // the same reason again on the promise this creates, so it is reported
      // as it would have been.
      Promise.resolve(thenable).then(settle, (reason) => {
        settle();
        throw reason;
      });
    }
  }

  /** Ends the hold when `key` is no longer the one it was started for. */
  sync(key: string): void {
    if (this.key !== null && this.key !== key) this.end();
  }

  end(): void {
    if (this.key === null) return;
    this.stop();
    this.opts.onEnd();
  }

  /** Drops the hold without reporting it: the owner is going away. */
  dispose(): void {
    this.stop();
  }

  private readonly onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) this.end();
  };

  private readonly onPointerDown = (event: Event) => {
    if (!this.onControl(event)) this.end();
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (MODIFIER_KEYS.has(event.key) || this.onControl(event)) return;
    // Decided once the key has been dispatched: this listener runs first
    // (capture), before the widget's input has had the chance to claim it.
    this.opts.timers.schedule(
      `${this.opts.name}:key`,
      () => {
        if (!this.opts.ownsKey(event)) this.end();
      },
      0,
    );
  };

  /** Whether the event landed on the control, judged across shadow roots. */
  private onControl(event: Event): boolean {
    return event
      .composedPath()
      .some(
        (node) =>
          typeof (node as Element).matches === "function" &&
          (node as Element).matches(this.opts.controls),
      );
  }

  // Capture, so a page that stops these events from bubbling is still heard.
  private listen(): void {
    const doc = this.opts.document() ?? (typeof document === "undefined" ? null : document);
    if (!doc) return;
    const view = doc.defaultView;
    view?.addEventListener("pageshow", this.onPageShow);
    doc.addEventListener("pointerdown", this.onPointerDown, true);
    doc.addEventListener("keydown", this.onKeyDown, true);
    this.listening = { doc, view };
  }

  private stop(): void {
    this.key = null;
    this.run += 1;
    this.opts.timers.clear(this.opts.name);
    this.opts.timers.clear(`${this.opts.name}:key`);
    if (!this.listening) return;
    const { doc, view } = this.listening;
    view?.removeEventListener("pageshow", this.onPageShow);
    doc.removeEventListener("pointerdown", this.onPointerDown, true);
    doc.removeEventListener("keydown", this.onKeyDown, true);
    this.listening = null;
  }
}

interface HandoffQuery {
  text: string;
  completedParams: readonly { id: string }[];
}

/** What a submit in progress was started for: the text and the pills. */
export function handoffQueryKey(state: HandoffQuery): string {
  return `${state.text}\u0000${state.completedParams.map((param) => param.id).join("\u0000")}`;
}

/** What a product selection in progress was started for: the query and the cards on show. */
export function handoffProductsKey(
  state: HandoffQuery & { products: readonly { id: string }[] },
): string {
  return `${handoffQueryKey(state)}\u0001${state.products.map((product) => product.id).join("\u0000")}`;
}
