import { selectedIsoFromText } from "./dateGrid";
import { type DateRange, orderedRange, selectedRangeFor } from "./dateRange";
import { type FormatType, isCalendarFormat } from "./formatType";

/**
 * What a calendar paints as answered.
 *
 * Three fields rather than one because they answer three different questions,
 * and a range picker shows two of them at once: what is already committed
 * (`selectedIso` for a day, `selectedRange` for a span) and what the user is
 * half-way through picking (`rangeStart`). {@link visibleDateRange} folds the
 * last two into the span actually drawn.
 */
export interface DateSelection {
  /** `YYYY-MM-DD` a re-edited single-date param already holds, or null. */
  selectedIso: string | null;
  /** Both ends of a re-edited range param, or null. */
  selectedRange: DateRange | null;
  /**
   * The first end of a range being picked right now, or the known start of the
   * range whose end a single-date question asks. Null otherwise.
   */
  rangeStart: string | null;
  /**
   * The earliest day a single-date question takes, or null. Set while the
   * question asks the end of a range whose start is already known: days before
   * it are dimmed and, unlike a day gone by, cannot be picked.
   */
  floor?: string | null;
  /**
   * Days other date answers already hold (the pickup day while the return day
   * is asked), boxed for reference. They mark nothing as answered and stay
   * pickable.
   */
  references?: readonly string[];
}

const NOTHING_SELECTED: DateSelection = {
  selectedIso: null,
  selectedRange: null,
  rangeStart: null,
};

/**
 * The calendar's selection, read off core state.
 *
 * Every package's dropdown needs exactly this, and computing it four times
 * over — vanilla Tier 1, vanilla Tier 2, the React hook, the Angular
 * controller — is how the four copies would come to disagree about which cells
 * a re-edited range fills. Typed structurally so each of them can hand it the
 * state object it already has.
 */
export function dateSelectionFor(state: {
  activeFormatType: FormatType;
  editingIdentified: { iso: string | null; isoEnd: string | null } | null;
  editingParam: { text: string; metadata?: Record<string, unknown> } | null;
  dateRangeStart: string | null;
  dateFloor?: string | null;
  dateReferences?: readonly string[];
}): DateSelection {
  // Nothing below is meaningful for a pill answered from a list, and skipping
  // it keeps a plain option whose text happens to read like a span ("Q1 - Q2")
  // from being parsed as one on every render.
  if (!isCalendarFormat(state.activeFormatType)) return NOTHING_SELECTED;

  const identified = state.editingIdentified;
  if (identified) {
    const { iso, isoEnd } = identified;
    return {
      selectedIso: isoEnd ? null : iso,
      selectedRange: iso && isoEnd ? orderedRange(iso, isoEnd) : null,
      rangeStart: state.dateRangeStart,
      references: state.dateReferences ?? [],
    };
  }

  const selectedRange = selectedRangeFor(state.editingParam);
  return {
    // A committed span and a committed day are mutually exclusive readings of
    // the same text, and the span is the more specific one — so a range never
    // also reports its start as a single selected date.
    selectedIso: selectedRange ? null : selectedIsoFromText(state.editingParam?.text),
    selectedRange,
    // The known start of the range whose end is being asked reads as the start
    // of the span, exactly as a first tap of a range picker does.
    rangeStart: state.dateRangeStart ?? state.dateFloor ?? null,
    floor: state.dateFloor ?? null,
    references: state.dateReferences ?? [],
  };
}

/**
 * The span the calendar should paint right now.
 *
 * While a first end is pending, that is the live span between it and whatever
 * the user is pointing at — the preview every range picker shows, which is also
 * what tells them the first tap registered. Otherwise it is the answer already
 * committed, if there is one.
 */
export function visibleDateRange(args: {
  pendingStart: string | null;
  highlightedIso: string | null;
  selected: DateRange | null;
  /** The earliest day the question takes: a highlight before it previews nothing. */
  floor?: string | null;
}): DateRange | null {
  // A day before the floor cannot be picked, so it must not read as an end of the span.
  const highlighted =
    args.floor != null && args.highlightedIso != null && args.highlightedIso < args.floor
      ? null
      : args.highlightedIso;
  if (args.pendingStart) {
    return orderedRange(args.pendingStart, highlighted ?? args.pendingStart);
  }
  return args.selected;
}

/**
 * How one cell renders against the current selection: filled at either end of
 * the span, banded in between, boxed for reference when another answer holds
 * the day and it is neither.
 *
 * Shared by all three packages' calendars so a range can't be painted three
 * subtly different ways. `selectedIso` is the single-date answer, which is
 * mutually exclusive with `range` in practice but costs nothing to fold in
 * here — it keeps every cell's appearance one function call at every call site.
 */
export function dateCellMarks(
  iso: string | null,
  args: {
    selectedIso: string | null;
    range: DateRange | null;
    references?: readonly string[];
  },
): { selected: boolean; inRange: boolean; reference: boolean } {
  if (iso == null) return { selected: false, inRange: false, reference: false };
  const { selectedIso, range } = args;
  const selected =
    iso === selectedIso || (range != null && (iso === range.start || iso === range.end));
  const inRange = range != null && iso > range.start && iso < range.end;
  const reference = !selected && !inRange && (args.references?.includes(iso) ?? false);
  return { selected, inRange, reference };
}

/**
 * Whether a day is dimmed: one already gone by, or one before the earliest day
 * the question takes. A day gone by stays pickable. A day before the floor does
 * not: the core takes no pick of it.
 */
export function isDimmedDay(iso: string | null, today: string, floor?: string | null): boolean {
  if (iso == null) return false;
  return iso < today || (floor != null && iso < floor);
}

/**
 * The earliest day a calendar takes, or null, from the fields a dropdown is
 * handed. A single-date calendar is given a range start only while it asks that
 * range's end, so there the start is its floor. Every dropdown passes the
 * selection on as separate fields and builds it again beside its calendar,
 * which is why this is derived from those fields.
 */
export function dateFloorFor(
  formatType: FormatType | undefined,
  rangeStart: string | null | undefined,
): string | null {
  return formatType === "date" ? (rangeStart ?? null) : null;
}
