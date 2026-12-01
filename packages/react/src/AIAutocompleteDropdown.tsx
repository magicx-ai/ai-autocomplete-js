import {
  attachScrollArrow,
  attachViewportFit,
  containScroll,
  dateFloorFor,
  destroyPanelMorph,
  findMultiSelectDone,
  fitMultiSelectDone,
  hasSkippablePill,
  isCalendarFormat,
  labelTraditionalAutocomplete,
  panelMorphKey,
  queryLive,
  type ScrollArrowController,
  settlePanelMorph,
  syncPanelHug,
  uiStringsFor,
  type ViewportFitController,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

// Layout effect in the browser (no wide-then-narrow flash), plain effect on the server.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
// Self-inject the appearance layer (design tokens, box-sizing reset, and the
// optionsPosition="above" layout-reversal rules). Tier 1 already imports this,
// but headless consumers render only this dropdown — importing it here means
// they get correct styling and a working `optionsPosition` with no extra setup.
import "./appearance.css";
import styles from "./AIAutocompleteDropdown.module.css";
import { DateGrid } from "./components/DateGrid";
import { DropdownFooter } from "./components/DropdownFooter";
import { LocationField } from "./components/LocationField";
import { PillList } from "./components/PillList";
import { ProductStrip } from "./components/ProductStrip";
import { SuggestionGrid } from "./components/SuggestionGrid";
import { TimeWheel } from "./components/TimeWheel";
import { Cluster } from "./layout/Cluster";
import { Stack } from "./layout/Stack";
import type { AIAutocompleteDropdownProps } from "./types";

const FALLBACK_SKELETON_BAR_WIDTHS = [159, 119, 164];

// Module constant, not an inline arrow: a fresh closure per render would defeat
// ProductStrip's prop stability for no reason. Reached only by a Tier 2
// consumer who renders products without wiring onProductSelect.
const NOOP_PRODUCT_SELECT = () => {};
/** A Tier 2 consumer who renders the dropdown without wiring month paging gets inert arrows, not a crash. */
const NOOP_MONTH = () => {};
const NOOP_TIME_CHANGE = (_minutes: number) => {};
const NOOP_TIME_COMMIT = () => {};
const NOOP_LOCATION_QUERY = (_query: string) => {};
const NOOP_LOCATION_MOVE = (_delta: number) => {};
const NOOP_LOCATION_COMMIT = (_index?: number) => {};
const NOOP_LOCATION_FOCUS = (_focused: boolean) => {};

/**
 * Resolve the `mode` prop to a concrete `"light" | "dark"` (or `undefined` when
 * unset, meaning "don't self-scope — inherit from a `.magicx-aia` ancestor").
 * `"auto"` tracks `prefers-color-scheme` live.
 */
function useResolvedMode(
  mode: "light" | "dark" | "auto" | undefined,
): "light" | "dark" | undefined {
  const prefersDark = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const [systemDark, setSystemDark] = useState(prefersDark);

  useEffect(() => {
    if (
      mode !== "auto" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  if (mode === undefined) return undefined;
  if (mode === "auto") return systemDark ? "dark" : "light";
  return mode;
}

/**
 * Keeps the core's "more below" arrow controller bound to whichever options
 * grid the dropdown currently renders. The controller owns the behaviour
 * (measuring, visibility, the page-scroll on click — see the core's
 * scrollArrow.ts); this hook only hands it the live elements and tells it to
 * re-measure after every render, re-attaching when the grid element is
 * replaced and tearing down when there is no grid.
 */
function useScrollArrow(
  rootRef: RefObject<HTMLDivElement>,
  buttonRef: RefObject<HTMLButtonElement>,
): void {
  const boundRef = useRef<{ grid: HTMLElement; controller: ScrollArrowController } | null>(null);

  // No dependency array on purpose: the grid can come and go with any render,
  // and update() is a cheap attribute compare when nothing changed. This
  // effect deliberately returns no cleanup — a cleanup here would run before
  // every re-run and tear the controller down on each render (re-arming its
  // "new group" gate every time). The controller's lifetime is instead tied to
  // the grid element (destroyed when the grid is replaced or gone, below) and
  // to the component (the mount-only effect after this one), which also
  // survives StrictMode's mount → cleanup → mount pass.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after every render by design
  useEffect(() => {
    const root = rootRef.current;
    const button = buttonRef.current;
    if (!root || !button) return;
    const grid = queryLive<HTMLElement>(root, ".aia-grid[data-scroll]");
    if (boundRef.current && boundRef.current.grid !== grid) {
      boundRef.current.controller.destroy();
      boundRef.current = null;
    }
    if (grid && !boundRef.current) {
      boundRef.current = {
        grid,
        controller: attachScrollArrow({ dropdown: root, grid, button }),
      };
      return; // attach() runs the first update itself
    }
    boundRef.current?.controller.update();
  });

  useEffect(
    () => () => {
      boundRef.current?.controller.destroy();
      boundRef.current = null;
    },
    [],
  );
}

/**
 * Keeps the open panel inside the visible viewport — above a phone's keyboard
 * — through the core's fit controller (see the core's viewportFit.ts), which
 * owns the measuring and the listeners. Like useScrollArrow, it re-measures
 * after every render; `isVisible` is read through a ref so the controller,
 * attached once, always sees the latest value. The update is a layout effect
 * declared before the panel morph's, so in one commit the fit caps the height
 * first and the morph glides from the capped height, never a stale one.
 */
function useViewportFit(rootRef: RefObject<HTMLDivElement>, isVisible: boolean): void {
  const visibleRef = useRef(isVisible);
  visibleRef.current = isVisible;
  const fitRef = useRef<ViewportFitController | null>(null);

  // No dependency array on purpose — see useScrollArrow.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after every render by design
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (!fitRef.current) {
      fitRef.current = attachViewportFit({ dropdown: root, isOpen: () => visibleRef.current });
      return; // attach() runs the first update itself
    }
    fitRef.current.update();
  });

  useEffect(
    () => () => {
      fitRef.current?.destroy();
      fitRef.current = null;
    },
    [],
  );
}

export function AIAutocompleteDropdown({
  suggestions,
  activeIndex,
  onSelect,
  onHighlight,
  onUnhighlight,
  isOpen,
  id,
  className,
  pills,
  onPillClick,
  showPills = true,
  onSkip,
  showSkipButton = true,
  showOptionIcons = true,
  showOptionImages = true,
  showOptionCounts = true,
  skipDisabled = false,
  activeSelected = false,
  isLoading = false,
  skeletonExiting = false,
  isInputEmpty = false,
  language,
  products,
  onProductSelect,
  onProductAddToCart,
  onProductFocusChange,
  productsLayout = "row",
  productImageFallback = "image",
  showProductVendor = true,
  formatType = "options",
  dateView = null,
  selectedDateIso = null,
  selectedDateRange = null,
  dateRangeStart = null,
  dateReferences,
  onPreviousMonth,
  onNextMonth,
  timeView = null,
  multiSelectView = null,
  onMultiSelectCommit,
  onSeeAllResults,
  seeAllBusy = false,
  busyProductId = null,
  fullWidth = false,
  onTimeChange,
  onTimeCommit,
  locationView = null,
  isReediting = false,
  onLocationQuery,
  onLocationMove,
  onLocationCommit,
  onLocationFocusChange,
  isFocused = false,
  optionsPosition = "below",
  mode,
}: AIAutocompleteDropdownProps) {
  // When `mode` is set, self-scope: add `magicx-aia` + `data-mode` to our own
  // root so the dropdown is styled without a `.magicx-aia` wrapper. When unset,
  // stay class-less and inherit from an ancestor (Tier 1 / a custom wrapper).
  const resolvedMode = useResolvedMode(mode);
  const selfScope = resolvedMode !== undefined;

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollArrowRef = useRef<HTMLButtonElement>(null);
  useScrollArrow(rootRef, scrollArrowRef);

  // Wheel/touch over the dropdown never scrolls the page behind it. A native
  // listener, not onWheel: React registers wheel/touch handlers as passive, so
  // their preventDefault is ignored.
  useEffect(() => {
    if (!rootRef.current) return;
    return containScroll(rootRef.current);
  }, []);

  // Visibility is computed from the CURRENT props and drives the opacity fade.
  const liveOptions = suggestions[0]?.options ?? [];
  const liveHasRealPills = Boolean(pills && pills.length > 0 && onPillClick);
  // Either half is enough to keep the panel up: products render with no
  // suggestions, suggestions render with no products.
  const liveHasProducts = Boolean(products && products.length > 0);
  // A time pill has no options by design — the wheel is its whole body.
  const liveHasTimeWheel = formatType === "time" && timeView != null;
  // A location pill has no options by design: the search field is its whole body.
  const liveHasLocationField = formatType === "location" && locationView != null;
  const isVisible =
    isOpen &&
    (liveOptions.length > 0 ||
      (showPills && liveHasRealPills) ||
      isLoading ||
      liveHasProducts ||
      liveHasTimeWheel ||
      liveHasLocationField);
  useViewportFit(rootRef, isVisible);
  // Every render: Done is sized to the widest option the panel now shows, and
  // the panel hugs its options.
  useIsoLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    fitMultiSelectDone(root, findMultiSelectDone(root));
    // The panel hugs its options (the core's panelHugWidth.ts).
    syncPanelHug(root);
  });

  // Freeze the content-driving values while the dropdown is open. When it
  // closes we render this frozen snapshot during the 400ms opacity fade, so the
  // whole populated dropdown fades out as one. Otherwise the pills/options
  // unmount the instant the underlying state empties (e.g. skipping the last
  // pill with →), leaving the always-present footer alone for a flash of a
  // footer-only "no options" box. Content is refreshed on the next open.
  const snapshot = {
    suggestions,
    activeIndex,
    pills,
    showPills,
    showSkipButton,
    showOptionIcons,
    showOptionImages,
    showOptionCounts,
    skipDisabled,
    activeSelected,
    isLoading,
    skeletonExiting,
    isInputEmpty,
    products,
    formatType,
    dateView,
    selectedDateIso,
    selectedDateRange,
    dateRangeStart,
    dateReferences,
    timeView,
    multiSelectView,
    locationView,
    isReediting,
    showsSeeAll: Boolean(onSeeAllResults),
  };
  const lastVisibleRef = useRef(snapshot);
  if (isVisible) lastVisibleRef.current = snapshot;
  const content = isVisible ? snapshot : lastVisibleRef.current;
  // Only the explicit language prop picks the words, as in the vanilla widget.
  const strings = uiStringsFor(language);

  const activeSuggestion = content.suggestions[0];
  const options = activeSuggestion?.options ?? [];
  const isOptionHighlighted =
    content.activeIndex >= 0 && Boolean(options[content.activeIndex]?.is_tappable);
  const shownPills = labelTraditionalAutocomplete(content.pills ?? [], strings.keepTyping);
  const hasRealPills = Boolean(shownPills.length > 0 && onPillClick);
  // Guarantee at least one option bar during loading — if the cached state
  // had no options, render the fallback skeleton bars regardless of whether
  // pills are present, so the dropdown never shows pills with an empty body.
  const showsRealPills = content.showPills && hasRealPills;
  const showsLoadingPills = content.showPills && !hasRealPills && content.isLoading;
  const showsPillBar = showsRealPills || showsLoadingPills;
  // The trailing "skip" button only makes sense next to a real, skippable
  // pill — the fallback skeleton bar has nothing to skip. Requires onSkip:
  // a Tier 2 consumer rendering the dropdown without wiring it gets no
  // dead button. Deliberately NOT gated on showPills: with pills rendered
  // elsewhere (pillPlacement "inline"/"hidden") the bar renders as a
  // skip-only row holding just the button. Hidden while the input is empty —
  // the footer hint doesn't advertise "→ to skip" until the user has typed,
  // so the pristine starting state stays free of the affordance too.
  const showsSkip =
    hasRealPills &&
    hasSkippablePill(shownPills) &&
    content.showSkipButton &&
    !content.isInputEmpty &&
    Boolean(onSkip);
  const activePillLabel = shownPills[0]?.text;
  // Exactly one body renders. `options` above already holds the visible
  // month's cells when this is a date — the core swapped them in its derive
  // layer — so the two are the same list drawn two different ways, and never
  // both at once (two elements answering to `#${id}-option-0` would break
  // keyboard commit).
  //
  // A calendar is withheld while a request is in flight. The options grid
  // draws its cached options as skeleton rows for that window, but a month of
  // day cells has no skeleton form worth drawing — and a live calendar over a
  // loading pill bar invites an answer against suggestions the response is
  // about to replace. The fallback bars stand in until it lands.
  const isDate = isCalendarFormat(content.formatType) && content.dateView != null;
  const showsOptions = options.length > 0 && !isDate;
  const showsDateGrid = options.length > 0 && isDate && !content.isLoading;
  // The time wheel and the location field are withheld while a request is in
  // flight, for the calendar's reasons above: each belongs to the pill the
  // response will confirm. Their pills have no options by design, so it is the
  // format — not the option count — that says they show.
  const showsTimeWheel =
    content.formatType === "time" && content.timeView != null && !content.isLoading;
  const showsLocationField =
    content.formatType === "location" && content.locationView != null && !content.isLoading;
  const showsFallbackSkeleton =
    content.isLoading && !showsOptions && !showsDateGrid && !showsTimeWheel && !showsLocationField;
  // `data-aia-has-products` below is the layout hook: the band the footer
  // rides up over only makes sense when the footer sits directly on the
  // scrolling option list, and appearance.css reads the attribute to zero it
  // at the source when a strip is in between.
  const stripProducts = content.products ?? [];

  // The open panel's height glide and question crossfade, shared with vanilla
  // and Angular (panelMorph.ts). Runs before paint after a commit that changes
  // what the panel shows; a highlight, caret or focus commit is left out, so it
  // never restarts a running glide (the core also skips unchanged content).
  const morphKey = panelMorphKey(showsRealPills ? shownPills : []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the content values are re-settle triggers, not reads
  useLayoutEffect(() => {
    if (!rootRef.current) return;
    settlePanelMorph(rootRef.current, morphKey, {
      visible: isVisible,
      anchorBottom: optionsPosition === "above",
    });
  }, [
    morphKey,
    isVisible,
    optionsPosition,
    content.suggestions,
    content.pills,
    content.isLoading,
    content.skeletonExiting,
    content.isInputEmpty,
    content.products,
    content.formatType,
    content.dateView,
    content.selectedDateIso,
    content.selectedDateRange,
    content.dateRangeStart,
    content.dateReferences,
    content.timeView,
    content.multiSelectView,
    content.locationView,
    content.showPills,
    content.showSkipButton,
    content.showOptionIcons,
    content.showOptionImages,
    content.showOptionCounts,
    content.showsSeeAll,
    // "list" restacks the product strip as full-width rows.
    productsLayout,
    // The words on show (skip, the loading line) change height with the language.
    language,
  ]);
  useEffect(() => {
    const el = rootRef.current;
    return () => {
      if (el) destroyPanelMorph(el);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      id={id}
      role="listbox"
      aria-multiselectable={Boolean(content.multiSelectView)}
      data-aia-dropdown=""
      data-options-position={optionsPosition}
      data-mode={resolvedMode}
      data-aia-loading={content.isLoading ? "" : undefined}
      data-aia-skeleton-exiting={content.skeletonExiting ? "" : undefined}
      data-aia-has-products={stripProducts.length > 0 ? "" : undefined}
      data-aia-full-width={fullWidth ? "" : undefined}
      className={`${selfScope ? "magicx-aia " : ""}${styles.dropdown} ${isVisible ? styles.visible : ""} ${className ?? ""}`}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Stack space="8px">
        {(showsPillBar || showsSkip) && (
          <Cluster noWrap className={styles.pillBar} data-aia-pillbar="">
            {/* The scroll + right-edge fade live on this wrapper (not the bar)
                so the skip button stays outside the masked region — pinned and
                fully opaque while overflowing pills fade under it. The
                data-aia-pill-scroll attribute is the public styling hook for
                the mask, since the module class hash isn't part of the API.
                Absent in a skip-only row (pills rendered elsewhere). */}
            {showsPillBar && (
              <span className={styles.pillScroll} data-aia-pill-scroll="">
                <PillList
                  pills={shownPills}
                  activePillIndex={0}
                  activeSelected={content.activeSelected}
                  onSelectPill={onPillClick ?? (() => {})}
                  rounded
                  loading={content.isLoading}
                />
              </span>
            )}
            {showsSkip && (
              <button
                type="button"
                tabIndex={-1}
                className={styles.skip}
                data-aia-skip=""
                disabled={content.isLoading || content.skipDisabled}
                aria-label={
                  activePillLabel ? `${strings.skipLabel} ${activePillLabel}` : strings.skipLabel
                }
                onClick={onSkip}
              >
                {strings.skip}
              </button>
            )}
          </Cluster>
        )}
        {showsOptions && (
          <SuggestionGrid
            options={options}
            activeIndex={content.activeIndex}
            onSelect={onSelect}
            onHighlight={onHighlight}
            onUnhighlight={onUnhighlight}
            listboxId={id}
            loading={content.isLoading}
            groupKey={
              activeSuggestion ? `${activeSuggestion.parameter} ${activeSuggestion.text}` : ""
            }
            optionsPosition={optionsPosition}
            showIcons={content.showOptionIcons}
            showImages={content.showOptionImages}
            showCounts={content.showOptionCounts}
            picked={content.multiSelectView?.picked}
          />
        )}
        {content.multiSelectView && (
          // biome-ignore lint/a11y/noStaticElementInteractions: Delegates clicks from the native button to preserve iOS taps.
          // biome-ignore lint/a11y/useKeyWithClickEvents: The native button generates keyboard clicks.
          <div
            data-aia-multi-actions=""
            onClick={(event) => {
              if (
                (event.target as HTMLElement).closest("[data-aia-multi-done]") &&
                !content.skipDisabled &&
                !content.isLoading
              )
                onMultiSelectCommit?.();
            }}
          >
            <button
              type="button"
              tabIndex={-1}
              disabled={true}
              data-aia-multi-done=""
              className={styles.multiDone}
              ref={(button) => {
                if (!button) return;
                button.disabled = true;
                void button.offsetHeight;
                button.disabled = content.skipDisabled || content.isLoading;
              }}
            >
              {strings.done}
            </button>
          </div>
        )}
        {showsDateGrid && content.dateView && (
          <DateGrid
            options={options}
            activeIndex={content.activeIndex}
            listboxId={id}
            view={content.dateView}
            selection={{
              selectedIso: content.selectedDateIso ?? null,
              selectedRange: content.selectedDateRange ?? null,
              rangeStart: content.dateRangeStart ?? null,
              floor: dateFloorFor(content.formatType, content.dateRangeStart),
              references: content.dateReferences ?? [],
            }}
            onSelect={onSelect}
            onHighlight={onHighlight}
            onUnhighlight={onUnhighlight}
            onPreviousMonth={onPreviousMonth ?? NOOP_MONTH}
            onNextMonth={onNextMonth ?? NOOP_MONTH}
          />
        )}
        {showsTimeWheel && content.timeView && (
          <TimeWheel
            view={content.timeView}
            label={strings.timeLabel}
            doneLabel={strings.done}
            // The press window after an answer, as for the option grid.
            interactive={!content.skipDisabled}
            onTimeChange={onTimeChange ?? NOOP_TIME_CHANGE}
            onTimeCommit={onTimeCommit ?? NOOP_TIME_COMMIT}
          />
        )}
        {showsLocationField && content.locationView && (
          <LocationField
            view={content.locationView}
            searchLabel={strings.locationSearch}
            noResultsLabel={strings.locationNoResults}
            useTypedLabel={strings.locationUseTyped}
            widgetFocused={isFocused && isVisible}
            reediting={content.isReediting}
            visible={isVisible}
            interactive={!content.skipDisabled}
            onQuery={onLocationQuery ?? NOOP_LOCATION_QUERY}
            onMove={onLocationMove ?? NOOP_LOCATION_MOVE}
            onCommit={onLocationCommit ?? NOOP_LOCATION_COMMIT}
            onFocusChange={onLocationFocusChange ?? NOOP_LOCATION_FOCUS}
          />
        )}
        {showsFallbackSkeleton && (
          <div className={styles.skeletonBars} data-aia-skeleton-bars="">
            {FALLBACK_SKELETON_BAR_WIDTHS.map((w) => (
              <span key={`bar-${w}`} className={styles.skeletonBar} style={{ width: w }} />
            ))}
          </div>
        )}
        <ProductStrip
          products={stripProducts}
          listboxId={id}
          onSelect={onProductSelect ?? NOOP_PRODUCT_SELECT}
          busyProductId={busyProductId}
          onAddToCart={onProductAddToCart}
          onFocusChange={onProductFocusChange}
          focusable={isVisible && !content.isLoading}
          loading={content.isLoading}
          layout={productsLayout}
          imageFallback={productImageFallback}
          showVendor={showProductVendor}
          strings={strings}
        />
        {content.showsSeeAll && (
          // Delegated from the native button, like Done: iOS keeps the tap.
          // The button is armed only after it is laid out, so a response
          // landing mid-tap never cancels a tap elsewhere.
          // biome-ignore lint/a11y/noStaticElementInteractions: Delegates clicks from the native button to preserve iOS taps.
          // biome-ignore lint/a11y/useKeyWithClickEvents: The native button generates keyboard clicks.
          <div
            className={styles.seeAllRow}
            data-aia-see-all=""
            onClick={(event) => {
              if (!(event.target as HTMLElement).closest("[data-aia-see-all-button]")) return;
              // The panel sits inside the widget: a click bubbling on would read
              // as a click on the input and reopen what the submit just closed.
              event.stopPropagation();
              // A submit in progress: this press is the same submit again.
              if (content.isLoading || seeAllBusy) return;
              onSeeAllResults?.();
            }}
          >
            <button
              type="button"
              tabIndex={-1}
              disabled={true}
              data-aia-see-all-button=""
              data-aia-see-all-state={seeAllBusy ? "busy" : undefined}
              aria-busy={seeAllBusy ? true : undefined}
              className={styles.seeAll}
              ref={(button) => {
                if (!button) return;
                button.disabled = true;
                void button.offsetHeight;
                button.disabled = content.isLoading;
              }}
            >
              {strings.seeAllResults}
            </button>
          </div>
        )}
        <DropdownFooter
          isOptionHighlighted={isOptionHighlighted}
          isInputEmpty={content.isInputEmpty}
          strings={strings}
        />
      </Stack>
      {/* "More below" arrow — an overlay on the panel, not a section of the
          stack. Shown/positioned by the core's controller (useScrollArrow);
          markup mirrors vanilla's createScrollArrowButton. */}
      <button
        ref={scrollArrowRef}
        type="button"
        tabIndex={-1}
        className={styles.scrollArrow}
        data-aia-scroll-arrow=""
        aria-label={strings.scrollArrow}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 16 16"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M4 6.5 8 10.5l4-4" />
        </svg>
      </button>
    </div>
  );
}
