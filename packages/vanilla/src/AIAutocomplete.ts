import { FetchController } from "./controllers/fetchController";
import { HoldOpenController } from "./controllers/holdOpenController";
import { KeyboardController } from "./controllers/keyboardController";
import { OptionSourceController } from "./controllers/optionSourceController";
import { PillsController } from "./controllers/pillsController";
import { ProductsController } from "./controllers/productsController";
import { addMonths, cellIso } from "./date/dateGrid";
import { buildRangeOption, parseLooseDateRange } from "./date/dateRange";
import { isCalendarFormat, isPickerFormat, resolveFormatType } from "./date/formatType";
import { carriedIdentifiedRange, resolveIdentifiedDate } from "./date/looseDate";
import { OPTIONS_GRID_MOBILE_QUERY } from "./derive/optionsGridLayout";
import { dateViewKey, deriveAll, isAtStartingState, livePhraseOf } from "./derive/state";
import { previousGraphemeBoundary, setCursorOffset } from "./dom/cursorUtils";
import {
  dropCaretIn,
  focusesInputOnSelect,
  isTouchPrimary,
  settlePickFocus,
} from "./dom/pickFocus";
import { rootOf } from "./dom/roots";
import {
  buildLocationOption,
  LOCATION_DEBOUNCE_MS,
  LOCATION_MIN_QUERY,
  type LocationPlace,
  type LocationStatus,
  locationEndpointFor,
  locationQueryFromTyped,
  placeMatchesTyped,
} from "./location/location";
import { tryPromoteExactMatch } from "./promotion/promote";
import { ReEditManager } from "./reEdit/ReEditManager";
import { cancelPlaceholderTypewriter } from "./render/placeholderTypewriter";
import { destroyDropdown } from "./render/renderDropdown";
import { buildDropdownOnly, updateDropdownOnly } from "./render/renderDropdownOnly";
import { buildDOM, type DOMRefs, updateDOM } from "./render/renderInput";
import { cancelStartingHint } from "./render/startingHint";
import { computeSelectionPatch, skeletonMirror } from "./selection/SelectionFlow";
import type {
  AppearanceMode,
  AutocompleteResult,
  CompletedParamState,
  IdentifiedParamState,
  Product,
  Segment,
  SuggestionOption,
} from "./shared-types";
import { createDerivedStore, createStore } from "./state";
import { injectStyles } from "./styleInjector";
import { addMinutes, buildTimeOption, snapTime } from "./time/time";
import type { CoreInputState, CoreOptions, CoreState, RenderMode } from "./types";
import { ConsumerBoundary } from "./util/consumerBoundary";
import { Emitter } from "./util/Emitter";
import {
  HANDOFF_NOT_HANDLED,
  HandoffHold,
  handoffProductsKey,
  handoffQueryKey,
} from "./util/handoffHold";
import { TimerScheduler } from "./util/TimerScheduler";
import { answerKeyOf } from "./utils/answerKey";
import { fetchLocationPlaces, LocationSearchError, resolveLanguage } from "./utils/api";
import { buildQuery } from "./utils/buildQuery";
import { removeChipSpan } from "./utils/chipSpan";
import { effectiveFilterBase, filterOptions } from "./utils/filtering";
import { preconnectImageCdn } from "./utils/imageCdn";
import { ModeController } from "./utils/modeController";
import type { SelectOptionOptions } from "./utils/multiSelectTap";
import { identifiedParamLabel } from "./utils/paramType";
import { coveredEnd, isTrailingCovered, rebaseAnchor } from "./utils/pendingSpan";
import { deriveSegments, reconcileIdentifiedParams, reconcileParams } from "./utils/segments";
import { buildSubmitResult } from "./utils/submitResult";
import {
  type ChipOrigin,
  optionPosition,
  sendTelemetry,
  type TelemetrySource,
  type TelemetryType,
} from "./utils/telemetry";
import { isTraditionalAutocompleteSuggestion } from "./utils/traditionalAutocompleteSuggestion";
import { uiStringsFor } from "./utils/uiStrings";
import { forgetVisitorId, keepVisitorId, readAnalyticsConsent } from "./utils/visitorId";

/** The dropdown is open and past its loading state, so what it holds is on screen. */
function isShowingContent(s: CoreState): boolean {
  return s.isDropdownOpen && !s.isLoading;
}

/** Caps the options listed per pill in an `impression`, keeping the event small. */
const MAX_IMPRESSION_OPTIONS = 50;

/** Events sent only while the server has funnel telemetry on. */
const FUNNEL_EVENTS: ReadonlySet<TelemetryType> = new Set<TelemetryType>([
  "search_started",
  "submit",
  "product_click",
  "impression",
]);

export type AIAutocompleteEvents = {
  submit: [result: AutocompleteResult];
  result: [result: AutocompleteResult];
  error: [error: Error];
  change: [text: string];
  paramsChange: [params: CompletedParamState[]];
  stateChange: [state: CoreState];
  focus: [];
  blur: [];
  productSelect: [product: Product];
};

// `update()` excludes event-listener props — they're registered once at construction.
// Callers who need to swap a handler must use `on()` (and call the returned unsubscribe).
export type CoreUpdateOptions = Partial<
  Omit<
    CoreOptions,
    | "onSubmit"
    | "onResult"
    | "onError"
    | "onChange"
    | "onParamsChange"
    | "onStateChange"
    | "onFocus"
    | "onBlur"
    | "onProductSelect"
    | "onProductAddToCart"
    // Mount-time only: the widget's styles are injected once, into the root it
    // was mounted in.
    | "styleRoot"
  >
>;

/**
 * Where the last search this tab handed off (a submit or a product pick) is
 * kept, for the storefront's own events (the Shopify Web Pixel reads it):
 * `{ id, at }`, `at` the handoff's time in epoch ms.
 */
export const LAST_SEARCH_KEY = "aia:last-search";

const TIMER_NEW_PARAM = "newParam";
const TIMER_SUGGESTION_REMOVAL = "suggestionRemoval";
const TIMER_SELECTION_ANIMATION = "selectionAnimation";
const TIMER_SKELETON_EXIT = "skeletonExit";
const TIMER_LOCATION_SEARCH = "locationSearch";
const TIMER_SUBMIT_ANSWER = "submitAnswer";
/** How long a submit waits for the answer to its own query unless `submitAnswerTimeoutMs` says otherwise. */
const SUBMIT_ANSWER_TIMEOUT_MS = 2500;
/**
 * How many requests one waiting submit may go through: the one on the wire,
 * the full one after it, and one more for a query the answer itself changed.
 */
const SUBMIT_ANSWER_ROUNDS = 4;
const NEW_PARAM_SHIMMER_MS = 650;

let idCounter = 0;
function stableId(): string {
  return `:ac-${++idCounter}:`;
}

const SELECTION_ANIMATION_MS = 170;
/**
 * The loading fade-out: options and pills fade over 160ms from the moment
 * loading shows (`magicx-aia-loading-out` / `loadingOut` / `aiaLoadingOut` in
 * the stylesheets; skeletonFadeTiming.test.ts keeps them in step). Once the
 * response lands, the faded rows stay mounted for whatever is left of it.
 */
const SKELETON_FADE_MS = 160;

function initialInputs(): CoreInputState {
  return {
    text: "",
    composing: null,
    completedParams: [],
    identifiedParams: [],
    skippedParams: [],
    pendingSpan: null,
    suggestions: [],
    products: [],
    traditionalAutocomplete: false,
    locationAutocomplete: true,
    customFields: null,
    optionSearch: null,
    activeDropdownIndex: -1,
    highlightByPointer: false,
    newParamId: null,
    isLoading: false,
    isReady: false,
    error: null,
    filterBase: 0,
    filterInProgress: false,
    pillTapped: false,
    skipNextFetch: false,
    lastRawQuery: "",
    isFocused: false,
    dropdownHeld: false,
    editingParam: null,
    editingAnchor: null,
    editingTail: null,
    caretOffset: null,
    inSelectionAnimation: false,
    skeletonOptions: null,
    skeletonSuggestion: null,
    skeletonPicked: null,
    skeletonRequested: false,
    dateViewMonth: null,
    pendingRangeStart: null,
    timeDraft: null,
    multiSelectDraft: null,
    locationSearch: null,
    locationFieldFocused: false,
    isSubmitting: false,
    selectingProductId: null,
    editingIdentified: null,
  };
}

export class AIAutocomplete {
  private inputStore = createStore<CoreInputState>(initialInputs());
  private store: ReturnType<
    typeof createDerivedStore<CoreInputState, ReturnType<typeof deriveAll>>
  >;
  private _listboxId = stableId();
  private opts: CoreOptions;
  private fetchController: FetchController;
  private keyboardController: KeyboardController;
  private pillsController: PillsController;
  private holdOpen: HoldOpenController;
  /** Keystrokes being handled (see `typed`). */
  private typing = 0;
  /** Picks in progress (see `pick`). */
  private picking = 0;
  /** The last click or key press seen on the document (see `onDocumentInput`). */
  private lastInput: Event | null = null;
  private productsController: ProductsController;
  private optionSource: OptionSourceController;
  private reEdit: ReEditManager;
  private modeController: ModeController | null = null;
  private container: HTMLElement;
  private unsubscribers: (() => void)[] = [];
  private renderMode: RenderMode;
  private domRefs: DOMRefs | null = null;
  private dropdownRefs: { dropdown: HTMLElement } | null = null;
  private timers = new TimerScheduler();
  /** One per instance — see {@link ConsumerBoundary}. Shared by the emitter and `subscribe()`. */
  private boundary = new ConsumerBoundary();
  /** Identity of the raw override record the wrapped copy below was built from. */
  private subscriberCount = 0;
  private emitter = new Emitter<AIAutocompleteEvents>(this.boundary);
  private sessionId: string = crypto.randomUUID();
  /**
   * The search in progress. A new one starts with the instance, on reset(),
   * and with the shopper's next input after a submit or a product pick: what
   * they do after handing a search off is the next search.
   */
  private searchId: string = crypto.randomUUID();
  /** A submit or product pick ended the search; the next input starts another. */
  private searchHandedOff = false;
  /** The server's `search_ids`: send the search with requests and events. */
  private searchIds = false;
  /** The /suggest request whose response is on screen; telemetry echoes it. */
  private lastRequestId: string | null = null;
  /** Session that already sent `search_started`, so it fires once per session. */
  private searchStartedSessionId: string | null = null;
  /**
   * The server's funnel-telemetry switch, from the latest response's meta.
   * `null` until a response says; no funnel event goes out before that.
   */
  private funnelTelemetry: boolean | null = null;
  /** A `search_started` that happened before any response said whether to send it. */
  private pendingSearchStarted = false;
  /** The text at the last user keystroke, while its last word is still open. */
  private openWordText: string | null = null;
  /** The input text the location field last mirrored while on screen. */
  private locationMirrorText: string | null = null;
  /** The search the input last put in the location field, so deleting those words clears it again. */
  private locationMirrored: { key: string; query: string; text: string } | null = null;
  /** Identified params held back until the word they end ends. */
  private heldIdentified: { text: string; candidates: IdentifiedParamState[] } | null = null;
  /** Values waiting for confirmation. Only a submit of the same text admits them. */
  private waitingIdentified: { text: string; candidates: IdentifiedParamState[] } | null = null;
  /** What the last `impression` showed, so an identical response doesn't resend it. */
  private lastImpressionKey = "";
  /** The server's `visible_impression`: send an impression only while the dropdown is visible. */
  private visibleImpression = false;
  /** The server's `sdk_visitor_id`: keep a visitor id for a host that passes none. */
  private sdkVisitorId = false;
  private destroyed = false;
  /** The location search in flight, so a newer phrase or destroy() can cancel it. */
  private locationAbort: AbortController | null = null;
  /** One provider session per location pill: every search for it, then the pick. */
  private locationSession: { key: string; token: string } | null = null;
  /** Where a space-picked place left the caret, until the editor reports its own. */
  private spacePickCaret: number | null = null;

  // Stable dispatchers — bound once, handed to controllers / renderers when listeners exist.
  // Avoids allocating a fresh arrow per `getOnSubmit()` / error-getter call.
  // `emitSubmit` relays whether every handler completed so Tier 1 can skip its
  // auto-reset when the consumer's `onSubmit` threw.
  private readonly emitSubmit = (result: AutocompleteResult) => {
    // One submit at a time, whichever route starts it (isSubmitting).
    if (this.submitHold.active) return false;
    this.recordSubmit(result);
    const key = handoffQueryKey(this.store.get());
    const { completed, returned } = this.emitter.collect("submit", result);
    // A handler that failed, or one that already changed the input (a
    // wrapper's reset), leaves nothing in progress. Nor does anything with
    // `submitProgress` off.
    if (
      this.showsProgress() &&
      completed &&
      // A reset follows in this same task: nothing to show, so nothing is
      // written only to be taken back.
      !this.resetsAfterSubmit() &&
      // The handler marked it itself (holdSubmit with its own promise).
      !this.submitHold.active &&
      handoffQueryKey(this.store.get()) === key
    ) {
      this.submitHold.start(key, returned);
      this.store.set({ isSubmitting: true });
    }
    return completed;
  };
  /** The submit in progress, if any: see `CoreInputState.isSubmitting`. */
  private readonly submitHold = new HandoffHold({
    timers: this.timers,
    name: "submit-hold",
    // Every submit control, in every package: a press on one is the repeat.
    controls: "[data-aia-submit], [data-aia-see-all]",
    document: () => this.container.ownerDocument,
    ownsKey: (event) => this.ownKeys.has(event),
    onEnd: () => this.store.set({ isSubmitting: false }),
  });
  /**
   * The submit waiting for the answer to its own query, if any
   * (`awaitAnswerOnSubmit`, `awaitSubmitResult()`). A change to that query
   * that is not the SDK's own ends the wait.
   */
  private answerWait: {
    /** The `answerKeyOf` the query it waits for. */
    key: string;
    /** Ends the wait: with the result to submit, or null when it was cancelled. */
    end: (result: AutocompleteResult | null) => void;
  } | null = null;
  /** True while the SDK itself edits the query a submit waits for (it ends the typed word). */
  private settlingSubmit = false;
  /** Listens for the shopper moving on while a submit waits for its answer. */
  private readonly answerHold = new HandoffHold({
    timers: this.timers,
    name: "answer-hold",
    controls: "[data-aia-submit], [data-aia-see-all]",
    document: () => this.container.ownerDocument,
    ownsKey: (event) => this.ownKeys.has(event),
    // The wait has its own bound (`submitAnswerTimeoutMs`), which submits.
    expires: false,
    onEnd: () => this.answerWait?.end(null),
  });
  /** The product selection in progress, if any: see `selectingProductId`. */
  private readonly productHold = new HandoffHold({
    timers: this.timers,
    name: "product-hold",
    // The busy card alone: a press on another card is the shopper moving on.
    controls: '[data-aia-product][data-aia-product-state="busy"]',
    document: () => this.container.ownerDocument,
    ownsKey: (event) => this.ownKeys.has(event),
    onEnd: () => this.store.set({ selectingProductId: null }),
  });
  /**
   * The keydowns the widget's own input handled. A hand-off in progress ends
   * when the shopper types somewhere else, and these are not somewhere else.
   */
  private readonly ownKeys = new WeakSet<Event>();
  private readonly emitError = (err: Error) => this.emitter.emit("error", err);

