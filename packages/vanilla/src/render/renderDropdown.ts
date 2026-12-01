import type { DateMonthView } from "../date/dateGrid";
import type { DateRange } from "../date/dateRange";
import { dateFloorFor } from "../date/dateSelection";
import { type FormatType, isCalendarFormat, isPickerFormat } from "../date/formatType";
import type { LocationView } from "../location/location";
import type {
  Product,
  ProductImageFallback,
  ProductsLayout,
  Suggestion,
  SuggestionOption,
} from "../shared-types";
import type { TimeView } from "../time/time";
import { buildAttributionUrl } from "../utils/attribution";
import { getFooterHint } from "../utils/footerHint";
import type { SelectOptionOptions } from "../utils/multiSelectTap";
import { containScroll } from "../utils/scrollContainment";
import {
  hasSkippablePill,
  labelTraditionalAutocomplete,
} from "../utils/traditionalAutocompleteSuggestion";
import { type UIStrings, uiStringsFor } from "../utils/uiStrings";
import { setBusy } from "./busyState";
import { type DelegatedHandlers, delegate, settleBeforeArming } from "./delegatedEvents";
import { fitMultiSelectDone } from "./multiSelectDoneWidth";
import { fitPanelToOptions, PANEL_FULL_WIDTH_ATTR, releasePanelHug } from "./panelHugWidth";
import { destroyPanelMorph, panelMorphKey, settlePanelMorph } from "./panelMorph";
import { renderDateGrid } from "./renderDateGrid";
import { idleLocationField, renderLocationField } from "./renderLocationField";
import { renderPills } from "./renderPills";
import { renderProductStrip, setProductStripFocusable } from "./renderProductStrip";
import { renderSuggestionGrid } from "./renderSuggestionGrid";
import { renderTimeWheel } from "./renderTimeWheel";
import {
  attachScrollArrow,
  createScrollArrowButton,
  type ScrollArrowController,
} from "./scrollArrow";
import { attachViewportFit, type ViewportFitController } from "./viewportFit";

const FALLBACK_SKELETON_BAR_WIDTHS = [159, 119, 164];

