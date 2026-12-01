import { isPickerFormat } from "../date/formatType";
import type {
  OptionOverride,
  OptionOverrides,
  Suggestion,
  SuggestionOption,
} from "../shared-types";
import type { Store } from "../state";
import type { CoreState } from "../types";
import { withQuestionIcon } from "../utils/overrides";

/** Which pill an override is answering for. */
export type OptionSourceMode = "pill" | "edit";

/** What a scheduler tick got back — see {@link OptionSourceController.tick}. */
export type OptionSourceTick = "asked" | "owns" | "no";

export interface OptionSourceCallbacks {
  /**
   * A non-empty answer was written to the store. The orchestrator re-runs
   * exact-match promotion: the user may have finished typing an option while
   * the override was still answering.
   */
  onAnswer?: (mode: OptionSourceMode, query: string) => void;
  /**
   * The override answered empty. The pill has nothing to offer for this phrase,
   * and the server is the fallback for it — the orchestrator decides whether a
   * request goes out (it does for a typed phrase on the active pill; a re-edit
   * has its own exit-and-fetch path).
   */
  onMiss?: (mode: OptionSourceMode, query: string) => void;
}

interface Target {
  mode: OptionSourceMode;
  /**
   * Identity of the pill on screen: the suggestion object itself, or the id of
   * the completed param being re-edited. A response replaces every suggestion
   * object, so a new key after a response is what "this pill just became
   * active" looks like — and it is also why an answer must keep the key it
   * writes under in step (see `commit`).
   */
  key: object | string;
  parameter: string;
  suggestion: Suggestion;
  query: string;
}

interface Ask {
  key: object | string;
  parameter: string;
  query: string;
  abort: AbortController | null;
}

/**
 * Drives `optionOverrides`: asks the consumer for a pill's options and writes
 * the answer into that pill.
 *
 * Two triggers, no timer of its own:
 * - **A pill becomes active** (store subscription): asked immediately, with
 *   whatever the user has already typed for it. A response landing after the
 *   user moved on is the normal case, so "" is not assumed.
 * - **The phrase changes** ({@link tick}, called by `FetchController` on its
 *   own debounce): the same 100ms / 300ms cadence and the same
 *   two-characters-or-wait rule the server request follows, measured against
 *   the phrase last asked. One scheduler, so the two can't drift apart.
 *
 * While an override owns the pill on screen the server is not asked — the
 * tick tells the scheduler so. The server becomes the fallback the moment the
 * override answers empty for a phrase, and that phrase is remembered so the
 * consumer isn't asked the same question again when the server's answer
 * re-suggests the very same type (which would otherwise loop: miss → server →
 * same pill → ask → miss → …).
 *
 * Failure is contained by contract: a throw or a rejection is logged at most
 * once per instance and treated as an empty answer.
 */
export class OptionSourceController {
  private unsubscribe: (() => void) | null = null;
  /** The ask in flight or last answered for the pill on screen. */
  private current: Ask | null = null;
  private version = 0;
  /** The last (type, phrase) the consumer answered empty for. One slot: only the pill on screen matters. */
  private lastMiss: { parameter: string; query: string } | null = null;
  private hasLoggedError = false;

  constructor(
    private store: Store<CoreState>,
    private getOverrides: () => OptionOverrides | undefined,
    private callbacks: OptionSourceCallbacks = {},
  ) {}

  start(): void {
    this.unsubscribe = this.store.subscribe((next) => this.sync(next));
    this.sync(this.store.get());
  }

  dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.cancel();
    this.current = null;
  }

  /** A new session: nothing answered, nothing missed. The store's own field is reset by the caller. */
  reset(): void {
    this.cancel();
    this.current = null;
    this.lastMiss = null;
  }

  /**
   * The `optionOverrides` record was swapped. Whatever the old record was
   * asked — or answered empty — no longer describes the consumer: an ask in
   * flight is abandoned (its answer would otherwise land under the new
   * record's name), the miss memory is dropped, and the pill on screen is
   * asked afresh through the new record, or released if it no longer has an
   * override.
   */
  refresh(): void {
    this.reset();
    this.sync(this.store.get());
  }

  /** Whether `type` has an override at all. */
  hasOverride(parameter: string): boolean {
    return Boolean(this.getOverrides()?.[parameter]);
  }

  /**
   * Whether the consumer, not the server, is answering `parameter` for `query`:
   * there is an override and it has not already said there is nothing for
   * this phrase. Read by the fetch scheduler's gate and by the re-edit
   * no-match exit, which must wait for the consumer rather than judge a
   * pending answer by the previous one.
   */
  owns(parameter: string, query: string): boolean {
    return this.hasOverride(parameter) && !this.missCovers(parameter, query);
  }

  /**
   * The fetch scheduler's debounce tick. `minDiff` is the scheduler's own
   * character-delta rule for this tick (2 on the fast timer, 1 on the slow).
   *
   * - `"asked"`: the override was just asked for the new phrase; the tick is
   *   spent and the slow timer can be dropped.
   * - `"owns"`: the override owns the pill but this tick didn't warrant a new
   *   ask (phrase unchanged, or the delta is under `minDiff` — the slow timer
   *   will re-check). No server request either way.
   * - `"no"`: no override owns the pill for this phrase; the scheduler's own
   *   gates decide.
   */
  tick(state: CoreState, minDiff: number): OptionSourceTick {
    const target = this.resolveTarget(state);
    if (!target) return "no";
    if (this.missCovers(target.parameter, target.query)) return "no";
    const current = this.current;
    if (current && current.key === target.key) {
      if (current.query === target.query) return "owns";
      // The server gate's shape: the fast tick wants two characters of change
      // and the slow tick takes any change; a deletion always counts.
      const delta = Math.abs(target.query.length - current.query.length);
      const shorter = target.query.length < current.query.length;
      if (minDiff > 1 && !shorter && delta < minDiff) return "owns";
    }
    this.ask(target);
    return "asked";
  }

  /** Store subscription: a pill (or re-edit) coming on screen is asked at once; leaving clears. */
  private sync(state: CoreState): void {
    const target = this.resolveTarget(state);
    if (!target) {
      if (this.current) {
        this.cancel();
        this.current = null;
      }
      if (state.optionSearch) this.store.set({ optionSearch: null });
      return;
    }
    if (this.current && this.current.key === target.key) return;
    this.ask(target);
  }

  private resolveTarget(state: CoreState): Target | null {
    // A date, a span, a time or an option-less location is answered with a
    // picker; the options, the
    // consumer's or the server's, are never on screen, so there is nothing to
    // ask for.
    if (isPickerFormat(state.activeFormatType)) return null;
    // An identified span being answered is not a pill and has no options.
    if (state.editingIdentified) return null;
    const editing = state.editingParam;
    if (editing && state.editingAnchor != null) {
      if (!this.hasOverride(editing.suggestionParameter)) return null;
      return {
        mode: "edit",
        key: editing.id,
        parameter: editing.suggestionParameter,
        suggestion: {
          parameter: editing.suggestionParameter,
          text: editing.suggestionPlaceholder,
          required: true,
          options: editing.options,
          icon: editing.suggestionIcon,
          icon_svg: editing.suggestionIconSvg,
        },
        query: state.optionQuery,
      };
    }
    const active = state.actionableSuggestions[0];
    if (!active || !this.hasOverride(active.parameter)) return null;
    return {
      mode: "pill",
      key: active,
      parameter: active.parameter,
      suggestion: active,
      query: state.optionQuery,
    };
  }

  private missCovers(parameter: string, query: string): boolean {
    return (
      this.lastMiss != null &&
      this.lastMiss.parameter === parameter &&
      this.lastMiss.query === query
    );
  }

  private ask(target: Target): void {
    this.cancel();
    const override = this.getOverrides()?.[target.parameter];
    const version = ++this.version;
    if (!override || this.missCovers(target.parameter, target.query)) {
      // Nothing to ask: the consumer already said there is nothing for this
      // phrase. Record the pill as covered so the tick doesn't re-ask, and
      // mark the search settled so the loading state can't linger.
      this.current = {
        key: target.key,
        parameter: target.parameter,
        query: target.query,
        abort: null,
      };
      this.setSearch(target, "done");
      return;
    }
    const abort = new AbortController();
    this.current = { key: target.key, parameter: target.parameter, query: target.query, abort };

    // A synchronous throw and a rejection are the same failure to the caller;
    // routing both through one try lets a plain-array answer skip the
    // loading state entirely — the list is there before this call returns.
    let raw: ReturnType<OptionOverride>;
    try {
      raw = override(target.query, abort.signal, target.suggestion);
    } catch (err) {
      this.logOnce(err);
      this.commit(target, [], version);
      return;
    }
    if (Array.isArray(raw)) {
      this.commit(target, raw, version);
      return;
    }
    this.setSearch(target, "loading");
    this.await(target, raw, abort.signal, version);
  }

  private async await(
    target: Target,
    pending: Promise<SuggestionOption[]>,
    signal: AbortSignal,
    version: number,
  ): Promise<void> {
    let answer: SuggestionOption[];
    try {
      const raw = await pending;
      // Two guards, not one: `version` catches a newer ask that already went
      // out, `signal.aborted` catches an override that resolved instead of
      // rejecting after we cancelled it.
      if (signal.aborted || version !== this.version) return;
      answer = Array.isArray(raw) ? raw : [];
    } catch (err) {
      // An abort is the SDK cancelling its own ask — not a failure, and the
      // newer ask owns the pill from here.
      if (signal.aborted || version !== this.version || isAbortError(err)) return;
      this.logOnce(err);
      answer = [];
    }
    this.commit(target, answer, version);
  }

  private commit(target: Target, raw: SuggestionOption[], version: number): void {
    if (version !== this.version) return;
    // The consumer's rows take the question's icon here, once, so the list,
    // the re-edit cache and the completed chip all read the same options.
    const answer = withQuestionIcon(raw, target.suggestion);
    const live = this.resolveTarget(this.store.get());
    if (!live || live.key !== target.key) return;

    if (answer.length === 0) {
      this.lastMiss = { parameter: target.parameter, query: target.query };
    } else if (this.lastMiss?.parameter === target.parameter) {
      this.lastMiss = null;
    }

    const search = { parameter: target.parameter, query: target.query, status: "done" as const };
    if (target.mode === "edit") {
      this.store.set((s) => ({
        editingParam:
          s.editingParam && s.editingParam.id === target.key
            ? { ...s.editingParam, options: answer }
            : s.editingParam,
        optionSearch: search,
      }));
    } else {
      // The answered pill is a new object, and `current.key` must move with
      // it BEFORE the write: `sync` runs inside this write's notification and
      // would otherwise read the replacement as a pill that just came on
      // screen — and ask again, forever.
      const answered: Suggestion = { ...target.suggestion, options: answer };
      if (this.current && this.current.key === target.key) this.current.key = answered;
      this.store.set((s) => ({
        suggestions: s.suggestions.map((sg) => (sg === target.suggestion ? answered : sg)),
        optionSearch: search,
      }));
    }

    if (answer.length === 0) this.callbacks.onMiss?.(target.mode, target.query);
    else this.callbacks.onAnswer?.(target.mode, target.query);
  }

  /** Skip no-op writes so an unchanged search doesn't churn subscribers. */
  private setSearch(target: Target, status: "loading" | "done"): void {
    const prev = this.store.get().optionSearch;
    if (
      prev &&
      prev.parameter === target.parameter &&
      prev.query === target.query &&
      prev.status === status
    ) {
      return;
    }
    this.store.set({ optionSearch: { parameter: target.parameter, query: target.query, status } });
  }

  private cancel(): void {
    this.current?.abort?.abort();
    // Invalidate any ask in flight even when it has no controller to abort —
    // a synchronous answer's version must not be reused by a later commit.
    this.version++;
  }

  private logOnce(err: unknown): void {
    if (this.hasLoggedError) return;
    this.hasLoggedError = true;
    // biome-ignore lint/suspicious/noConsole: one-time integration diagnostic
    console.warn(
      "[Intent-1] an optionOverrides entry threw or rejected — treated as no options. Later failures on this instance are not logged.",
      err,
    );
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}
