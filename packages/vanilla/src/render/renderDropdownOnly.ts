import { dateSelectionFor } from "../date/dateSelection";
import { dropdownPillsFor } from "../derive/dropdownPills";
import type {
  Product,
  ProductImageFallback,
  ProductsLayout,
  SuggestionOption,
} from "../shared-types";
import type { Store } from "../state";
import type { CoreState } from "../types";
import type { SelectOptionOptions } from "../utils/multiSelectTap";
import { identifiedParamLabel } from "../utils/paramType";
import type { UIStrings } from "../utils/uiStrings";
import { createDropdown, renderDropdown } from "./renderDropdown";

interface DropdownOnlyRefs {
  dropdown: HTMLElement;
}

interface DropdownOnlyOptions {
  strings?: UIStrings;
  store: Store<CoreState>;
  listboxId: string;
  /** Whether the dropdown's pill bar ends in the "skip" trailing button. */
  showSkipButton: boolean;
  /** Whether option rows draw their `icon_svg`. Default: true. */
  showOptionIcons?: boolean;
  /** Whether option rows draw their `image_url` as a thumbnail. Default: true. */
  showOptionImages?: boolean;
  /** Whether option rows show their `item_count`. Default: true. */
  showOptionCounts?: boolean;
  /** How the product strip lays its cards out. Default: "row". */
  productsLayout?: ProductsLayout;
  productImageFallback?: ProductImageFallback;
  /** Whether product cards draw the vendor line above the title. Default: true. */
  showProductVendor?: boolean;
  /** Set when the integration adds to cart: each card that is not sold out draws a cart button. */
  addProductToCart?: (product: Product) => Promise<void>;
  /** Which side of the input the dropdown opens on. Default: "below". */
  optionsPosition?: "above" | "below";
  selectOption: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  setActivePill: (index: number) => void;
  skipActivePill: () => void;
  selectProduct: (product: Product) => void;
  showPreviousMonth: () => void;
  showNextMonth: () => void;
  /** Turn the time wheel. See AIAutocomplete.setTime. */
  setTime: (minutes: number) => void;
  /** The time wheel's Done. See AIAutocomplete.commitTime. */
  commitTime: () => void;
  commitMultiSelect: () => void;
  /** The location field's text. See AIAutocomplete.setLocationQuery. */
  setLocationQuery: (query: string) => void;
  /** ArrowDown / ArrowUp in the location field. See AIAutocomplete.moveLocationHighlight. */
  moveLocationHighlight: (delta: number) => void;
  /** Answer the location pill. See AIAutocomplete.commitLocation. */
  commitLocation: (index?: number) => void;
  /** The location field took or let go of focus. See AIAutocomplete.setLocationFieldFocused. */
  setLocationFieldFocused: (focused: boolean) => void;
}

export function buildDropdownOnly(
  container: HTMLElement,
  opts: DropdownOnlyOptions,
): DropdownOnlyRefs {
  const dropdown = createDropdown(opts.listboxId);
  container.appendChild(dropdown);
  return { dropdown };
}

export function updateDropdownOnly(
  refs: DropdownOnlyRefs,
  state: CoreState,
  opts: DropdownOnlyOptions,
) {
  const dateSelection = dateSelectionFor(state);
  renderDropdown(refs.dropdown, {
    strings: opts.strings,
    // Tier 2's pill bar renders `pills` (the pills still waiting) rather
    // than this, so the `text` here is not on screen — it only keys the option
    // group for the enter animation. Read into words anyway, so the one string
    // that names an identified parameter is the same in all four places that
    // build it and this stays right if it ever does become visible.
    suggestions: state.editingIdentified
      ? [
          {
            parameter: state.editingIdentified.parameter,
            text: identifiedParamLabel(state.editingIdentified.parameter),
            required: true,
            options: state.filteredOptions,
          },
        ]
      : (state.dropdownSuggestion ?? state.actionableSuggestions[0])
        ? [
            {
              ...(state.dropdownSuggestion ?? state.actionableSuggestions[0]),
              options: state.dropdownOptions,
            },
          ]
        : [],
    filteredOptions: state.dropdownOptions,
    activeIndex: state.activeDropdownIndex,
    isOpen: state.isDropdownOpen,
    isLoading: state.dropdownLoading,
    skeletonExiting: state.skeletonExiting,
    listboxId: opts.listboxId,
    pills: dropdownPillsFor(state.dropdownSuggestion, null, state.actionableSuggestions),
    showPills: true, // always show pills in dropdown-only mode
    // Hidden while re-editing: an already answered param isn't skippable.
    showSkipButton: opts.showSkipButton && !state.editingParam && !state.editingIdentified,
    // The isLoading passed above is suppressed during the selection animation,
    // but skipActivePill() no-ops in that window — mirror the guard visually.
    skipDisabled: state.inSelectionAnimation,
    showOptionIcons: opts.showOptionIcons ?? true,
    showOptionImages: opts.showOptionImages ?? true,
    showOptionCounts: opts.showOptionCounts ?? true,
    isActivePillSelected: state.isActivePillSelected,
    isInputEmpty: state.text.trim().length === 0,
    products: state.products,
    productsLayout: opts.productsLayout ?? "row",
    productImageFallback: opts.productImageFallback ?? "image",
    showProductVendor: opts.showProductVendor ?? true,
    onProductAddToCart: opts.addProductToCart,
    formatType: state.activeFormatType,
    dateView: state.dateView,
    selectedDateIso: dateSelection.selectedIso,
    selectedDateRange: dateSelection.selectedRange,
    dateRangeStart: dateSelection.rangeStart,
    dateReferences: dateSelection.references,
    timeView: state.timeView,
    multiSelectView: state.dropdownMultiSelect,
    locationView: state.locationView,
    isReediting: state.editingParam != null,
    isFocused: state.isFocused || state.locationFieldFocused,
    optionsPosition: opts.optionsPosition ?? "below",
    onSelect: opts.selectOption,
    onHighlight: (i, ifCurrently) => {
      if (ifCurrently !== undefined && opts.store.get().activeDropdownIndex !== ifCurrently) return;
      opts.store.set({ activeDropdownIndex: i, highlightByPointer: i >= 0 });
    },
    onPillClick: opts.setActivePill,
    onSkip: opts.skipActivePill,
    onPreviousMonth: opts.showPreviousMonth,
    onNextMonth: opts.showNextMonth,
    onTimeChange: opts.setTime,
    onTimeCommit: opts.commitTime,
    onMultiSelectCommit: opts.commitMultiSelect,
    onLocationQuery: opts.setLocationQuery,
    onLocationMove: opts.moveLocationHighlight,
    onLocationCommit: opts.commitLocation,
    onLocationFocusChange: opts.setLocationFieldFocused,
    busyProductId: state.selectingProductId,
    onProductSelect: opts.selectProduct,
    onProductFocusChange: (focused) => opts.store.set({ isFocused: focused }),
  });
}
