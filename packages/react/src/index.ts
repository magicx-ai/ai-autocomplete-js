export type { FocusInputOnSelect } from "@magicx-eng/ai-autocomplete-vanilla";
export {
  buildSubmitResult,
  // Date helpers, for turning a committed date back into a `Date` and for
  // rendering a custom calendar in Tier 3.
  cellDay,
  cellIso,
  // The metadata keys a committed range records its two ends under, so a
  // consumer reading them back never hardcodes the strings.
  DATE_RANGE_META_END,
  DATE_RANGE_META_START,
  // Option pictures and counts, for a custom dropdown that draws `image_url`
  // and `item_count` itself.
  DEFAULT_OPTION_COUNT_UNIT,
  // Range helpers, for a custom calendar that answers a span in two taps.
  dateCellMarks,
  // Focus after a pick: whether the SDK focuses the input, for code that
  // owns one (see `focusInputOnSelect`).
  focusesInputOnSelect,
  formatDate,
  formatDateRange,
  formatOptionCount,
  formatPlace,
  // Time helpers: the written form a committed time takes, reading it back,
  // and the metadata key the exact 24-hour time is recorded under.
  formatTime,
  isoDate,
  isTouchPrimary,
  // Location search: the metadata key a picked place's ID is recorded under,
  // and how a place reads once picked.
  LOCATION_META_KEY,
  monthLabel,
  optionCountLabel,
  optionHasImage,
  optionImageSources,
  optionImageSrc,
  // Option icons, for a custom dropdown that draws `icon_svg` itself.
  optionLabel,
  optionsShowLeadingVisuals,
  PRODUCT_PATH_PREFIX,
  parseDate,
  parseLooseDate,
  parseLooseDateRange,
  parseTime,
  // Product strip helpers (with PRODUCT_PATH_PREFIX above), for a custom
  // strip fed from `customFields`.
  productFromMatchedItem,
  productImageSources,
  productsFromCustomFields,
  sanitizeOptionIconSvg,
  selectedRangeFor,
  TIME_META_KEY,
  visibleDateRange,
  WEEKDAY_LABELS,
  withSkippedParams,
} from "@magicx-eng/ai-autocomplete-vanilla";
export { AIAutocomplete } from "./AIAutocomplete";
export { AIAutocompleteDropdown } from "./AIAutocompleteDropdown";
export { useAIAutocomplete } from "./hooks/useAIAutocomplete";
export type {
  AccessTokenConfig,
  AccessTokenResult,
  AIAutocompleteDropdownProps,
  AIAutocompleteHandle,
  AIAutocompleteProps,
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
  UseAIAutocompleteOptions,
  UseAIAutocompleteReturn,
} from "./types";
