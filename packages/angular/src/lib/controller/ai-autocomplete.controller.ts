import {
  type AutocompleteResult,
  type CompletedParamState,
  AIAutocomplete as CoreAIAutocomplete,
  type CoreState,
  type CustomFieldsReport,
  dateSelectionFor,
  dropdownPillsFor,
  editingSuggestion,
  type IdentifiedParamState,
  identifiedParamLabel,
  type Product,
  type Segment,
  type SelectOptionOptions,
  type SkippedParamState,
  type Suggestion,
  type SuggestionOption,
  withoutTraditionalAutocomplete,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject, combineLatest, map, type Observable, shareReplay } from "rxjs";
import type {
  AIAutocompleteControllerOptions,
  AIAutocompleteControllerState,
  AIAutocompleteControllerUpdate,
  AIAutocompleteDropdownState,
} from "../shared/types";
import { deriveField } from "./observables";

/**
 * Tier 2 logic surface for `@magicx-eng/ai-autocomplete-angular` — the Angular
 * equivalent of React's `useAIAutocomplete()` hook. Wraps a headless
 * `@magicx-eng/ai-autocomplete-vanilla` core and exposes its state as RxJS
 * observables plus thin action methods.
 *
 * The controller is consumer-managed — the consumer creates it
 * with `new`, holds the reference, and **must call `destroy()`** in their
 * own `ngOnDestroy`. The Tier 1 `<ai-autocomplete>` component does this
 * automatically; Tier 2 consumers do not get auto-cleanup.
 *
 * @public
 */
export class AIAutocompleteController {
  private readonly core: CoreAIAutocomplete;
  private readonly rawState$: BehaviorSubject<CoreState>;
  // optionsPosition isn't part of CoreState (it's a core option), so track it
  // here and fold it into `dropdown$` so the dropdown can read placement from
  // the controller — configured once, kept in sync through update().
  private readonly optionsPosition$ = new BehaviorSubject<"above" | "below">("below");
  // The add-to-cart handler lives here rather than in the core, so update()
  // can swap or remove it (the core takes it once); the core gets a forwarder.
  // Whether one is set folds into `dropdown$`, which draws the buttons off it.
  private productAddToCart: AIAutocompleteControllerOptions["onProductAddToCart"];
  private readonly hasProductAddToCart$ = new BehaviorSubject<boolean>(false);
  private readonly unsubscribeCore: () => void;
  private isDestroyed = false;

  // === Per-field observables ===
  // Each one runs through deriveField, which bakes in distinctUntilChanged
  // and shareReplay({ bufferSize: 1, refCount: true }) per §19.4.

