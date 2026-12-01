import { isPickerFormat, resolveFormatType } from "../date/formatType";
import type {
  APIConfig,
  CompletedParamState,
  CurrencyOptions,
  CustomFieldsReport,
  IdentifiedParamState,
  InputItem,
  OptionOverrides,
  Product,
  Suggestion,
  SuggestionOption,
} from "../shared-types";
import type { Store } from "../state";
import type { CoreState } from "../types";
import { answerKey, answerKeyOf } from "../utils/answerKey";
import { fetchSuggestions, resolveLanguage } from "../utils/api";
import { buildQuery } from "../utils/buildQuery";
import {
  effectiveFilterBase,
  extractFilterQuery,
  filterOptions,
  findTypedExactMatch,
  isTypingPlaceholderPrefix,
  leadIn,
} from "../utils/filtering";
import { applyOptionOverrides } from "../utils/overrides";
import { answeredParameter } from "../utils/paramType";
import { buildRecentlySuggested } from "../utils/pendingSpan";
import { reconcileIdentifiedParams } from "../utils/segments";
import { readStartingState, startingStateUrl } from "../utils/startingState";
import { isTraditionalAutocompleteSuggestion } from "../utils/traditionalAutocompleteSuggestion";
import type { OptionSourceTick } from "./optionSourceController";

/**
 * Total error coercion. `String(err)` can itself throw — a rejection value
 * whose `toString` throws — and this runs on the path that clears the loading
 * flag, so it must not be the thing that strands it.
 */
function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  try {
    return new Error(String(err));
  } catch {
    return new Error("Unknown error");
  }
}

const DEBOUNCE_MS = 100;
const SLOW_DEBOUNCE_MS = 300;
const MIN_CHARS_DIFF = 2;

/**
 * How a committed request ended: its answer is in the store, a newer request
 * took its place before it landed, or it failed (network, 4xx/5xx).
 * `"unasked"`: no request was made, because with `startingState: false` an
 * empty input has no answer to get.
 */
export type FetchOutcome = "committed" | "superseded" | "failed" | "unasked";

export interface FetchAutoMatchEvent {
  active: Suggestion;
  matched: SuggestionOption;
  rawQuery: string;
}

export interface FetchControllerCallbacks {
  onAutoMatch?: (event: FetchAutoMatchEvent) => void;
  /**
   * Fired once per outbound `/suggest` request, before it is awaited.
   *
   * The single point where side-channel work (today: the product strip) joins
   * the SDK's fetch cadence. It gets this request's own abort signal and a
   * staleness check bound to the same version counter, so it inherits the
   * debounce, the cancellation and the out-of-order protection instead of
   * running a second scheduler beside them. Whatever it returns is never
   * awaited here — the suggestions round-trip must not wait on it, and its
   * failures must not reach this controller's catch.
   */
  onRequest?: (ctx: { query: string; signal: AbortSignal; isCurrent: () => boolean }) => void;
  /**
   * Fired once per `/suggest` response that was committed to the store —
   * after the final write, so the store already holds the response's
   * suggestions, its identified params and any exact-match promotion it
   * triggered. Never fires for a superseded, aborted or failed request.
   *
   * Carries no payload on purpose: the orchestrator reads the store, which is
   * the settled state, rather than a snapshot this controller would have to
   * keep in step with every subscriber that runs inside the write.
   */
  onResponse?: (response: {
    requestId: string;
    funnelTelemetry: boolean;
    visibleImpression: boolean;
    sdkVisitorId: boolean;
    searchIds: boolean;
  }) => void;
  /**
   * What the product strip should show for the response about to be
   * committed, given the catalog report it carried (null when it carried
   * none). Returns `undefined` to leave `products` untouched — the strip is
   * then a custom integration's, fed from `onRequest`. Consulted inside the
   * final write so cards and suggestions land in one notification.
   */
  productsForResponse?: (report: CustomFieldsReport | null) => Product[] | undefined;
  /**
   * Consulted on every debounce tick before the server gates. A consumer
   * `optionOverrides` entry that owns the active pill answers the tick
   * instead of the server — see `OptionSourceController.tick` for the three
   * outcomes. Absent, every tick is the server's.
   */
  consumerTick?: (state: CoreState, minDiff: number) => OptionSourceTick;
  /** True while the user is still typing a word that must not become a chip yet. */
  isWordOpen?: () => boolean;
  /** Receives the identified params held back because the word is still open. */
  holdIdentified?: (held: IdentifiedParamState[]) => void;
  /** Receives the identified values the server marks as waiting for confirmation, with the text they were read from. */
  waitIdentified?: (waiting: IdentifiedParamState[], typed: string) => void;
  /** The product whose starting state is read from its cacheable URL; absent, it is a suggestion request like any other. */
  getProductId?: () => string | undefined;
  /** Reads the current currency context for each suggestion request. */
  getCurrency?: () => CurrencyOptions | undefined;
  /** The search each request belongs to, once the server asked for it; absent, none is sent. */
  getSearchId?: () => string | undefined;
  /** Reads the consumer's `prependPlaceholder` option. */
  getPrependPlaceholder?: () => boolean | undefined;
  /** Whether the integration turned on `allOption`. */
  getAllOption?: () => boolean;
  /** Reads the consumer's `startingState` option; absent, the starting state is on. */
  getStartingState?: () => boolean | undefined;
}

