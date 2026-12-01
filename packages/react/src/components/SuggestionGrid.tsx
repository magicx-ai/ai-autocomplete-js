import {
  isOptionsGridMobileViewport,
  measureOptionsGrid,
  needsOptionsGridMeasurement,
  OPTIONS_GRID_MOBILE_QUERY,
  type OptionsGridPlan,
  optionEnterDelayMs,
  optionsShowLeadingVisuals,
  planOptionsGrid,
  pointerMayHighlight,
  releasePanelHug,
  type SelectOptionOptions,
  sameOptionRows,
  syncHighlightScroll,
  syncPanelHug,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Grid } from "../layout/Grid";
import type { SuggestionOption } from "../types";
import { SuggestionItem } from "./SuggestionItem";

/**
 * Tracks the phone-width breakpoint the options grid switches on. The core
 * owns the query itself (and the vanilla/Angular grids watch the same one) so
 * the three packages can't drift onto different breakpoints.
 */
function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(isOptionsGridMobileViewport);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(OPTIONS_GRID_MOBILE_QUERY);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isMobile;
}

interface SuggestionGridProps {
  options: SuggestionOption[];
  picked?: string[];
  activeIndex: number;
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  onHighlight: (index: number) => void;
  /** The pointer left option `index` — see AIAutocompleteDropdownProps.onUnhighlight. */
  onUnhighlight?: (index: number) => void;
  listboxId: string;
  loading?: boolean;
  /**
   * Identity of the suggestion these options belong to. When it changes the
   * grid scrolls back to the top, so the next parameter's options are read
   * from the first one instead of from the previous list's scroll offset.
   */
  groupKey?: string;
  /**
   * Which side of the input the dropdown opens on. The rows' entrance starts
   * from the input's side outward, so "above" reverses the order.
   */
  optionsPosition?: "above" | "below";
  /** Whether rows draw their `icon_svg` before the text. Default: true. */
  showIcons?: boolean;
  /** Whether rows draw their `image_url` as a thumbnail before the text. Default: true. */
  showImages?: boolean;
  /** Whether rows show their `item_count` at the trailing edge. Default: true. */
  showCounts?: boolean;
}

/**
 * The dropdown's option grid: a thin wrapper that lays `SuggestionItem`s out
 * with the `Grid` layout primitive. `Grid` owns the auto-fit columns and the
 * capped-height scroll, so this component only wires each option to its
 * highlight/select handlers and listbox-scoped id.
 */
export function SuggestionGrid({
  options,
  activeIndex,
  picked,
  onSelect,
  onHighlight,
  onUnhighlight,
  listboxId,
  loading,
  groupKey = "",
  optionsPosition = "below",
  showIcons = true,
  showImages = true,
  showCounts = true,
}: SuggestionGridProps) {
  const isMobile = useIsMobile();
  const gridEl = useRef<HTMLDivElement | null>(null);
  // Two-pass: the first render lays out the measurement-free baseline (one
  // column), then the layout effect measures the rendered rows and upgrades to
  // the two-column plan when they provably fit — same policy as the vanilla
  // and Angular grids, all through `planOptionsGrid`. activeIndex is
  // deliberately not a dependency: highlighting can't change the plan, and
  // measuring clones every row and forces a layout. The needs-measurement gate
  // skips that cost entirely whenever the plan would ignore the result
  // (mobile, fewer than five options). jsdom measures every row at 0, so the
  // upgrade never fires in tests — the fit decision is asserted in the core's
  // own suite.
  const [measuredPlan, setMeasuredPlan] = useState<OptionsGridPlan | null>(null);
  // The rows the current plan was measured from. A skeleton mirroring them
  // keeps that plan — see `sameOptionRows`.
  const measuredRows = useRef<SuggestionOption[] | null>(null);
  useLayoutEffect(() => {
    if (loading && sameOptionRows(measuredRows.current, options)) return;
    measuredRows.current = loading ? null : options;
    const el = gridEl.current;
    const shouldMeasure = el && !loading && needsOptionsGridMeasurement(options.length, isMobile);
    // Measure at the panel's full width; the dropdown hugs it again after.
    const panel = el?.closest<HTMLElement>("[data-aia-dropdown]");
    if (shouldMeasure && panel) releasePanelHug(panel);
    const measured = shouldMeasure ? measureOptionsGrid(el) : null;
    setMeasuredPlan(
      measured
        ? planOptionsGrid(options.length, isMobile, measured.rowWidths, measured.gridWidth)
        : null,
    );
  }, [options, isMobile, loading]);
  const plan = measuredPlan ?? planOptionsGrid(options.length, isMobile, null, null);
  // A new column plan or a mobile flip renders only here (the dropdown does not
  // re-render with it), so the hug is fitted again once the grid carries the plan's columns.
  // biome-ignore lint/correctness/useExhaustiveDependencies: plan.template and isMobile are the re-fit triggers, not reads
  useLayoutEffect(() => {
    const panel = gridEl.current?.closest<HTMLElement>("[data-aia-dropdown]");
    if (panel) syncPanelHug(panel);
  }, [plan.template, isMobile]);
  // A highlight the keyboard moved brings its row into view; one the pointer
  // set does not (the hover handlers below say which, through
  // `pointerMayHighlight`). Declared after the Grid child, whose own layout
  // effect resets the scroll for a new group first. Skeleton rows show none.
  const shownIndex = loading ? -1 : activeIndex;
  useLayoutEffect(() => {
    if (gridEl.current) syncHighlightScroll(gridEl.current, shownIndex);
  }, [shownIndex]);
  // Icons and pictures are all-or-nothing across the list — no single row can
  // decide its own (see `optionsShowLeadingVisuals`).
  const leadingVisuals = optionsShowLeadingVisuals(options, showIcons, showImages);
  return (
    <Grid
      min="250px"
      max="1fr"
      gap="0"
      scroll
      scrollResetKey={groupKey}
      template={plan.template}
      maxHeight={plan.maxHeight}
      innerRef={(el) => {
        gridEl.current = el;
      }}
      // Read by the scroll arrow to tell a new set of options (rising in)
      // from the same set re-rendered.
      data-aia-group={groupKey}
    >
      {options.map((option, i) => (
        <SuggestionItem
          // The group is part of the key: a new suggestion's options are new
          // rows and get the entrance animation even when one spells the same
          // as a row already on screen. The parameter is part of it too: a
          // smart suggestion offers one text under several parameters
          // ("Shoes" under Women type and Men type), each a row of its own.
          key={`${groupKey}\0${option.parameter ?? ""}\0${option.text}`}
          option={option}
          isHighlighted={i === activeIndex}
          checked={picked ? picked.includes(option.text) : undefined}
          onSelect={onSelect}
          onHighlight={(event) => {
            if (pointerMayHighlight(gridEl.current, i, event)) onHighlight(i);
          }}
          onUnhighlight={
            onUnhighlight
              ? (event) => {
                  if (pointerMayHighlight(gridEl.current, -1, event)) onUnhighlight(i);
                }
              : undefined
          }
          id={`${listboxId}-option-${i}`}
          loading={loading}
          showIcon={showIcons && leadingVisuals}
          showImage={showImages && leadingVisuals}
          showCount={showCounts}
          scrollHint={!loading && plan.scrollHintIndices.includes(i)}
          // Skeleton rows fade in together — they're placeholders, not content.
          enterDelayMs={
            loading ? 0 : optionEnterDelayMs(i, plan.cols, options.length, optionsPosition)
          }
        />
      ))}
    </Grid>
  );
}
