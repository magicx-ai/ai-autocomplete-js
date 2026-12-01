/**
 * The single isolation boundary between the SDK and consumer-supplied
 * functions.
 *
 * Every function-typed option a consumer can pass — the `on*` events,
 * `subscribe()` listeners, `optionOverrides` — is SDK-invoked code running on
 * the SDK's stack, and most of those stacks originate inside a `store.set`.
 * `store.set` notifies synchronously and lets a throwing listener propagate
 * (see `state.ts`), so an un-isolated consumer throw does not merely fail
 * itself: it unwinds whatever internal operation triggered the notification,
 * aborts the notification drain, and discards every queued notification with
 * it. That is how a throwing `onStateChange` used to leave `doFetch` pinned at
 * `isLoading: true` with no request issued, and how a throwing
 * `optionOverrides` entry could make `setValue()` throw at its caller.
 *
 * So: consumer code runs through here, never called directly. A throw is
 * contained, reported once, and turned into a documented fallback value.
 * Internal SDK code is deliberately NOT routed through this — an SDK bug
 * should fail loudly rather than degrade quietly.
 *
 * One consumer surface predates this and keeps its own equivalent:
 * `ProductsController` contains `products.fetch` / `products.transform` itself
 * because it also has to clear the strip on failure, which this class knows
 * nothing about. It follows the same log-once rule.
 *
 * One instance per `AIAutocomplete`, not module-level, for the reason
 * `ProductsController` gives: two autocompletes on one page have two sets of
 * consumer callbacks, and one's broken listener must not silence the
 * diagnostic for the other's.
 */
export class ConsumerBoundary {
  /** Labels already reported. Keyed per label so distinct callbacks each get one line. */
  private reported = new Set<string>();

  /**
   * Invoke consumer code that returns a value. Returns `undefined` if it threw
   * — callers treat that as "no answer from the consumer" and fall back to
   * whatever they would have used without the callback.
   */
  run<T>(label: string, fn: () => T): T | undefined {
    try {
      return fn();
    } catch (err) {
      this.report(label, err, label);
      return undefined;
    }
  }

  /**
   * Invoke a consumer listener for its side effects. Returns whether it
   * completed, so a caller whose next step is only valid if the consumer
   * succeeded (Tier 1's auto-reset after `onSubmit`) can skip it.
   */
  runListener(label: string, fn: () => void, dedupeKey = label): boolean {
    try {
      fn();
      return true;
    } catch (err) {
      this.report(label, err, dedupeKey);
      return false;
    }
  }

  /**
   * Once per dedupe key per instance, matching `ProductsController.logOnce`: a
   * listener that throws deterministically throws on every keystroke, and
   * hundreds of identical stacks would bury the consumer's own console.
   *
   * The key is separate from the label because one label can cover many
   * distinct callbacks — several `subscribe()` listeners, or several handlers
   * on one event. Keying on the label alone would report the first broken one
   * and hide every other, which is the opposite of what a diagnostic is for.
   * `label` is what the consumer reads; the key is what budgets the reporting.
   */
  private report(label: string, err: unknown, dedupeKey: string): void {
    if (this.reported.has(dedupeKey)) return;
    this.reported.add(dedupeKey);
    // biome-ignore lint/suspicious/noConsole: consumer-callback diagnostic
    console.error(
      `[Intent-1] "${label}" threw. The error is contained — SDK state is unaffected. Later failures of "${label}" on this instance are not logged.`,
      err,
    );
  }
}
