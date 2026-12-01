import {
  cellDay,
  cellIso,
  type DateMonthView,
  type DateSelection,
  dateCellMarks,
  isDimmedDay,
  isoDate,
  monthLabel,
  type SuggestionOption,
  visibleDateRange,
  WEEKDAY_LABELS,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { useState } from "react";
import styles from "./DateGrid.module.css";

/**
 * Stable keys for the weekday row. The labels themselves repeat ("S", "T"), so
 * they can't key the list, and the index can't either without tripping
 * `noArrayIndexKey` — the row is static and never reorders, but the linter has
 * no way to know that.
 */
const WEEKDAY_KEYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export interface DateGridProps {
  /** The visible month's cells. These ARE `filteredOptions` — see `buildDateOptions`. */
  options: SuggestionOption[];
  activeIndex: number;
  listboxId: string;
  view: DateMonthView;
  /** What the calendar paints as answered — see the core's `dateSelectionFor`. */
  selection: DateSelection;
  onSelect: (option: SuggestionOption) => void;
  onHighlight: (index: number) => void;
  /** The pointer left cell `index` — see AIAutocompleteDropdownProps.onUnhighlight. */
  onUnhighlight?: (index: number) => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
}

/**
 * The dropdown's calendar body, rendered in place of the options grid when the
 * active parameter is a date. React analogue of vanilla's `renderDateGrid`.
 *
 * The cells carry the same `${listboxId}-option-${i}` ids, `role="option"` and
 * `aria-selected` the options grid emits, and that is load-bearing rather than
 * cosmetic: the keyboard controller lives in the vanilla core for all three
 * packages, navigates by index into `filteredOptions`, and commits by clicking
 * `#${listboxId}-option-${i}`. `getEffectiveColumns` also measures the live
 * `grid-template-columns` of option-0's parent, which is why the 7 columns sit
 * on the cell container itself and not on an ancestor.
 */
export function DateGrid({
  options,
  activeIndex,
  listboxId,
  view,
  selection,
  onSelect,
  onHighlight,
  onUnhighlight,
  onPreviousMonth,
  onNextMonth,
}: DateGridProps) {
  const today = isoDate(new Date());
  // While a start is pending, the span runs to whatever cell is highlighted —
  // the hover/arrow preview that tells the user the first tap registered.
  const range = visibleDateRange({
    pendingStart: selection.rangeStart,
    highlightedIso: cellIso(options[activeIndex]),
    selected: selection.selectedRange,
    floor: selection.floor,
  });

  return (
    <div className={styles.datepicker} data-aia-datepicker="">
      <div className={styles.header}>
        <button
          type="button"
          // Out of the tab order for the same reason the skip button is: Tab is
          // already bound to walking the dropdown's options.
          tabIndex={-1}
          className={styles.nav}
          data-aia-date-prev=""
          aria-label="Previous month"
          // Keeps the input focused, which the visibility gate depends on.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onPreviousMonth}
        >
          ‹
        </button>
        <span className={styles.month} data-aia-date-month="" aria-live="polite">
          {monthLabel(view)}
        </span>
        <button
          type="button"
          tabIndex={-1}
          className={styles.nav}
          data-aia-date-next=""
          aria-label="Next month"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onNextMonth}
        >
          ›
        </button>
      </div>

      {/* Decorative: each cell announces its own full date, so repeating the
          column letters to AT adds noise — and the duplicate T/S would be
          meaningless read aloud anyway. */}
      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAY_LABELS.map((label, i) => (
          <span key={WEEKDAY_KEYS[i]} className={styles.weekday}>
            {label}
          </span>
        ))}
      </div>

      <div className={styles.grid} data-aia-date-grid="">
        {options.map((option, i) => (
          <DateCell
            // Padding cells have no date of their own, so they key off position.
            key={cellIso(option) ?? `pad-${i}`}
            option={option}
            id={`${listboxId}-option-${i}`}
            index={i}
            isHighlighted={i === activeIndex && option.is_tappable}
            isToday={cellIso(option) === today}
            isPast={isDimmedDay(cellIso(option), today, selection.floor)}
            marks={dateCellMarks(cellIso(option), {
              selectedIso: selection.selectedIso,
              range,
              references: selection.references,
            })}
            onSelect={onSelect}
            onHighlight={onHighlight}
            onUnhighlight={onUnhighlight}
          />
        ))}
      </div>
    </div>
  );
}

interface DateCellProps {
  option: SuggestionOption;
  id: string;
  index: number;
  isHighlighted: boolean;
  isToday: boolean;
  /** Before today, or before the earliest day the question takes: rendered dimmed. A day gone by stays pickable. A day before the earliest one does not. */
  isPast: boolean;
  /** Filled at either end of a picked span (or on the one picked day), banded in between. */
  marks: { selected: boolean; inRange: boolean; reference: boolean };
  onSelect: (option: SuggestionOption) => void;
  onHighlight: (index: number) => void;
  onUnhighlight?: (index: number) => void;
}

function DateCell({
  option,
  id,
  index,
  isHighlighted,
  isToday,
  isPast,
  marks,
  onSelect,
  onHighlight,
  onUnhighlight,
}: DateCellProps) {
  const [pressed, setPressed] = useState(false);
  const day = cellDay(option);

  if (day == null) {
    // Padding for the days before the 1st / after the last. Non-tappable, so
    // arrow navigation skips it; hidden from AT so the month reads as its own
    // days and nothing else.
    return (
      <div
        id={id}
        role="option"
        data-aia-option=""
        data-aia-date-cell=""
        aria-hidden="true"
        aria-selected={false}
        tabIndex={-1}
        className={`${styles.cell} ${styles.blank}`}
      />
    );
  }

  const handleSelect = () => {
    setPressed(true);
    onSelect(option);
    setTimeout(() => setPressed(false), 170);
  };

  const className = [
    styles.cell,
    styles.day,
    isPast ? styles.past : "",
    isHighlighted ? styles.highlighted : "",
    isToday ? styles.today : "",
    marks.inRange ? styles.inRange : "",
    marks.selected ? styles.selected : "",
    marks.reference ? styles.reference : "",
    pressed ? styles.pressed : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      id={id}
      role="option"
      data-aia-option=""
      data-aia-date-cell=""
      aria-selected={isHighlighted}
      // The cell paints the day number; `option.text` is the full committed
      // value ("March 23 2026") and is what AT should announce, since that is
      // what selecting it puts in the input.
      aria-label={option.text}
      tabIndex={0}
      className={className}
      onClick={handleSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSelect();
        }
      }}
      onMouseEnter={() => onHighlight(index)}
      // The hover highlight ends with the hover — see SuggestionItem.
      onMouseLeave={onUnhighlight ? () => onUnhighlight(index) : undefined}
    >
      <span className={styles.number}>{day}</span>
    </div>
  );
}