/** Nothing typed and nothing picked: the input a starting state would answer. */
function isEmptyInput(text: string, completedCount: number): boolean {
  return completedCount === 0 && text.trim() === "";
}

export class FetchController {
  private fetchVersion = 0;
  private abortController: AbortController | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private slowDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribe: (() => void) | null = null;
  // The latest committed response's meta.phrase_exact_match.
  private phraseExactMatch = false;
  // IME preview requests. They share `fetchVersion` with committed requests,
  // so a committed request issued later makes an older preview stale.
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private previewAbort: AbortController | null = null;
  private previewVersion = 0;
  // True from the first preview until the next committed request.
  private previewPending = false;
  // The preview answer on screen for the syllable being composed. A committed
  // answer that lands after it must not take its place.
  private shownPreview: { answer: Suggestion; traditionalAutocomplete: boolean } | null = null;
  // Makes the next debounce tick fetch past every gate.
  private forceNextFetch = false;
  // The committed request on the wire, by the query it asks about.
  private inFlight: { key: string; settled: Promise<FetchOutcome> } | null = null;
  // The query the stored answer (`customFields`, `identifiedParams`, `isReady`)
  // answers in full, with the block it carried. Null when the latest answer
  // only completes a word, and after `forgetAnswer()`.
  private answered: { key: string; customFields: CustomFieldsReport | null } | null = null;
  // True while a response is being written to the store.
  private committing = false;

  constructor(
    private store: Store<CoreState>,
    private getApiConfig: () => APIConfig | undefined,
    private getOptionOverrides: () => OptionOverrides | undefined,
    private getMaskCompletedText: () => boolean | undefined,
    private getOnError: () => ((error: Error) => void) | undefined,
    private getSessionId: () => string,
    private getSource: () => "full-sdk" | "headless-sdk",
    private getAdditionalContext: () => Record<string, unknown> | undefined,
    private getLanguage: () => string | undefined,
    private callbacks: FetchControllerCallbacks = {},
  ) {}

  start() {
    // Initial fetch
    if (!this.startingStateOff()) this.doFetch("", []);

    // Subscribe to state changes for debounced fetching
    let prevText = this.store.get().text;
    let prevParams = this.store.get().completedParams;
    this.unsubscribe = this.store.subscribe((next) => {
      if (next.text !== prevText || next.completedParams !== prevParams) {
        prevText = next.text;
        prevParams = next.completedParams;
        // With `startingState: false` an empty input asks nothing, and what
        // the last typed query showed goes in this same update, not a
        // debounce later.
        if (this.asksNothing(next.text, next.completedParams.length)) {
          this.standDown();
          return;
        }
        this.scheduleFetch();
      }
    });
  }

  private startingStateOff(): boolean {
    return this.callbacks.getStartingState?.() === false;
  }

  /**
   * True when no request is made for this query: with `startingState: false`,
   * nothing typed and nothing picked. There is then no answer to wait for.
   */
  asksNothing(text: string, completedCount: number): boolean {
    return this.startingStateOff() && isEmptyInput(text, completedCount);
  }

