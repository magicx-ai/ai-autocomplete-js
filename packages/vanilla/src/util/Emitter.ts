import type { ConsumerBoundary } from "./consumerBoundary";

type EventMap = Record<string, readonly unknown[]>;
// A listener may return something (a promise from an async handler): `collect`
// hands those back; `emit` ignores them.
type Listener<Args extends readonly unknown[]> = (...args: Args) => unknown;

// Typed multi-listener emitter — on() adds, returned fn removes that listener, emit() fans out.
export class Emitter<E extends EventMap> {
  private listeners: { [K in keyof E]?: Set<Listener<E[K]>> } = {};
  /** Per-registration dedupe keys for the boundary's log-once budget. */
  private keys = new WeakMap<Listener<never>, string>();
  private registrationCount = 0;

  /**
   * @param boundary isolation for the consumer callbacks registered here — see
   * {@link ConsumerBoundary}. Shared with the rest of the instance so a
   * listener that throws on every keystroke is reported once, not per event.
   */
  constructor(private boundary: ConsumerBoundary) {}

  on<K extends keyof E>(event: K, listener: Listener<E[K]>): () => void {
    // Wrap each registration in its own closure so the same `listener` reference
    // registered twice gets two independent Set slots (and unsubscribing one
    // doesn't take down the other).
    // Each registration gets its own dedupe key so a second broken handler on
    // the same event is still reported — see `ConsumerBoundary.report`.
    const key = `${String(event)}#${++this.registrationCount}`;
    const entry: Listener<E[K]> = (...args) => listener(...args);
    this.keys.set(entry, key);
    let set = this.listeners[event];
    if (!set) {
      set = new Set();
      this.listeners[event] = set;
    }
    set.add(entry);
    return () => {
      this.listeners[event]?.delete(entry);
    };
  }

  /**
   * Fan out to every listener, containing any that throw.
   *
   * @returns whether all of them completed. Callers whose next step is only
   * valid if the consumer succeeded — Tier 1's auto-reset after `onSubmit` —
   * must gate on this: clearing the user's input after their submit handler
   * failed loses work they can't get back.
   */
  emit<K extends keyof E>(event: K, ...args: E[K]): boolean {
    return this.collect(event, ...args).completed;
  }

  /**
   * `emit`, also handing back what each listener that completed returned, for
   * the events whose handler may answer with a promise (`submit`,
   * `productSelect`).
   */
  collect<K extends keyof E>(event: K, ...args: E[K]): { completed: boolean; returned: unknown[] } {
    const returned: unknown[] = [];
    const set = this.listeners[event];
    if (!set) return { completed: true, returned };
    let allCompleted = true;
    for (const listener of set) {
      // Containment, not a swallow: each listener still runs even if an
      // earlier one threw, and the failure is reported by the boundary.
      const completed = this.boundary.runListener(
        String(event),
        () => {
          returned.push(listener(...args));
        },
        this.keys.get(listener as Listener<never>) ?? String(event),
      );
      if (!completed) allCompleted = false;
    }
    return { completed: allCompleted, returned };
  }

  hasListeners<K extends keyof E>(event: K): boolean {
    return (this.listeners[event]?.size ?? 0) > 0;
  }

  clear(): void {
    this.listeners = {};
  }
}
