import {
  type AutocompleteResult,
  AIAutocomplete as CoreAIAutocomplete,
  type CoreState,
  dateSelectionFor,
  dropdownPillsFor,
  editingSuggestion,
  HANDOFF_NOT_HANDLED,
  identifiedParamLabel,
  type Product,
  type SelectOptionOptions,
  type Suggestion,
  type SuggestionOption,
  withoutTraditionalAutocomplete,
} from "@magicx-eng/ai-autocomplete-vanilla";
import {
  type ChangeEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { UseAIAutocompleteOptions, UseAIAutocompleteReturn } from "../types";
import { useOptionOverridesProxy } from "./useOptionOverridesProxy";
import { useProductsProxy } from "./useProductsProxy";

/** What `getResult()` answers before the core exists. */
const EMPTY_RESULT: AutocompleteResult = {
  query: "",
  raw_query: "",
  completed_params: [],
  identified_params: [],
  is_ready: false,
};

/**
 * Pre-mount / SSR fallback. Identical shape to the post-mount CoreState so
 * the hook's return is single-shaped — no `if (!instance) return ...` branch.
 * `isLoading: true` matches the historical SSR bail-out: consumers using
 * `isLoading` to render a skeleton see one on the first paint instead of a
 * flash of blank content while the mount effect creates the core instance.
 */
const EMPTY_STATE: CoreState = {
  text: "",
  composing: null,
  completedParams: [],
  identifiedParams: [],
  skippedParams: [],
  pendingSpan: null,
  suggestions: [],
  // Pre-mount there is no core and therefore no response to read items from.
  products: [],
  traditionalAutocomplete: false,
  customFields: null,
  // …nor an option override being asked.
  optionSearch: null,
  activeDropdownIndex: -1,
  highlightByPointer: false,
  newParamId: null,
  isLoading: true,
  isReady: false,
  error: null,
  segments: [],
  actionableSuggestions: [],
  filteredOptions: [],
  dropdownLoading: true,
  dropdownOptions: [],
  skeletonOptions: null,
  skeletonSuggestion: null,
  skeletonPicked: null,
  dropdownSuggestion: null,
  skeletonRequested: false,
  skeletonExiting: false,
  // Pre-mount there is no active suggestion, so nothing can be a date yet.
  activeFormatType: "options",
  dateView: null,
  dateRangeStart: null,
  dateReferences: [],
  dateFloor: null,
  timeView: null,
  multiSelectView: null,
  dropdownMultiSelect: null,
  multiSelectDraft: null,
  locationView: null,
  locationSearch: null,
  locationAutocomplete: true,
  locationFieldFocused: false,
  isSubmitting: false,
  selectingProductId: null,
  placeholderText: "",
  leadInText: "",
  optionQuery: "",
  isSearchingOptions: false,
  isDropdownOpen: false,
  isActivePillSelected: false,
  blockingChips: [],
  filterBase: 0,
  filterInProgress: false,
  pillTapped: false,
  skipNextFetch: false,
  lastRawQuery: "",
  isFocused: false,
  dropdownHeld: false,
  editingParam: null,
  editingIdentified: null,
  editingAnchor: null,
  editingTail: null,
  caretOffset: null,
  inSelectionAnimation: false,
  dateViewMonth: null,
  pendingRangeStart: null,
  timeDraft: null,
};

interface CoreActions {
  handleTextChange: (value: string) => void;
  handleCompositionText: (value: string) => void;
  handleKeyDown: (e: KeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => void;
  setFocused: (focused: boolean) => void;
  startEditingParam: (paramId: string) => void;
  removeParam: (paramId: string) => boolean;
  exitEditMode: () => void;
  handleCaretAfterInput: (offset: number | null) => void;
  handleCaretMove: (offset: number | null) => void;
  replaceEditingRange: (replacement: string) => boolean;
  setActivePill: (index: number) => void;
  skipActivePill: () => void;
  removeLastParam: () => void;
  clearNewParamId: () => void;
  reset: () => void;
  refreshProducts: () => void;
  prepareSubmit: () => void;
  getState: () => CoreState;
  getResult: () => AutocompleteResult;
  awaitSubmitResult: () => Promise<AutocompleteResult | null>;
  recordSubmit: (result: AutocompleteResult) => void;
  holdSubmit: (returned?: unknown) => void;
  endSubmitProgress: () => void;
  getSearchId: () => string | undefined;
  getVisitorId: () => string | undefined;
  refreshAnalyticsConsent: () => void;
  selectOption: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  selectProduct: (product: Product) => void;
  addProductToCart: (product: Product) => Promise<void>;
  setActiveDropdownIndex: (index: number) => void;
  /** Clear the highlight if it is still on option `index` — the core's `clearHighlight`. */
  clearHighlight: (index: number) => void;
  showPreviousMonth: () => void;
  showNextMonth: () => void;
  /** Turn the time wheel to `minutes` past midnight. Commits nothing — see the core's `setTime`. */
  setTime: (minutes: number) => void;
  /** Answer the time pill with the time on the wheel — the core's `commitTime`. */
  commitTime: () => void;
  toggleMultiSelectOption: (option: SuggestionOption) => void;
  commitMultiSelect: () => void;
  /** Set the location search field's text — the core's `setLocationQuery`. */
  setLocationQuery: (query: string) => void;
  /** Move the highlight through the location results — the core's `moveLocationHighlight`. */
  moveLocationHighlight: (delta: number) => void;
  /** Answer the location pill — the core's `commitLocation`. */
  commitLocation: (index?: number) => void;
  /** The location field took or let go of focus — the core's `setLocationFieldFocused`. */
  setLocationFieldFocused: (focused: boolean) => void;
  handleFocus: () => void;
  handleBlur: () => void;
}

// React copies `defaultPrevented` when it creates its event, so a key the core
// prevented on the browser event still reads as unprevented to the app.
function preventIfNativePrevented(e: KeyboardEvent<HTMLElement>) {
  if (e.nativeEvent.defaultPrevented && !e.defaultPrevented) e.preventDefault();
}

export function useAIAutocomplete({
  onSubmit,
  onResult,
  onError,
  optionOverrides,
  maskCompletedText,
  apiConfig,
  additionalContext,
  language,
  currency,
  productId,
  visitorId,
  analyticsConsent,
  columns = 2,
  dropdownTrigger,
  optionsPosition,
  closeDropdownOnBlur,
  focusInputOnSelect,
  startingState,
  prependPlaceholder,
  allOption,
  showNonTappableOptions,
  locationSearch,
  showOptionIcons,
  showOptionImages,
  showOptionCounts,
  showSkipButton,
  showProducts,
  submitProgress,
  awaitAnswerOnSubmit,
  submitAnswerTimeoutMs,
  productImageFallback = "image",
  showProductVendor = true,
  onFocus,
  onBlur,
  value: controlledValue,
  completedParams: controlledParams,
  onChange: onChangeProp,
  onParamsChange,
  products,
  mapProducts,
  onProductSelect,
  onProductAddToCart,
  source,
  setCursor,
}: UseAIAutocompleteOptions): UseAIAutocompleteReturn {
  const instanceRef = useRef<CoreAIAutocomplete | null>(null);
  const [coreState, setCoreState] = useState<CoreState | null>(null);

  // Refs for caller-supplied callbacks. The CoreAIAutocomplete instance is
  // mount-only (created once); these refs let the stable proxy callbacks
  // inside it pick up the latest props on every render.
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onChangeRef = useRef(onChangeProp);
  onChangeRef.current = onChangeProp;
  const onParamsChangeRef = useRef(onParamsChange);
  onParamsChangeRef.current = onParamsChange;
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;
  const setCursorRef = useRef(setCursor);
  setCursorRef.current = setCursor;
  const onProductSelectRef = useRef(onProductSelect);
  onProductSelectRef.current = onProductSelect;
  const onProductAddToCartRef = useRef(onProductAddToCart);
  onProductAddToCartRef.current = onProductAddToCart;
  // The core gets one stable resolver reading the latest prop, so an inline
  // `visitorId={() => readCookie()}` is not a changed option on every render.
  // A resolver is only called once the server has funnel telemetry on.
  const visitorIdRef = useRef(visitorId);
  visitorIdRef.current = visitorId;
  const resolveVisitorId = useRef(() => {
    const v = visitorIdRef.current;
    return typeof v === "function" ? v() : v;
  }).current;
  // Only a host that passes visitorId gets the resolver: without one, the
  // core keeps its own id (analyticsConsent), which a resolver standing in
  // for a missing prop would block.
  const hasVisitorId = visitorId !== undefined;
  // Same treatment for the consent: one stable reader of the latest prop. A
  // missing prop reads as unanswered, which touches no cookie.
  const analyticsConsentRef = useRef(analyticsConsent);
  analyticsConsentRef.current = analyticsConsent;
  const readAnalyticsConsent = useRef(() => {
    const c = analyticsConsentRef.current;
    return typeof c === "function" ? c() : c;
  }).current;

  // Stable proxy so an inline `products={{ … }}` doesn't read as a swapped
  // integration on every render — see useProductsProxy for the full rationale.
  const productsProxy = useProductsProxy(products);
  const mapperRef = useRef(mapProducts);
  mapperRef.current = mapProducts;
  const forwardMapper = useRef<NonNullable<UseAIAutocompleteOptions["mapProducts"]>>(
    (cards, items) => {
      const mapper = mapperRef.current;
      return mapper ? mapper(cards, items) : cards;
    },
  ).current;
  const mapperProxy = mapProducts ? forwardMapper : undefined;
  // Same treatment for `optionOverrides`: the core would read a fresh inline
  // record as a swap and re-ask the pill on screen — see useOptionOverridesProxy.
  const overridesProxy = useOptionOverridesProxy(optionOverrides);

  // Create, subscribe, and destroy the core instance in one mount-only effect.
  // Keeping creation out of render (and pairing it with the cleanup) is what
  // makes this StrictMode-safe — otherwise cleanup nulls the ref, render
  // re-creates, and the store subscription drives an infinite setState loop.
  // biome-ignore lint/correctness/useExhaustiveDependencies: initial-opts snapshot; later changes are synced by the update-effect below
  useEffect(() => {
    if (typeof document === "undefined") return;
    const instance = new CoreAIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig,
      additionalContext,
      language,
      currency,
      productId,
      visitorId: hasVisitorId ? resolveVisitorId : undefined,
      analyticsConsent: readAnalyticsConsent,
      optionOverrides: overridesProxy.overrides,
      maskCompletedText,
      columns,
      dropdownTrigger,
      optionsPosition,
      closeDropdownOnBlur,
      focusInputOnSelect,
      startingState,
      prependPlaceholder,
      allOption,
      showNonTappableOptions,
      locationSearch,
      showProducts,
      submitProgress,
      awaitAnswerOnSubmit,
      submitAnswerTimeoutMs,
      source,
      value: controlledValue,
      completedParams: controlledParams,
      onSubmit: (...args) => onSubmitRef.current?.(...args),
      onResult: (...args) => onResultRef.current?.(...args),
      onError: (...args) => onErrorRef.current?.(...args),
      onChange: (...args) => onChangeRef.current?.(...args),
      onParamsChange: (...args) => onParamsChangeRef.current?.(...args),
      onFocus: () => onFocusRef.current?.(),
      onBlur: () => onBlurRef.current?.(),
      // Registered whatever the consumer passed (the listener set is fixed
      // at construction), so say when there is no handler behind it: a tap
      // that opens nothing must not be marked in progress.
      onProductSelect: (product) =>
        onProductSelectRef.current
          ? onProductSelectRef.current(product)
          : (HANDOFF_NOT_HANDLED as unknown as undefined),
      // Always a forwarder, so a handler added after mount still reaches the
      // core. Whether cards draw the button follows the prop itself (see
      // `dropdownProps`), and `addProductToCart` below skips the core while
      // no handler is set.
      onProductAddToCart: (product) => onProductAddToCartRef.current?.(product),
      setCursor: (offset) => setCursorRef.current?.(offset),
      products: productsProxy.config,
      mapProducts: mapperProxy,
    });
    instanceRef.current = instance;
    setCoreState(instance.getState());
    const unsub = instance.subscribe((state) => setCoreState(state));
    return () => {
      unsub();
      instance.destroy();
      if (instanceRef.current === instance) instanceRef.current = null;
    };
  }, []);

  // A visitorId added or removed after mount moves the id between the host
  // and the core. The consent goes with it, so a core taking the id back
  // reads the answer at once (a declined one removes a stored id).
  const mountedVisitorIdRef = useRef(hasVisitorId);
  useEffect(() => {
    if (mountedVisitorIdRef.current === hasVisitorId) return;
    mountedVisitorIdRef.current = hasVisitorId;
    instanceRef.current?.update({
      visitorId: hasVisitorId ? resolveVisitorId : undefined,
      analyticsConsent: readAnalyticsConsent,
    });
  }, [hasVisitorId, resolveVisitorId, readAnalyticsConsent]);

  // A changed answer applies at once (a declined one removes the stored id).
  // A function is read when needed, so only a changed value is a change here.
  const consentKey = typeof analyticsConsent === "function" ? "function" : analyticsConsent;
  const mountedConsentKeyRef = useRef(consentKey);
  useEffect(() => {
    if (mountedConsentKeyRef.current === consentKey) return;
    mountedConsentKeyRef.current = consentKey;
    instanceRef.current?.refreshAnalyticsConsent();
  }, [consentKey]);

  // Sync controlled value
  useEffect(() => {
    if (controlledValue !== undefined) instanceRef.current?.setValue(controlledValue);
  }, [controlledValue]);

  // Sync controlled params
  useEffect(() => {
    if (controlledParams !== undefined) instanceRef.current?.setCompletedParams(controlledParams);
  }, [controlledParams]);

  // Sync apiConfig/optionOverrides/dropdownTrigger when values change
  const apiConfigJson = JSON.stringify(apiConfig ?? null);
  // Unlike apiConfig (a narrow typed shape), additionalContext is consumer-supplied
  // free-form JSON — a circular reference or a BigInt would throw here, which runs
  // during render. Fall back to a constant so a bad value is silently dropped
  // (never synced to the core) instead of crashing the render.
  let additionalContextJson: string;
  try {
    additionalContextJson = JSON.stringify(additionalContext ?? null);
  } catch {
    additionalContextJson = "[unstringifiable]";
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: overridesProxy.key tracks override changes. Currency fields track currency changes. The proxy reads callbacks live.
  useEffect(() => {
    instanceRef.current?.update({
      apiConfig,
      additionalContext,
      language,
      currency,
      productId,
      optionOverrides: overridesProxy.overrides,
      dropdownTrigger,
      optionsPosition,
      closeDropdownOnBlur,
      focusInputOnSelect,
      startingState,
      prependPlaceholder,
      allOption,
      showNonTappableOptions,
      locationSearch,
      showProducts,
      submitProgress,
      awaitAnswerOnSubmit,
      submitAnswerTimeoutMs,
    });
  }, [
    apiConfigJson,
    additionalContextJson,
    language,
    currency?.code,
    currency?.rate,
    currency?.country,
    productId,
    overridesProxy.key,
    dropdownTrigger,
    optionsPosition,
    closeDropdownOnBlur,
    focusInputOnSelect,
    startingState,
    prependPlaceholder,
    allOption,
    showNonTappableOptions,
    locationSearch,
    showProducts,
    submitProgress,
    awaitAnswerOnSubmit,
    submitAnswerTimeoutMs,
  ]);

  // Toggling the strip on or off is the only products change the core needs to
  // hear about — the proxy handles everything else — and it deliberately
  // clears the cards on the way out. Skips the mount pass: the constructor
  // above already applied the initial value, and a redundant update() here
  // would clear a strip the first fetch had populated.
  //
  // `productsProxy.config` is intentionally not a dependency: its identity is
  // stable by construction, so `enabled` is the only thing that can change.
  const productsMountedRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: config is stable by construction; `enabled` is the only real change
  useEffect(() => {
    if (!productsMountedRef.current) {
      productsMountedRef.current = true;
      return;
    }
    instanceRef.current?.update({ products: productsProxy.config });
  }, [productsProxy.enabled]);

  useEffect(() => {
    instanceRef.current?.update({ mapProducts: mapperProxy });
  }, [mapperProxy]);

  // Single stable action surface. Built once via the useRef-with-null-init
  // pattern (the idiomatic "create once, never recreate" idiom in React — see
  // https://react.dev/reference/react/useRef). Every entry forwards to the
  // current core instance via `instanceRef.current` so the closure picks up
  // the live instance even though the actions object itself never changes.
  const actionsRef = useRef<CoreActions | null>(null);
  if (actionsRef.current === null) {
    actionsRef.current = {
      handleTextChange: (value) => instanceRef.current?.handleTextChange(value),
      handleCompositionText: (value) => instanceRef.current?.handleCompositionText(value),
      handleKeyDown: (e) => {
        if (!("nativeEvent" in e)) {
          instanceRef.current?.handleKeyDown(e);
          return;
        }
        instanceRef.current?.handleKeyDown(e.nativeEvent);
        preventIfNativePrevented(e);
      },
      setFocused: (focused) => instanceRef.current?.setFocused(focused),
      startEditingParam: (paramId) => instanceRef.current?.startEditingParam(paramId),
      removeParam: (paramId) => instanceRef.current?.removeParam(paramId) ?? false,
      exitEditMode: () => instanceRef.current?.exitEditMode(),
      handleCaretAfterInput: (offset) => instanceRef.current?.handleCaretAfterInput(offset),
      handleCaretMove: (offset) => instanceRef.current?.handleCaretMove(offset),
      replaceEditingRange: (replacement) =>
        instanceRef.current?.replaceEditingRange(replacement) ?? false,
      setActivePill: (index) => instanceRef.current?.setActivePill(index),
      skipActivePill: () => instanceRef.current?.skipActivePill(),
      removeLastParam: () => instanceRef.current?.removeLastParam(),
      clearNewParamId: () => instanceRef.current?.clearNewParamId(),
      reset: () => instanceRef.current?.reset(),
      refreshProducts: () => instanceRef.current?.refreshProducts(),
      prepareSubmit: () => instanceRef.current?.prepareSubmit(),
      getState: () => instanceRef.current?.getState() ?? EMPTY_STATE,
      getResult: () => instanceRef.current?.getResult() ?? EMPTY_RESULT,
      awaitSubmitResult: () => instanceRef.current?.awaitSubmitResult() ?? Promise.resolve(null),
      recordSubmit: (result) => instanceRef.current?.recordSubmit(result),
      holdSubmit: (returned) => instanceRef.current?.holdSubmit(returned),
      endSubmitProgress: () => instanceRef.current?.endSubmitProgress(),
      getSearchId: () => instanceRef.current?.getSearchId(),
      getVisitorId: () => instanceRef.current?.getVisitorId(),
      refreshAnalyticsConsent: () => instanceRef.current?.refreshAnalyticsConsent(),
      selectOption: (option, how) => instanceRef.current?.selectOption(option, how),
      selectProduct: (product) => instanceRef.current?.selectProduct(product),
      addProductToCart: (product) => {
        const instance = instanceRef.current;
        if (!instance || !onProductAddToCartRef.current) return Promise.resolve();
        return instance.addProductToCart(product);
      },
      setActiveDropdownIndex: (index) => instanceRef.current?.setActiveDropdownIndex(index),
      clearHighlight: (index) => instanceRef.current?.clearHighlight(index),
      showPreviousMonth: () => instanceRef.current?.showPreviousMonth(),
      showNextMonth: () => instanceRef.current?.showNextMonth(),
      setTime: (minutes) => instanceRef.current?.setTime(minutes),
      commitTime: () => instanceRef.current?.commitTime(),
      toggleMultiSelectOption: (option) => instanceRef.current?.toggleMultiSelectOption(option),
      commitMultiSelect: () => instanceRef.current?.commitMultiSelect(),
      setLocationQuery: (query) => instanceRef.current?.setLocationQuery(query),
      moveLocationHighlight: (delta) => instanceRef.current?.moveLocationHighlight(delta),
      commitLocation: (index) => instanceRef.current?.commitLocation(index),
      setLocationFieldFocused: (focused) => instanceRef.current?.setLocationFieldFocused(focused),
      handleFocus: () => instanceRef.current?.setFocused(true),
      handleBlur: () => instanceRef.current?.setFocused(false),
    };
  }
  const actions = actionsRef.current;

  // textarea-specific adapter — capitalizes the first character on first
  // keystroke. Kept separate from `actions.handleTextChange` because the
  // capitalization rule belongs to the textarea host, not the core.
  const handleChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => {
    const raw = e.target.value;
    const shouldCapitalize =
      raw.length > 0 &&
      !(e.nativeEvent as InputEvent)?.isComposing &&
      raw[0] !== raw[0].toUpperCase();
    const newValue = shouldCapitalize ? raw[0].toUpperCase() + raw.slice(1) : raw;
    instanceRef.current?.handleTextChange(newValue);
  }, []);

  const handleKeyDownTextarea = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
    instanceRef.current?.handleKeyDown(e.nativeEvent);
    preventIfNativePrevented(e);
  }, []);

  // Snapshot the live instance + state for this render.
  const instance = instanceRef.current;
  const state = coreState ?? EMPTY_STATE;
  const text = controlledValue !== undefined ? controlledValue : state.text;
  const completedParams = controlledParams !== undefined ? controlledParams : state.completedParams;

  const actionableSuggestions = state.actionableSuggestions;
  const activeSuggestion: Suggestion | undefined = actionableSuggestions[0];
  // The traditional autocomplete suggestion is never a pill.
  // Memoized so consumers that depend on the pills (the empty box's hint)
  // only re-run when the suggestions change.
  const pillSuggestions = useMemo(
    () => withoutTraditionalAutocomplete(actionableSuggestions),
    [actionableSuggestions],
  );
  const listboxId = instance?.listboxId ?? "";

  const activeDescendantId =
    state.activeDropdownIndex >= 0 && instance
      ? `${listboxId}-option-${state.activeDropdownIndex}`
      : undefined;

  // In re-edit mode, the dropdown's pill bar shows a synthetic pill built
  // from the edited param's cached suggestion metadata. The options grid
  // shows the cached options regardless of the latest server response.
  const editingParam = state.editingParam;
  const editingIdentified = state.editingIdentified;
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
  const dropdownActivePill = state.dropdownSuggestion ?? dropdownPill ?? activeSuggestion;
  const dropdownPills = dropdownPillsFor(
    state.dropdownSuggestion,
    dropdownPill,
    actionableSuggestions,
  );

  // UI-visible loading — the core's `dropdownLoading` (see its docs). Pre-mount
  // we report loading=true so SSR / first-paint consumers render a skeleton
  // instead of a flash of blank content while the mount effect runs.
  const dateSelection = dateSelectionFor(state);

  const uiLoading = !instance || state.dropdownLoading;

  return {
    completedParams,
    multiSelectView: state.multiSelectView,
    toggleMultiSelectOption: actions.toggleMultiSelectOption,
    commitMultiSelect: actions.commitMultiSelect,
    skippedParams: state.skippedParams,
    identifiedParams: state.identifiedParams,
    suggestionPills: pillSuggestions,
    setActivePill: actions.setActivePill,
    skipActivePill: actions.skipActivePill,
    removeLastParam: actions.removeLastParam,
    segments: state.segments,
    newParamId: state.newParamId,
    clearNewParamId: actions.clearNewParamId,
    suggestions: state.suggestions,
    activeIndex: state.activeDropdownIndex,
    isReady: state.isReady,
    isLoading: uiLoading,
    isFocused: state.isFocused,
    isDropdownOpen: state.isDropdownOpen,
    isActivePillSelected: state.isActivePillSelected,
    blockingChips: state.blockingChips,
    placeholderText: state.placeholderText,
    listboxId,
    error: state.error,
    products: state.products,
    customFields: state.customFields,
    selectProduct: actions.selectProduct,
    addProductToCart: actions.addProductToCart,
    handleTextChange: actions.handleTextChange,
    handleCompositionText: actions.handleCompositionText,
    handleKeyDown: actions.handleKeyDown,
    setFocused: actions.setFocused,
    editingParam,
    editingIdentified,
    editingAnchor: state.editingAnchor,
    caretOffset: state.caretOffset,
    startEditingParam: actions.startEditingParam,
    removeParam: actions.removeParam,
    exitEditMode: actions.exitEditMode,
    handleCaretAfterInput: actions.handleCaretAfterInput,
    handleCaretMove: actions.handleCaretMove,
    replaceEditingRange: actions.replaceEditingRange,
    inputProps: {
      value: text,
      placeholder: state.placeholderText || undefined,
      onChange: handleChange,
      onKeyDown: handleKeyDownTextarea,
      onFocus: actions.handleFocus,
      onBlur: actions.handleBlur,
      role: "combobox" as const,
      "aria-expanded": state.isDropdownOpen,
      "aria-activedescendant": activeDescendantId,
      "aria-autocomplete": "list" as const,
      "aria-controls": listboxId,
    },
    reset: actions.reset,
    refreshProducts: actions.refreshProducts,
    prepareSubmit: actions.prepareSubmit,
    getState: actions.getState,
    getResult: actions.getResult,
    awaitSubmitResult: actions.awaitSubmitResult,
    recordSubmit: actions.recordSubmit,
    holdSubmit: actions.holdSubmit,
    endSubmitProgress: actions.endSubmitProgress,
    getSearchId: actions.getSearchId,
    getVisitorId: actions.getVisitorId,
    refreshAnalyticsConsent: actions.refreshAnalyticsConsent,
    isSubmitting: state.isSubmitting,
    selectingProductId: state.selectingProductId,
    dropdownProps: {
      suggestions: dropdownActivePill
        ? [{ ...dropdownActivePill, options: state.dropdownOptions }]
        : [],
      activeIndex: state.activeDropdownIndex,
      onSelect: actions.selectOption,
      onHighlight: actions.setActiveDropdownIndex,
      onUnhighlight: actions.clearHighlight,
      isOpen: state.isDropdownOpen,
      id: listboxId,
      pills: dropdownPills,
      activeSelected: state.isActivePillSelected,
      onPillClick: actions.setActivePill,
      onSkip: actions.skipActivePill,
      // Hidden while re-editing: the bar then shows the param being re-edited,
      // and an already answered param isn't skippable.
      showSkipButton: (showSkipButton ?? true) && !editingParam && !editingIdentified,
      showOptionIcons: showOptionIcons ?? true,
      showOptionImages: showOptionImages ?? true,
      showOptionCounts: showOptionCounts ?? true,
      // uiLoading is suppressed during the selection animation, but
      // skipActivePill no-ops in that window — mirror the guard visually.
      skipDisabled: state.inSelectionAnimation,
      isLoading: uiLoading,
      skeletonExiting: state.skeletonExiting,
      isInputEmpty: text.trim().length === 0,
      language,
      products: state.products,
      productImageFallback,
      showProductVendor,
      onProductSelect: actions.selectProduct,
      busyProductId: state.selectingProductId,
      seeAllBusy: state.isSubmitting,
      // Only with a handler: the prop's presence is what draws the buttons.
      onProductAddToCart: onProductAddToCart ? actions.addProductToCart : undefined,
      // A card taking focus blurs the input, which would otherwise close the
      // panel out from under the card the user just tabbed to.
      onProductFocusChange: actions.setFocused,
      // Datepicker. `filteredOptions` above already carries the visible month's
      // cells rather than the suggestion's own options when this is "date" —
      // the core swapped them in its derive layer, so the dropdown only has to
      // know which body to draw.
      formatType: state.activeFormatType,
      dateView: state.dateView,
      selectedDateIso: dateSelection.selectedIso,
      selectedDateRange: dateSelection.selectedRange,
      dateRangeStart: dateSelection.rangeStart,
      dateReferences: dateSelection.references,
      onPreviousMonth: actions.showPreviousMonth,
      onNextMonth: actions.showNextMonth,
      // Time wheel. As for a calendar, `filteredOptions` is empty — the wheel
      // is drawn from `timeView`, not from the suggestion's options.
      timeView: state.timeView,
      multiSelectView: state.dropdownMultiSelect,
      onMultiSelectCommit: actions.commitMultiSelect,
      onTimeChange: actions.setTime,
      onTimeCommit: actions.commitTime,
      // Location search, for a location parameter without options. The field
      // lives in the dropdown; the caret stays in the input unless a saved
      // location is re-edited, when the field takes focus with it selected.
      locationView: state.locationView,
      isReediting: state.editingParam != null,
      onLocationQuery: actions.setLocationQuery,
      onLocationMove: actions.moveLocationHighlight,
      onLocationCommit: actions.commitLocation,
      onLocationFocusChange: actions.setLocationFieldFocused,
      isFocused: state.isFocused || state.locationFieldFocused,
      // Flow the configured position into the dropdown so a headless consumer
      // who spreads `dropdownProps` gets above/below placement + layout reversal
      // automatically — no wrapper attribute or hand-copied CSS required.
      optionsPosition: optionsPosition ?? "below",
    },
  };
}