  /**
   * `startingState: false` at an empty input: no request is made. Whatever is
   * in flight or scheduled is dropped, and the store goes back to holding no
   * answer, so nothing from the last typed query stays readable.
   */
  private standDown() {
    this.abortController?.abort();
    this.abortController = null;
    this.clearTimers();
    this.clearPreview();
    this.forceNextFetch = false;
    // An answer still on its way is for text that is gone. Its request
    // settles as superseded for whoever waits on it.
    this.fetchVersion++;
    this.inFlight = null;
    // The stored answer is cleared below, so it answers no query any more:
    // the same words typed again are asked again.
    this.forgetAnswer();
    const s = this.store.get();
    const clean =
      s.suggestions.length === 0 &&
      s.products.length === 0 &&
      s.customFields === null &&
      !s.traditionalAutocomplete &&
      !s.isLoading &&
      !s.isReady &&
      s.error === null &&
      s.lastRawQuery === "" &&
      s.filterBase === 0 &&
      !s.filterInProgress &&
      s.activeDropdownIndex === -1 &&
      !s.skipNextFetch;
    if (clean) return;
    this.store.set({
      suggestions: [],
      products: [],
      customFields: null,
      traditionalAutocomplete: false,
      isLoading: false,
      isReady: false,
      error: null,
      lastRawQuery: "",
      filterBase: 0,
      filterInProgress: false,
      activeDropdownIndex: -1,
      skipNextFetch: false,
    });
  }

  /** True when the latest committed response turned the phrase exact match on. */
  isPhraseExactMatch(): boolean {
    return this.phraseExactMatch;
  }

  /**
   * True when the stored answer is a full answer to the query `state` holds:
   * the same text, completed params and skipped params it was asked for, and
   * not a traditional autocomplete answer, which reads the open word only.
   */
  answersState(state: CoreState): boolean {
    return (
      this.answered !== null &&
      // The block in state is still the one that answer carried: a write that
      // cleared or replaced it took the answer with it.
      this.answered.customFields === state.customFields &&
      this.answered.key === this.requestKey(answerKeyOf(state))
    );
  }

  /**
   * Forgets which query the stored answer was for. Called when the stored
   * answer is cleared (`reset()`), so the same words typed in the next
   * session are not taken as already answered.
   */
  forgetAnswer() {
    this.answered = null;
  }

  /**
   * The key of a request: the query's {@link answerKey} plus the request
   * settings that change what the catalog report says, read now: the language
   * the query is read in, the currency its prices are in, and the consumer's
   * additional context.
   *
   * Left out on purpose, though the request carries them:
   * - `identified_params`: an echo of the previous response's own reading of
   *   the same text. Each response replaces the set, so a key holding it
   *   would differ from the state's the moment the answer landed, and no
   *   answer would ever count as the query's.
   * - `recently_suggested`: a hint built from the suggestions on screen, which
   *   every response replaces, for the same reason.
   * - session, search and request ids, `request_at`, the time zone: they name
   *   or time the request and filter nothing.
   */
  private requestKey(queryKey: string): string {
    let context: string;
    try {
      context = JSON.stringify([
        resolveLanguage(this.getLanguage()),
        this.callbacks.getCurrency?.() ?? null,
        this.getAdditionalContext() ?? null,
      ]);
    } catch {
      // A context that cannot be serialized cannot be compared: the request
      // itself fails on it too.
      context = "";
    }
    return `${queryKey}\u0000${context}`;
  }

  /** True while a response is being written to the store: a change made by the answer, not by the user. */
  isCommitting(): boolean {
    return this.committing;
  }

  /**
   * Gets the full answer to the query the store holds now. A request already
   * on the wire for that query is waited for; otherwise one goes out at once,
   * past the debounce and its gates, asking for a full answer. Check
   * `answersState` after it settles: a reused request may have been answered
   * with completions only.
   */
  answerCurrent(): Promise<FetchOutcome> {
    const state = this.store.get();
    const { rawQuery, completedParams } = buildQuery(state.text, state.completedParams);
    if (this.asksNothing(rawQuery, completedParams.length)) {
      this.standDown();
      return Promise.resolve("unasked");
    }
    const key = this.requestKey(answerKey(rawQuery, completedParams, state.skippedParams));
    if (this.inFlight?.key === key) return this.inFlight.settled;
    // The request below is the one the pending ticks would have sent.
    this.clearTimers();
    // A request path like the scheduler's: the flag a selection or reset set
    // for its own request is consulted here, not left to swallow a later tick.
    if (state.skipNextFetch) this.store.set({ skipNextFetch: false });
    void this.doFetch(rawQuery, completedParams, { fullAnswer: true });
    return this.inFlight?.settled ?? Promise.resolve("superseded");
  }

  dispose() {
    this.abortController?.abort();
    this.clearTimers();
    this.clearPreview();
    this.unsubscribe?.();
  }

  /**
   * Schedule a preview request for text that an IME is still composing.
   * It uses the normal debounce. Only completions from its answer reach the screen.
   */
  previewComposition(text: string) {
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewPending = true;
    this.previewTimer = setTimeout(() => {
      this.previewTimer = null;
      void this.doPreview(text);
    }, DEBOUNCE_MS);
  }