interface DropdownState {
  strings?: UIStrings;
  suggestions: Suggestion[];
  filteredOptions: SuggestionOption[];
  activeIndex: number;
  isOpen: boolean;
  isLoading: boolean;
  /** The skeleton is fading out — see `CoreInputState.skeletonExiting`. */
  skeletonExiting?: boolean;
  listboxId: string;
  pills: Suggestion[];
  showPills: boolean;
  /**
   * Whether the pill bar ends in the "skip" trailing button. Callers pass
   * false while re-editing a completed param — the bar then shows the param
   * being re-edited, which isn't skippable.
   */
  showSkipButton: boolean;
  /**
   * Extra disabled gate for the skip button beyond `isLoading`. Callers pass
   * `inSelectionAnimation`: the UI-facing loading flag is deliberately
   * suppressed during that window (no skeleton flicker while the answered
   * pill animates out), but the core's skipActivePill() no-ops in it — the
   * button must render disabled rather than swallow clicks silently.
   */
  skipDisabled: boolean;
  /** Whether the active pill renders selected — see CoreDerivedState.isActivePillSelected. */
  isActivePillSelected: boolean;
  /** Whether the input has no typed text — the sole state that surfaces "tab to select" (see getFooterHint). */
  isInputEmpty: boolean;
  /** Product strip contents — the server's matched items, or a custom integration's results. */
  products: Product[];
  /** How the strip lays its cards out. Default: "row". */
  productsLayout?: ProductsLayout;
  productImageFallback?: ProductImageFallback;
  /** Whether product cards draw the vendor line above the title. Default: true. */
  showProductVendor?: boolean;
  /** Set when the integration adds to cart: each card that is not sold out draws a cart button. */
  onProductAddToCart?: (product: Product) => Promise<void>;
  /**
   * How the active pill is answered. `"date"` and `"date-range"` swap the
   * options grid for the datepicker — `filteredOptions` are then the visible
   * month's cells.
   */
  formatType: FormatType;
  /** The month the datepicker shows. Null unless `formatType` is a calendar one. */
  dateView: DateMonthView | null;
  /** `YYYY-MM-DD` already held by the param being re-edited, so its cell reads as selected. */
  selectedDateIso: string | null;
  /** Both ends of a range param being re-edited, so both cells read as selected. */
  selectedDateRange: DateRange | null;
  /**
   * The first end of a range picked so far, while the user chooses the second.
   * On a single-date question it is the known start of the range whose end is
   * asked: days before it are dimmed and cannot be picked.
   */
  dateRangeStart: string | null;
  /** Days other answers already hold, boxed on the calendar for reference. Optional: absent means none. */
  dateReferences?: readonly string[];
  /** What the time wheel shows. Null unless `formatType` is `"time"`. */
  timeView: TimeView | null;
  multiSelectView?: { picked: string[] } | null;
  /** What the location search shows. Null unless `formatType` is `"location"`. */
  locationView: LocationView | null;
  /** Whether the widget has focus. */
  isFocused?: boolean;
  /**
   * Whether a completed param is being re-edited. A location field that opens
   * on a tapped location chip takes focus, its answer selected; otherwise the
   * caret stays in the input and the field takes focus only when clicked.
   */
  isReediting?: boolean;
  /**
   * Which side of the input the dropdown opens on. Drives the option rows'
   * entrance order (the row nearest the input rises first). Default: "below".
   */
  optionsPosition?: "above" | "below";
  /** Whether option rows draw their `icon_svg`. Default: true. */
  showOptionIcons?: boolean;
  /** Whether option rows draw their `image_url` as a thumbnail. Default: true. */
  showOptionImages?: boolean;
  /** Whether option rows show their `item_count`. Default: true. */
  showOptionCounts?: boolean;
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  /** See renderSuggestionGrid's `onHighlight`. */
  onHighlight: (index: number, ifCurrently?: number) => void;
  onPillClick: (index: number) => void;
  /** Skip the active pill — same action as ArrowRight at the end of the input. */
  onSkip: () => void;
  /** Page the datepicker back a month. Never called unless the calendar is showing. */
  onPreviousMonth: () => void;
  /** Page the datepicker forward a month. Never called unless the calendar is showing. */
  onNextMonth: () => void;
  /** The user turned the time wheel. Never called unless the wheel is showing. */
  onTimeChange: (minutes: number) => void;
  /** The wheel's Done button. Never called unless the wheel is showing. */
  onTimeCommit: () => void;
  onMultiSelectCommit?: () => void;
  /** The location field's text, highlight, answer and focus. Never called unless the field is showing. */
  onLocationQuery: (query: string) => void;
  onLocationMove: (delta: number) => void;
  onLocationCommit: (index?: number) => void;
  onLocationFocusChange: (focused: boolean) => void;
  onProductSelect: (product: Product) => void;
  /** Focus moved into / out of the strip — keeps the panel open while a card holds focus. */
  onProductFocusChange: (focused: boolean) => void;
  /**
   * Set when the integration turned on `seeAllResults` and the query can be
   * submitted: the panel ends in a full-width "See all results" button that
   * submits the query, as Enter does. Unset, no button is drawn.
   */
  onSeeAllResults?: () => void;
  /** A submit is in progress: the "See all results" button shows a spinner. */
  seeAllBusy?: boolean;
  /** The product whose selection is in progress: its card shows a spinner. */
  busyProductId?: string | null;
  /**
   * The integration turned on `seeAllResults`: the panel keeps its full width
   * at every step, the empty-field starting state included, rather than
   * hugging its options, so showing the button never changes its width.
   */
  fullWidth?: boolean;
}

export function createDropdown(listboxId: string): HTMLElement {
  const dropdown = document.createElement("div");
  dropdown.id = listboxId;
  dropdown.setAttribute("role", "listbox");
  dropdown.setAttribute("data-aia-dropdown", "");
  dropdown.className = "magicx-aia-dropdown";
  dropdown.addEventListener("mousedown", (e) => e.preventDefault());
  // Listeners live on the dropdown itself and go with it; no unsubscribe needed.
  containScroll(dropdown);
  return dropdown;
}

