/**
 * Public API surface for @magicx-eng/ai-autocomplete-angular.
 *
 * Populated incrementally as features land. Only symbols re-exported here
 * are considered part of the package's public contract.
 */

// === Re-exported wire types ===
export type {
  AccessTokenConfig,
  AccessTokenResult,
  APIConfig,
  APIKeyConfig,
  AppearanceMode,
  AutocompleteResult,
  BlockingChip,
  BlockingFilter,
  CompletedParam,
  CompletedParamState,
  CurrencyOptions,
  CustomFieldsReport,
  DateMonthView,
  DateRange,
  ExpressedFilter,
  FilterOp,
  FormatType,
  IdentifiedParam,
  IdentifiedParamState,
  LocationPlace,
  LocationView,
  MatchedItem,
  MatchedItems,
  OptionOverrides,
  Product,
  ProductImageFallback,
  ProductsConfig,
  ProductsLayout,
  Segment,
  SelectOptionOptions,
  SkippedParamState,
  SubmitResultExtras,
  Suggestion,
  SuggestionOption,
  TaskKind,
  TimeView,
} from "@magicx-eng/ai-autocomplete-vanilla";

// === Submit-result builder (folds skipped params into completed_params) ===
import {
  buildSubmitResult as _buildSubmitResult,
  cellDay as _cellDay,
  cellIso as _cellIso,
  DATE_RANGE_META_END as _DATE_RANGE_META_END,
  DATE_RANGE_META_START as _DATE_RANGE_META_START,
  DEFAULT_OPTION_COUNT_UNIT as _DEFAULT_OPTION_COUNT_UNIT,
  dateCellMarks as _dateCellMarks,
  formatDate as _formatDate,
  formatDateRange as _formatDateRange,
  formatOptionCount as _formatOptionCount,
  formatPlace as _formatPlace,
  formatTime as _formatTime,
  isoDate as _isoDate,
  LOCATION_META_KEY as _LOCATION_META_KEY,
  monthLabel as _monthLabel,
  optionCountLabel as _optionCountLabel,
  optionHasImage as _optionHasImage,
  optionImageSources as _optionImageSources,
  optionImageSrc as _optionImageSrc,
  optionLabel as _optionLabel,
  optionsShowLeadingVisuals as _optionsShowLeadingVisuals,
  PRODUCT_PATH_PREFIX as _PRODUCT_PATH_PREFIX,
  parseDate as _parseDate,
  parseLooseDate as _parseLooseDate,
  parseLooseDateRange as _parseLooseDateRange,
  parseTime as _parseTime,
  productFromMatchedItem as _productFromMatchedItem,
  productImageSources as _productImageSources,
  productsFromCustomFields as _productsFromCustomFields,
  sanitizeOptionIconSvg as _sanitizeOptionIconSvg,
  selectedRangeFor as _selectedRangeFor,
  TIME_META_KEY as _TIME_META_KEY,
  visibleDateRange as _visibleDateRange,
  WEEKDAY_LABELS as _WEEKDAY_LABELS,
  withSkippedParams as _withSkippedParams,
} from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Re-exported through local bindings rather than `export ... from`.
 *
 * ng-packagr's flat bundles drop a bare `export { x } from "<external>"`: the
 * name survives in the generated `.d.ts`, so consumer code typechecks, but the
 * symbol is absent from `fesm2020` — the entry point the `exports` map resolves
 * by default — and is `undefined` at runtime. Binding to a local const forces
 * it into the bundle.
 */
export const buildSubmitResult = _buildSubmitResult;
export const withSkippedParams = _withSkippedParams;
// Date helpers, for turning a committed date back into a `Date` and for
// rendering a custom calendar in Tier 3.
export const cellDay = _cellDay;
export const cellIso = _cellIso;
export const formatDate = _formatDate;
export const isoDate = _isoDate;
export const monthLabel = _monthLabel;
export const parseDate = _parseDate;
export const parseLooseDate = _parseLooseDate;
export const WEEKDAY_LABELS = _WEEKDAY_LABELS;
// Range helpers, for a custom calendar that answers a span in two taps.
// The two metadata keys are what a committed range records its ends under, so
// a consumer reading them back never hardcodes the strings.
export const DATE_RANGE_META_END = _DATE_RANGE_META_END;
export const DATE_RANGE_META_START = _DATE_RANGE_META_START;
export const dateCellMarks = _dateCellMarks;
export const formatDateRange = _formatDateRange;
export const parseLooseDateRange = _parseLooseDateRange;
export const selectedRangeFor = _selectedRangeFor;
export const visibleDateRange = _visibleDateRange;
// Time helpers: the written form a committed time takes, reading it back, and
// the metadata key the exact 24-hour time is recorded under.
export const formatTime = _formatTime;
export const parseTime = _parseTime;
export const TIME_META_KEY = _TIME_META_KEY;
// Location search: how a picked place reads, and the metadata key its
// provider place ID is recorded under.
export const formatPlace = _formatPlace;
export const LOCATION_META_KEY = _LOCATION_META_KEY;
// Option icons, for a custom dropdown that draws `icon_svg` itself.
export const optionLabel = _optionLabel;
export const sanitizeOptionIconSvg = _sanitizeOptionIconSvg;
// Option pictures and counts, for a custom dropdown that draws `image_url`
// and `item_count` itself.
export const DEFAULT_OPTION_COUNT_UNIT = _DEFAULT_OPTION_COUNT_UNIT;
export const formatOptionCount = _formatOptionCount;
export const optionCountLabel = _optionCountLabel;
export const optionHasImage = _optionHasImage;
export const optionImageSrc = _optionImageSrc;
export const optionImageSources = _optionImageSources;
export const optionsShowLeadingVisuals = _optionsShowLeadingVisuals;
// Product strip helpers, for a custom strip fed from `customFields$`.
export const PRODUCT_PATH_PREFIX = _PRODUCT_PATH_PREFIX;
export const productFromMatchedItem = _productFromMatchedItem;
export const productImageSources = _productImageSources;
export const productsFromCustomFields = _productsFromCustomFields;
// === Tier 1: Full component ===
export { AIAutocompleteComponent } from "./lib/ai-autocomplete";
// === Convenience NgModule ===
export { AIAutocompleteModule } from "./lib/ai-autocomplete.module";
// === Tier 2: Dropdown component ===
export { AIAutocompleteDropdownComponent } from "./lib/ai-autocomplete-dropdown";
// === Tier 2: Controller (headless logic class) ===
export { AIAutocompleteController } from "./lib/controller";
// === Tier 2: Input binder + ControlValueAccessor ===
export { AIAutocompleteInputDirective } from "./lib/input";
// === Angular-specific public types ===
export type {
  AIAutocompleteControllerOptions,
  AIAutocompleteControllerState,
  AIAutocompleteControllerUpdate,
  AIAutocompleteDropdownState,
} from "./lib/shared/types";