  /**
   * Stop previews when the composition ends. When a preview was sent or
   * scheduled, the next tick fetches the committed text even if it did not
   * change, so the screen ends on the committed answer.
   */
  endPreview() {
    this.shownPreview = null;
    if (!this.previewPending) return;
    this.clearPreview();
    this.forceNextFetch = true;
    this.scheduleFetch();
  }

  private clearPreview() {
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = null;
    this.previewAbort?.abort();
    this.previewAbort = null;
    this.previewPending = false;
    this.shownPreview = null;
  }

  private async doPreview(text: string) {
    this.previewAbort?.abort();
    const controller = new AbortController();
    this.previewAbort = controller;
    const preview = ++this.previewVersion;
    this.previewPending = true;
    const committedVersion = this.fetchVersion;
    const state = this.store.get();
    const { rawQuery, completedParams } = buildQuery(text, state.completedParams);
    try {
      const res = await fetchSuggestions(rawQuery, completedParams, {
        ...this.requestOptions(state, controller.signal, crypto.randomUUID()),
        traditionalAutocompleteOnly: true,
      });
      // A newer preview or any committed request issued after this one wins.
      if (preview !== this.previewVersion || committedVersion !== this.fetchVersion) return;
      const answer = (res.data.suggestions ?? []).find(isTraditionalAutocompleteSuggestion);
      if (!answer) return;
      const traditionalAutocomplete = res.meta?.traditional_autocomplete === true;
      this.shownPreview = { answer, traditionalAutocomplete };
      this.store.set({ suggestions: [answer], traditionalAutocomplete, activeDropdownIndex: -1 });
    } catch {
      // A failed preview changes nothing. The committed request reports errors.
    }
  }

  /** The request options every `/suggest` call shares, read from one state snapshot. */
  private requestOptions(state: CoreState, signal: AbortSignal, requestId: string) {
    // With a span open, hint the server about what was on screen when the
    // user started typing the unresolved trailing text: span snapshot ∪
    // current on-screen actionable suggestions. No span → no field.
    const recentlySuggested = state.pendingSpan
      ? buildRecentlySuggested(state.pendingSpan.snapshot, state.actionableSuggestions)
      : undefined;
    return {
      sessionId: this.getSessionId(),
      requestId,
      source: this.getSource(),
      maskCompletedText: this.getMaskCompletedText(),
      signal,
      apiConfig: this.getApiConfig(),
      identifiedParams: state.identifiedParams,
      recentlySuggested,
      skippedParams: state.skippedParams,
      additionalContext: this.getAdditionalContext(),
      language: this.getLanguage(),
      currency: this.callbacks.getCurrency?.(),
      clientOptionParameters: Object.keys(this.getOptionOverrides() ?? {}),
      searchId: this.callbacks.getSearchId?.(),
    };
  }