interface ScrollArrowState {
  button: HTMLButtonElement;
  grid: HTMLElement | null;
  controller: ScrollArrowController | null;
}

/** Per-dropdown scroll-arrow wiring; the button outlives the grid, the controller doesn't. */
const scrollArrows = new WeakMap<HTMLElement, ScrollArrowState>();

/**
 * Keep the "more below" arrow bound to whichever grid the dropdown currently
 * shows. The button is created once and appended to the dropdown itself (not
 * the section stack — it's an overlay, not a section); the controller is
 * re-attached whenever the grid element is replaced and torn down when there
 * is no grid. See scrollArrow.ts for the behaviour.
 */
function syncScrollArrow(
  dropdown: HTMLElement,
  grid: HTMLElement | null,
  strings: UIStrings,
): void {
  let state = scrollArrows.get(dropdown);
  if (!state) {
    state = {
      button: createScrollArrowButton(dropdown.ownerDocument, strings),
      grid: null,
      controller: null,
    };
    dropdown.appendChild(state.button);
    scrollArrows.set(dropdown, state);
  }
  if (state.button.getAttribute("aria-label") !== strings.scrollArrow) {
    state.button.setAttribute("aria-label", strings.scrollArrow);
  }
  if (state.grid !== grid) {
    state.controller?.destroy();
    state.controller = null;
    state.grid = grid;
    if (grid) {
      state.controller = attachScrollArrow({ dropdown, grid, button: state.button });
      return; // attach() runs the first update itself
    }
  }
  state.controller?.update();
}

/** Per-dropdown fit-to-viewport controller (see viewportFit.ts). */
const viewportFits = new WeakMap<HTMLElement, ViewportFitController>();

/**
 * Re-measure the panel against the visible viewport after a render. Runs on
 * closed renders too, so the controller sees the panel close and decides
 * afresh on the next opening.
 */
function syncViewportFit(dropdown: HTMLElement): void {
  const fit = viewportFits.get(dropdown);
  if (fit) {
    fit.update();
    return;
  }
  viewportFits.set(
    dropdown,
    attachViewportFit({
      dropdown,
      isOpen: () => dropdown.classList.contains("magicx-aia-dropdown--visible"),
    }),
  );
}

/** Release the dropdown's listeners/timers. Call when the instance is destroyed. */
export function destroyDropdown(dropdown: HTMLElement): void {
  viewportFits.get(dropdown)?.destroy();
  viewportFits.delete(dropdown);
  destroyPanelMorph(dropdown);
  const state = scrollArrows.get(dropdown);
  if (!state) return;
  state.controller?.destroy();
  scrollArrows.delete(dropdown);
}