  /** Plain-text content of the editor. */
  readonly text$: Observable<string>;
  /** Completed (bold) params currently in the editor. */
  readonly completedParams$: Observable<CompletedParamState[]>;
  /**
   * Suggestions the user dismissed with the skip key (→). Nothing renders
   * them; they exist so a hand-rolled submit can pass them to
   * `buildSubmitResult` and carry the same `text: "skipped"` entries the
   * SDK's own requests do.
   */
  readonly skippedParams$: Observable<SkippedParamState[]>;
  /**
   * Params the server identified in the user's own words. Already rendered
   * through `segments$`; exposed so a hand-rolled submit can pass them to
   * `buildSubmitResult` and report the same `identified_params` the SDK's
   * own results carry.
   */
  readonly identifiedParams$: Observable<IdentifiedParamState[]>;
  /** Actionable suggestion pills (first one is the active pill). */
  readonly suggestionPills$: Observable<Suggestion[]>;
  /** Text + completed-param segments for rendering the editor body. */
  readonly segments$: Observable<Segment[]>;
  /** ID of the most-recently-promoted param (drives shimmer animation). */
  readonly newParamId$: Observable<string | null>;
  /** All suggestions from the server (including non-actionable ones). */
  readonly suggestions$: Observable<Suggestion[]>;
  /**
   * What the product strip shows: the items the latest `/suggest` response
   * reported as matching the query, or — with `products` configured on the
   * controller — the results of that custom search.
   */
  readonly products$: Observable<Product[]>;
  /**
   * The catalog report the latest response carried, or null when it
   * carried none: which of the query's constraints the catalog applied, which
   * it dropped, and how many items (and which) the applied ones left
   * standing. Null is "no news", not an empty catalog.
   */
  readonly customFields$: Observable<CustomFieldsReport | null>;
  /** Currently highlighted dropdown option index. -1 = none. */
  readonly activeIndex$: Observable<number>;
  /**
   * UI-visible loading flag — suppressed during the post-select press
   * animation and during re-edit (cached options stay visible there). Use
   * this instead of the raw core state for any loading-skeleton binding.
   */
  readonly isLoading$: Observable<boolean>;
  /** Server-reported "query is complete" flag. */
  readonly isReady$: Observable<boolean>;
  /**
   * A submit is in progress: it was handed to the integration and the page it
   * opens has not taken over yet. The submit button shows a spinner and Enter
   * is ignored; skip your own button's submit while it is true. It ends when
   * the input changes, when the shopper presses or types somewhere else,
   * when the page is shown again from the back/forward cache, on
   * `endSubmitProgress()`, when a promise given to `holdSubmit()` settles, or
   * after 8 seconds.
   */
  readonly isSubmitting$: Observable<boolean>;
  /** Whether the editor currently has focus. */
  readonly isFocused$: Observable<boolean>;
  /** Whether the dropdown should currently be visible. */
  readonly isDropdownOpen$: Observable<boolean>;
  /**
   * Whether the active (leading) pill should render selected (full opacity)
   * rather than the de-emphasized `first` tier. Auto trigger ⇒ true only while
   * a dropdown option is highlighted; manual ⇒ true once the pill is tapped.
   */
  readonly isActivePillSelected$: Observable<boolean>;
  /** Server-suggested placeholder text for the editor. */
  readonly placeholderText$: Observable<string>;
  /** Last fetch error, or null. */
  readonly error$: Observable<Error | null>;
  /** Param currently being re-edited, or null. */
  readonly editingParam$: Observable<CompletedParamState | null>;
  /** Plain-text offset where the edit region starts, or null. */
  readonly editingAnchor$: Observable<number | null>;
  /** Live caret offset within the editor. */
  readonly caretOffset$: Observable<number | null>;

  // === Composite observables ===

  /**
   * Snapshot of every public field in one object. Convenient for
   * `*ngIf="ctrl.state$ | async as state"` templating — aliases all fields
   * under a single subscription instead of multiple `| async` pipes.
   */
  readonly state$: Observable<AIAutocompleteControllerState>;

  /**
   * Composite state for the dropdown view. Tier 2 consumers spread this into
   * `<ai-autocomplete-dropdown>`; Tier 1 uses the same shape internally.
   */
  readonly dropdown$: Observable<AIAutocompleteDropdownState>;