  async doFetch(
    rawQuery: string,
    completed: CompletedParamState[],
    { fullAnswer = false }: { fullAnswer?: boolean } = {},
  ) {
    // Every request path ends here (mount, reset, the debounce ticks, an
    // immediate fetch, a submit's full answer), so this one check keeps
    // `startingState: false` from ever asking for a starting state, by its
    // URL or as an empty query. A typed query's request is never held here.
    if (this.asksNothing(rawQuery, completed.length)) {
      this.standDown();
      return;
    }
    this.abortController?.abort();
    // A preview in flight is now stale. A scheduled one still runs later.
    this.previewAbort?.abort();
    this.previewAbort = null;
    this.previewPending = false;
    // Only a preview answered after this request went out may outlast its answer.
    this.shownPreview = null;
    this.forceNextFetch = false;
    const controller = new AbortController();
    this.abortController = controller;
    const version = ++this.fetchVersion;
    let outcome: FetchOutcome = "superseded";
    let settle: (outcome: FetchOutcome) => void = () => {};
    const request = {
      key: this.requestKey(answerKey(rawQuery, completed, this.store.get().skippedParams)),
      settled: new Promise<FetchOutcome>((resolve) => {
        settle = resolve;
      }),
    };
    this.inFlight = request;
    const textAtRequest = this.store.get().text.length;
    const typedAtRequest = this.store.get().text;

    // Side-channel work rides this request. `rawQuery` carries
    // `{{PLACEHOLDER}}` tokens, which are meaningless to a product search, so
    // hand over the plain text the user actually typed.
    //
    // Wrapped because this call sits outside the try below and before the
    // request is even issued: a synchronous throw from a listener would reject
    // doFetch() — which every caller invokes un-awaited — leaving an unhandled
    // rejection and no suggestions request at all. Isolation is the entire
    // point of the hook, so it is enforced here rather than trusted.
    try {
      this.callbacks.onRequest?.({
        query: this.store.get().text,
        signal: controller.signal,
        isCurrent: () => version === this.fetchVersion,
      });
    } catch {
      // Fire-and-forget by contract — never take the suggestions half down.
    }

    try {
      // Inside the try, not before it: this write notifies subscribers, and a
      // throw from one of them must not escape past the request. A stranded
      // `isLoading: true` with `error: null` and no request on the wire is
      // indistinguishable from a slow network on the consumer's side.
      this.store.set({ isLoading: true, error: null });

      const stateAtRequest = this.store.get();
      const requestId = crypto.randomUUID();
      // The request for the starting state: nothing typed, picked, skipped or identified.
      const startingStateRequest =
        rawQuery === "" &&
        completed.length === 0 &&
        stateAtRequest.skippedParams.length === 0 &&
        stateAtRequest.identifiedParams.length === 0;
      const startingStateUrlNow = startingStateRequest ? this.startingStateUrl() : undefined;
      const startingState = startingStateUrlNow
        ? await readStartingState(fetch(startingStateUrlNow, { signal: controller.signal }))
        : null;
      if (version !== this.fetchVersion) return;
      const res =
        startingState ??
        (await fetchSuggestions(rawQuery, completed, {
          ...this.requestOptions(stateAtRequest, controller.signal, requestId),
          fullAnswer,
        }));

      if (version !== this.fetchVersion) return;
      this.phraseExactMatch = res.meta?.phrase_exact_match === true;

      // Identified tokens from the response become candidate identified
      // params. They're validated against the CURRENT text below (inside the
      // final store.set), since the text may have changed while the request
      // was in flight.
      // An traditional autocomplete suggestion wins: the rest of the response is ignored,
      // so completions never mix with pills or identified spans.
      const traditionalAutocompleteAnswer = (res.data.suggestions ?? []).find(
        isTraditionalAutocompleteSuggestion,
      );
      const responseInput = traditionalAutocompleteAnswer ? [] : (res.data.input ?? []);
      const toIdentified = (item: InputItem): IdentifiedParamState => ({
        id: crypto.randomUUID(),
        parameter: item.parameter,
        text: item.text,
        ...(item.type ? { type: item.type } : {}),
        ...(item.iso_date ? { isoDate: item.iso_date } : {}),
        ...(item.iso_date_end ? { isoDateEnd: item.iso_date_end } : {}),
      });
      const identifiedInput = responseInput.filter((item) => item.source === "identified");
      // A value the user may still be typing gets no pill. It joins the result only on submit.
      this.callbacks.waitIdentified?.(
        identifiedInput.filter((item) => item.state === "need_confirmation").map(toIdentified),
        typedAtRequest,
      );
      const allIdentified: IdentifiedParamState[] = identifiedInput
        .filter((item) => item.state !== "need_confirmation")
        .map(toIdentified);

      // While the user still types a word, a candidate at the end of the text
      // waits. The owner admits it when the word ends.
      const wordOpen = this.callbacks.isWordOpen?.() ?? false;
      const textNow = this.store.get().text.toLowerCase();
      const isHeldBack = (candidate: IdentifiedParamState) =>
        wordOpen && textNow.endsWith(candidate.text.toLowerCase());
      const identifiedCandidates = allIdentified.filter((candidate) => !isHeldBack(candidate));
      if (wordOpen) this.callbacks.holdIdentified?.(allIdentified.filter(isHeldBack));

      let newSuggestions = traditionalAutocompleteAnswer
        ? [traditionalAutocompleteAnswer]
        : applyOptionOverrides(res.data.suggestions ?? [], this.getOptionOverrides());
      // With `startingState: false` there is no lead-in to show or to type
      // through, so an answer's placeholder is not kept.
      if (this.startingStateOff()) {
        newSuggestions = newSuggestions.filter((s) => s.parameter !== "placeholder");
      }

      const input = responseInput;
      const lastInput = input[input.length - 1];
      const currentText = this.store.get().text;
      let filterBase: number;
      let filterInProgress: boolean;

      if (lastInput?.state === "in_progress") {
        filterInProgress = true;
        const inProgressIdx = currentText.toLowerCase().lastIndexOf(lastInput.text.toLowerCase());
        filterBase = inProgressIdx !== -1 ? inProgressIdx : textAtRequest;
      } else {
        filterInProgress = false;
        filterBase = textAtRequest;
      }

      // Check if user already typed an exact match while waiting
      const actionable = newSuggestions.filter((s) => s.parameter !== "placeholder");
      const active = actionable[0];
      let extraParam: CompletedParamState | null = null;
      // Resolved from the INCOMING suggestion, not from state: this runs as the
      // response lands, so the store still describes the suggestion being
      // replaced. A picker pill's options (a date's, a time's) never reach the
      // screen, and a location pill has none, so nothing the user typed can be an
      // exact match for one.
      if (
        active &&
        !isTraditionalAutocompleteSuggestion(active) &&
        !wordOpen &&
        active.type?.kind !== "multi_select" &&
        !isPickerFormat(resolveFormatType(active))
      ) {
        const match = findTypedExactMatch(
          active.options,
          currentText,
          filterBase,
          filterInProgress,
          this.phraseExactMatch,
        );
        if (match) {
          extraParam = {
            id: crypto.randomUUID(),
            placeholder: "",
            parameter: answeredParameter(match, active.parameter),
            text: match.text,
            value: match.value,
            kind: match.kind,
            suggestionParameter: active.parameter,
            suggestionValueType: active.type,
            suggestionPlaceholder: active.text,
            suggestionIcon: active.icon,
            suggestionIconSvg: active.icon_svg,
            options: active.options ?? [],
            metadata: match.metadata,
            icon: match.icon,
            icon_svg: match.icon_svg,
            image_url: match.image_url,
          };
          newSuggestions = newSuggestions.filter((s) => s !== active);
          this.callbacks.onAutoMatch?.({ active, matched: match, rawQuery });
        }
      }

      // The catalog report and the cards it feeds. `undefined` on the wire is
      // "no catalog was read" and lands as null, so the state always says
      // whether the response on screen carried a block.
      const customFields = res.data.custom_fields ?? null;
      const products = this.callbacks.productsForResponse?.(customFields);
      // Completions answer the word being typed, not the query: their block
      // carries no filters read from it.
      this.answered = traditionalAutocompleteAnswer ? null : { key: request.key, customFields };

      const answer = (s: CoreState): Partial<CoreState> => {
        // Positionally validate candidates against the current text, outside
        // completed-param coverage (including a just-auto-matched param), and
        // REPLACE the identified set wholesale — latest response wins.
        const completedNow = extraParam ? [...s.completedParams, extraParam] : s.completedParams;
        // The promotion only re-tokenizes words the server already read, so
        // this answer is the promoted query's too. Not when the text moved on
        // since the request: the answer then never saw the words now typed.
        if (extraParam && this.answered && s.text === typedAtRequest) {
          this.answered = {
            ...this.answered,
            key: this.requestKey(
              answerKeyOf({
                text: s.text,
                completedParams: completedNow,
                skippedParams: s.skippedParams,
              }),
            ),
          };
        }
        // A chip the last response already showed keeps its id: the editor
        // does not rebuild a chip whose words are unchanged, so its × (and a
        // press in flight on it) still names the id it was drawn with.
        const kept = new Set<string>();
        const identifiedParams = reconcileIdentifiedParams(
          s.text,
          completedNow,
          identifiedCandidates,
        ).valid.map((candidate) => {
          const before = s.identifiedParams.find(
            (p) =>
              !kept.has(p.id) && p.parameter === candidate.parameter && p.text === candidate.text,
          );
          if (!before) return candidate;
          kept.add(before.id);
          return { ...candidate, id: before.id };
        });
        // A skip performed while this request was on the wire isn't in its
        // `completed_params`, so the response may still suggest the type the
        // user just dismissed — writing it wholesale would visually resurrect
        // the skipped pill while `skippedParams` says otherwise. Drop ONLY
        // the types skipped after the request was issued (present now, absent
        // from the request-time snapshot). A skip the request DID carry is
        // different: if the server re-suggests that type anyway (a required
        // param it refuses to drop), the server wins and the pill comes back.
        const carriedSkips = new Set(stateAtRequest.skippedParams.map((p) => p.id));
        const racedSkipTypes = new Set(
          s.skippedParams.filter((p) => !carriedSkips.has(p.id)).map((p) => p.parameter),
        );
        const reconciledSuggestions =
          racedSkipTypes.size > 0
            ? newSuggestions.filter(
                (sg) => sg.parameter === "placeholder" || !racedSkipTypes.has(sg.parameter),
              )
            : newSuggestions;
        // With `allOption` on, the answer's own questions lead with All. The
        // mark rides on them, not on the state: a question left on screen from
        // an earlier answer (the starting state's, while a typed word matches
        // one of its options) gets none. The starting state asks where to
        // begin, so it never leads with All.
        const leadsWithAll = this.callbacks.getAllOption?.() === true && !startingStateRequest;
        // The next syllable is already composing and its preview is on screen.
        // This answer is for the text before it, so the preview stays.
        const preview = s.composing ? this.shownPreview : null;
        return {
          suggestions: preview
            ? [preview.answer]
            : leadsWithAll
              ? reconciledSuggestions.map((sg) =>
                  sg.parameter === "placeholder" ? sg : { ...sg, leadsWithAll: true },
                )
              : reconciledSuggestions,
          isLoading: false,
          isReady: res.data.is_ready ?? false,
          lastRawQuery: rawQuery,
          activeDropdownIndex: -1,
          filterBase,
          filterInProgress,
          identifiedParams,
          customFields,
          traditionalAutocomplete: preview
            ? preview.traditionalAutocomplete
            : res.meta?.traditional_autocomplete === true,
          ...(products !== undefined ? { products } : {}),
          ...(extraParam ? { completedParams: completedNow } : {}),
        };
      };
      // Marked so a subscriber can tell this write from the user's own edits.
      this.committing = true;
      try {
        this.store.set(answer);
      } finally {
        this.committing = false;
      }
      outcome = "committed";

      // The response is in the store; tell the orchestrator so it can hand
      // the consumer the query as it now stands. Not gated on the version:
      // a subscriber inside the write above may already have started the
      // next fetch, but this response was current when it landed and the
      // state it produced is what the user is looking at.
      this.callbacks.onResponse?.({
        requestId,
        funnelTelemetry: res.meta?.funnel_telemetry === true,
        visibleImpression: res.meta?.visible_impression === true,
        sdkVisitorId: res.meta?.sdk_visitor_id === true,
        searchIds: res.meta?.search_ids === true,
      });
    } catch (err) {
      // Coerced before the guard, not inside the write below: `String(err)` on
      // a rejection value with a throwing `toString` would otherwise throw
      // between entering this block and clearing the flag.
      const caughtError = toError(err);
      // A request a newer one aborted is superseded, not failed.
      if (outcome !== "committed" && version === this.fetchVersion) outcome = "failed";
      if (version === this.fetchVersion) {
        this.store.set({ error: caughtError, isLoading: false });
        this.getOnError()?.(caughtError);
      }
    } finally {
      // Defense in depth for the invariant the spinner depends on: whichever
      // fetch is the current one owns `isLoading` and must not exit with it
      // still set. Every exit above already clears it — the success write, the
      // catch's write — and a superseded fetch (version bumped) deliberately
      // leaves the flag to the fetch that replaced it. So this should not fire;
      // it exists because the cost of being wrong is a permanent spinner with
      // `error: null`, which reads to the consumer as a slow network. Any
      // future exit added above inherits the guarantee instead of having to
      // remember it.
      if (version === this.fetchVersion && this.store.get().isLoading) {
        try {
          this.store.set({ isLoading: false });
        } catch {
          // The flag is already applied to state (the store mutates before it
          // notifies); only the notification failed. Nothing further to do —
          // swallowing here keeps a throwing subscriber from masking whatever
          // error is already propagating out of this frame.
        }
      }
      if (this.inFlight === request) this.inFlight = null;
      settle(outcome);
    }
  }