export function renderDropdown(dropdown: HTMLElement, state: DropdownState) {
  const strings = state.strings ?? uiStringsFor();
  const {
    filteredOptions,
    activeIndex,
    isOpen,
    isLoading,
    showPills,
    isActivePillSelected,
    onSelect,
    onHighlight,
    onPillClick,
    onSkip,
  } = state;
  // The traditional autocomplete suggestion is a header over its options, not a skippable pill.
  const pills = labelTraditionalAutocomplete(state.pills, strings.keepTyping);

  const hasRealPills = hasSkippablePill(pills);
  const hasPills = showPills && pills.length > 0;
  const hasOptions = filteredOptions.length > 0;
  const hasProducts = state.products.length > 0;
  // Either half is enough to keep the panel up: products render with no
  // suggestions, suggestions render with no products.
  // A time pill has no options by design — the wheel is its whole body, and a
  // location pill's search field is its whole body the same way.
  const hasTimeWheel = state.formatType === "time" && state.timeView != null;
  const hasLocationField = state.formatType === "location" && state.locationView != null;
  const isVisible =
    isOpen &&
    (hasOptions || hasPills || isLoading || hasProducts || hasTimeWheel || hasLocationField);

  if (isVisible) {
    dropdown.classList.add("magicx-aia-dropdown--visible");
  } else {
    dropdown.classList.remove("magicx-aia-dropdown--visible");
  }

  if (isLoading) {
    dropdown.setAttribute("data-aia-loading", "");
  } else {
    dropdown.removeAttribute("data-aia-loading");
  }

  // When the dropdown is closing/closed, leave its last-rendered content in
  // place and let the opacity transition fade the whole populated dropdown out.
  // Tearing the content down here instead would strip the pills/options grid
  // immediately while the always-present footer keeps fading — producing a
  // flash of a footer-only "no options" box mid-transition (e.g. when the user
  // skips the last pill with →). Content is rebuilt on the next visible render.
  //
  // The one thing that can't be left as-is: focusable product cards inside a
  // hidden panel would still answer Tab.
  if (!isVisible) {
    setProductStripFocusable(dropdown, false);
    idleLocationField(dropdown);
    syncViewportFit(dropdown);
    settlePanelMorph(dropdown, null, { visible: false });
    return;
  }

  // The band the footer rides up over only makes sense when the footer sits
  // directly on the scrolling option list. With a strip between them the
  // attribute tells appearance.css to zero it at the source — see
  // renderProductStrip's header comment.
  //
  // Deliberately *after* the early return above: a closing panel keeps its
  // last-rendered content for the fade, so removing the attribute here would
  // re-arm the grid's negative margin underneath a strip that is still on
  // screen and drop the footer onto it for the length of the transition. The
  // attribute has to describe the content the panel is showing, which is what
  // React and Angular do by reading their frozen snapshot.
  if (hasProducts) {
    dropdown.setAttribute("data-aia-has-products", "");
  } else {
    dropdown.removeAttribute("data-aia-has-products");
  }
  dropdown.toggleAttribute(PANEL_FULL_WIDTH_ATTR, state.fullWidth === true);

  // Full width while the grid measures; fitPanelToOptions hugs it again below.
  releasePanelHug(dropdown);

  // The loading skeleton fades out before the response's options replace it —
  // the stylesheets key the fade off this attribute.
  dropdown.toggleAttribute("data-aia-skeleton-exiting", Boolean(state.skeletonExiting));

  // --- Stack (vertical layout primitive) ---
  // Pill bar, options grid, and skeleton bars stack top-to-bottom inside it.
  let stack = dropdown.querySelector<HTMLElement>(".aia-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "aia-stack";
    stack.style.setProperty("--aia-stack-space", "8px");
    dropdown.appendChild(stack);
  }

  // --- Pill bar (cluster of pills) ---
  // Render the pill bar when we have real pills OR when loading + showPills
  // (so the bar can host the fallback placeholder pills). The skip button
  // wants the bar too even when pills render elsewhere (pillPlacement
  // "inline"/"hidden" ⇒ showPills false): the bar then holds only the button,
  // pinned at its trailing edge with no rule before it — a skip-only row.
  //
  // Empty input hides the button: the footer hint doesn't advertise "→ to
  // skip" until the user has typed (it shows "tab to select" instead), so the
  // pristine starting state stays free of the affordance too. The keyboard
  // path (→) still works there.
  const wantsSkip = state.showSkipButton && hasRealPills && !state.isInputEmpty;
  const wantsPillBar = hasPills || (isLoading && showPills) || wantsSkip;
  let pillBar = stack.querySelector<HTMLElement>(".magicx-aia-pill-bar");
  if (wantsPillBar) {
    if (!pillBar) {
      pillBar = document.createElement("div");
      pillBar.className = "magicx-aia-pill-bar aia-cluster";
      pillBar.setAttribute("data-nowrap", "");
      pillBar.setAttribute("data-aia-pillbar", "");
      stack.insertBefore(pillBar, stack.firstChild);
    }
    // Pills render inside a masked scroll wrapper, NOT the bar itself: the
    // trailing skip button is the bar's other child, and overflowing pills
    // must scroll and fade under the wrapper's right edge instead of pushing
    // the button out of the clipped dropdown. Mirrors React's .pillScroll and
    // Angular's .magicx-aia-pill-scroll, and like them it mounts only with
    // pills (or their loading placeholders) to show: in a skip-only row
    // (pills render inline in the input) there is no wrapper, so the thin
    // rule the stylesheets draw after it ([data-aia-pill-scroll] +
    // [data-aia-skip]) never precedes a lone skip.
    const wantsPillScroll = hasPills || (isLoading && showPills);
    let pillScroll = pillBar.querySelector<HTMLElement>(".magicx-aia-pill-scroll");
    if (wantsPillScroll) {
      if (!pillScroll) {
        pillScroll = document.createElement("span");
        pillScroll.className = "magicx-aia-pill-scroll";
        // Public styling hook: the scroll + fade moved off [data-aia-pillbar]
        // onto this wrapper, so consumers overriding the mask need a stable
        // selector for it.
        pillScroll.setAttribute("data-aia-pill-scroll", "");
        pillBar.insertBefore(pillScroll, pillBar.firstChild);
      }
      renderPills(pillScroll, pills, 0, onPillClick, true, isLoading, isActivePillSelected);
    } else if (pillScroll) {
      pillScroll.remove();
    }
    // The trailing "skip" button only makes sense next to a real, skippable
    // pill — the fallback skeleton bar (loading with no cached pills) has
    // nothing to skip.
    renderSkipButton(
      pillBar,
      wantsSkip,
      isLoading || state.skipDisabled,
      pills[0],
      onSkip,
      strings,
    );
  } else if (pillBar) {
    pillBar.remove();
  }

  // --- Options grid (SuggestionGrid) ---
  // The grid element + option items are managed by renderSuggestionGrid, the
  // vanilla analogue of React's <SuggestionGrid>.
  // Identity of the suggestion whose options are on screen — when it changes
  // (a selection moved us to the next parameter) the grid scrolls back to top.
  const activeSuggestion = state.suggestions[0];
  const groupKey = activeSuggestion ? `${activeSuggestion.parameter} ${activeSuggestion.text}` : "";

  // Exactly one body renders. Each renderer removes its own element when handed
  // nothing, so passing the empty list to the other is what tears the previous
  // body down — no separate cleanup, and no window where both are mounted and
  // two elements answer to `#${listboxId}-option-0`.
  //
  // A calendar is withheld while a request is in flight. The options grid
  // draws its cached options as skeleton rows for that window, but a month of
  // day cells has no skeleton form worth drawing — and a live calendar over a
  // loading pill bar invites an answer against suggestions the response is
  // about to replace. The fallback bars stand in until it lands.
  const isDate = isCalendarFormat(state.formatType);
  const showsDateGrid = isDate && !isLoading;

  renderSuggestionGrid(
    stack,
    isDate ? [] : filteredOptions,
    activeIndex,
    onSelect,
    onHighlight,
    state.listboxId,
    isLoading,
    groupKey,
    state.optionsPosition ?? "below",
    state.showOptionIcons ?? true,
    state.showOptionImages ?? true,
    state.showOptionCounts ?? true,
    // The press window after an answer (skipDisabled = inSelectionAnimation):
    // the answered pill's options stay on screen for the animation but must
    // not take a second answer.
    !state.skipDisabled,
    state.multiSelectView?.picked,
  );
  dropdown.setAttribute("aria-multiselectable", String(Boolean(state.multiSelectView)));
  renderMultiSelectDone(
    stack,
    // Stays mounted through the request it started, disabled, so it fades
    // out with the options instead of vanishing ahead of them.
    Boolean(state.multiSelectView),
    state.skipDisabled || isLoading,
    state.onMultiSelectCommit,
    strings.done,
  );
  syncScrollArrow(dropdown, stack.querySelector<HTMLElement>(".aia-grid"), strings);

  renderDateGrid(
    stack,
    showsDateGrid ? filteredOptions : [],
    activeIndex,
    state.listboxId,
    showsDateGrid ? state.dateView : null,
    {
      selectedIso: state.selectedDateIso,
      selectedRange: state.selectedDateRange,
      rangeStart: state.dateRangeStart,
      floor: dateFloorFor(state.formatType, state.dateRangeStart),
      references: state.dateReferences ?? [],
    },
    {
      onSelect,
      onHighlight,
      onPreviousMonth: state.onPreviousMonth,
      onNextMonth: state.onNextMonth,
    },
    // Same press-window gate as the option grid above.
    !state.skipDisabled,
  );

  // Withheld while a request is in flight, for the calendar's reasons above.
  renderTimeWheel(
    stack,
    state.formatType === "time" && !isLoading ? state.timeView : null,
    strings,
    { onTimeChange: state.onTimeChange, onTimeCommit: state.onTimeCommit },
    !state.skipDisabled,
  );

  // Withheld while a request is in flight, for the calendar's reasons above:
  // the field belongs to the pill the response will confirm.
  renderLocationField(
    stack,
    state.formatType === "location" && !isLoading ? state.locationView : null,
    strings,
    {
      onLocationQuery: state.onLocationQuery,
      onLocationMove: state.onLocationMove,
      onLocationCommit: state.onLocationCommit,
      onLocationFocusChange: state.onLocationFocusChange,
    },
    {
      interactive: !state.skipDisabled,
      inputFocused: state.isFocused ?? false,
      reediting: state.isReediting ?? false,
    },
  );

  // --- Fallback skeleton bars (when loading with no cached options, or with
  // a picker, which never draws as skeleton rows) ---
  let skeleton = stack.querySelector<HTMLElement>(".magicx-aia-skeleton-bars");
  if (isLoading && (!hasOptions || isPickerFormat(state.formatType))) {
    if (!skeleton) {
      skeleton = document.createElement("div");
      skeleton.className = "magicx-aia-skeleton-bars";
      skeleton.setAttribute("data-aia-skeleton-bars", "");
      for (const width of FALLBACK_SKELETON_BAR_WIDTHS) {
        const bar = document.createElement("span");
        bar.className = "magicx-aia-skeleton-bar";
        bar.style.width = `${width}px`;
        skeleton.appendChild(bar);
      }
      stack.appendChild(skeleton);
    }
  } else if (skeleton) {
    skeleton.remove();
  }

  // --- Product strip (below the options grid, above the footer) ---
  renderProductStrip(
    stack,
    state.products,
    state.listboxId,
    state.onProductSelect,
    state.onProductFocusChange,
    state.productsLayout ?? "row",
    state.productImageFallback ?? "image",
    strings,
    state.onProductAddToCart,
    state.showProductVendor ?? true,
    state.busyProductId ?? null,
  );
  // Faded and inert while the next step loads, so out of the tab order too.
  setProductStripFocusable(dropdown, !isLoading);

  // --- See all results (below the products, above the footer) ---
  renderSeeAllResults(
    stack,
    state.onSeeAllResults,
    strings.seeAllResults,
    state.seeAllBusy === true,
  );

  // --- Footer (chrome — always last; hidden with the dropdown) ---
  const footer = stack.querySelector<HTMLElement>(".magicx-aia-footer") ?? createFooter(strings);
  const optionHighlighted = activeIndex >= 0 && Boolean(filteredOptions[activeIndex]?.is_tappable);
  updateFooterHint(footer, getFooterHint(optionHighlighted, state.isInputEmpty, strings));
  if (!footer.isConnected) stack.appendChild(footer);

  orderSections(stack, [
    ".magicx-aia-pill-bar",
    ".aia-grid",
    "[data-aia-multi-actions]",
    ".magicx-aia-datepicker",
    // The pickers drawn in place of the grid sit with it, above the footer:
    // unlisted, they kept the position they were first appended at, which is
    // after a footer already on screen.
    ".magicx-aia-time-wheel",
    "[data-aia-location]",
    ".magicx-aia-skeleton-bars",
    ".magicx-aia-products",
    "[data-aia-see-all]",
    ".magicx-aia-footer",
  ]);

  fitMultiSelectDone(stack, stack.querySelector<HTMLElement>(".magicx-aia-multi-done"));
  // Plain options only: a strip, calendar, wheel, location field or "See all
  // results" keeps the full width it is laid out for.
  fitPanelToOptions(dropdown, stack, {
    eligible:
      hasOptions &&
      !hasProducts &&
      !isDate &&
      !hasTimeWheel &&
      !hasLocationField &&
      !state.onSeeAllResults &&
      !state.fullWidth,
    loading: isLoading,
  });

  // Last, once every section is in place: it measures the finished panel.
  syncViewportFit(dropdown);
  // Then glide/crossfade from the previous open render (see panelMorph.ts).
  settlePanelMorph(dropdown, panelMorphKey(showPills ? pills : []), {
    visible: true,
    anchorBottom: state.optionsPosition === "above",
  });
}

