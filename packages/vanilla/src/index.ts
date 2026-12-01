// === Wire / shared types ===

// === Core class ===
export { AIAutocomplete, LAST_SEARCH_KEY } from "./AIAutocomplete";
// === Datepicker (shared by the React + Angular dropdowns) ===
// The calendar's math lives here so all three packages read one answer for
// which day sits in which cell — only the markup is duplicated per package.
export type { DateMonthView } from "./date/dateGrid";
export {
  addMonths,
  buildDateOptions,
  cellDay,
  cellIso,
  formatAbsoluteDate,
  formatDate,
  isoDate,
  monthLabel,
  parseDate,
  selectedIsoFromText,
  WEEKDAY_LABELS,
} from "./date/dateGrid";
export type { DateRange } from "./date/dateRange";
export {
  DATE_RANGE_META_END,
  DATE_RANGE_META_START,
  formatDateRange,
  parseLooseDateRange,
  RANGE_SEPARATOR,
  selectedRangeFor,
} from "./date/dateRange";
export type { DateSelection } from "./date/dateSelection";
export {
  dateCellMarks,
  dateFloorFor,
  dateSelectionFor,
  isDimmedDay,
  visibleDateRange,
} from "./date/dateSelection";
export type { FormatType } from "./date/formatType";
export { isCalendarFormat, isPickerFormat, resolveFormatType } from "./date/formatType";
export type { LooseDateOptions } from "./date/looseDate";
export { parseLooseDate, resolveIdentifiedDate } from "./date/looseDate";
export { dropdownPillsFor } from "./derive/dropdownPills";
// === Option-row entrance choreography (shared by the React + Angular dropdowns) ===
export {
  OPTION_ENTER_DELAY_VAR,
  OPTION_ENTER_FADE_MS,
  OPTION_ENTER_RISE_MS,
  OPTION_ENTER_RISE_PX,
  OPTION_ENTER_STAGGER_MS,
  optionEnterDelayMs,
  optionsEntranceDurationMs,
} from "./derive/optionsEntrance";
// === Options-grid layout policy (shared by the React + Angular dropdowns) ===
export type { OptionsGridLayout, OptionsGridPlan } from "./derive/optionsGridLayout";
export {
  computeOptionsGridLayout,
  isOptionsGridMobileViewport,
  measureOptionsGrid,
  needsOptionsGridMeasurement,
  OPTIONS_GRID_MOBILE_QUERY,
  optionsGridTemplateColumns,
  planOptionsGrid,
  sameOptionRows,
} from "./derive/optionsGridLayout";
export { attachChipRemove } from "./dom/chipRemove";
// === Editor helpers (consumed by React's contentEditable shell) ===
export {
  chipIdFromTap,
  cursorIsAtEnd,
  extractPlainText,
  getCursorOffset,
  keepCaretOnChip,
  plainTextLength,
  previousGraphemeBoundary,
  setCursorOffset,
} from "./dom/cursorUtils";
export { EDITOR_GROW_MS, watchEditorHeight } from "./dom/editorHeight";
// === Focus after a pick (shared by the React + Angular editors) ===
export type { FocusInputOnSelect } from "./dom/pickFocus";
export {
  focusEditorFromTap,
  focusesInputOnSelect,
  isTouchPrimary,
  settlePickFocus,
} from "./dom/pickFocus";
export type { ProductRowMetrics, ProductRowWheel } from "./dom/productRowWheel";
// === Product strip wheel scrolling (shared by the React + Angular strips) ===
export {
  attachProductRowWheel,
  PRODUCT_ROW_PX_PER_LINE,
  productRowWheelTarget,
} from "./dom/productRowWheel";
export { scrollCaretIntoView } from "./dom/scrollCaretIntoView";
// === Location search (shared by the React + Angular dropdowns) ===
export type { LocationPlace, LocationStatus, LocationView } from "./location/location";
export {
  buildLocationOption,
  formatPlace,
  LOCATION_META_KEY,
  LOCATION_MIN_QUERY,
  locationEndpointFor,
} from "./location/location";
// === Live-panel queries, skipping the crossfade copy (shared by the React + Angular dropdowns) ===
export { inPanelGhost, PANEL_GHOST_CLASS, queryLive } from "./render/ghost";
// === Keeps the keyboard's highlighted option in view (shared by the React + Angular grids) ===
export { pointerMayHighlight, syncHighlightScroll } from "./render/highlightScroll";
// === Multi-select Done width (shared by the React + Angular dropdowns) ===
export {
  findMultiSelectDone,
  fitMultiSelectDone,
  MULTI_DONE_FIT_VAR,
} from "./render/multiSelectDoneWidth";
export {
  DEFAULT_OPTION_COUNT_UNIT,
  formatOptionCount,
  optionCountLabel,
  optionHasImage,
  optionImageSources,
  optionImageSrc,
  optionsShowLeadingVisuals,
} from "./render/optionDetails";
export { optionLabel, sanitizeOptionIconSvg } from "./render/optionIcon";
export { releasePanelHug, syncPanelHug } from "./render/panelHugWidth";
export {
  clearPanelMorphPressLook,
  destroyPanelMorph,
  notePanelMorphHeight,
  PANEL_ENTER_DELAY_MS,
  PANEL_ENTER_MS,
  PANEL_GLIDE_MS,
  PANEL_LEAVE_MS,
  panelMorphGlide,
  panelMorphKey,
  panelMorphTargetHeight,
  settlePanelMorph,
} from "./render/panelMorph";
export {
  PLACEHOLDER_FADE_OUT_MS,
  PLACEHOLDER_LEAVING_ATTR,
  PLACEHOLDER_SWAP_GAP_MS,
  PLACEHOLDER_TYPE_MS,
  PLACEHOLDER_WORD_PAUSE_MS,
} from "./render/placeholderTypewriter";
export { renderEditableContent } from "./render/renderEditable";
// === "More below" scroll arrow for the options grid (shared by the React + Angular dropdowns) ===
export type { ScrollArrowArgs, ScrollArrowController } from "./render/scrollArrow";
export {
  attachScrollArrow,
  SCROLL_ARROW_ATTR,
  SCROLL_ARROW_BOTTOM_VAR,
  SCROLL_ARROW_CLASS,
  SCROLL_ARROW_FADE_MS,
  SCROLL_ARROW_LABEL,
  SCROLL_ARROW_SCROLL_IDLE_MS,
  SCROLL_ARROW_VISIBLE_ATTR,
} from "./render/scrollArrow";
export {
  OPTION_IMAGE_WIDTH,
  PRODUCT_IMAGE_WIDTH,
  productImageSources,
  productImageSrc,
  productPhotoFill,
  shopifyImageSrc,
} from "./render/shopifyImage";
export type { StartingHintOption } from "./render/startingHint";
export {
  cancelStartingHint,
  HINT_ATTR,
  HINT_EL_ATTR,
  HINT_HOLD_MS,
  startingHintOptions,
} from "./render/startingHint";
// === Fit-to-viewport for the open dropdown (shared by the React + Angular dropdowns) ===
export type { ViewportFitArgs, ViewportFitController } from "./render/viewportFit";
export {
  attachViewportFit,
  VIEWPORT_FIT_ATTR,
  VIEWPORT_FIT_HEIGHT_VAR,
} from "./render/viewportFit";
export type {
  AccessTokenConfig,
  AccessTokenResult,
  APIConfig,
  APIKeyConfig,
  AppearanceMode,
  AutocompleteRequest,
  AutocompleteResponse,
  AutocompleteResult,
  BlockingFilter,
  CompletedParam,
  CompletedParamState,
  CurrencyOptions,
  CustomFieldsReport,
  ExpressedFilter,
  FilterOp,
  IdentifiedParam,
  IdentifiedParamState,
  InputItem,
  MatchedItem,
  MatchedItems,
  OptionOverride,
  OptionOverrides,
  Product,
  ProductImageFallback,
  ProductsConfig,
  ProductsLayout,
  RecentlySuggested,
  Segment,
  SkippedParamState,
  Suggestion,
  SuggestionOption,
  SuggestionType,
  TaskKind,
} from "./shared-types";
// === Store primitives ===
export type { Store } from "./state";
export { createStore } from "./state";
// === Time wheel (shared by the React + Angular dropdowns) ===
export type {
  TimeParts,
  TimePeriod,
  TimeView,
  TimeWheelColumn,
  TimeWheelRow,
} from "./time/time";
export {
  buildTimeOption,
  formatTime,
  isoTime,
  parseTime,
  TIME_META_KEY,
  TIME_STEP_MINUTES,
  TIME_WHEEL_COLUMNS,
  TIME_WHEEL_ROW_HEIGHT,
  timeWheelIndex,
  timeWheelIndexFromScroll,
  timeWheelRows,
  withTimeWheelIndex,
} from "./time/time";
// === Core types ===
export type { CoreOptions, CoreState, RenderMode } from "./types";
// === For the framework wrappers: "the integration handles no product selection" ===
export { HANDOFF_NOT_HANDLED } from "./util/handoffHold";
export { SCHEMA_VERSION } from "./utils/api";
// === Utility helpers (consumed by React's Tier 1 component) ===
export { ATTRIBUTION_URL, buildAttributionUrl } from "./utils/attribution";
export { type BlockingChip, blockingChips } from "./utils/blockingChips";
export { buildQuery } from "./utils/buildQuery";
export { getFooterHint } from "./utils/footerHint";
export { toWireIdentifiedParams } from "./utils/identifiedParams";
// === Product strip helpers (for a custom strip fed from `customFields`) ===
export {
  PRODUCT_PATH_PREFIX,
  productFromMatchedItem,
  productsFromCustomFields,
} from "./utils/matchedItems";
export {
  highlightParts,
  matchTypedPhrase,
  type PhraseMatch,
  type TextPart,
  typedFragment,
} from "./utils/matchHighlight";
export { ModeController } from "./utils/modeController";
export type { SelectOptionOptions } from "./utils/multiSelectTap";
export {
  isMultiSelectToggleTap,
  MULTI_SELECT_TOGGLE_MIN_PX,
  MULTI_SELECT_TOGGLE_SLOP_PX,
} from "./utils/multiSelectTap";
export { identifiedParamLabel } from "./utils/paramType";
export { productInitial } from "./utils/productInitial";
export { containScroll } from "./utils/scrollContainment";
export { SKIPPED_PARAM_TEXT, withSkippedParams } from "./utils/skippedParams";
export { buildSubmitResult, type SubmitResultExtras } from "./utils/submitResult";
export {
  editingSuggestion,
  hasSkippablePill,
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
  labelTraditionalAutocomplete,
  SMART_SUGGESTION_SPARKLE_SVG,
  withoutTraditionalAutocomplete,
} from "./utils/traditionalAutocompleteSuggestion";
export { type UIStrings, uiStringsFor } from "./utils/uiStrings";