  /** The cacheable URL of the product's starting state, when there is one to read. */
  private startingStateUrl(): string | undefined {
    const productId = this.callbacks.getProductId?.();
    return productId
      ? startingStateUrl(productId, this.getApiConfig(), resolveLanguage(this.getLanguage()))
      : undefined;
  }

  /**
   * Run the scheduler's gates now, off-timer, with the slow tick's
   * one-character rule. Used when a consumer override has just answered
   * empty for the typed phrase: the server is the fallback for it, and the
   * pending timers are dropped so they don't issue the same request twice.
   */
  attemptNow() {
    this.clearTimers();
    // Same stand-down `scheduleFetch` honours: a selection or reset that set
    // this flag issues its own request. The flag is consumed synchronously by
    // the subscriber that set it, so this is defensive rather than reachable
    // today — but every writer of the flag assumes it is consulted before the
    // next request, and this is a request path.
    if (this.store.get().skipNextFetch) {
      this.store.set({ skipNextFetch: false });
      return;
    }
    this.attemptFetch(1, true);
  }

  private scheduleFetch() {
    this.clearTimers();
    const state = this.store.get();

    if (state.skipNextFetch) {
      this.store.set({ skipNextFetch: false });
      return;
    }

    this.debounceTimer = setTimeout(() => {
      if (this.attemptFetch(MIN_CHARS_DIFF)) {
        if (this.slowDebounceTimer) clearTimeout(this.slowDebounceTimer);
      }
    }, DEBOUNCE_MS);

    this.slowDebounceTimer = setTimeout(() => this.attemptFetch(1, true, true), SLOW_DEBOUNCE_MS);
  }