/**
 * Puts the stack's sections back into their canonical top-to-bottom order.
 *
 * Each section appends itself on creation, and they come and go independently
 * across renders — a grid can be created after the product strip already
 * exists, landing below it. Appending in the right order once is therefore not
 * enough; the order has to be asserted every render.
 *
 * Only nodes actually out of place are moved: `insertBefore` on an attached
 * node is a DOM mutation, and doing it unconditionally would fire consumer
 * Mutation/ResizeObservers on every keystroke and every highlight change.
 */
function orderSections(stack: HTMLElement, selectors: string[]): void {
  const sections = selectors
    .map((selector) => stack.querySelector<HTMLElement>(`:scope > ${selector}`))
    .filter((el): el is HTMLElement => el !== null);

  for (let i = 0; i < sections.length; i++) {
    if (stack.children[i] !== sections[i]) {
      stack.insertBefore(sections[i], stack.children[i] ?? null);
    }
  }
}

interface SkipContext {
  onSkip: () => void;
  loading: boolean;
}

/**
 * The pill bar answers for the skip button (see delegatedEvents.ts): it is
 * removed and re-created as it comes and goes, and a button with a listener of
 * its own appearing mid-tap cancels the tap on iOS. The dropdown root already
 * cancels every mousedown default inside the panel, so focus stays put.
 */