  constructor(container: HTMLElement, opts: CoreOptions = {}) {
    this.container = container;
    this.opts = opts;
    this.renderMode = opts.renderMode ?? "full";

    // Wrap the raw input store with a lazily-derived layer. `derive` closes
    // over `this.opts` so changes via `update()` are picked up on the next
    // get() (a fresh `store.set({})` invalidates the memoization).
    this.store = createDerivedStore(this.inputStore, (inputs) => deriveAll(inputs, this.opts));

    // Register any opts.on* callbacks as the initial listener set. Use `on()`
    // after construction for additional or replacement listeners — `update()`
    // does NOT swap these (intentional, since stable proxies from React refs
    // depend on it).
    if (opts.onSubmit) this.emitter.on("submit", opts.onSubmit);
    if (opts.onResult) this.emitter.on("result", opts.onResult);
    if (opts.onError) this.emitter.on("error", opts.onError);
    if (opts.onChange) this.emitter.on("change", opts.onChange);
    if (opts.onParamsChange) this.emitter.on("paramsChange", opts.onParamsChange);
    if (opts.onStateChange) this.emitter.on("stateChange", opts.onStateChange);
    if (opts.onFocus) this.emitter.on("focus", opts.onFocus);
    if (opts.onBlur) this.emitter.on("blur", opts.onBlur);
    if (opts.onProductSelect) this.emitter.on("productSelect", opts.onProductSelect);

    // Apply controlled initial values
    if (opts.value !== undefined) {
      this.store.set({ text: opts.value });
    }
    if (opts.completedParams !== undefined) {
      this.store.set({ completedParams: opts.completedParams });
    }

    // Controllers
    this.holdOpen = new HoldOpenController(this.store, container);
    this.watchDocumentInput(true);
    this.pillsController = new PillsController(this.store, {
      onPillSelected: ({ rawQuery, selectedPill, otherPills }) => {
        this.fireTelemetry("pill", {
          raw_query: rawQuery,
          selected_pill: selectedPill,
          other_pills: otherPills,
        });
      },
    });

    this.reEdit = new ReEditManager({
      store: this.store,
      scheduleSetCursor: (offset) => this.scheduleSetCursor(offset),
      schedulePickCursor: (offset) => this.schedulePickCursor(offset),
      fireTelemetry: (type, data) => this.fireTelemetry(type, data),
      startSelectionAnimationTimer: () => this.startSelectionAnimationTimer(),
      fetchNow: () => this.fetchNow(),
    });

    // Reads opts lazily so `update({ products })` swaps the integration
    // without rebuilding anything.
    this.productsController = new ProductsController(
      this.store,
      () => this.opts.products,
      () => this.opts.showProducts !== false,
      () => this.opts.language,
      () => this.opts.mapProducts,
    );

    // Consumer-supplied options. Reads opts lazily so `update({ optionOverrides })`
    // swaps the record without rebuilding anything.
    this.optionSource = new OptionSourceController(this.store, () => this.opts.optionOverrides, {
      // The user may have typed the whole option before the answer landed;
      // the keystroke path already ran and found nothing to promote.
      onAnswer: (mode) => {
        if (mode === "edit") this.reEdit.promoteIfExact();
        else this.maybePromoteExactMatch(this.store.get().text);
      },
      // The override has nothing for the typed phrase, so the server gets
      // it — through the scheduler's own gates, which is what keeps an empty
      // default list ("" answered empty) from re-requesting what the server
      // just sent. A re-edit's miss is handled by `maybeExitReEditOnNoMatch`,
      // which exits the edit and fetches itself.
      onMiss: (mode, query) => {
        if (mode === "pill" && query.length > 0) this.fetchController.attemptNow();
      },
    });

    this.fetchController = new FetchController(
      this.store,
      () => this.opts.apiConfig,
      () => this.opts.optionOverrides,
      () => this.opts.maskCompletedText,
      () => (this.emitter.hasListeners("error") ? this.emitError : undefined),
      () => this.sessionId,
      () => this.resolveSource(),
      () => this.opts.additionalContext,
      () => this.opts.language,
      {
        getProductId: () => this.opts.productId,
        getCurrency: () => this.opts.currency,
        getSearchId: () => (this.searchIds ? this.searchId : undefined),
        getPrependPlaceholder: () => this.opts.prependPlaceholder,
        getAllOption: () => this.opts.allOption === true,
        getStartingState: () => this.opts.startingState,
        // The product strip joins the SDK's single fetch cadence here — same
        // debounce, same AbortController, same version guard. Not awaited: a
        // slow or failing product search must not hold up or affect
        // suggestions.
        onRequest: ({ query, signal, isCurrent }) => {
          preconnectImageCdn(this.container.ownerDocument, this.opts.apiConfig?.endpoint);
          // `.catch` rather than `void`: run() catches its own fetch/transform
          // failures, but a throwing store subscriber would escape as an
          // unhandled rejection.
          this.productsController.run(query, signal, isCurrent).catch(() => {});
        },
        onAutoMatch: ({ active, matched, rawQuery }) => {
          const options = active.options ?? [];
          this.fireTelemetry("option", {
            raw_query: rawQuery,
            selected_option: matched.text,
            other_options: options.filter((o) => o.text !== matched.text).map((o) => o.text),
            key: active.parameter,
            position: optionPosition(options, matched.text),
            chip_origin: "typed" satisfies ChipOrigin,
          });
        },
        // Every committed response hands the consumer the query as it now
        // stands. Built from the store AFTER the response's write, not from
        // the request-time snapshot: the response can promote an exact match
        // into a completed param and it replaces the identified set wholesale.
        onResponse: ({
          requestId,
          funnelTelemetry,
          visibleImpression,
          sdkVisitorId,
          searchIds,
        }) => {
          this.lastRequestId = requestId;
          this.funnelTelemetry = funnelTelemetry;
          this.visibleImpression = visibleImpression;
          this.sdkVisitorId = sdkVisitorId;
          this.searchIds = searchIds;
          if (this.pendingSearchStarted) {
            this.pendingSearchStarted = false;
            this.fireTelemetry("search_started", {});
          }
          this.fireImpression();
          if (!this.emitter.hasListeners("result")) return;
          this.emitter.emit("result", this.buildResult());
        },
        // The server's matched items become the strip's cards in the same
        // write as its suggestions — unless a custom integration owns the
        // strip, in which case the response leaves the cards alone.
        productsForResponse: (report) => this.productsController.forResponse(report),
        // An override that owns the active pill takes the debounce tick in
        // place of the server. One scheduler for both, so the consumer's
        // search and the suggest request can't drift onto different cadences.
        consumerTick: (state, minDiff) => this.optionSource.tick(state, minDiff),
        isWordOpen: () => this.isWordOpen(),
        holdIdentified: (candidates) => {
          this.heldIdentified = { text: this.store.get().text, candidates };
        },
        // An answer to text the user has since changed is stale. Its values never join a submit.
        waitIdentified: (candidates, typed) => {
          this.waitingIdentified =
            candidates.length > 0 && this.store.get().text === typed
              ? { text: typed, candidates }
              : null;
        },
      },
    );

    this.keyboardController = new KeyboardController(this.store, {
      columns: opts.columns ?? 2,
      listboxId: this.listboxId,
      getOnSubmit: () => (this.emitter.hasListeners("submit") ? this.emitSubmit : undefined),
      getOptionsPosition: () => this.opts.optionsPosition ?? "below",
      submit: () => this.runSubmit(),
      selectOption: (option) => this.selectOption(option),
      removeParamAtCaret: (offset) => this.removeParamAtCaret(offset),
      startEditingParamAtCaret: (offset) => this.startEditingParamAtCaret(offset),
      exitEditMode: () => this.exitEditMode(),
      exitEditingIdentified: () => this.exitEditingIdentified(),
      skipActivePill: () => this.skipActivePill(),
      endTypedWord: (submit) => this.endTypedWord(submit),
      stepTime: (delta) => this.stepTime(delta),
      commitTime: () => this.commitTime(),
      commitMultiSelect: () => this.commitMultiSelect(),
    });

    // Event callbacks (derived state materializes lazily through the wrapper —
    // no recompute subscriber needed).
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.text !== prev.text) this.emitter.emit("change", next.text);
        if (next.completedParams !== prev.completedParams)
          this.emitter.emit("paramsChange", next.completedParams);
        // The location field inside the dropdown is part of the widget:
        // focus moving between it and the input is not a focus change.
        const focusedNow = next.isFocused || next.locationFieldFocused;
        if (focusedNow !== (prev.isFocused || prev.locationFieldFocused)) {
          if (focusedNow) this.emitter.emit("focus");
          else this.emitter.emit("blur");
        }
        this.emitter.emit("stateChange", next);
      }),
    );

    // Auto-exit re-edit + fire an immediate fetch when the user has typed past
    // their re-edited param so that the filtered options collapse to zero —
    // staying in re-edit with a dead filter just strands them in stale UI.
    this.unsubscribers.push(this.store.subscribe(() => this.maybeExitReEditOnNoMatch()));
    // The location field goes when its pill does, and a removed element fires
    // no blur in every browser — so the core lets go of its focus itself.
    this.unsubscribers.push(
      this.store.subscribe(() => {
        const state = this.store.get();
        if (state.locationFieldFocused && !state.locationView) {
          this.store.set({ locationFieldFocused: false });
        }
      }),
    );
    // Back at the starting state, the question on screen came from an earlier
    // answer and no request replaces it (the lead-in alone asks nothing). It
    // shows no All there, so its mark goes now: a pick or a word that moves
    // the text past the start before the next answer must not bring All back.
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.text === prev.text && next.completedParams === prev.completedParams) return;
        if (!next.suggestions.some((sg) => sg.leadsWithAll)) return;
        if (!isAtStartingState(next.text, next.completedParams.length, next.leadInText)) return;
        this.store.set({
          suggestions: next.suggestions.map((sg) =>
            sg.leadsWithAll ? { ...sg, leadsWithAll: false } : sg,
          ),
        });
      }),
    );
    // Coming back to the starting state (nothing picked, at most the lead-in
    // typed) starts a new search, so the questions skipped in the last one are
    // asked again: a skip carried on would read as an answer (sent as
    // "skipped") and hold back what the next search offers. It is the move
    // into the start that clears them, whichever write gets there (typing
    // clears the text and then its picks in two writes), so a skip made at the
    // starting state (its own question) changes nothing and stays.
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.skippedParams.length === 0) return;
        if (!isAtStartingState(next.text, next.completedParams.length, next.leadInText)) return;
        if (isAtStartingState(prev.text, prev.completedParams.length, prev.leadInText)) return;
        this.store.set({ skippedParams: [] });
      }),
    );
    this.subscribeSkeletonMirror();
    this.subscribeLocationMirror();
    this.subscribeVisibleImpression();
    this.subscribeHandoffHolds();
    // A choice declined since the last page takes the stored id with it.
    this.refreshAnalyticsConsent();

    // Keep identified params valid against every text / completedParams
    // mutation, wherever it originates: typing, Backspace-into-pill, re-edit
    // replacement, selection, exact-match promotion, and the controlled
    // `setValue` / `setCompletedParams` entry points all mutate the store
    // outside handleChange, and any of them can edit an identified param's
    // text away or claim the span it occupied. Re-validate here — the single
    // choke point every mutation passes through — and drop what no longer
    // locates cleanly. Idempotent, so re-running after the fetch response
    // (which reconciles its own candidates) is harmless.
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.text === prev.text && next.completedParams === prev.completedParams) return;
        if (next.identifiedParams.length === 0) return;
        const { valid, invalid } = reconcileIdentifiedParams(
          next.text,
          next.completedParams,
          next.identifiedParams,
        );
        if (invalid.length > 0) this.store.set({ identifiedParams: valid });
      }),
    );

    // Keep an open date pick pointing at a live identified param.
    //
    // `identifiedParams` is replaced wholesale by every response. A candidate
    // with the same parameter and words keeps its id (see `fetchController`),
    // but one re-read as another parameter gets a new id, which orphans
    // `editingIdentified.id` even though the span is untouched. Closing on a missing id would
    // therefore shut the calendar under the user on every debounced fetch,
    // which is why this re-binds to the entry still covering the span and only
    // abandons the pick when the span is genuinely gone (claimed by a
    // completed param, or edited away).
    //
    // Enforced here, once, rather than at each site that writes
    // `identifiedParams`: the fetch response and the reconciliation subscriber
    // both mutate it, and a third writer would otherwise have to remember.
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.identifiedParams === prev.identifiedParams) return;
        const editing = next.editingIdentified;
        if (!editing) return;
        if (next.identifiedParams.some((p) => p.id === editing.id)) return;
        // Located by POSITION, not by text. A bare `find` on text rebinds to
        // the first span with those words, which is the wrong one whenever the
        // same date is written twice ("meet on monday … call back monday") and
        // the user is picking for the second: the id would name the first
        // occurrence while `anchor`/`tail` still bound the second, and tapping
        // the first chip would then no-op against a stale identity check.
        // `startEditingIdentified` walks segments for exactly this reason, and
        // so do `findChipSpanAt` and `locateIdentified`.
        let pos = 0;
        let reissued: IdentifiedParamState | undefined;
        for (const seg of next.segments) {
          if (seg.type === "identified" && pos === editing.anchor && seg.value === editing.text) {
            reissued = seg.param;
            break;
          }
          pos += seg.value.length;
        }
        if (reissued) {
          this.store.set({ editingIdentified: { ...editing, id: reissued.id } });
          return;
        }
        this.store.set({ editingIdentified: null, activeDropdownIndex: -1 });
      }),
    );

    // Drop a half-finished range pick as soon as the parameter it belongs to
    // stops being the one on screen.
    //
    // The `dateViewKey` scoping in the derive layer only HIDES a stale pick,
    // which is enough for the paged month it was modelled on and is not enough
    // here: every key this can carry reproduces exactly later in a session —
    // the same pill type re-suggested after a skip, the same param re-edited
    // after leaving the edit, the same identified span re-tapped — and a
    // resurrected start would then pair with the user's next tap and commit a
    // span they never chose, silently.
    //
    // Enforced here, once, rather than at each path that abandons a parameter.
    // That list is long and open-ended (skip, a landing response, Escape,
    // exiting a re-edit by click / backspace / arrow / no-match, leaving an
    // identified span) and every one of them would have to remember; this is
    // the same "one choke point, not N call sites" reasoning the identified-
    // param reconciler above is written for.
    this.unsubscribers.push(
      this.store.subscribe((next) => {
        const pending = next.pendingRangeStart;
        if (!pending || pending.key === dateViewKey(next)) return;
        this.store.set({ pendingRangeStart: null });
      }),
    );

    // The same for a turned time wheel, for the same reason: `pill:<parameter>`
    // and `edit:<id>` both recur, and a resurrected draft comes back as
    // `touched` — the wheel opens on the old time instead of the suggestion,
    // and Enter commits it instead of submitting.
    this.unsubscribers.push(
      this.store.subscribe((next) => {
        const multi = next.multiSelectDraft;
        if (multi && multi.key !== dateViewKey(next)) this.store.set({ multiSelectDraft: null });
        const draft = next.timeDraft;
        if (!draft || draft.key === dateViewKey(next)) return;
        this.store.set({ timeDraft: null });
      }),
    );

    // Close the pending span when its trailing text is resolved: covered by a
    // completed/identified param (checked after each fetch response and each
    // params change) or deleted back to/behind the anchor.
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        const span = next.pendingSpan;
        if (!span) return;
        if (
          next.text === prev.text &&
          next.completedParams === prev.completedParams &&
          next.identifiedParams === prev.identifiedParams
        ) {
          return;
        }
        // The anchor is a raw offset: an edit before it (re-edit replacement,
        // Backspace-into-pill) shifts the trailing text, so re-base it across
        // the splice first. A splice straddling the anchor makes it
        // untrackable — close rather than evaluate a stale offset.
        let anchor = span.anchor;
        if (next.text !== prev.text) {
          const rebased = rebaseAnchor(prev.text, next.text, anchor);
          if (rebased === null) {
            this.store.set({ pendingSpan: null });
            return;
          }
          anchor = rebased;
        }
        const deleted = next.text.slice(anchor).trim().length === 0;
        if (deleted || isTrailingCovered(next.segments, anchor)) {
          this.store.set({ pendingSpan: null });
        } else if (anchor !== span.anchor) {
          this.store.set({ pendingSpan: { anchor, snapshot: span.snapshot } });
        }
      }),
    );

    // Setup DOM based on render mode
    if (this.renderMode !== "headless") {
      // Style the root the widget actually lives in: a stylesheet in
      // `document.head` never crosses into a shadow root, so a shadow-mounted
      // widget would render unstyled. Derived from the container so consumers
      // get this without passing anything; `styleRoot` is the escape hatch for
      // a mount whose root isn't where the styles should land.
      injectStyles(this.opts.styleRoot ?? rootOf(this.container));
      this.setupContainer();
    }
    if (this.renderMode === "full") {
      this.buildAndRenderFull();
    } else if (this.renderMode === "dropdown") {
      this.buildAndRenderDropdown();
    }
    // Before the first response can land: the controller asks for a pill's
    // options from inside the response's own store write.
    this.optionSource.start();
    this.fetchController.start();
  }

  // === Public API ===

  focus() {
    this.domRefs?.input.focus();
  }

  blur() {
    this.domRefs?.input.blur();
  }

  reset() {
    // skipNextFetch suppresses the debounced fetch the FetchController would
    // otherwise schedule in response to text/params changing here — we issue
    // the empty fetch ourselves below so the new session starts immediately.
    // Preserve isFocused: when reset is triggered by an Enter-key submit the
    // DOM editor still has focus, and clearing the store flag would cause the
    // next renderEditableContent to skip caret restoration — leaving later
    // keystrokes inserted at offset 0 (looks like reversed, re-capitalized
    // typing).
    const { isFocused: wasFocused, dropdownHeld: wasHeld } = this.store.get();
    // Before the write, so nothing answered or missed in the old session can
    // cover a pill the new one suggests.
    this.optionSource.reset();
    this.locationMirrored = null;
    // The new session starts with nothing in progress, whatever the old one
    // was waiting for.
    this.submitHold.dispose();
    this.productHold.dispose();
    // A submit still waiting for its answer belongs to the old session.
    this.answerWait?.end(null);
    // So does the stored answer, cleared below: the same words typed again
    // are a new query.
    this.fetchController.forgetAnswer();
    this.store.set({
      ...initialInputs(),
      isFocused: wasFocused,
      // Likewise a panel held open after the keyboard went away: a reset
      // from the clear button shouldn't close it.
      dropdownHeld: wasHeld,
      skipNextFetch: true,
    });
    this.sessionId = crypto.randomUUID();
    this.searchId = crypto.randomUUID();
    this.searchHandedOff = false;
    this.lastRequestId = null;
    this.lastImpressionKey = "";
    this.pendingSearchStarted = false;
    // Nothing read in the old session may join a submit in the new one.
    this.waitingIdentified = null;
    this.heldIdentified = null;
    this.openWordText = null;
    this.fetchController.doFetch("", []);
  }

  /** Tier 1's post-submit reset. Read at call time so `update()` can flip it. */
  private resetAfterSubmit() {
    if (this.opts.resetOnSubmit !== false) this.reset();
  }

  destroy() {
    this.destroyed = true;
    this.answerWait?.end(null);
    this.fetchController.dispose();
    this.optionSource.dispose();
    this.submitHold.dispose();
    this.productHold.dispose();
    this.holdOpen.dispose();
    this.watchDocumentInput(false);
    this.cancelLocationSearch();
    this.modeController?.destroy();
    this.timers.clearAll();
    this.emitter.clear();
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    this.domRefs?.abort.abort();
    if (this.domRefs) {
      cancelPlaceholderTypewriter(this.domRefs.input);
      cancelStartingHint(this.domRefs.input);
      destroyDropdown(this.domRefs.dropdown);
    }
    if (this.dropdownRefs) destroyDropdown(this.dropdownRefs.dropdown);
    this.domRefs = null;
    this.dropdownRefs = null;
    if (this.renderMode !== "headless") {
      this.container.innerHTML = "";
    }
  }

  setMode(mode: AppearanceMode) {
    this.modeController?.setMode(mode);
  }

  /**
   * Fill the field with text the shopper did not type — a query carried over
   * from the previous page, say — and handle it as if typed: suggestions are
   * fetched and the text is re-identified. Unlike typing, it does not count as
   * the shopper starting a search.
   */
  prefillText(text: string) {
    this.applyTextChange(text, false);
  }

  /**
   * Reports `search_started` once per session, when the shopper (not the
   * consumer) first puts something in an empty field: typing, or picking an
   * option. Decided at the call, not in a store subscriber: a consumer write
   * made from inside a listener is delivered after its call returns, so a
   * subscriber cannot tell whose write it is.
   */
  private noteSearchStarted() {
    if (this.searchStartedSessionId === this.sessionId) return;
    this.searchStartedSessionId = this.sessionId;
    // Typed before the first response: hold it until a response says
    // whether funnel telemetry is on.
    if (this.funnelTelemetry === null) this.pendingSearchStarted = true;
    else this.fireTelemetry("search_started", {});
  }

  setValue(text: string) {
    const state = this.store.get();
    // A controlled consumer replacing the text moves it out from under an open
    // date pick: the span's offsets would still point into the old string.
    // Guarded on an actual change so controlled re-renders pushing the same
    // value don't close a picker the user is still using.
    if (state.editingIdentified && text !== state.text) {
      this.store.set({ text, editingIdentified: null, activeDropdownIndex: -1 });
      return;
    }
    this.store.set({ text });
  }

  setCompletedParams(params: CompletedParamState[]) {
    this.store.set({ completedParams: params });
  }

  setActivePill(index: number) {
    this.pillsController.setActivePill(index);
    // Park the caret at the end of the text after a pill tap so the dropdown's
    // auto-trigger gate (caret-at-end) opens — and so continued typing filters
    // the newly-active pill's options instead of landing in the middle of a
    // prior token.
    const state = this.store.get();
    const endOffset = state.text.length;
    // Where a pick does not focus the field, neither does a pill tapped in
    // a panel that is open without it (held open with the keyboard away):
    // focusing would raise the keyboard over the options the tap asked for.
    if (
      !this.focusesInputOnSelect() &&
      state.isDropdownOpen &&
      !state.isFocused &&
      !state.locationFieldFocused
    ) {
      this.store.set({ caretOffset: endOffset });
      return;
    }
    this.store.set({ caretOffset: endOffset, isFocused: true });
    this.scheduleSetCursor(endOffset);
  }

  removeLastParam() {
    this.pillsController.removeLastParam();
  }

  /**
   * Locate the chip whose rendered text covers `offset`.
   *
   * Walks the derived `segments` — the exact thing the editor renders — rather
   * than re-deriving param positions here. That keeps chip hit-testing in step
   * with `deriveSegments` by construction (including params whose text repeats
   * earlier in the input, and identified params that had to dodge completed
   * coverage) instead of hand-mirroring its walk in a third place.
   *
   * Both chip kinds are returned: completed and identified render as visually
   * identical chips, so both must behave atomically under Backspace. Re-edit
   * remains completed-only — see `startEditingParamAtCaret`.
   */
  private findChipSpanAt(offset: number): {
    kind: "completed" | "identified";
    param: CompletedParamState | IdentifiedParamState;
    start: number;
    end: number;
  } | null {
    let pos = 0;
    for (const seg of this.store.get().segments) {
      const start = pos;
      pos += seg.value.length;
      if (seg.type === "text") continue;
      if (offset > start && offset <= pos) {
        return { kind: seg.type, param: seg.param, start, end: pos };
      }
    }
    return null;
  }

  /** Drop a located chip from whichever param array owns it. */
  private withoutChip(
    state: CoreState,
    span: { kind: "completed" | "identified"; param: { id: string; group?: string } },
  ): Partial<CoreInputState> {
    return span.kind === "completed"
      ? {
          completedParams: state.completedParams.filter(
            (p) => p.id !== span.param.id && (!span.param.group || p.group !== span.param.group),
          ),
        }
      : { identifiedParams: state.identifiedParams.filter((p) => p.id !== span.param.id) };
  }

  /**
   * Backspace at the caret. A chip is atomic: the caret sits beside it, never
   * within it, so the two positions mean different things.
   *
   * - Caret exactly at the chip's trailing edge (the position a Backspace over
   *   the following space leaves you in): delete the WHOLE chip, the way a
   *   chip-style token behaves. Collapses the space seam it leaves behind so
   *   the surrounding words don't end up double-spaced.
   * - Caret strictly inside the chip (only reachable by clicking into it):
   *   drop the param so its text renders plain, and remove one grapheme — the
   *   user keeps the phrase they had and can edit it by hand.
   *
   * Applies to both chip kinds. Completed and identified params render
   * identically, so they must delete identically; only the array the param is
   * dropped from differs.
   *
   * Returns true when a param was reconciled (caller should `preventDefault`).
   */
  removeParamAtCaret(offset: number): boolean {
    const span = this.findChipSpanAt(offset);
    if (!span) return false;
    const { start: paramStart, end: paramEnd } = span;

    if (offset === paramEnd) {
      this.removeWholeChip(span);
      this.scheduleSetCursor(paramStart);
      return true;
    }

    const { text } = this.store.get();
    const deleteStart = previousGraphemeBoundary(text, offset);
    const newText = text.slice(0, deleteStart) + text.slice(offset);
    this.store.set((s) => ({
      text: newText,
      // Clamped rather than shifted, unlike the whole-chip branch above: this
      // removes a single grapheme, so a stale filterBase is off by one rather
      // than by a whole chip, and the next response resets it. Kept as-is to
      // leave this long-standing path's behaviour untouched.
      filterBase: Math.min(s.filterBase, newText.length),
      ...this.withoutChip(s, span),
      pillTapped: false,
      activeDropdownIndex: -1,
    }));
    this.scheduleSetCursor(deleteStart);
    return true;
  }

  /**
   * Take a whole chip out of the text: its span, the space seam it leaves
   * (so the surrounding words don't end up double-spaced), and its param.
   * Shared by Backspace at a chip's trailing edge and the chip's "×".
   */
  private removeWholeChip(span: {
    kind: "completed" | "identified";
    param: { id: string; group?: string };
    start: number;
    end: number;
  }): void {
    const { text: newText, removed } = removeChipSpan(this.store.get().text, span.start, span.end);
    this.store.set((s) => ({
      text: newText,
      // Shift, don't merely clamp: every offset past the pill moved left by
      // `removed`. Clamping alone leaves a filterBase that pointed after the
      // pill aimed at the wrong word (or at the end of the text, which reads
      // as an empty filter query) until the next response resets it.
      filterBase: Math.min(
        s.filterBase > span.start ? Math.max(span.start, s.filterBase - removed) : s.filterBase,
        newText.length,
      ),
      ...this.withoutChip(s, span),
      pillTapped: false,
      activeDropdownIndex: -1,
    }));
  }

  /**
   * Remove a chip by id — the chip's "×" (`showChipRemove`). Same result as
   * Backspace at the chip's trailing edge: the chip's text and the space seam
   * it leaves come out, and any re-edit open closes first. The caret follows
   * only when the editor has focus, so a "×" pressed on an unfocused editor
   * does not pull focus into it.
   * Both chip kinds are removed: a completed chip (a picked option) and an
   * identified one (words the server recognised) look the same, so both carry
   * the "×". Any value of one multi_select answer names its joined chip.
   * Returns true when a chip was removed; false (and nothing changes) when
   * none has that id.
   */
  removeParam(paramId: string): boolean {
    // Resolved before anything changes, so a false return has no side effect.
    // Any value of one multi_select answer names its joined chip.
    const state = this.store.get();
    const target = state.completedParams.find((p) => p.id === paramId);
    const kind = target
      ? "completed"
      : state.identifiedParams.some((p) => p.id === paramId)
        ? "identified"
        : null;
    if (!kind) return false;
    const chipEnd = (): number | null => {
      let end = 0;
      for (const seg of this.store.get().segments) {
        end += seg.value.length;
        if (seg.type !== kind) continue;
        if (seg.param.id === paramId) return end;
        if (seg.type === "completed" && target?.group && seg.param.group === target.group) {
          return end;
        }
      }
      return null;
    };
    if (chipEnd() === null) return false;
    if (this.store.get().editingParam) this.exitEditMode();
    if (this.store.get().editingIdentified) this.exitEditingIdentified();
    // Located again only now: the offsets are those of the state being changed.
    const end = chipEnd();
    const span = end === null ? null : this.findChipSpanAt(end);
    if (!span || span.kind !== kind) return false;
    this.removeWholeChip(span);
    if (this.store.get().isFocused) this.scheduleSetCursor(span.start);
    return true;
  }

  /**
   * ArrowLeft while the caret sits at a completed pill's trailing edge selects
   * the pill rather than moving the caret into it: re-edit turns on, the pill
   * renders highlighted, and the dropdown shows its cached options. The caret
   * stays put at the trailing edge — it never enters the pill.
   *
   * Identified chips are excluded: they carry no cached options and are
   * deliberately not re-editable (see `renderEditable`), even though Backspace
   * treats them atomically like any other chip.
   *
   * Returns true when re-edit started (caller should `preventDefault` so the
   * browser doesn't step the caret inside the `<strong>`).
   */
  startEditingParamAtCaret(offset: number): boolean {
    const span = this.findChipSpanAt(offset);
    if (!span || span.kind !== "completed" || span.end !== offset) return false;
    return this.reEdit.start(span.param.id) !== null;
  }

  /**
   * Set the editor caret at the given plain-text offset. Uses the core's own
   * `domRefs.input` in "full" mode; falls back to the wrapper-provided
   * `setCursor` callback in "headless" mode where the wrapper owns the DOM.
   *
   * Also focuses the input — setting a selection range without focus leaves a
   * visible caret that doesn't actually accept typing, and every caller (pill
   * tap, post-promote refocus, re-edit entry, Backspace-into-param) expects
   * the editor to be focused afterwards.
   */
  private scheduleSetCursor(offset: number) {
    queueMicrotask(() => {
      const refs = this.domRefs;
      if (refs) {
        refs.input.focus();
        setCursorOffset(refs.input, offset);
      } else {
        // Consumer code (Tier 2/3 wrappers own the DOM). Isolated like every
        // other callback: it can't strand SDK state from inside a microtask,
        // but an uncaught error there is precisely the failure this boundary
        // exists to avoid — it lands as an unhandled rejection and fails
        // whichever unrelated test is in flight in a consumer's suite.
        const setCursor = this.opts.setCursor;
        if (setCursor) this.boundary.runListener("setCursor", () => setCursor(offset));
      }
    });
  }

  /**
   * Whether a pick puts focus in the field (`focusInputOnSelect`): by default
   * yes where the pointer hovers, no on a touch-primary device. For wrappers
   * that own the input.
   */
  focusesInputOnSelect(): boolean {
    return focusesInputOnSelect(this.opts.focusInputOnSelect);
  }

  /**
   * The caret after a picked option has become a chip. As `scheduleSetCursor`
   * where a pick focuses the field. Where it does not (a touch-primary device
   * by default), the field is left unfocused, so the keyboard stays down.
   *
   * In "headless" mode that means `setCursor` is not called for such a pick
   * unless the field still holds focus (an answer given from the keyboard).
   * A wrapper's `setCursor` focuses its input, and the core is the one that
   * knows the call came from a pick.
   */
  private schedulePickCursor(offset: number) {
    queueMicrotask(() => {
      const refocus = this.focusesInputOnSelect();
      const refs = this.domRefs;
      if (refs) {
        settlePickFocus(refs.input, offset, refocus);
        return;
      }
      const s = this.store.get();
      if (!refocus && !s.isFocused && !s.locationFieldFocused) return;
      const setCursor = this.opts.setCursor;
      if (setCursor) this.boundary.runListener("setCursor", () => setCursor(offset));
    });
  }

  /**
   * Run a pick (an answer, a tick, a skip) as one step for the held-open
   * panel, and put the keyboard away at the end of it where a pick does not
   * focus the field. Every public route to a pick goes through here; they
   * nest, and only the outermost one puts the keyboard away.
   */
  private pick<T>(run: () => T): T {
    return this.holdOpen.through(() => {
      this.picking++;
      try {
        return run();
      } finally {
        this.picking--;
        if (this.picking === 0) this.releaseKeyboardAfterPick();
      }
    });
  }

  /**
   * Run a keystroke's work. A pick it makes (Enter on an option, a space that
   * picks a place, → to skip) is made from the keyboard, which the shopper is
   * still using: the field keeps focus on every device.
   */
  private typed(run: () => void) {
    this.typing++;
    try {
      run();
    } finally {
      this.typing--;
    }
  }

  /**
   * Keeps, ahead of every handler, the click or key press now being
   * dispatched, so a pick made during it can be told from a tap.
   */
  private onDocumentInput = (e: Event) => {
    this.lastInput = e;
  };

  /**
   * The event being dispatched right now came from the keyboard: any
   * `keydown`, and a click that carries no click count (`detail === 0`: Enter
   * or Space on a focused row or button, or assistive activation with no
   * pointer, the same reading `isMultiSelectToggleTap` makes). A pick made
   * during it is a keyboard pick and keeps focus, whichever route it takes
   * (an option row, the All row, skip, Done, a calendar day, a place, a
   * host's own key handler) and whichever package draws it. An event whose
   * dispatch is over (`eventPhase` back at 0) says nothing: a pick made later,
   * from a timer or a response, is judged on its own.
   */
  private keyboardInputInFlight(): boolean {
    const e = this.lastInput;
    if (!e || e.eventPhase === 0) return false;
    return e.type === "keydown" || (e as MouseEvent).detail === 0;
  }

  private watchDocumentInput(on: boolean) {
    const doc = this.container.ownerDocument;
    for (const type of ["click", "keydown"]) {
      // Capture: before the widget's own handlers, which make the pick.
      if (on) doc.addEventListener(type, this.onDocumentInput, true);
      else doc.removeEventListener(type, this.onDocumentInput, true);
    }
    if (!on) this.lastInput = null;
  }

  /**
   * On a touch-primary device where a pick does not focus the field
   * (`focusInputOnSelect` "auto" or "never"), a tapped pick puts the keyboard
   * away: the field that holds it is blurred, so the next question's options
   * are not under it. Only while the widget counts as focused, so the element
   * blurred is the widget's own field (the editor, the location search field,
   * or the input a Tier 2 / headless integration reports focus for).
   *
   * The panel is latched open before the blur, never in reaction to it
   * (`HoldOpenController.holdThroughBlur`).
   */
  private releaseKeyboardAfterPick() {
    if (this.typing > 0 || this.keyboardInputInFlight()) return;
    if (this.focusesInputOnSelect() || !isTouchPrimary()) return;
    const s = this.store.get();
    if (!s.isFocused && !s.locationFieldFocused) return;
    let active = this.container.ownerDocument.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (!active.matches("input, textarea, [contenteditable]:not([contenteditable='false'])"))
      return;
    // Last step of the outermost pick, never deferred: a renderer that
    // settles focus inside the pick (Angular's state bridge is synchronous)
    // has already run, so this blur is what the pick ends on.
    this.holdOpen.holdThroughBlur();
    active.blur();
    // The editor is about to be rebuilt around the new chip. See `dropCaretIn`.
    dropCaretIn(active);
  }

  clearNewParamId() {
    this.store.set({ newParamId: null });
  }

  /**
   * Open the calendar for a span the server identified as a date.
   *
   * Returns false for anything else — an identified span whose `type` the
   * server didn't name as a date or date range stays inert.
   *
   * The dates carried on the span place the calendar, and the span's own text
   * is read (`parseLooseDate`) when it carries none. Failing to read it is not
   * a failure: the calendar opens either way, and whatever the user picks
   * replaces the span with the SDK's canonical form. So an unparseable
   * "sometime next week" still ends up a clean answer.
   */
  startEditingIdentified(paramId: string): boolean {
    const state = this.store.get();
    if (state.editingIdentified?.id === paramId) return true;
    const param = state.identifiedParams.find((p) => p.id === paramId);
    if (!param) return false;
    const format = resolveFormatType(param);
    if (!isCalendarFormat(format)) return false;
    // The span only places the calendar: which month it opens on, and both
    // ends marked for a range. Dates carried on the param come first, the
    // span's own text second. The picker itself is the server's type.
    const range =
      format === "date-range"
        ? (carriedIdentifiedRange(param) ?? parseLooseDateRange(param.text))
        : null;

    // Locate the span the same way the renderer does, so the offsets bound
    // exactly the text the user sees highlighted.
    let pos = 0;
    let anchor = -1;
    for (const seg of state.segments) {
      if (seg.type !== "text" && seg.param.id === paramId) {
        anchor = pos;
        break;
      }
      pos += seg.value.length;
    }
    if (anchor < 0) return false;

    const tail = anchor + param.text.length;
    this.store.set({
      editingIdentified: {
        id: paramId,
        parameter: param.parameter,
        anchor,
        tail,
        text: param.text,
        // A range marks its start; the calendar opens on that month and the
        // user re-picks both ends, which is the same thing a single date does.
        iso: range ? range.start : resolveIdentifiedDate(param),
        isoEnd: range ? range.end : null,
        format,
      },
      // Leaving a completed-param re-edit open alongside this would give two
      // competing answers to "what is the dropdown for".
      editingParam: null,
      editingAnchor: null,
      editingTail: null,
      caretOffset: tail,
      activeDropdownIndex: -1,
      pillTapped: true,
    });
    return true;
  }

  /** Close the calendar opened for an identified span, leaving its text untouched. */
  exitEditingIdentified() {
    if (!this.store.get().editingIdentified) return;
    this.store.set({ editingIdentified: null, activeDropdownIndex: -1 });
  }

  /**
   * Open whatever the chip at `paramId` is answered with.
   *
   * Takes an id from either array so the DOM layers stay dumb: they report
   * which chip was tapped and the core decides what that means. A completed
   * param re-opens its cached options; a span the server identified as a date
   * opens the calendar; anything else is inert, as it has always been.
   */
  startEditingParam(paramId: string) {
    if (this.reEdit.start(paramId) !== null) return;
    this.startEditingIdentified(paramId);
  }

  replaceEditingRange(replacement: string): boolean {
    return this.reEdit.replaceRange(replacement);
  }

  exitEditMode() {
    this.reEdit.exit();
  }

  handleCaretAfterInput(offset: number | null) {
    // The editor reports the caret where the space was typed, but the space
    // was answered by picking a place, which rewrote the text and moved the
    // caret past it. Keep that caret, or it would land inside the place name
    // and close the dropdown the next question opens in.
    const picked = this.spacePickCaret;
    if (picked != null) {
      this.spacePickCaret = null;
      this.reEdit.caretAfterInput(picked);
      this.scheduleSetCursor(picked);
      return;
    }
    this.reEdit.caretAfterInput(offset);
  }

  handleCaretMove(offset: number | null) {
    // Moving the caret out of an identified span ends the pick, the same way
    // it ends a re-edit. Without this the calendar would stay up while the
    // caret sat somewhere else entirely.
    const editing = this.store.get().editingIdentified;
    if (editing && offset != null && (offset < editing.anchor || offset > editing.tail)) {
      this.store.set({ editingIdentified: null, activeDropdownIndex: -1 });
    }
    this.reEdit.caretMove(offset);
  }

  setActiveDropdownIndex(index: number) {
    this.store.set({ activeDropdownIndex: index, highlightByPointer: index >= 0 });
  }

  /**
   * The pointer left option `index`: clear the highlight if it is still on
   * that option. A hover highlight that outlived the hover made Enter pick an
   * option the pointer was no longer on instead of submitting the search. A
   * highlight the keyboard has since moved elsewhere is left alone.
   */
  clearHighlight(index: number) {
    if (this.store.get().activeDropdownIndex === index) {
      this.store.set({ activeDropdownIndex: -1, highlightByPointer: false });
    }
  }

  /**
   * Call before you build a submit result from your own button.
   * A typed word that equals exactly one completion candidate becomes a completed param, the same as Enter.
   * A typed value the response returned with no pill yet (`state: "need_confirmation"`) joins `identifiedParams` here, if the text has not changed since that response.
   * It is in no earlier state read, so a submit that skips this call leaves it out.
   * Read the updated state with `getState()` to build the result, or wait for
   * the answer to it with `awaitSubmitResult()`: the `customFields` in state
   * are the last response's, which may answer an earlier query.
   */
  prepareSubmit(): void {
    this.settleSubmit();
  }

  /**
   * The result to submit from your own button, with `custom_fields` that
   * answer it. It prepares the submit as `prepareSubmit()` does. When the
   * stored answer is not a full answer to the query as it now stands (the
   * dropdown shows completions of the word being typed, or the request for the
   * latest text has not come back), it gets that answer first, for up to
   * `submitAnswerTimeoutMs`, showing the submit as in progress
   * (`isSubmitting`) meanwhile.
   *
   * Resolves to the result: with the answer's `custom_fields`,
   * `identified_params` and `is_ready`, or with no `custom_fields` key when
   * no answer came in time or the request failed. Resolves to null when there
   * is nothing to submit: the shopper changed the input, tapped a product or
   * pressed elsewhere while it waited, or a submit is already in progress.
   * Works whatever `awaitAnswerOnSubmit` is set to.
   */
  awaitSubmitResult(): Promise<AutocompleteResult | null> {
    if (this.destroyed || this.answerWait || this.submitHold.active) return Promise.resolve(null);
    return new Promise((resolve) => this.withSubmitAnswer(resolve));
  }

  /**
   * Records a submit in telemetry. The SDK does this itself when it runs the
   * submit (Enter, or Tier 1's button); call it only from a submit path you
   * own — a button you render — so each submit is counted once.
   */
  recordSubmit(result: AutocompleteResult) {
    this.searchHandedOff = true;
    this.fireTelemetry("submit", {
      // The text as submitted, pill values included: the server counts its
      // words for the submit's word_count.
      query: result.query,
      // Skipped params carry no placeholder and no value; only filled pills count.
      completed_pills: result.completed_params
        .filter((p) => p.placeholder)
        .map((p) => ({ key: p.parameter, value: p.text ?? "" })),
    });
  }

  /**
   * The search in progress, to send with your own events from it (a results
   * page, a cart). Undefined until the feature is enabled for your account
   * and the first response has said so. Read it in `onSubmit` or
   * `onProductSelect`: the shopper's next input starts another search.
   */
  getSearchId(): string | undefined {
    return this.searchIds ? this.searchId : undefined;
  }

  /**
   * The visitor id this instance's events carry right now, to send with your
   * own events. Undefined while there is none: before the first response, or
   * without `visitorId` and without consent.
   */
  getVisitorId(): string | undefined {
    return this.funnelTelemetry === true ? this.resolveVisitorId() : undefined;
  }

  /**
   * Reads `analyticsConsent` again now. Call it when the shopper changes their
   * choice, so a declined one removes the stored visitor id at once rather
   * than at the next event.
   */
  refreshAnalyticsConsent(): void {
    if (this.opts.visitorId === undefined) this.resolveOwnVisitorId();
  }

  /**
   * Ends whatever is in progress, a submit or a product selection, at once:
   * call it when the work your handler started is done and the shopper is
   * still on the page (a quick view opened, inline results drawn). The other
   * way is to return a promise from the handler.
   */
  endSubmitProgress(): void {
    this.answerWait?.end(null);
    this.submitHold.end();
    this.productHold.end();
  }

  /** Whether Tier 1's own reset follows a submit in the same task. */
  private resetsAfterSubmit(): boolean {
    return this.renderMode === "full" && this.opts.resetOnSubmit !== false;
  }

  /** `submitProgress`, read at call time so `update()` can flip it. */
  private showsProgress(): boolean {
    return this.opts.submitProgress !== false;
  }

  /**
   * Marks a submit you ran yourself as in progress (`isSubmitting`), the way
   * the SDK marks the ones it runs (Enter, Tier 1's button): call it from a
   * submit button you render, right after your handler, with what the handler
   * returned. A promise ends it when it settles; otherwise it ends when the
   * input changes, when the page is shown again from the back/forward cache,
   * or after 8 seconds. Does nothing while a submit is already in progress,
   * or with `submitProgress` off.
   */
  holdSubmit(returned?: unknown): void {
    if (this.destroyed || !this.showsProgress() || this.submitHold.active) return;
    this.submitHold.start(handoffQueryKey(this.store.get()), [returned]);
    this.store.set({ isSubmitting: true });
  }

  /**
   * Announce a product selection. The rendered cards call this on activation;
   * headless consumers rendering their own strip call it themselves.
   *
   * Emitting is the entire behaviour — the SDK deliberately does not navigate
   * to `product.url`, because only the integration knows whether a selection
   * means "open the PDP", "add to cart" or "drop the title into the input".
   */
  selectProduct(product: Product) {
    // The shopper chose a product: a submit still waiting for its answer is off.
    this.answerWait?.end(null);
    const s = this.store.get();
    if (this.productHold.active) {
      // The same card again while its page is opening is the same tap again.
      if (s.selectingProductId === product.id) return;
      // Another product: the shopper moved on, and this one proceeds.
      this.productHold.end();
    }
    const index = s.products.findIndex((p) => p.id === product.id);
    // The catalog's own id (e.g. a Shopify product GID), when the card came
    // from the server's matched items: storefront analytics know the product
    // by that id, not by our source_id.
    const originId = s.customFields?.items?.matched?.find(
      (item) => item.source_id === product.id,
    )?.origin_id;
    this.fireTelemetry("product_click", {
      query: s.text,
      product_id: product.id,
      ...(originId && { origin_id: originId }),
      position: index >= 0 ? index + 1 : null,
    });
    this.searchHandedOff = true;
    if (!this.emitter.hasListeners("productSelect")) return;
    const key = handoffProductsKey(s);
    const { completed, returned } = this.emitter.collect("productSelect", product);
    if (
      this.showsProgress() &&
      completed &&
      // A wrapper's stand-in listener with no handler behind it: the tap
      // opens nothing, so there is nothing to wait for.
      returned.some((value) => value !== HANDOFF_NOT_HANDLED) &&
      handoffProductsKey(this.store.get()) === key
    ) {
      this.productHold.start(key, returned);
      this.store.set({ selectingProductId: product.id });
    }
  }

  /**
   * Add a product to the cart through `onProductAddToCart`. The rendered
   * cards' cart buttons call this; headless consumers rendering their own
   * strip call it themselves. Resolves once the handler's promise settles, and
   * rejects with its error. Without a handler it does nothing.
   */
  addProductToCart(product: Product): Promise<void> {
    const handler = this.opts.onProductAddToCart;
    if (!handler) return Promise.resolve();
    try {
      return Promise.resolve(handler(product)).then(() => undefined);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /** Whether cards draw a cart button: an `onProductAddToCart` handler is set. */
  hasProductAddToCart(): boolean {
    return typeof this.opts.onProductAddToCart === "function";
  }

  handleTextChange(value: string) {
    this.applyTextChange(value, true);
  }

  /**
   * Preview the editor text while an IME composes a syllable. The editor
   * calls `handleTextChange` again at compositionend.
   *
   * The preview request is debounced like typing. Its answer is shown only
   * when it carries completions for the word. It does not change the text,
   * the params, the product strip or any event.
   */
  handleCompositionText(value: string) {
    const s = this.store.get();
    // A re-edit shows the edited chip's own options. A preview must not replace them.
    if (s.editingParam || s.editingIdentified) return;
    // Option rows match their bold part against what the editor shows.
    if (value === s.text) {
      if (s.composing) this.store.set({ composing: null });
      return;
    }
    this.store.set({ composing: { text: value, over: s.text } });
    this.fetchController.previewComposition(value);
  }

  private applyTextChange(value: string, fromUser: boolean) {
    if (fromUser) this.continueSearch();
    // Editing the span by hand abandons the pick — the text is no longer what
    // the server identified, so the calendar is answering a question that no
    // longer exists. Deliberately before handleChange, whose reconciler drops
    // the identified param on the same keystroke.
    if (this.store.get().editingIdentified) {
      this.store.set({ editingIdentified: null, activeDropdownIndex: -1 });
    }
    this.handleChange(value, fromUser);
  }

  /** Page the datepicker back one month. No-op unless a date pill is active. */
  showPreviousMonth() {
    this.pageDateView(-1);
  }

  /** Page the datepicker forward one month. No-op unless a date pill is active. */
  showNextMonth() {
    this.pageDateView(1);
  }

  /**
   * Move the visible month, stamping it with the current pill's key so the
   * derive layer keeps honouring it. Once the active pill changes the key stops
   * matching and the stored view is ignored — a new date pill therefore opens on
   * its own default month with nothing having to clear this.
   */
  private pageDateView(delta: number) {
    const state = this.store.get();
    if (!isCalendarFormat(state.activeFormatType) || !state.dateView) return;
    const next = addMonths(state.dateView, delta);
    this.store.set({
      dateViewMonth: { ...next, key: dateViewKey(state) },
      // The highlight is an index into the month that is going away; carrying
      // it over would land on an unrelated day, or on a padding cell.
      activeDropdownIndex: -1,
    });
  }

  /**
   * Move the time wheel to `minutes` past midnight, snapped to its 5-minute
   * step. No-op unless a time pill is active. Moving the wheel commits nothing:
   * `commitTime` (the wheel's Done button, or Enter in the input once the wheel
   * has been moved) answers the pill.
   */
  setTime(minutes: number) {
    const state = this.store.get();
    if (state.activeFormatType !== "time" || !state.timeView) return;
    this.store.set({ timeDraft: { minutes: snapTime(minutes), key: dateViewKey(state) } });
  }

  /** Move the time wheel by `delta` minutes (ArrowDown / ArrowUp step by 5). No-op unless a time pill is active. */
  stepTime(delta: number) {
    const view = this.store.get().timeView;
    if (!view) return;
    this.setTime(addMinutes(view.minutes, delta));
  }

  /** Toggle an option without completing the question or sending a request. */
  toggleMultiSelectOption(option: SuggestionOption) {
    const state = this.store.get();
    if (!state.multiSelectView || !option.is_tappable) return;
    const picked = state.multiSelectView.picked;
    this.store.set({
      multiSelectDraft: {
        key: dateViewKey(state),
        picked: picked.includes(option.text)
          ? picked.filter((text) => text !== option.text)
          : [...picked, option.text],
      },
    });
  }

  /** Complete the selected values, or skip the question when no values are selected. */
  commitMultiSelect() {
    this.pick(() => this.finishMultiSelect());
  }

  /**
   * Answer with `option` right away, together with anything already ticked.
   * What a tap on a row's text does; a tap on its checkbox only ticks.
   */
  private answerMultiSelectWith(option: SuggestionOption) {
    const view = this.store.get().multiSelectView;
    if (!view || !option.is_tappable) return;
    if (!view.picked.includes(option.text)) this.toggleMultiSelectOption(option);
    this.finishMultiSelect();
  }

  private finishMultiSelect(suffix = "") {
    const state = this.store.get();
    if (!state.multiSelectView) return;
    const picked = state.multiSelectView.picked;
    const editing = state.editingParam;
    if (picked.length === 0) {
      // Done with every value unticked takes the answer back: the chip goes,
      // as a fresh question with nothing ticked is declined.
      if (editing) {
        if (!this.removeParam(editing.id)) this.reEdit.exit();
        return;
      }
      this.store.set({ multiSelectDraft: null });
      this.skipActivePill();
      return;
    }
    const source = editing ? editing.options : state.actionableSuggestions[0].options;
    // A re-opened chip's ticks can hold the chip's own spelling (a capital at
    // the start of the input, or options a consumer override answered after
    // the chip opened), so they are matched without case.
    const options = picked
      .map((text) =>
        source?.find((option) =>
          editing ? option.text.toLowerCase() === text.toLowerCase() : option.text === text,
        ),
      )
      .filter((option): option is SuggestionOption => option !== undefined);
    if (options.length === 0) return;
    const text =
      options.length === 1
        ? options[0].text
        : `${options
            .slice(0, -1)
            .map((option) => option.text)
            .join(
              ", ",
            )} ${uiStringsFor(this.opts.language).and} ${options[options.length - 1].text}`;
    if (editing) {
      this.timers.clear(TIMER_SKELETON_EXIT);
      this.timers.clear(TIMER_SELECTION_ANIMATION);
      this.reEdit.selectMultiple(options, text);
      return;
    }
    this.applyOption({ text, is_tappable: true, kind: null }, options, suffix);
    if (!state.text) this.noteSearchStarted();
  }

  /** Answer the active time pill with the time on the wheel. */
  commitTime() {
    const state = this.store.get();
    if (state.activeFormatType !== "time" || !state.timeView) return;
    this.selectOption(buildTimeOption(state.timeView.minutes));
    // Answered: drop the draft. The key subscriber can't be relied on here —
    // the pill stays on screen while the follow-up request loads, and the
    // server may suggest the same parameter again, so the key never changes.
    // Only on an actual commit, so a refused selection keeps the user's turn.
    if (this.store.get().completedParams !== state.completedParams) {
      this.store.set({ timeDraft: null });
    }
  }

  /**
   * Set the text of the location search field. No-op unless a location pill
   * (a location parameter without options) is active. A phrase of at least
   * `LOCATION_MIN_QUERY` characters asks the server's location search after a
   * short pause; each new phrase cancels the search before it. The search
   * route is called directly: once it answers 404 (a server without it), the
   * field only takes typed text for the rest of this instance.
   */
  setLocationQuery(query: string) {
    const state = this.store.get();
    const view = state.locationView;
    if (state.activeFormatType !== "location" || !view) return;
    const key = dateViewKey(state);
    this.cancelLocationSearch();
    // Off once the server showed it has no location search (a 404), or when
    // the consumer turned it off.
    const searchable = state.locationAutocomplete && this.opts.locationSearch !== false;
    const endpoint = searchable ? locationEndpointFor(this.opts.apiConfig) : null;
    let status: LocationStatus = "loading";
    if (!endpoint) status = "unavailable";
    else if (query.trim().length < LOCATION_MIN_QUERY) status = "idle";
    this.store.set({
      locationSearch: {
        key,
        query,
        // The last results stay up while the next load, so the list doesn't
        // flash empty between keystrokes — but nothing is highlighted, so
        // Enter can't answer with a place found for an older phrase.
        places: status === "loading" ? view.places : [],
        status,
        highlighted: -1,
      },
    });
    if (status !== "loading" || !endpoint) return;
    this.timers.schedule(
      TIMER_LOCATION_SEARCH,
      () => void this.runLocationSearch(key, query, endpoint),
      LOCATION_DEBOUNCE_MS,
    );
  }

  /** Move the highlight through the location results (ArrowDown / ArrowUp in the field). */
  moveLocationHighlight(delta: number) {
    const search = this.store.get().locationSearch;
    const view = this.store.get().locationView;
    if (!search || !view || view.places.length === 0 || view.status === "loading") return;
    const count = view.places.length;
    const from = view.highlighted < 0 ? (delta > 0 ? -1 : 0) : view.highlighted;
    this.store.set({
      locationSearch: { ...search, highlighted: (((from + delta) % count) + count) % count },
    });
  }

  /**
   * Answer the active location pill: with the place at `index` (a tapped
   * row), else the highlighted place, else the typed text as written. No-op
   * when there is neither a place nor any text. The answer goes through
   * `selectOption` like a tapped option — see `buildLocationOption`.
   */
  commitLocation(index?: number) {
    const state = this.store.get();
    const view = state.locationView;
    if (state.activeFormatType !== "location" || !view) return;
    const at = index ?? view.highlighted;
    const place: LocationPlace | undefined = at >= 0 ? view.places[at] : undefined;
    const typed = view.query.trim();
    if (!place && !typed) return;
    this.cancelLocationSearch();
    this.locationSession = null;
    this.selectOption(buildLocationOption(place ?? typed));
    // Answered: drop the search. Its key can come back — the server may
    // suggest the same parameter again, and a re-edit reuses its `edit:<id>`
    // key — and a stale search would reopen the field on the old phrase and
    // its old places, ready for Enter to commit them again. Only on an actual
    // commit, so a refused selection keeps what the user typed.
    if (this.store.get().completedParams !== state.completedParams) {
      this.store.set({ locationSearch: null });
    }
  }

  /**
   * A space typed in the input right after words that name the top location
   * result exactly (its name, or what its brackets hold) picks that place,
   * as tapping its row would. Only once the search for those words has
   * answered, so a space while it loads keeps typing, and only while the field
   * is on screen, so a space never commits a place the user cannot see. The
   * exact match outranks the field's highlight: it is the top place the typed
   * words name, whichever row the arrows last rested on.
   */
  private spacePicksTopPlace(state: CoreState, newValue: string): boolean {
    if (newValue !== `${state.text} `) return false;
    const view = state.locationView;
    if (
      state.activeFormatType !== "location" ||
      !view ||
      !state.isDropdownOpen ||
      state.locationFieldFocused
    )
      return false;
    const top = view.places[0];
    // The answered search must be for the words now in the input, not one
    // typed in the field or left from longer text since cut back.
    const typed = this.typedLocationQuery(state);
    return view.status === "done" && !!top && typed === view.query && placeMatchesTyped(top, typed);
  }

  /**
   * The place query the words after the last chip make, as the field mirrors
   * it. Words the server recognized as another parameter ("27th" in "on the
   * 27th") count as a chip too, so only the text after the last of them is
   * searched; a span recognized as the location being asked is the place
   * itself and stays.
   */
  private typedLocationQuery(state: CoreState): string {
    // A re-edit's phrase is the place name itself: nothing to cut.
    const phrase = this.typedLocationPhrase(state);
    return this.isReEditing(state) ? phrase.trim() : locationQueryFromTyped(phrase);
  }

  private isReEditing(state: CoreState): boolean {
    return state.editingParam != null && state.editingAnchor != null;
  }

  /** The words typed for the place: after the last chip and any span recognized as another parameter. */
  private typedLocationPhrase(state: CoreState): string {
    if (this.isReEditing(state)) return livePhraseOf(state, state.optionQuery);
    const asked = state.actionableSuggestions[0]?.parameter;
    let at = 0;
    let end = 0;
    for (const segment of this.segmentsWithPending(state)) {
      at += segment.value.length;
      if (
        segment.type === "completed" ||
        (segment.type === "identified" && segment.param.parameter !== asked)
      )
        end = at;
    }
    return state.text.slice(end);
  }

  /**
   * The segments, counting the spans the server recognized that are not
   * chips yet: with `commitOnWordEnd` a recognized word waits for its space,
   * and it is another question's answer from the moment it is recognized
   * ("paris" in "flight to paris" is the destination, not where to leave from).
   */
  private segmentsWithPending(state: CoreState): Segment[] {
    const pending = [this.heldIdentified, this.waitingIdentified].flatMap((p) =>
      p && state.text.startsWith(p.text) && state.text.slice(p.text.length).trim() === ""
        ? p.candidates
        : [],
    );
    if (pending.length === 0) return state.segments;
    const known = new Set(state.identifiedParams.map((p) => p.id));
    return deriveSegments(state.text, state.completedParams, [
      ...state.identifiedParams,
      ...pending.filter((p) => !known.has(p.id)),
    ]);
  }

  private async runLocationSearch(key: string, query: string, endpoint: string) {
    const abort = new AbortController();
    this.locationAbort = abort;
    if (this.locationSession?.key !== key) {
      this.locationSession = { key, token: crypto.randomUUID() };
    }
    let result: { places: LocationPlace[]; status: LocationStatus };
    try {
      const places = await fetchLocationPlaces(endpoint, query.trim(), {
        apiConfig: this.opts.apiConfig,
        sessionToken: this.locationSession.token,
        language: this.opts.language,
        signal: abort.signal,
      });
      result = { places, status: "done" };
    } catch (err) {
      // A 404 means this server has no location search at all: stop asking
      // for the rest of this instance, and take typed text from here on.
      // Anything else (401, 429, 503, 504, a network error) fails this search
      // only; the next phrase tries again.
      const missing = err instanceof LocationSearchError && err.status === 404;
      if (missing) this.store.set({ locationAutocomplete: false });
      result = { places: [], status: missing ? "unavailable" : "error" };
    }
    if (this.destroyed || abort.signal.aborted || this.locationAbort !== abort) return;
    this.locationAbort = null;
    // Only the search for the phrase still in the field may land.
    const search = this.store.get().locationSearch;
    if (!search || search.key !== key || search.query !== query) return;
    this.store.set({
      locationSearch: { ...search, ...result, highlighted: result.places.length > 0 ? 0 : -1 },
    });
  }

  private cancelLocationSearch() {
    this.timers.clear(TIMER_LOCATION_SEARCH);
    this.locationAbort?.abort();
    this.locationAbort = null;
  }

  /**
   * Skip the currently active pill (always index 0 of the actionable
   * suggestions) and promote the next pill to active. Invoked by ArrowRight at
   * the end of the input and by the dropdown's skip button; headless consumers
   * rendering their own skip affordance call it directly.
   *
   * The skipped suggestion is recorded in `skippedParams` so every subsequent
   * request (and the submit result) carries it as a `completed_params` entry
   * with `text: "skipped"` — otherwise the server has no way to know the user
   * declined it and keeps suggesting the same parameter. Deduped by parameter: the
   * same type skipped twice is one entry.
   *
   * When the last pill is removed there are no options left to show, so the
   * dropdown closes on its own. We also clear `pillTapped` in that case: in
   * `manual` mode the dropdown then stays closed until the user taps again,
   * while in `auto` mode it reopens by itself once the fetch we fire here
   * returns fresh suggestions. While cached pills remain we don't fetch — the
   * next pill is shown from cache and the skip rides along on whatever request
   * goes out next. Unlike an option selection, which fetches on every answer so
   * the next parameter is conditioned on it, a skip does not fetch on its own:
   * a decline carries less signal than an answer, and skipping through several
   * pills would otherwise cost a round-trip each.
   */
  skipActivePill() {
    this.pick(() => this.skipActive());
  }

  private skipActive() {
    const state = this.store.get();
    // Guarded in the core, not just the views: (a) during re-edit the visible
    // pill is an already answered param — the built-in UIs hide their skip
    // affordances, but a headless consumer's custom control must be safe too;
    // (b) for ~170ms after a selection (inSelectionAnimation) the answered
    // suggestion is still at index 0 while the fetch it triggered is in
    // flight — skipping in that window would record the just-given answer as
    // skipped. No-op in both states, matching selectOption's own re-edit
    // branching.
    if (state.editingParam || state.inSelectionAnimation) return;
    const placeholders = state.suggestions.filter((s) => s.parameter === "placeholder");
    const actionable = state.suggestions.filter((s) => s.parameter !== "placeholder");
    // Candidates are not a question the shopper can decline.
    if (actionable.length === 0 || isTraditionalAutocompleteSuggestion(actionable[0])) return;
    // Declining a question is input too: after a handoff it starts the next search.
    this.continueSearch();
    const skipped = actionable[0];
    // The next actionable pill (was index 1) lands at index 0 → becomes active.
    const remaining = actionable.slice(1);
    const alreadySkipped = state.skippedParams.some((p) => p.parameter === skipped.parameter);
    this.store.set({
      suggestions: [...placeholders, ...remaining],
      pillTapped: remaining.length > 0,
      activeDropdownIndex: -1,
      ...(alreadySkipped
        ? {}
        : {
            skippedParams: [
              ...state.skippedParams,
              {
                id: crypto.randomUUID(),
                parameter: skipped.parameter,
                suggestionPlaceholder: skipped.text,
              },
            ],
          }),
    });
    if (remaining.length === 0) this.fetchNow();
  }

  handleKeyDown(e: KeyboardEvent) {
    this.ownKeys.add(e);
    this.typed(() => this.keyboardController.handleKeyDown(e));
  }

  setFocused(focused: boolean) {
    if (this.store.get().isFocused === focused) return;
    this.store.set({ isFocused: focused });
  }

  /**
   * Report that the location search field holds focus (or is about to take
   * it). The renderers call this; a custom UI that draws its own location
   * field calls it the same way — before moving focus into the field, so the
   * input's blur doesn't close the panel. See `locationFieldFocused`.
   */
  setLocationFieldFocused(focused: boolean) {
    if (this.store.get().locationFieldFocused === focused) return;
    this.store.set({ locationFieldFocused: focused });
  }

  /**
   * Subscribe to state changes. Listener receives the full (input + derived) shape.
   *
   * Consumer code, so it gets the same isolation as the `on*` events: a throw
   * is contained and reported rather than unwinding into the `store.set` that
   * triggered the notification. See {@link ConsumerBoundary}.
   */
  subscribe(listener: (state: CoreState) => void): () => void {
    // Own dedupe key per registration: several subscribers is the normal case,
    // and one broken one must not consume the reporting budget for the rest.
    const key = `subscribe#${++this.subscriberCount}`;
    return this.store.subscribe((next) => {
      this.boundary.runListener("subscribe", () => listener(next), key);
    });
  }

  getState(): CoreState {
    return this.store.get();
  }

  /**
   * The structured query as the SDK understands it right now — the same
   * object `onResult` delivers after each response and `onSubmit` delivers
   * on submit. Read it on demand from a place that has no event handy (a
   * custom submit button, a "save draft" action).
   */
  getResult(): AutocompleteResult {
    return this.buildResult();
  }

  /** Returns the latest applied /suggest request ID, or null before a response or after reset. */
  getRequestId(): string | null {
    return this.lastRequestId;
  }

  private buildResult(): AutocompleteResult {
    const state = this.store.get();
    return buildSubmitResult(state.text, state.completedParams, state.skippedParams, {
      identifiedParams: state.identifiedParams,
      isReady: state.isReady,
      customFields: state.customFields,
      customFieldsStale: !this.fetchController.answersState(state),
    });
  }

  /** The query as it stands, with no catalog report: none that answers it is known. */
  private buildResultWithoutAnswer(): AutocompleteResult {
    const state = this.store.get();
    return buildSubmitResult(state.text, state.completedParams, state.skippedParams, {
      identifiedParams: state.identifiedParams,
      isReady: state.isReady,
    });
  }

  /** Ends the typed word for a submit. The edit is the SDK's own: a waiting submit goes on. */
  private settleSubmit(): void {
    this.settlingSubmit = true;
    try {
      this.endTypedWord(true);
    } finally {
      this.settlingSubmit = false;
    }
  }

  /**
   * Runs a submit the SDK starts: Enter, the submit button, See all results.
   * With `awaitAnswerOnSubmit`, the handlers are called once the answer to
   * the submitted query is in, or the wait for it is over.
   */
  private runSubmit(): void {
    if (!this.emitter.hasListeners("submit")) return;
    // A submit already in progress or waiting: this is the same submit again.
    if (this.answerWait || this.submitHold.active || this.store.get().isSubmitting) return;
    const deliver = (result: AutocompleteResult) => {
      const completed = this.emitSubmit(result);
      // Tier 1 auto-resets after a submit unless `resetOnSubmit: false`, and
      // not when a handler threw: a failed submit keeps the typed query.
      // Tiers 2/3 leave the reset to the consumer.
      if (completed && this.renderMode === "full") this.resetAfterSubmit();
    };
    if (this.opts.awaitAnswerOnSubmit !== true) {
      this.settleSubmit();
      deliver(this.buildResult());
      return;
    }
    this.withSubmitAnswer((result) => {
      if (result) deliver(result);
    });
  }

  /**
   * Calls `done` with the result to submit once the store holds a full answer
   * to the query as it stands after the typed word ended: at once when it
   * already does, else after the request for it. `done` gets the result
   * without `custom_fields` when the wait timed out or the request failed,
   * and null when the wait was cancelled.
   */
  private withSubmitAnswer(done: (result: AutocompleteResult | null) => void): void {
    this.settleSubmit();
    const state = this.store.get();
    if (this.fetchController.answersState(state)) {
      done(this.buildResult());
      return;
    }
    // With `startingState: false` an empty input is asked nothing, so there
    // is no answer to wait for: the submit goes out at once, without a report.
    if (this.fetchController.asksNothing(state.text, state.completedParams.length)) {
      done(this.buildResultWithoutAnswer());
      return;
    }
    let over = false;
    const wait = {
      key: answerKeyOf(state),
      end: (result: AutocompleteResult | null) => {
        if (over) return;
        over = true;
        this.answerWait = null;
        this.timers.clear(TIMER_SUBMIT_ANSWER);
        this.answerHold.dispose();
        if (this.destroyed) {
          done(null);
          return;
        }
        done(result);
        // Still marked from the wait unless the submit itself is now in progress.
        if (!this.submitHold.active && this.store.get().isSubmitting) {
          this.store.set({ isSubmitting: false });
        }
      },
    };
    this.answerWait = wait;
    this.timers.schedule(
      TIMER_SUBMIT_ANSWER,
      () => wait.end(this.buildResultWithoutAnswer()),
      this.opts.submitAnswerTimeoutMs ?? SUBMIT_ANSWER_TIMEOUT_MS,
    );
    this.answerHold.start("", []);
    if (this.showsProgress()) this.store.set({ isSubmitting: true });
    void this.pursueSubmitAnswer(() => over, wait.end);
  }

  /**
   * Asks for the answer to the submitted query until the store holds it. An
   * answer can itself change the query (it promotes a typed exact match, and
   * the typed word is ended again after it), so the next round asks about the
   * query as it then stands. Gives up after {@link SUBMIT_ANSWER_ROUNDS}.
   */
  private async pursueSubmitAnswer(
    isOver: () => boolean,
    end: (result: AutocompleteResult | null) => void,
  ): Promise<void> {
    try {
      for (let round = 0; round < SUBMIT_ANSWER_ROUNDS; round += 1) {
        const outcome = await this.fetchController.answerCurrent();
        if (isOver()) return;
        if (outcome === "failed" || outcome === "unasked") break;
        // The answer replaced the identified set: a value waiting for
        // confirmation joins the submit again.
        this.settleSubmit();
        if (this.fetchController.answersState(this.store.get())) {
          end(this.buildResult());
          return;
        }
      }
    } catch {
      // Whatever went wrong, the submit goes out once, without a report.
    }
    end(this.buildResultWithoutAnswer());
  }

  get listboxId(): string {
    return this._listboxId;
  }

  get isReady(): boolean {
    return this.store.get().isReady;
  }

  /**
   * Subscribe to an event. Multiple listeners may register for the same event;
   * `emit` fans out to all of them. The returned function removes only the
   * listener it registered.
   *
   * Note: `opts.on*` listeners passed at construction are equivalent to calling
   * `on()` once each; their unsubscribe handles are not exposed.
   */
  on<E extends keyof AIAutocompleteEvents>(
    event: E,
    callback: (...args: AIAutocompleteEvents[E]) => void,
  ): () => void {
    return this.emitter.on(event, callback);
  }

  /**
   * Runs mapProducts synchronously on the shown items again without a request.
   * Keeps the same cards while updating their content.
   * Does nothing without mapProducts or with a custom products integration.
   */
  refreshProducts(): void {
    if (!this.opts.mapProducts) return;
    this.productsController.refresh();
  }

  update(opts: CoreUpdateOptions) {
    const previousProducts = this.opts.products;
    const previousMapProducts = this.opts.mapProducts;
    const previousShowProducts = this.opts.showProducts;
    const previousOverrides = this.opts.optionOverrides;
    const previousStartingState = this.opts.startingState !== false;
    Object.assign(this.opts, opts);
    if ("language" in opts) {
      this.updateLanguageAttribute();
    }
    if ("analyticsConsent" in opts) this.refreshAnalyticsConsent();
    if ("optionOverrides" in opts && opts.optionOverrides !== previousOverrides) {
      // A swapped record must not be answered by the old one: an ask still in
      // flight is abandoned and the pill on screen is asked again through the
      // new record. Wrappers hand over a stable proxy (React) or forward on
      // reference change (Angular), so this fires for a real swap, not a
      // re-render.
      this.optionSource.refresh();
    }
    if (opts.submitProgress === false) {
      // Turned off: whatever was in progress is over, and nothing listens.
      this.submitHold.end();
      this.productHold.end();
    }
    if (
      ("products" in opts && opts.products !== previousProducts) ||
      ("showProducts" in opts && opts.showProducts !== previousShowProducts)
    ) {
      // The strip's source changed. A swapped or added integration clears
      // whatever was on screen (the next fetch repopulates from the new
      // config); a removed one hands the strip back to the server's items, and
      // toggling `showProducts` empties or restores it. `store.set` here also
      // invalidates the derived memo, so isDropdownOpen re-evaluates without a
      // gone strip holding it open.
      this.productsController.resync();
    } else if ("mapProducts" in opts && opts.mapProducts !== previousMapProducts) {
      this.productsController.refresh();
    }
    if (opts.mode !== undefined) {
      this.modeController?.setMode(opts.mode);
    }
    if (opts.optionsPosition !== undefined) {
      this.container.dataset.optionsPosition = opts.optionsPosition;
    }
    if (opts.animations !== undefined) {
      this.container.dataset.animations = opts.animations ? "on" : "off";
    }
    if (opts.optionsStyle !== undefined) {
      this.container.dataset.aiaOptionsStyle = opts.optionsStyle;
    }
    if (opts.pillPlacement !== undefined) {
      this.container.dataset.pillPlacement = opts.pillPlacement;
      this.store.set({});
    }
    if (
      opts.dropdownTrigger !== undefined ||
      opts.closeDropdownOnBlur !== undefined ||
      opts.prependPlaceholder !== undefined ||
      opts.showNonTappableOptions !== undefined ||
      opts.allOption !== undefined ||
      // Not derived state, but the empty set forces a re-render so the
      // dropdown's skip button and the icons appear/disappear without
      // another mutation.
      opts.showSkipButton !== undefined ||
      opts.showOptionIcons !== undefined ||
      opts.showOptionImages !== undefined ||
      opts.showOptionCounts !== undefined ||
      opts.productsLayout !== undefined ||
      opts.productImageFallback !== undefined ||
      opts.showProductVendor !== undefined ||
      opts.seeAllResults !== undefined ||
      opts.showChipIcons !== undefined ||
      opts.showChipImages !== undefined ||
      opts.showChipRemove !== undefined ||
      "language" in opts
    ) {
      // Trigger recompute so isDropdownOpen / filteredOptions update
      this.store.set({});
    }
    const startingStateNow = this.opts.startingState !== false;
    if (startingStateNow !== previousStartingState) {
      // Turned off, a lead-in an earlier answer carried goes with it. Then an
      // empty input is answered the new way at once: turned on, the starting
      // state is requested as on mount; turned off, the request stands down
      // and what it showed is cleared. Typed text keeps the answer it has.
      this.store.set((s) =>
        startingStateNow
          ? {}
          : { suggestions: s.suggestions.filter((sg) => sg.parameter !== "placeholder") },
      );
      const s = this.store.get();
      if (s.completedParams.length === 0 && s.text.trim() === "") {
        this.fetchController.doFetch("", []);
      }
    }
    if (opts.value !== undefined) {
      // Same path as setValue: a consumer's text, and an open date pick it
      // moves out from under is closed.
      this.setValue(opts.value);
    }
    if (opts.completedParams !== undefined) {
      this.store.set({ completedParams: opts.completedParams });
    }
  }

  // === Public (for framework wrappers) ===

  selectOption(option: SuggestionOption, how?: SelectOptionOptions) {
    // A host's own key handler says so itself: it does not pass through
    // `handleKeyDown`, which is where the core sees a keystroke.
    if (how?.fromKeyboard) this.typed(() => this.pick(() => this.select(option, how)));
    else this.pick(() => this.select(option, how));
  }

  private select(option: SuggestionOption, how?: SelectOptionOptions) {
    this.continueSearch();
    // All answers the question with every option: it is skipped.
    if (option.selectsAll) {
      this.skipActivePill();
      return;
    }
    const multi = this.store.get().multiSelectView;
    if (multi) {
      if (how?.commit) this.answerMultiSelectWith(option);
      else this.toggleMultiSelectOption(option);
      return;
    }
    // Picking an option into an empty field starts a search as typing does.
    const fromEmpty = !this.store.get().text;
    this.applyOption(option);
    if (fromEmpty && this.store.get().text) this.noteSearchStarted();
  }

  private applyOption(option: SuggestionOption, multiOptions?: SuggestionOption[], suffix = "") {
    const state = this.store.get();

    // A question that asks a range's end takes no day before the range's start.
    // This is the one place a pick is refused, so a tap, Enter and a call from
    // a consumer's own calendar all meet it.
    if (state.dateFloor) {
      const iso = cellIso(option);
      if (iso && iso < state.dateFloor) return;
    }

    // A range is answered in two taps of the same calendar. The first records
    // where the span starts and commits nothing; the second builds the one
    // option that carries the whole span and re-enters here, where every
    // commit path below handles it exactly as it handles a single date. The
    // guard is the cell's own `aiaDate` metadata, which only a calendar cell
    // has — so the synthetic range option falls straight through rather than
    // starting a third tap.
    if (state.activeFormatType === "date-range") {
      const iso = cellIso(option);
      if (iso) {
        const pending = state.dateRangeStart;
        if (!pending) {
          this.store.set({ pendingRangeStart: { iso, key: dateViewKey(state) } });
          return;
        }
        this.store.set({ pendingRangeStart: null });
        this.selectOption(buildRangeOption(pending, iso));
        return;
      }
    }

    // Picking a date for a span the server identified: swap the user's own
    // words for the canonical form and promote it to a real answer.
    if (state.editingIdentified) {
      this.commitIdentifiedDate(option);
      return;
    }

    // Re-edit path: replace the highlighted bold param's range with the new
    // option. Bypasses the normal selectOption flow entirely.
    if (state.editingParam && state.editingAnchor != null && state.editingTail != null) {
      // A pick during a skeleton fade-out: the old release must not clear
      // the mirror this answer is about to write.
      this.timers.clear(TIMER_SKELETON_EXIT);
      this.reEdit.selectOption(option);
      return;
    }

    // The selection's "placeholder" is what it puts before the first answer: the lead-in, not the hint.
    const result = computeSelectionPatch({ ...state, placeholderText: state.leadInText }, option);
    if (!result) return;

    if (multiOptions) {
      const completed = result.patch.completedParams?.[state.completedParams.length];
      if (!completed || !result.patch.text) return;
      const group = crypto.randomUUID();
      const finalText = result.patch.text;
      let offset = finalText.toLowerCase().lastIndexOf(option.text.toLowerCase());
      const members = multiOptions.map((picked) => {
        const start = finalText.toLowerCase().indexOf(picked.text.toLowerCase(), offset);
        offset = start + picked.text.length;
        return {
          ...completed,
          value: picked.value,
          kind: picked.kind,
          metadata: picked.metadata,
          icon: picked.icon,
          icon_svg: picked.icon_svg,
          image_url: picked.image_url,
          id: crypto.randomUUID(),
          group,
          parameter: result.consumedSuggestion.parameter,
          text: finalText.slice(start, offset),
        };
      });
      result.patch.completedParams = [...state.completedParams, ...members];
      result.patch.newParamId = members[0].id;
      result.patch.multiSelectDraft = null;
      result.patch.text += suffix;
      result.patch.caretOffset = result.patch.text.length;
      result.patch.suggestions = state.suggestions.filter(
        (suggestion) => suggestion !== result.consumedSuggestion,
      );
    }
    for (const picked of multiOptions ?? [option])
      this.fireTelemetry("option", {
        raw_query: buildQuery(state.text, state.completedParams).rawQuery,
        selected_option: picked.text,
        // "The other options the user passed over" is a meaningful signal for a
        // list someone read; for a calendar it is the other ~30 days of the
        // month, which says nothing and would dominate the payload.
        other_options: isPickerFormat(state.activeFormatType)
          ? []
          : state.filteredOptions
              .filter((candidate) => candidate.text !== picked.text && !candidate.selectsAll)
              .map((candidate) => candidate.text),
        key: result.telemetry.key,
        // A day in a calendar has no list position.
        position: isPickerFormat(state.activeFormatType)
          ? null
          : optionPosition(result.consumedSuggestion.options ?? [], picked.text),
        chip_origin: "tap" satisfies ChipOrigin,
      });

    this.timers.clear(TIMER_SKELETON_EXIT);
    // A multi-select answer drops its checkbox list at once (the question is
    // consumed above), so there is no pressed row to hold for Done (a row-body
    // tap's press plays under the fade instead): start the loading fade now,
    // so the list, the products and See all fade out together.
    if (multiOptions) {
      this.timers.clear(TIMER_SELECTION_ANIMATION);
      this.store.set({
        ...result.patch,
        ...skeletonMirror(
          state,
          multiOptions.map((picked) => picked.text),
        ),
        inSelectionAnimation: false,
      });
    } else {
      this.store.set({ ...result.patch, ...skeletonMirror(state) });
      this.startSelectionAnimationTimer();
    }

    // Suggestion removal timing depends on whether a cached pill can stand in
    // while the request below is in flight. A fetch fires either way.
    this.timers.clear(TIMER_SUGGESTION_REMOVAL);
    if (result.remainingActionable > 0) {
      // A cached next-pill exists. Remove the just-clicked suggestion after
      // the press animation so that pill becomes active and carries the
      // loading state until the response replaces the whole set. The
      // animation keeps playing on the option while it's still in the DOM.
      //
      // Identity-based, so it has nothing to do once the response has landed
      // and swapped in fresh suggestion objects. Bail before the write rather
      // than relying on the filter to no-op: `filter` allocates a new array
      // either way, so an unguarded `set` would notify every subscriber and
      // re-render for a state that didn't change. That is now the COMMON path —
      // a fetch fires on every selection, and any response quicker than the
      // 170ms press animation gets here first.
      const consumed = result.consumedSuggestion;
      this.timers.schedule(
        TIMER_SUGGESTION_REMOVAL,
        () => {
          if (!this.store.get().suggestions.includes(consumed)) return;
          this.store.set((s) => ({
            suggestions: s.suggestions.filter((sg) => sg !== consumed),
          }));
        },
        SELECTION_ANIMATION_MS,
      );
    }
    // When `remainingActionable === 0` there's nothing cached to fall back to,
    // so we deliberately keep the just-selected suggestion in state until the
    // response lands — the dropdown then mirrors its pill/option layout
    // (count + widths) as the loading skeleton, instead of falling back to the
    // generic placeholder.

    // Answering a suggestion is itself the signal the server needs to pick the
    // next one, so the request goes out on every selection rather than only
    // once the cached pills are exhausted. Undebounced and issued here because
    // the scheduler's length-delta gate can't be trusted to fire for a
    // selection — see the `skipNextFetch` comment in computeSelectionPatch.
    //
    // After the store.set above, so the request carries the param just
    // completed. Subscribers are drained synchronously, which means the
    // scheduler has already seen `skipNextFetch` and stood down by this point.
    this.fetchNow();
  }

  private startSelectionAnimationTimer() {
    this.timers.schedule(
      TIMER_SELECTION_ANIMATION,
      () => this.store.set({ inSelectionAnimation: false }),
      SELECTION_ANIMATION_MS,
    );
  }

  private resolveVisitorId(): string | undefined {
    const v = this.opts.visitorId;
    // Only a host that passes no option at all leaves the id to the SDK: a
    // function returning undefined is a host that has none to give (the
    // Shopify embed before consent).
    if (v === undefined) return this.resolveOwnVisitorId();
    if (typeof v !== "function") return v;
    try {
      return v();
    } catch {
      return undefined;
    }
  }

  private resolveOwnVisitorId(): string | undefined {
    const consent = readAnalyticsConsent(this.opts.analyticsConsent);
    const doc = this.container.ownerDocument;
    if (consent === false) forgetVisitorId(doc);
    return consent === true && this.sdkVisitorId ? keepVisitorId(doc) : undefined;
  }

  /** The shopper's input after a search was handed off starts the next one. */
  private continueSearch() {
    if (!this.searchHandedOff) return;
    this.searchHandedOff = false;
    this.searchId = crypto.randomUUID();
  }

  /** Remembers the search this tab ran last, for the storefront's own events. */
  private rememberSearch() {
    try {
      this.container.ownerDocument.defaultView?.sessionStorage.setItem(
        LAST_SEARCH_KEY,
        JSON.stringify({ id: this.searchId, at: Date.now() }),
      );
    } catch {
      // Storage unavailable (a sandboxed frame, a full quota): nothing remembered.
    }
  }

  private resolveSource(): "full-sdk" | "headless-sdk" {
    // Vanilla consumers don't pass `source` — derive from renderMode.
    // The React hook always uses renderMode "headless" but Tier 1 explicitly
    // passes source: "full-sdk" via opts to override.
    return this.opts.source ?? (this.renderMode === "full" ? "full-sdk" : "headless-sdk");
  }

  /**
   * With `visible_impression`, the dropdown opening is itself an impression of
   * what it shows, and closing it lets the next showing count again. The send
   * waits a microtask: a response that opens the dropdown sets its request id
   * only after its store write, and its own impression goes out first (the
   * deferred one then matches it and is dropped).
   */
  /**
   * Ends a submit or product selection in progress once what it was started
   * for is no longer on screen: the input changed, or the products did.
   */
  private subscribeHandoffHolds() {
    this.unsubscribers.push(
      this.store.subscribe((next) => {
        this.syncAnswerWait(next);
        if (this.submitHold.active) this.submitHold.sync(handoffQueryKey(next));
        if (this.productHold.active) this.productHold.sync(handoffProductsKey(next));
      }),
    );
  }

  /**
   * Cancels a submit waiting for its answer once the query it waits for is
   * no longer the one in the input. The SDK's own changes to it (ending the
   * typed word, an answer promoting an exact match) are followed instead.
   */
  private syncAnswerWait(next: CoreState) {
    const wait = this.answerWait;
    if (!wait) return;
    // By content, not by reference: a controlled wrapper sets an equal array
    // of params again whenever it re-renders, as it does when the wait starts.
    const key = answerKeyOf(next);
    if (key === wait.key) return;
    if (this.settlingSubmit || this.fetchController.isCommitting()) {
      wait.key = key;
      return;
    }
    wait.end(null);
  }

  private subscribeVisibleImpression() {
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (!this.visibleImpression) return;
        if (!next.isDropdownOpen && prev.isDropdownOpen) this.lastImpressionKey = "";
        if (isShowingContent(next) && !isShowingContent(prev)) {
          queueMicrotask(() => this.fireImpression());
        }
      }),
    );
  }

  /**
   * Records what a response put on screen: pills and their options in display
   * order, and the product cards. Positions are 1-based array order. With
   * `visible_impression`, only while the dropdown is visible.
   */
  private fireImpression() {
    if (this.funnelTelemetry !== true || this.destroyed) return;
    const s = this.store.get();
    if (this.visibleImpression && !isShowingContent(s)) return;
    const pills = s.suggestions
      .filter((sg) => sg.parameter !== "placeholder" && !isTraditionalAutocompleteSuggestion(sg))
      .map((sg) => ({
        key: sg.parameter,
        options: (sg.options ?? []).slice(0, MAX_IMPRESSION_OPTIONS).map((o) => o.text),
      }));
    const productIds = s.products.map((p) => p.id);
    if (pills.length === 0 && productIds.length === 0) return;

    const key = JSON.stringify([pills, productIds]);
    if (key === this.lastImpressionKey) return;
    this.lastImpressionKey = key;
    this.fireTelemetry("impression", { query: s.text, pills, product_ids: productIds });
  }

  private fireTelemetry(type: TelemetryType, queryData: Record<string, unknown>) {
    // Off (or not yet known): funnel events stay home, and pill / option go
    // out exactly as they did before the funnel existed — no visitor or
    // request id.
    const funnelOn = this.funnelTelemetry === true;
    if (!funnelOn && FUNNEL_EVENTS.has(type)) return;
    if (!funnelOn && type === "option") {
      // Which pill an option answered, where it sat, and how the chip was
      // made are funnel fields: off, an option event is the payload it always was.
      const { key: _key, position: _position, chip_origin: _chipOrigin, ...legacy } = queryData;
      queryData = legacy;
    }
    const source: TelemetrySource = this.resolveSource();
    const searchId = funnelOn && this.searchIds ? this.searchId : undefined;
    // Only where a search is handed off: the tab's last search is the one the
    // shopper acted on, not the widget that last drew something (two widgets
    // on a page would otherwise overwrite each other).
    if (searchId && (type === "submit" || type === "product_click")) this.rememberSearch();
    void sendTelemetry({
      source,
      sessionId: this.sessionId,
      searchId,
      visitorId: funnelOn ? this.resolveVisitorId() : undefined,
      requestId: funnelOn ? this.lastRequestId : null,
      keepalive: funnelOn,
      type,
      language: resolveLanguage(this.opts.language),
      queryData,
      apiConfig: this.opts.apiConfig,
    });
  }

  private updateLanguageAttribute() {
    const { language } = uiStringsFor(this.opts.language);
    if (language !== "en") {
      this.container.dataset.aiaLanguage = language;
    } else {
      delete this.container.dataset.aiaLanguage;
    }
  }

  private setupContainer() {
    this.container.classList.add("magicx-aia");
    this.updateLanguageAttribute();
    // In dropdown mode, pills are always in the dropdown
    this.container.dataset.pillPlacement =
      this.renderMode === "dropdown" ? "dropdown" : (this.opts.pillPlacement ?? "dropdown");
    this.container.dataset.optionsPosition = this.opts.optionsPosition ?? "below";
    this.container.dataset.animations = (this.opts.animations ?? true) ? "on" : "off";
    this.container.dataset.aiaOptionsStyle = this.opts.optionsStyle ?? "floating";

    // ModeController
    this.modeController = new ModeController(this.container, this.opts.mode ?? "auto");
  }

  private buildAndRenderFull() {
    const self = this;
    const renderOpts = {
      store: this.store,
      listboxId: this.listboxId,
      get strings() {
        return uiStringsFor(self.opts.language);
      },
      get pillPlacement() {
        return (self.opts.pillPlacement ?? "dropdown") as "inline" | "dropdown";
      },
      get showSkipButton() {
        return self.opts.showSkipButton ?? true;
      },
      get showOptionIcons() {
        return self.opts.showOptionIcons ?? true;
      },
      get showOptionImages() {
        return self.opts.showOptionImages ?? true;
      },
      get showOptionCounts() {
        return self.opts.showOptionCounts ?? true;
      },
      get productsLayout() {
        return self.opts.productsLayout ?? "row";
      },
      get productImageFallback() {
        return self.opts.productImageFallback ?? "image";
      },
      get showProductVendor() {
        return self.opts.showProductVendor ?? true;
      },
      get addProductToCart() {
        return self.hasProductAddToCart()
          ? (product: Product) => self.addProductToCart(product)
          : undefined;
      },
      get showChipIcons() {
        return self.opts.showChipIcons ?? true;
      },
      get showChipImages() {
        return self.opts.showChipImages ?? true;
      },
      get focusInputOnSelect() {
        return self.opts.focusInputOnSelect;
      },
      get showChipRemove() {
        return self.opts.showChipRemove ?? false;
      },
      get optionsPosition() {
        return self.opts.optionsPosition ?? "below";
      },
      get onSubmit() {
        return self.emitter.hasListeners("submit") ? self.emitSubmit : undefined;
      },
      submit: () => self.runSubmit(),
      submitButton: this.opts.submitButton,
      get seeAllResults() {
        return self.opts.seeAllResults === true;
      },
      autoFocus: this.opts.autoFocus ?? true,
      selectOption: (option: SuggestionOption, how?: SelectOptionOptions) =>
        this.selectOption(option, how),
      setActivePill: (index: number) => this.pillsController.setActivePill(index),
      skipActivePill: () => this.skipActivePill(),
      selectProduct: (product: Product) => this.selectProduct(product),
      showPreviousMonth: () => this.showPreviousMonth(),
      showNextMonth: () => this.showNextMonth(),
      setTime: (minutes: number) => this.setTime(minutes),
      commitTime: () => this.commitTime(),
      commitMultiSelect: () => this.commitMultiSelect(),
      setLocationQuery: (query: string) => this.setLocationQuery(query),
      moveLocationHighlight: (delta: number) => this.moveLocationHighlight(delta),
      commitLocation: (index?: number) => this.commitLocation(index),
      setLocationFieldFocused: (focused: boolean) => this.setLocationFieldFocused(focused),
      handleKeyDown: (e: KeyboardEvent) => this.handleKeyDown(e),
      handleChange: (value: string) => this.handleChange(value, true),
      handleCompositionText: (value: string) => this.handleCompositionText(value),
      startEditingParam: (id: string) => this.startEditingParam(id),
      removeParam: (id: string) => this.removeParam(id),
      handleCaretAfterInput: (offset: number | null) => this.handleCaretAfterInput(offset),
      handleCaretMove: (offset: number | null) => this.handleCaretMove(offset),
      replaceEditingRange: (replacement: string) => this.replaceEditingRange(replacement),
    };

    this.domRefs = buildDOM(this.container, renderOpts);

    const render = () => {
      if (this.domRefs) {
        updateDOM(this.domRefs, this.store.get(), renderOpts);
      }
    };
    this.subscribeBatchedRender(render);
    this.subscribeViewportBreakpoint(render);

    // Initial render
    updateDOM(this.domRefs, this.store.get(), renderOpts);
    this.subscribeNewParamTimer();
  }

  private buildAndRenderDropdown() {
    const self = this;
    const dropdownOpts = {
      store: this.store,
      listboxId: this.listboxId,
      get strings() {
        return uiStringsFor(self.opts.language);
      },
      get showSkipButton() {
        return self.opts.showSkipButton ?? true;
      },
      get showOptionIcons() {
        return self.opts.showOptionIcons ?? true;
      },
      get showOptionImages() {
        return self.opts.showOptionImages ?? true;
      },
      get showOptionCounts() {
        return self.opts.showOptionCounts ?? true;
      },
      get productsLayout() {
        return self.opts.productsLayout ?? "row";
      },
      get productImageFallback() {
        return self.opts.productImageFallback ?? "image";
      },
      get showProductVendor() {
        return self.opts.showProductVendor ?? true;
      },
      get addProductToCart() {
        return self.hasProductAddToCart()
          ? (product: Product) => self.addProductToCart(product)
          : undefined;
      },
      get optionsPosition() {
        return self.opts.optionsPosition ?? "below";
      },
      selectOption: (option: SuggestionOption, how?: SelectOptionOptions) =>
        this.selectOption(option, how),
      setActivePill: (index: number) => this.pillsController.setActivePill(index),
      skipActivePill: () => this.skipActivePill(),
      selectProduct: (product: Product) => this.selectProduct(product),
      showPreviousMonth: () => this.showPreviousMonth(),
      showNextMonth: () => this.showNextMonth(),
      setTime: (minutes: number) => this.setTime(minutes),
      commitTime: () => this.commitTime(),
      commitMultiSelect: () => this.commitMultiSelect(),
      setLocationQuery: (query: string) => this.setLocationQuery(query),
      moveLocationHighlight: (delta: number) => this.moveLocationHighlight(delta),
      commitLocation: (index?: number) => this.commitLocation(index),
      setLocationFieldFocused: (focused: boolean) => this.setLocationFieldFocused(focused),
    };

    this.dropdownRefs = buildDropdownOnly(this.container, dropdownOpts);

    const render = () => {
      if (this.dropdownRefs) {
        updateDropdownOnly(this.dropdownRefs, this.store.get(), dropdownOpts);
      }
    };
    this.subscribeBatchedRender(render);
    this.subscribeViewportBreakpoint(render);

    // Initial render
    updateDropdownOnly(this.dropdownRefs, this.store.get(), dropdownOpts);
    this.subscribeNewParamTimer();
  }

  /**
   * Re-render when the viewport crosses the mobile breakpoint, so the options
   * grid's mobile/web column policy (see computeOptionsGridLayout) updates live
   * while the dropdown is open and otherwise idle. Mirrors the matchMedia
   * listener in the React grid and the window:resize HostListener in Angular.
   * The unsubscribe is registered for cleanup in destroy().
   */
  private subscribeViewportBreakpoint(render: () => void) {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(OPTIONS_GRID_MOBILE_QUERY);
    const onChange = () => render();
    mq.addEventListener("change", onChange);
    this.unsubscribers.push(() => mq.removeEventListener("change", onChange));
  }

  /** Batched render subscriber — coalesces multiple store.set calls into one DOM update. */
  private subscribeBatchedRender(render: () => void) {
    let scheduled = false;
    this.unsubscribers.push(
      this.store.subscribe(() => {
        if (scheduled) return;
        scheduled = true;
        queueMicrotask(() => {
          scheduled = false;
          render();
        });
      }),
    );
  }

  /**
   * Mirrors the input into the location field whenever the field is on screen
   * with text it has not mirrored yet: each keystroke, and the question
   * arriving after the text was typed. Keyed off state rather than the
   * keystroke: the caret lands after the text, so a keystroke can read the
   * panel closed for one update before it opens again. Reopening the panel on
   * unchanged text mirrors nothing, so a search typed in the field survives.
   */
  private subscribeLocationMirror() {
    this.unsubscribers.push(
      this.store.subscribe((next) => {
        if (next.activeFormatType !== "location") {
          this.locationMirrorText = null;
          return;
        }
        if (!next.isDropdownOpen || next.text === this.locationMirrorText) return;
        this.locationMirrorText = next.text;
        this.mirrorTypedIntoLocationSearch();
      }),
    );
  }

  /** Auto-clear newParamId after shimmer animation. */
  /**
   * Tracks the answer's request for the skeleton mirror. When the request
   * starts, `skeletonRequested` records it (the skeleton is already showing,
   * so the extra write changes nothing on screen). When it settles, the
   * derived `skeletonExiting` is already true in that same state — this only
   * schedules the release once the fade that began when loading showed has
   * run its SKELETON_FADE_MS, or releases at once when the response beat the
   * press window and no skeleton was ever drawn.
   */
  private subscribeSkeletonMirror() {
    let fadeStartedAt = Date.now();
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        // The rows start fading when the mirror goes on screen, which is not
        // always a dropdownLoading edge (an option source may already be loading).
        const drew = (st: typeof next) => st.dropdownLoading && st.skeletonOptions !== null;
        if (!drew(prev) && drew(next)) fadeStartedAt = Date.now();
        if (!next.skeletonOptions) return;
        if (!prev.isLoading && next.isLoading) {
          if (!next.skeletonRequested) this.store.set({ skeletonRequested: true });
          return;
        }
        if (!prev.isLoading || next.isLoading) return;
        const release = {
          skeletonOptions: null,
          skeletonSuggestion: null,
          skeletonPicked: null,
          skeletonRequested: false,
        };
        if (!next.skeletonExiting) {
          this.store.set(release);
          return;
        }
        // The fade started when loading showed: hold only for what is left of it.
        const left = SKELETON_FADE_MS - (Date.now() - fadeStartedAt);
        this.timers.schedule(
          TIMER_SKELETON_EXIT,
          () => this.store.set(release),
          Math.min(SKELETON_FADE_MS, Math.max(0, left)),
        );
      }),
    );
  }

  private subscribeNewParamTimer() {
    this.unsubscribers.push(
      this.store.subscribe((next, prev) => {
        if (next.newParamId && next.newParamId !== prev.newParamId) {
          this.timers.schedule(
            TIMER_NEW_PARAM,
            () => this.store.set({ newParamId: null }),
            NEW_PARAM_SHIMMER_MS,
          );
        }
      }),
    );
  }

  private handleChange(newValue: string, fromUser: boolean) {
    // The editor sends committed text here, so any composition preview ends.
    if (this.store.get().composing) this.store.set({ composing: null });
    this.fetchController.endPreview();
    const state = this.store.get();
    if (fromUser && this.spacePicksTopPlace(state, newValue)) {
      this.typed(() => this.commitLocation(0));
      const after = this.store.get();
      if (after.completedParams !== state.completedParams) {
        this.spacePickCaret = after.caretOffset ?? after.text.length;
      }
      return;
    }
    this.spacePickCaret = null;
    if (fromUser && newValue && !state.text) this.noteSearchStarted();
    this.store.set({
      text: newValue,
      pillTapped: false,
      activeDropdownIndex: -1,
    });

    const { valid, invalid } = reconcileParams(newValue, state.completedParams);
    if (invalid.length > 0) {
      this.store.set({ completedParams: valid });
    }

    // Identified params reconcile the same way completed ones do — when the
    // user edits an identified pill's text the param is dropped and its
    // (edited) plain text remains — but that happens in the store subscriber
    // above, which the `text` set at the top of this method already drove.

    const held = this.heldIdentified;
    this.heldIdentified = null;
    if (this.waitingIdentified?.text !== newValue) this.waitingIdentified = null;
    this.openWordText = fromUser && /\S$/.test(newValue) ? newValue : null;

    this.maybePromoteExactMatch(newValue);
    if (held && /^\s+$/.test(newValue.slice(held.text.length)) && newValue.startsWith(held.text)) {
      this.admitIdentified(held.candidates);
    }
    this.maybeOpenPendingSpan();
    const current = this.store.get();
    if (current.multiSelectView && current.optionQuery && current.filteredOptions.length === 0) {
      // Typed over a re-opened chip with words none of its options hold: the
      // words stay as plain text and the checkbox list closes.
      if (current.editingParam) this.reEdit.exit();
      else this.finishMultiSelect(current.optionQuery);
    }
  }

  /**
   * While a location question is open, what the user types in the input is
   * searched in the location field: only the place-name end of it ("going to
   * paris" → "paris"). Typing in the field itself takes over until it loses focus.
   *
   * Runs from `subscribeLocationMirror` (each text change while the field is
   * on screen, and once when it comes on screen), so a place typed
   * before the server asked for it ("going to paris", then the destination
   * question) is searched right away.
   *
   * The phrase is `typedLocationQuery` (the text after the last chip and
   * after any span recognized as another parameter), not `optionQuery`,
   * which reads "" mid-word once a /suggest response lands.
   */
  private mirrorTypedIntoLocationSearch() {
    const state = this.store.get();
    const view = state.locationView;
    // Only into a field on screen: a closed panel (`dropdownTrigger: "manual"`)
    // shows no field, so nothing is searched for it.
    if (
      state.activeFormatType !== "location" ||
      !view ||
      !state.isDropdownOpen ||
      state.locationFieldFocused
    )
      return;
    const key = dateViewKey(state);
    const query = this.typedLocationQuery(state);
    if (query.length < LOCATION_MIN_QUERY) {
      // The words it mirrored were deleted: the search goes with them
      // ("Book a Car fr" → "Book a Car ", "driving to fre" → "driving to ").
      // An empty query alone is not enough: it is also empty while typing
      // forward through joining words ("going to"), so the text must shrink.
      // Anything shorter otherwise says nothing about the place, and a search
      // the user typed in the field stays.
      const mirrored = this.locationMirrored;
      const deleted =
        this.typedLocationPhrase(state).trim() === "" ||
        (query === "" && (mirrored?.text.length ?? 0) > state.text.length);
      if (deleted && mirrored?.key === key && mirrored.query === view.query) {
        this.locationMirrored = null;
        this.setLocationQuery("");
      }
      return;
    }
    if (query === view.query) return;
    this.setLocationQuery(query);
    this.locationMirrored = { key, query, text: state.text };
  }

  /** True while commitOnWordEnd is on and the user still types the last word. */
  private isWordOpen(): boolean {
    return this.opts.commitOnWordEnd === true && this.openWordText === this.store.get().text;
  }

  private admitIdentified(candidates: IdentifiedParamState[]) {
    const s = this.store.get();
    const { valid } = reconcileIdentifiedParams(s.text, s.completedParams, candidates);
    if (valid.length === 0) return;
    this.store.set({ identifiedParams: [...s.identifiedParams, ...valid] });
    // The words that just became another question's chip leave the location field.
    this.mirrorTypedIntoLocationSearch();
  }

  /**
   * Ends the word the user is typing. Makes the chip for an exact match and
   * admits the held identified params. Returns true when it changed anything.
   */
  private endTypedWord(submit = false): boolean {
    const wordOpen = this.isWordOpen();
    if (!wordOpen && !submit) return false;
    const held = this.heldIdentified;
    this.heldIdentified = null;
    this.openWordText = null;
    const before = this.store.get();
    this.maybePromoteExactMatch(before.text, submit ? "submit" : "fresh", wordOpen);
    if (held?.text === before.text) this.admitIdentified(held.candidates);
    const waiting = this.waitingIdentified;
    if (submit && waiting?.text === before.text) {
      this.waitingIdentified = null;
      this.admitIdentified(waiting.candidates);
    }
    const after = this.store.get();
    return (
      after.completedParams !== before.completedParams ||
      after.identifiedParams !== before.identifiedParams
    );
  }

  /**
   * Opens the pending span on the first keystroke past covered text: there is
   * unresolved trailing text beyond the covered offset (filterBase / last pill
   * end), actionable suggestions are on screen, and no span is already open.
   * The span snapshots those suggestions so `recently_suggested` can carry
   * them even after later responses replace what's on screen.
   */
  private maybeOpenPendingSpan() {
    const s = this.store.get();
    if (s.pendingSpan) return;
    if (s.actionableSuggestions.length === 0) return;
    const base = effectiveFilterBase(s.text, Math.min(s.filterBase, s.text.length), s.leadInText);
    const anchor = coveredEnd(s.segments, base);
    if (s.text.slice(anchor).trim().length === 0) return;
    this.store.set({ pendingSpan: { anchor, snapshot: s.actionableSuggestions } });
  }

  /**
   * In re-edit mode, once the user has typed enough that no *tappable* options
   * still match (non-tappable options are kept by filterOptions regardless of
   * the query, so they don't count as "still matching"), exit re-edit and
   * fire an immediate fetch so the dropdown swaps over to fresh server
   * suggestions instead of staying frozen on a dead filter.
   *
   * Guarded against re-entry: once we exit, editingParam is null and the
   * subscription early-returns on subsequent fires.
   */
  private maybeExitReEditOnNoMatch() {
    const s = this.store.get();
    if (!s.editingParam || s.editingAnchor == null) return;
    // Skip until the user has actually started typing — when the param is
    // still in completedParams, the editQuery is "" and matches everything.
    if (s.completedParams.some((p) => p.id === s.editingParam?.id)) return;
    // A consumer override answers the re-edit too, and its answer for the
    // phrase being typed may still be on its way: judging "no match" by the
    // PREVIOUS answer would exit the edit under a search that was about to
    // succeed. Wait for the miss — the override answering empty for this
    // phrase is what makes it the server's turn.
    if (this.optionSource.owns(s.editingParam.suggestionParameter, s.optionQuery)) return;
    const editCaret = s.caretOffset ?? s.editingAnchor;
    const editQuery = s.text.slice(s.editingAnchor, editCaret);
    const matched = filterOptions(s.editingParam.options, editQuery);
    if (matched.some((o) => o.is_tappable)) return;
    this.reEdit.exit();
    this.fetchNow();
  }

  /** Fire an immediate (undebounced) fetch for the current text + params. */
  private fetchNow() {
    const s = this.store.get();
    const { rawQuery, completedParams } = buildQuery(s.text, s.completedParams);
    this.fetchController.doFetch(rawQuery, completedParams);
  }

  /**
   * When the user has typed text that exactly matches (case-insensitive) one
   * of the active suggestion's options, promote it to a completed param right
   * away. The fetchController does the same check when the debounced fetch
   * lands; doing it instantly here means bold styling appears as soon as the
   * option is fully typed, without waiting 100–300ms for the round-trip.
   */
  /**
   * Replace an identified date span with the day the user picked.
   *
   * The span becomes an ordinary completed param, so from here on it is
   * indistinguishable from a date answered through a pill — same bold
   * rendering, same `{{TYPE_N}}` token in `raw_query`, same `completed_params`
   * entry. The identified param it came from is dropped: its text no longer
   * exists in the input, and leaving it would have the reconciler drop it a
   * beat later anyway.
   */
  private commitIdentifiedDate(option: SuggestionOption) {
    const state = this.store.get();
    const editing = state.editingIdentified;
    if (!editing) return;
    // The offsets were captured when the picker opened. If anything moved the
    // text since, they bound something else now — and splicing at them would
    // rewrite a part of the query the user never touched. Every known path
    // clears this state, so reaching here means a new one appeared; abandon the
    // pick rather than corrupt the input.
    if (state.text.slice(editing.anchor, editing.tail) !== editing.text) {
      this.store.set({ editingIdentified: null, activeDropdownIndex: -1 });
      return;
    }

    const before = state.text.slice(0, editing.anchor);
    const after = state.text.slice(editing.tail);
    // Same capitalisation and trailing-space conventions the re-edit path uses,
    // so a date committed this way is spaced like every other answer.
    const optionText =
      editing.anchor === 0 && option.text.length > 0
        ? option.text[0].toUpperCase() + option.text.slice(1)
        : option.text;
    const needsTrailingSpace = after.length === 0 || after[0] !== " ";
    const replacement = needsTrailingSpace ? `${optionText} ` : optionText;
    const newText = before + replacement + after;
    // Caret goes to the END of the input — same rule as the two re-edit
    // commit paths (ReEditManager.selectOption / promoteEdit): fetchNow below
    // asks for the next suggestion, and the dropdown only opens with the
    // caret at the end of the text, so a date answered mid-text must not
    // strand the caret after the replacement.
    const caretPos = newText.length;

    const newParam: CompletedParamState = {
      id: crypto.randomUUID(),
      placeholder: "",
      parameter: editing.parameter,
      text: optionText,
      value: option.value,
      kind: option.kind,
      suggestionParameter: editing.parameter,
      suggestionPlaceholder: identifiedParamLabel(editing.parameter),
      // No cached options to inherit — a calendar is what answers this param,
      // and re-editing it builds a fresh month rather than filtering a list.
      options: [],
      metadata: option.metadata,
      icon: option.icon,
      icon_svg: option.icon_svg,
      image_url: option.image_url,
    };

    this.fireTelemetry("option", {
      raw_query: buildQuery(state.text, state.completedParams).rawQuery,
      selected_option: option.text,
      // A calendar's "other options" are the rest of the month, which says
      // nothing — same reasoning as the pill-driven date path.
      other_options: [],
      key: editing.parameter,
      position: null,
      chip_origin: "tap" satisfies ChipOrigin,
    });

    this.store.set({
      text: newText,
      completedParams: [...state.completedParams, newParam],
      identifiedParams: state.identifiedParams.filter((p) => p.id !== editing.id),
      newParamId: newParam.id,
      filterBase: caretPos,
      caretOffset: caretPos,
      editingIdentified: null,
      activeDropdownIndex: -1,
      pillTapped: false,
      skipNextFetch: true,
      inSelectionAnimation: true,
    });
    this.startSelectionAnimationTimer();
    this.schedulePickCursor(caretPos);
    // Answering a parameter goes back to the server on the same terms as any
    // other answer, so what it suggests next accounts for the date just given.
    this.fetchNow();
  }

  private maybePromoteExactMatch(
    newValue: string,
    mode: "fresh" | "submit" = "fresh",
    finishWord = false,
  ) {
    const s = this.store.get();
    // A picker pill's options are on the wire but are never shown — the
    // calendar, the time wheel or the location search replaced them. Promoting
    // one because the typed text happens to equal it would answer the pill with
    // something the user never saw.
    if (isPickerFormat(s.activeFormatType)) return;
    if (this.isWordOpen()) return;
    const result = tryPromoteExactMatch({
      mode,
      finishWord,
      text: newValue,
      completedParams: s.completedParams,
      suggestions: s.suggestions,
      filterBase: s.filterBase,
      filterInProgress: s.filterInProgress,
      phraseExactMatch: this.fetchController.isPhraseExactMatch(),
      prependPlaceholder: this.opts.prependPlaceholder,
    });
    if (!result) return;
    // Funnel off, typing sends no option event, as before the funnel existed.
    if (this.funnelTelemetry === true) {
      const active =
        mode === "submit" && result.suggestion ? result.suggestion : s.actionableSuggestions[0];
      const options = active.options ?? [];
      this.fireTelemetry("option", {
        raw_query: buildQuery(newValue, s.completedParams).rawQuery,
        selected_option: result.option.text,
        other_options: options.filter((o) => o.text !== result.option.text).map((o) => o.text),
        key: active.parameter,
        position: optionPosition(options, result.option.text),
        chip_origin: "typed" satisfies ChipOrigin,
      });
    }
    this.store.set(result.patch);
  }
}