  /**
   * Throws if invoked outside a browser environment. For SSR / Angular
   * Universal, gate construction with `isPlatformBrowser`.
   */
  constructor(opts: AIAutocompleteControllerOptions = {}) {
    if (typeof document === "undefined") {
      throw new Error(
        "AIAutocompleteController requires a browser environment. " +
          "For SSR / Angular Universal, gate construction with isPlatformBrowser.",
      );
    }

    // Headless mode never renders to the host, so a throwaway div is fine —
    // it's required by the core's signature for symmetry with full mode.
    const host = document.createElement("div");

    const { onProductAddToCart, ...coreOpts } = opts;
    this.productAddToCart = onProductAddToCart;
    this.hasProductAddToCart$.next(typeof onProductAddToCart === "function");

    this.core = new CoreAIAutocomplete(host, {
      ...coreOpts,
      onProductAddToCart: (product) => this.productAddToCart?.(product),
      renderMode: "headless",
      source: opts.source ?? "headless-sdk",
      // Headless mode never renders the dropdown DOM, but the keyboard
      // controller still reads `optionsPosition` to decide which vertical
      // arrow opens the dropdown from the input.
      optionsPosition: opts.optionsPosition ?? "below",
    });

    this.rawState$ = new BehaviorSubject<CoreState>(this.core.getState());
    // Push the store's *current* state, not the snapshot the listener was
    // handed. The core notifies listeners synchronously, and some actions
    // trigger reentrant `store.set` calls (e.g. typing a non-matching char
    // during re-edit makes the core synchronously exit re-edit and kick off a
    // fetch).
    //
    // The core's store used to deliver such a nested set inline and then
    // resume the outer listener loop, so a listener could be handed an older
    // state (still in re-edit) *after* a newer one (re-edit exited) — which
    // resurrected a stale `editingParam` and retriggered the editor's re-edit
    // caret-park, yanking the caret back to where re-editing started. The
    // store now queues notifications and drains them in order, so that
    // out-of-order delivery can no longer happen at the source.
    //
    // Reading `getState()` at emission time is kept as belt-and-braces: it
    // costs nothing (distinctUntilChanged downstream drops the duplicate
    // emissions) and keeps this bridge correct for any future consumer that
    // emits mid-cascade. React needs neither, since it batches renders and
    // gates its caret effects on dependencies.
    this.unsubscribeCore = this.core.subscribe(() => {
      if (!this.isDestroyed) this.rawState$.next(this.core.getState());
    });

    // === Per-field observables ===
    // Array-valued fields use shallow equality. The vanilla store spreads on
    // every write (`store.set({ completedParams: [...] })`), so reference
    // equality would re-fire downstream subscribers on every state tick even
    // when the array's contents are unchanged. The other fields are
    // primitives or stable object references, so default identity equality
    // works fine.
    this.text$ = deriveField(this.rawState$, (s) => s.text);
    this.completedParams$ = deriveField(this.rawState$, (s) => s.completedParams, arrEq);
    this.skippedParams$ = deriveField(this.rawState$, (s) => s.skippedParams, arrEq);
    this.identifiedParams$ = deriveField(this.rawState$, (s) => s.identifiedParams, arrEq);
    this.suggestionPills$ = deriveField(
      this.rawState$,
      (s) => withoutTraditionalAutocomplete(s.actionableSuggestions),
      arrEq,
    );
    this.segments$ = deriveField(this.rawState$, (s) => s.segments, arrEq);
    this.newParamId$ = deriveField(this.rawState$, (s) => s.newParamId);
    this.suggestions$ = deriveField(this.rawState$, (s) => s.suggestions, arrEq);
    this.products$ = deriveField(this.rawState$, (s) => s.products, arrEq);
    this.customFields$ = deriveField(this.rawState$, (s) => s.customFields);
    this.activeIndex$ = deriveField(this.rawState$, (s) => s.activeDropdownIndex);
    this.isLoading$ = deriveField(this.rawState$, computeUiLoading);
    this.isReady$ = deriveField(this.rawState$, (s) => s.isReady);
    this.isSubmitting$ = deriveField(this.rawState$, (s) => s.isSubmitting);
    this.isFocused$ = deriveField(this.rawState$, (s) => s.isFocused);
    this.isDropdownOpen$ = deriveField(this.rawState$, (s) => s.isDropdownOpen);
    this.isActivePillSelected$ = deriveField(this.rawState$, (s) => s.isActivePillSelected);
    this.placeholderText$ = deriveField(this.rawState$, (s) => s.placeholderText);
    this.error$ = deriveField(this.rawState$, (s) => s.error);
    this.editingParam$ = deriveField(this.rawState$, (s) => s.editingParam);
    this.editingAnchor$ = deriveField(this.rawState$, (s) => s.editingAnchor);
    this.caretOffset$ = deriveField(this.rawState$, (s) => s.caretOffset);

    // === Composite observables ===
    // Project directly off `rawState$` with a single map() so each store
    // tick produces exactly ONE coherent state$ emission. Using
    // `combineLatest` over the per-field observables here would fire one
    // emission per inner-source tick (up to N per store update), and the
    // editor-host directive's post-promote refocus would run against an
    // intermediate state where `newParamId` was set but `segments` /
    // `caretOffset` still held their old values — leaving the caret stuck
    // at the pre-click position.
    this.state$ = this.rawState$.pipe(
      map(computeState),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.optionsPosition$.next(opts.optionsPosition ?? "below");
    this.dropdown$ = combineLatest([
      this.rawState$,
      this.optionsPosition$,
      this.hasProductAddToCart$,
    ]).pipe(
      map(([s, optionsPosition, hasCart]) => computeDropdown(s, optionsPosition, hasCart)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
  }

  // === Read-only accessors ===

  /** Stable ARIA listbox ID for the dropdown. Pass to `<textarea aria-controls="...">`. */
  get listboxId(): string {
    return this.core.listboxId;
  }

  /** Whether `destroy()` has been called. After destruction all action methods no-op. */
  get destroyed(): boolean {
    return this.isDestroyed;
  }

  /**
   * Synchronous snapshot of the controller's current public state. Mirrors
   * the latest emission of `state$`. Useful in callbacks where you can't
   * `subscribe` (e.g. inside an event handler).
   */
  getState(): AIAutocompleteControllerState {
    return computeState(this.rawState$.value);
  }

  /**
   * The structured query as the SDK understands it right now — the same
   * object `onResult` delivers after each response and `onSubmit` delivers
   * on submit. Read it on demand from a place that has no event handy (a
   * custom submit button, a "save draft" action).
   */
  getResult(): AutocompleteResult {
    return this.core.getResult();
  }

  // === Action methods (pass-through to the core) ===
  //
  // Every action method begins with an `isDestroyed` guard so that callers
  // who hold a stale reference after `destroy()` don't accidentally trigger
  // work on a torn-down core. The vanilla core does not gate its own methods
  // post-dispose — `reset()`, `handleTextChange()`, and friends would still
  // schedule fetches or fire HTTP requests against an aborted controller,
  // and the responses would have nowhere to surface (rawState$ is already
  // complete). The guard makes the JSDoc-promised "no-op silently"
  // semantics actually true.

  /** Clear all state, rotate `session_id`, and re-fetch. Call after submit. */
  reset(): void {
    if (this.isDestroyed) return;
    this.core.reset();
  }

  /**
   * Prepare the typed word before you build a submit result from your own button.
   * A typed value with no pill yet joins `identifiedParams` only in this call. Read `getState()` after it.
   */
  prepareSubmit(): void {
    if (this.isDestroyed) return;
    this.core.prepareSubmit();
  }

  /**
   * The result to submit from your own button, with `custom_fields` that
   * answer it: prepares the submit as `prepareSubmit()` does, then waits for
   * the answer to the query when the stored one is for another, for up to
   * `submitAnswerTimeoutMs`, with `isSubmitting$` true meanwhile. Resolves
   * without a `custom_fields` key when no answer came, and to null when there
   * is nothing to submit (the input changed while it waited, or a submit is
   * already in progress).
   */
  awaitSubmitResult(): Promise<AutocompleteResult | null> {
    if (this.isDestroyed) return Promise.resolve(null);
    return this.core.awaitSubmitResult();
  }

  /**
   * Records a submit in telemetry. Enter is recorded by the SDK; call this
   * from a submit button you render, so each submit is counted once.
   */
  recordSubmit(result: AutocompleteResult): void {
    if (this.isDestroyed) return;
    this.core.recordSubmit(result);
  }

  /**
   * Marks a submit you ran from your own button as in progress
   * (`isSubmitting$`): call it right after you hand the submit on. A promise
   * passed in ends it when it settles; otherwise it ends when the input
   * changes, when the page is shown again from the back/forward cache, or
   * after 8 seconds. Enter is marked by the SDK.
   */
  holdSubmit(returned?: unknown): void {
    if (this.isDestroyed) return;
    this.core.holdSubmit(returned);
  }

  /**
   * Ends whatever is in progress, a submit or a product selection, at once:
   * call it when the work your handler started is done and the shopper is
   * still on the page (a quick view opened, inline results drawn).
   */
  endSubmitProgress(): void {
    if (this.isDestroyed) return;
    this.core.endSubmitProgress();
  }

  /**
   * The search in progress, to send with your own events from it. Undefined
   * until the feature is enabled for your account. Read it in your submit or
   * product handler: the shopper's next input starts another search.
   */
  getSearchId(): string | undefined {
    if (this.isDestroyed) return undefined;
    return this.core.getSearchId();
  }

  /**
   * The visitor id the events carry right now, to send with your own events.
   * Undefined while there is none: before the first response, or without
   * `visitorId` and without consent.
   */
  getVisitorId(): string | undefined {
    if (this.isDestroyed) return undefined;
    return this.core.getVisitorId();
  }

  /**
   * Reads `analyticsConsent` again now. Call it when the visitor changes their
   * choice, so a declined one removes the stored id at once.
   */
  refreshAnalyticsConsent(): void {
    if (this.isDestroyed) return;
    this.core.refreshAnalyticsConsent();
  }

  /**
   * Pick a dropdown option (or replace the re-edited param if in re-edit mode).
   * In a multi_select question this ticks the option; pass `{ commit: true }`
   * to answer with it right away instead.
   */
  selectOption(option: SuggestionOption, how?: SelectOptionOptions): void {
    if (this.isDestroyed) return;
    this.core.selectOption(option, how);
  }

  /**
   * Announce a product selection — fires the `onProductSelect` callback the
   * controller was constructed with. `<ai-autocomplete-dropdown>` calls this
   * for you; consumers rendering their own strip call it themselves.
   *
   * Emitting is the whole behaviour: the SDK deliberately does not navigate to
   * `product.url`, because only the integration knows whether a selection
   * means "open the PDP", "add to cart", or "fill the input".
   */
  selectProduct(product: Product): void {
    if (this.isDestroyed) return;
    this.core.selectProduct(product);
  }

  /**
   * Add a product to the cart through `onProductAddToCart`.
   * `<ai-autocomplete-dropdown>`'s cart buttons call this for you; consumers
   * rendering their own strip call it themselves. Resolves once the handler's
   * promise settles and rejects with its error. Without a handler it does
   * nothing.
   */
  addProductToCart(product: Product): Promise<void> {
    if (this.isDestroyed || !this.productAddToCart) return Promise.resolve();
    return this.core.addProductToCart(product);
  }

  /** Whether cards draw a cart button: an `onProductAddToCart` handler is set. */
  hasProductAddToCart(): boolean {
    return typeof this.productAddToCart === "function";
  }

  /** Promote the pill at `index` to active (front of the list). */
  setActivePill(index: number): void {
    if (this.isDestroyed) return;
    this.core.setActivePill(index);
  }

  /**
   * Skip the active pill — same action as pressing → at the end of the input.
   * The dropdown's skip button calls this; consumers rendering their own skip
   * affordance call it directly. The skipped suggestion joins `skippedParams$`.
   */
  skipActivePill(): void {
    if (this.isDestroyed) return;
    this.core.skipActivePill();
  }

  /** Drop the last completed param's "completed" status. Text stays as plain text. */
  removeLastParam(): void {
    if (this.isDestroyed) return;
    this.core.removeLastParam();
  }

  /** Clear the shimmer animation state for the most-recently-added param. */
  clearNewParamId(): void {
    if (this.isDestroyed) return;
    this.core.clearNewParamId();
  }

  /** Controlled-mode setter for editor text. */
  setValue(text: string): void {
    if (this.isDestroyed) return;
    this.core.setValue(text);
  }

  /** Controlled-mode setter for completed params. */
  setCompletedParams(params: CompletedParamState[]): void {
    if (this.isDestroyed) return;
    this.core.setCompletedParams(params);
  }

  /** Forward plain-text input from the consumer's `<textarea>` to the core. */
  handleTextChange(value: string): void {
    if (this.isDestroyed) return;
    this.core.handleTextChange(value);
  }

  /** Forward the editor text while an IME composes. Only completions for the word are shown. */
  handleCompositionText(value: string): void {
    if (this.isDestroyed) return;
    this.core.handleCompositionText(value);
  }

  /** Forward keyboard events from the consumer's `<textarea>` to the core. */
  handleKeyDown(event: KeyboardEvent): void {
    if (this.isDestroyed) return;
    this.core.handleKeyDown(event);
  }

  /**
   * Whether a pick puts focus in the field (`focusInputOnSelect`): by default
   * yes where the pointer hovers, no on a touch device.
   */
  focusesInputOnSelect(): boolean {
    return this.isDestroyed ? false : this.core.focusesInputOnSelect();
  }

  /** Notify the core of focus state. */
  setFocused(focused: boolean): void {
    if (this.isDestroyed) return;
    this.core.setFocused(focused);
  }

  /** Enter re-edit mode for the bold param with the given id. */
  startEditingParam(paramId: string): void {
    if (this.isDestroyed) return;
    this.core.startEditingParam(paramId);
  }

  /** Remove the chip (completed or identified) with the given id (the chip's "×", `showChipRemove`); the same result as Backspace at the chip's trailing edge. Returns false when no chip has that id. */
  removeParam(paramId: string): boolean {
    if (this.isDestroyed) return false;
    return this.core.removeParam(paramId);
  }

  /** Exit re-edit mode without changing the bold param. */
  exitEditMode(): void {
    if (this.isDestroyed) return;
    this.core.exitEditMode();
  }

  /** Forward post-input caret position (extends the edit tail). */
  handleCaretAfterInput(offset: number | null): void {
    if (this.isDestroyed) return;
    this.core.handleCaretAfterInput(offset);
  }

  /** Forward selection-only caret moves (may exit re-edit). */
  handleCaretMove(offset: number | null): void {
    if (this.isDestroyed) return;
    this.core.handleCaretMove(offset);
  }

  /** Replace the bold param being re-edited. Returns true when applied. */
  replaceEditingRange(replacement: string): boolean {
    if (this.isDestroyed) return false;
    return this.core.replaceEditingRange(replacement);
  }

  /** Set the highlighted option index (typically driven by hover). */
  setActiveDropdownIndex(index: number): void {
    if (this.isDestroyed) return;
    this.core.setActiveDropdownIndex(index);
  }

  /**
   * The pointer left option `index`: clear the highlight if it is still on it,
   * so Enter afterwards submits instead of picking an option the pointer is no
   * longer on. A highlight the keyboard has since moved is left alone.
   */
  clearHighlight(index: number): void {
    if (this.isDestroyed) return;
    this.core.clearHighlight(index);
  }

  /** Page the datepicker back one month. No-op unless a date pill is active. */
  showPreviousMonth(): void {
    if (this.isDestroyed) return;
    this.core.showPreviousMonth();
  }

  /** Page the datepicker forward one month. No-op unless a date pill is active. */
  showNextMonth(): void {
    if (this.isDestroyed) return;
    this.core.showNextMonth();
  }

  /**
   * Turn the time wheel to `minutes` past midnight, snapped to its 5-minute
   * step. Commits nothing. No-op unless a time pill is active.
   */
  setTime(minutes: number): void {
    if (this.isDestroyed) return;
    this.core.setTime(minutes);
  }

  /** Answer the active time pill with the time on the wheel. No-op unless a time pill is active. */
  toggleMultiSelectOption(option: SuggestionOption): void {
    if (this.destroyed) return;
    this.core.toggleMultiSelectOption(option);
  }

  commitMultiSelect(): void {
    if (this.destroyed) return;
    this.core.commitMultiSelect();
  }

  commitTime(): void {
    if (this.isDestroyed) return;
    this.core.commitTime();
  }

  /**
   * Set the text of the location search field, which searches the server's
   * location search after a short pause. No-op unless a location pill (a
   * location parameter without options) is active.
   */
  setLocationQuery(query: string): void {
    if (this.isDestroyed) return;
    this.core.setLocationQuery(query);
  }

  /** Move the highlight through the location results (ArrowDown / ArrowUp in the field). */
  moveLocationHighlight(delta: number): void {
    if (this.isDestroyed) return;
    this.core.moveLocationHighlight(delta);
  }

  /**
   * Answer the active location pill: with the place at `index`, else the
   * highlighted place, else the typed text as written.
   */
  commitLocation(index?: number): void {
    if (this.isDestroyed) return;
    this.core.commitLocation(index);
  }

  /**
   * Report that the location field holds focus (or is about to take it), so
   * the input's blur doesn't close the panel the field lives in.
   */
  setLocationFieldFocused(focused: boolean): void {
    if (this.isDestroyed) return;
    this.core.setLocationFieldFocused(focused);
  }

  /**
   * Runs mapProducts synchronously on the shown items again without a request.
   * Keeps the same cards while updating their content.
   * Does nothing without mapProducts or with a custom products integration.
   */
  refreshProducts(): void {
    if (this.isDestroyed) return;
    this.core.refreshProducts();
  }

  // === Lifecycle ===

  /**
   * Apply runtime changes to a subset of options. Event callbacks
   * (`onSubmit`, `onResult`, `onError`, etc.) cannot be swapped this way — they are
   * registered once at construction (matches the React hook's design). For
   * dynamic event reactivity, subscribe to the corresponding observable
   * (e.g. `text$` instead of `onChange`). The exception is
   * `onProductAddToCart`, a handler rather than an event: passing the key sets,
   * swaps or (with `undefined`) removes it, and the cart buttons follow.
   */
  update(opts: AIAutocompleteControllerUpdate): void {
    if (this.isDestroyed) return;
    const { onProductAddToCart, ...coreOpts } = opts;
    if ("onProductAddToCart" in opts) {
      this.productAddToCart = onProductAddToCart;
      this.hasProductAddToCart$.next(typeof onProductAddToCart === "function");
    }
    this.core.update(coreOpts);
    if (opts.optionsPosition !== undefined) {
      this.optionsPosition$.next(opts.optionsPosition);
    }
  }

  /**
   * Release all resources — unsubscribes from the core, destroys the core,
   * and completes the internal state subject. Safe to call multiple times.
   * After destruction, action methods no-op silently.
   */
  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.unsubscribeCore();
    this.core.destroy();
    this.rawState$.complete();
  }
}

// ===== Pure helpers — not part of the public surface =====

/**
 * Shallow array equality. The vanilla store reassigns array fields on every
 * write (`store.set({ completedParams: [...prev, x] })`), so reference
 * equality alone would re-emit downstream even when the contents are
 * identical. Used for `completedParams$`, `suggestions$`, `suggestionPills$`,
 * and `segments$`.
 */
function arrEq<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** UI-visible loading — the core's `dropdownLoading` (see its docs). */
function computeUiLoading(s: CoreState): boolean {
  return s.dropdownLoading;
}

function computeState(s: CoreState): AIAutocompleteControllerState {
  return {
    text: s.text,
    completedParams: s.completedParams,
    skippedParams: s.skippedParams,
    identifiedParams: s.identifiedParams,
    suggestionPills: withoutTraditionalAutocomplete(s.actionableSuggestions),
    segments: s.segments,
    blockingChips: s.blockingChips,
    newParamId: s.newParamId,
    suggestions: s.suggestions,
    products: s.products,
    customFields: s.customFields,
    activeIndex: s.activeDropdownIndex,
    isLoading: computeUiLoading(s),
    isReady: s.isReady,
    isSubmitting: s.isSubmitting,
    isFocused: s.isFocused,
    isDropdownOpen: s.isDropdownOpen,
    placeholderText: s.placeholderText,
    error: s.error,
    editingParam: s.editingParam,
    editingIdentified: s.editingIdentified,
    editingAnchor: s.editingAnchor,
    caretOffset: s.caretOffset,
  };
}

function computeDropdown(
  s: CoreState,
  optionsPosition: "above" | "below",
  hasProductAddToCart: boolean,
): AIAutocompleteDropdownState {
  const editingParam = s.editingParam;
  const editingIdentified = s.editingIdentified;
  const dateSelection = dateSelectionFor(s);
  const activeSuggestion = s.actionableSuggestions[0];
  const dropdownPill: Suggestion | null = editingParam
    ? editingSuggestion(editingParam)
    : editingIdentified
      ? // Answering a span the user wrote themselves: the pill names the
        // parameter the server matched it to, so the calendar isn't unlabelled.
        {
          parameter: editingIdentified.parameter,
          text: identifiedParamLabel(editingIdentified.parameter),
          required: true,
          options: [],
        }
      : null;
  const dropdownActivePill = s.dropdownSuggestion ?? dropdownPill ?? activeSuggestion;
  const dropdownPills = dropdownPillsFor(
    s.dropdownSuggestion,
    dropdownPill,
    s.actionableSuggestions,
  );
  return {
    suggestions: dropdownActivePill ? [{ ...dropdownActivePill, options: s.dropdownOptions }] : [],
    activeIndex: s.activeDropdownIndex,
    isOpen: s.isDropdownOpen,
    pills: dropdownPills,
    isActivePillSelected: s.isActivePillSelected,
    isLoading: computeUiLoading(s),
    skeletonExiting: s.skeletonExiting,
    isInputEmpty: s.text.trim().length === 0,
    products: s.products,
    isEditing: Boolean(editingParam) || Boolean(editingIdentified),
    inSelectionAnimation: s.inSelectionAnimation,
    // Datepicker. `s.filteredOptions` above already carries the visible
    // month's cells rather than the suggestion's own options when this is
    // "date" — the core swapped them in its derive layer, so the dropdown only
    // has to know which body to draw.
    formatType: s.activeFormatType,
    dateView: s.dateView,
    selectedDateIso: dateSelection.selectedIso,
    selectedDateRange: dateSelection.selectedRange,
    dateRangeStart: dateSelection.rangeStart,
    dateReferences: dateSelection.references,
    // Time wheel. As for a calendar, `s.filteredOptions` is empty — the wheel
    // is drawn from `timeView`, not from the suggestion's options.
    timeView: s.timeView,
    multiSelectView: s.dropdownMultiSelect,
    // Location search, for a location parameter without options. The field
    // lives in the dropdown; the caret stays in the input unless a saved
    // location is re-edited, when the field takes focus with it selected.
    locationView: s.locationView,
    isReediting: s.editingParam != null,
    isFocused: s.isFocused || s.locationFieldFocused,
    optionsPosition,
    hasProductAddToCart,
    busyProductId: s.selectingProductId,
  };
}