const SKIP_HANDLERS: DelegatedHandlers<SkipContext> = {
  itemSelector: ".magicx-aia-skip",
  onClick: (_btn, ctx) => {
    if (!ctx.loading) ctx.onSkip();
  },
};

/**
 * The pill bar's trailing "skip" button. `margin-inline-start: auto` in its
 * rule pushes it to the bar's far edge — visually top-right when the dropdown
 * opens below the input; when `optionsPosition` is "above" the stack reverses
 * and the bar (button included) lands bottom-right. Disabled while loading,
 * matching the pills it sits beside.
 */
function renderSkipButton(
  pillBar: HTMLElement,
  visible: boolean,
  loading: boolean,
  activePill: Suggestion | undefined,
  onSkip: () => void,
  strings: UIStrings,
) {
  delegate(pillBar, SKIP_HANDLERS, { onSkip, loading });
  let btn = pillBar.querySelector<HTMLButtonElement>(".magicx-aia-skip");
  if (!visible) {
    btn?.remove();
    return;
  }
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.tabIndex = -1;
    btn.className = "magicx-aia-skip";
    btn.setAttribute("data-aia-skip", "");
    btn.textContent = strings.skip;
    // Inserted disabled and armed after a flush (settleBeforeArming): a
    // native button that appears enabled cancels a tap in flight on iOS.
    btn.disabled = true;
    pillBar.appendChild(btn);
    settleBeforeArming(btn);
  }
  if (btn.textContent !== strings.skip) btn.textContent = strings.skip;
  // "skip" alone doesn't say what gets skipped — name the active pill for AT.
  btn.setAttribute(
    "aria-label",
    activePill ? `${strings.skipLabel} ${activePill.text}` : strings.skipLabel,
  );
  btn.disabled = loading;
}