  /**
   * One debounce tick. Returns true when the tick was spent — a request went
   * out, or the consumer took it. `anyChange` relaxes the length-delta rule to
   * "the raw query differs from what the server last saw": a consumer miss is
   * an explicit signal, and a same-length replacement ("zz" → "Me") must not
   * be the one phrase the server never hears about.
   */
  private attemptFetch(minDiff: number, anyChange = false, refreshProducts = false): boolean {
    const s = this.store.get();
    if (!s.text && s.completedParams.length === 0) {
      this.doFetch("", []);
      return true;
    }

    // A consumer override that owns the active pill is asked in place of the
    // server, on this same tick. "owns" without an ask leaves the slow timer
    // to re-check, exactly as a sub-threshold delta does for the server.
    const consumer = this.callbacks.consumerTick?.(s, minDiff) ?? "no";
    if (consumer === "asked") return true;
    if (consumer === "owns") return false;

    // The composition just ended. Replace the preview with the committed answer.
    if (this.forceNextFetch) {
      const { rawQuery, completedParams } = buildQuery(s.text, s.completedParams);
      this.doFetch(rawQuery, completedParams);
      return true;
    }

    const placeholderText = leadIn(
      s.suggestions
        .filter((sg: Suggestion) => sg.parameter === "placeholder")
        .map((sg: Suggestion) => sg.text)
        .join(" "),
      this.callbacks.getPrependPlaceholder?.(),
    );
    const effBase = effectiveFilterBase(s.text, s.filterBase, placeholderText);
    const currentQuery = extractFilterQuery(s.text, effBase, s.filterInProgress);
    const actionable = s.suggestions.filter((sg: Suggestion) => sg.parameter !== "placeholder");
    // Candidates refresh while the word is typed, so they never gate a request.
    const active = isTraditionalAutocompleteSuggestion(actionable[0]) ? undefined : actionable[0];
    // A picker pill — a calendar for a day or a span, the time wheel, or the
    // location search — shows the picker, so typing is not filtering anything,
    // and the gates below have
    // to stop consulting options the user cannot see. Without this the filter-zone gate would suppress the
    // request whenever the typed text happened to match one of the ignored
    // options, and the request would simply never go out.
    const isPicker = isPickerFormat(s.activeFormatType);
    const currentFiltered =
      active && !isPicker
        ? filterOptions(active.options, currentQuery, s.traditionalAutocomplete)
        : [];
    if (s.multiSelectView && currentQuery.trim().length > 0 && currentFiltered.length > 0)
      return false;
    const tappableFiltered = currentFiltered.filter((o: SuggestionOption) => o.is_tappable);
    const hasExactMatch =
      active && !isPicker && !this.callbacks.isWordOpen?.()
        ? findTypedExactMatch(
            active.options,
            s.text,
            effBase,
            s.filterInProgress,
            this.phraseExactMatch,
          ) !== null
        : false;

    const isInFilterZone = currentQuery.trim().length > 0;
    const shouldRefreshProducts = refreshProducts && s.products.length > 0;
    if (tappableFiltered.length > 0 && !hasExactMatch && isInFilterZone && !shouldRefreshProducts) {
      return false;
    }

    // Mirror the filter-zone behavior for placeholder suggestions: if the user is
    // still typing a prefix of the server-provided placeholder, don't fetch yet.
    // Same predicate `deriveAll` uses to decide the text isn't a filter query.
    if (isTypingPlaceholderPrefix(s.text, s.completedParams.length, placeholderText)) {
      return false;
    }

    const { rawQuery, completedParams: updatedParams } = buildQuery(s.text, s.completedParams);
    const isDeleting = rawQuery.length < s.lastRawQuery.length;
    const charDiff = Math.abs(rawQuery.length - s.lastRawQuery.length);
    const changed = anyChange && rawQuery !== s.lastRawQuery;
    if (isDeleting || charDiff >= minDiff || changed) {
      this.doFetch(rawQuery, updatedParams);
      return true;
    }
    return false;
  }

  private clearTimers() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.slowDebounceTimer) clearTimeout(this.slowDebounceTimer);
    this.debounceTimer = null;
    this.slowDebounceTimer = null;
  }
}