function updateFooterHint(
  footer: HTMLElement,
  { key: nextKey, hint: nextHint }: ReturnType<typeof getFooterHint>,
) {
  const key = footer.querySelector<HTMLElement>(".magicx-aia-footer-key");
  const hint = footer.querySelector<HTMLElement>(".magicx-aia-footer-hint");
  if (!key || !hint) return;
  if (key.textContent !== nextKey) key.textContent = nextKey;
  if (hint.textContent !== nextHint) hint.textContent = nextHint;
}

function createFooter(strings: UIStrings): HTMLElement {
  const footer = document.createElement("footer");
  footer.className = "magicx-aia-footer";
  footer.setAttribute("data-aia-footer", "");

  const row = document.createElement("div");
  row.className = "aia-cluster magicx-aia-footer-row";
  row.setAttribute("data-align", "center");
  row.setAttribute("data-justify", "between");
  row.setAttribute("data-nowrap", "");

  const hintGroup = document.createElement("div");
  hintGroup.className = "aia-cluster magicx-aia-footer-hint-group";
  hintGroup.setAttribute("data-align", "center");
  hintGroup.style.setProperty("--aia-cluster-gap", "5px");
  const key = document.createElement("kbd");
  key.className = "magicx-aia-footer-key";
  key.textContent = "tab";
  const hint = document.createElement("span");
  hint.className = "magicx-aia-footer-hint";
  hint.textContent = strings.select;
  hintGroup.append(key, hint);

  const brandGroup = document.createElement("a");
  brandGroup.className = "aia-cluster magicx-aia-footer-brand-link";
  brandGroup.setAttribute("data-align", "center");
  brandGroup.href = buildAttributionUrl();
  brandGroup.target = "_blank";
  brandGroup.rel = "noopener noreferrer";
  brandGroup.style.setProperty("--aia-cluster-gap", "2px");
  const brand = document.createElement("span");
  brand.className = "magicx-aia-footer-brand";
  brand.textContent = "Powered by Intent-1";
  const badge = document.createElement("span");
  badge.className = "magicx-aia-footer-badge";
  badge.append(brand);
  brandGroup.append(badge);

  row.append(hintGroup, brandGroup);
  footer.append(row);
  return footer;
}

const SEE_ALL_HANDLERS: DelegatedHandlers<{ submit?: () => void }> = {
  itemSelector: ".magicx-aia-see-all",
  onClick: (_button, context, event) => {
    if (!context.submit) return;
    // The panel sits inside the widget: a click bubbling on would read as a
    // click on the input and reopen what the submit just closed.
    event.stopPropagation();
    context.submit();
  },
};

/**
 * The full-width "See all results" button. Its container owns the click (see
 * delegatedEvents.ts), and the button is armed only after the browser has
 * laid it out, so a response landing mid-tap never cancels a tap elsewhere.
 * While the submit is in progress it stays enabled, so nothing about focus
 * changes; the submit itself ignores a second press.
 */
function renderSeeAllResults(
  parent: HTMLElement,
  submit: (() => void) | undefined,
  label: string,
  busy: boolean,
): void {
  let container = parent.querySelector<HTMLElement>(":scope > [data-aia-see-all]");
  if (!submit) {
    container?.remove();
    return;
  }
  if (!container) {
    container = document.createElement("div");
    container.className = "magicx-aia-see-all-row";
    container.dataset.aiaSeeAll = "";
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.className = "magicx-aia-see-all";
    button.disabled = true;
    container.appendChild(button);
    parent.appendChild(container);
    settleBeforeArming(button);
  }
  delegate(container, SEE_ALL_HANDLERS, { submit });
  const button = container.querySelector("button");
  if (button) {
    if (button.textContent !== label) button.textContent = label;
    button.disabled = false;
    // A submit in progress: the spinner turns beside the label (styles.css).
    setBusy(button, "data-aia-see-all-state", busy);
  }
}

const MULTI_DONE_HANDLERS: DelegatedHandlers<{ commit?: () => void; disabled: boolean }> = {
  itemSelector: ".magicx-aia-multi-done",
  onClick: (_button, context) => {
    if (!context.disabled) context.commit?.();
  },
};

function renderMultiSelectDone(
  parent: HTMLElement,
  visible: boolean,
  disabled: boolean,
  commit: (() => void) | undefined,
  label: string,
) {
  let container = parent.querySelector<HTMLElement>("[data-aia-multi-actions]");
  if (!visible) {
    container?.remove();
    return;
  }
  if (!container) {
    container = document.createElement("div");
    container.dataset.aiaMultiActions = "";
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.className = "magicx-aia-multi-done";
    button.setAttribute("data-aia-multi-done", "");
    button.disabled = true;
    container.appendChild(button);
    parent.appendChild(container);
    settleBeforeArming(button);
  }
  delegate(container, MULTI_DONE_HANDLERS, { commit, disabled });
  const button = container.querySelector("button");
  if (button) {
    button.textContent = label;
    button.disabled = disabled;
  }
}
