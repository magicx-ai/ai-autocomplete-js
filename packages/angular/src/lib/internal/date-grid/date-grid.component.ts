import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import {
  cellDay,
  cellIso,
  type DateMonthView,
  type DateRange,
  type DateSelection,
  dateCellMarks,
  isDimmedDay,
  isoDate,
  monthLabel,
  type SuggestionOption,
  visibleDateRange,
  WEEKDAY_LABELS,
} from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * The dropdown's calendar body, rendered in place of the options grid when the
 * active parameter is a date. Angular analogue of vanilla's `renderDateGrid`
 * and React's `<DateGrid>`.
 *
 * The cells carry the same `${listboxId}-option-${i}` ids, `role="option"` and
 * `aria-selected` the options grid emits, and that is load-bearing rather than
 * cosmetic: the keyboard controller lives in the vanilla core for all three
 * packages, navigates by index into `filteredOptions`, and commits by clicking
 * `#${listboxId}-option-${i}`. `getEffectiveColumns` also measures the live
 * `grid-template-columns` of option-0's parent, which is why the 7 columns sit
 * on the cell container itself and not on an ancestor.
 *
 * @internal
 */
@Component({
  selector: "aia-date-grid",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./date-grid.component.html",
  styleUrls: ["./date-grid.component.css"],
})
export class DateGridComponent {
  /** The visible month's cells. These ARE `filteredOptions` — see `buildDateOptions`. */
  @Input() options: SuggestionOption[] = [];
  @Input() activeIndex = -1;
  @Input() listboxId = "";
  @Input() view: DateMonthView | null = null;
  /** What the calendar paints as answered — see the core's `dateSelectionFor`. */
  @Input() selection: DateSelection = { selectedIso: null, selectedRange: null, rangeStart: null };

  @Output() readonly select = new EventEmitter<SuggestionOption>();
  @Output() readonly highlight = new EventEmitter<number>();

  /** The pointer left cell `index` — the dropdown clears a highlight still on it. */
  @Output() readonly unhighlight = new EventEmitter<number>();
  @Output() readonly previousMonth = new EventEmitter<void>();
  @Output() readonly nextMonth = new EventEmitter<void>();

  readonly weekdays = WEEKDAY_LABELS;

  /** Index of the cell showing a 170ms press animation, or -1. */
  pressedIndex = -1;

  get monthLabel(): string {
    return this.view ? monthLabel(this.view) : "";
  }

  dayOf(option: SuggestionOption): number | null {
    return cellDay(option);
  }

  isToday(option: SuggestionOption): boolean {
    return cellIso(option) === isoDate(new Date());
  }

  /** Before today, or before the earliest day the question takes: rendered dimmed. A day gone by stays pickable. A day before the earliest one does not. */
  isPast(option: SuggestionOption): boolean {
    // ISO strings order the same way the dates they name do.
    return isDimmedDay(cellIso(option), isoDate(new Date()), this.selection.floor);
  }

  isSelected(option: SuggestionOption): boolean {
    return dateCellMarks(cellIso(option), {
      selectedIso: this.selection.selectedIso,
      range: this.paintedRange,
    }).selected;
  }

  /** Between the two ends of the painted span — banded, not filled. */
  isInRange(option: SuggestionOption): boolean {
    return dateCellMarks(cellIso(option), {
      selectedIso: this.selection.selectedIso,
      range: this.paintedRange,
    }).inRange;
  }

  /** A day another answer already holds: boxed for reference, still pickable. */
  isReference(option: SuggestionOption): boolean {
    return dateCellMarks(cellIso(option), {
      selectedIso: this.selection.selectedIso,
      range: this.paintedRange,
      references: this.selection.references,
    }).reference;
  }

  /**
   * While a start is pending, the span runs to whatever cell is highlighted —
   * the hover/arrow preview that tells the user the first tap registered.
   *
   * A getter rather than a cached field: `OnPush` re-runs the template's
   * bindings whenever `options`, `activeIndex` or `selection` changes, and each
   * of those changes this answer.
   */
  private get paintedRange(): DateRange | null {
    return visibleDateRange({
      pendingStart: this.selection.rangeStart,
      highlightedIso: cellIso(this.options[this.activeIndex]),
      selected: this.selection.selectedRange,
      floor: this.selection.floor,
    });
  }

  onSelect(option: SuggestionOption, index: number): void {
    this.pressedIndex = index;
    this.select.emit(option);
    setTimeout(() => {
      this.pressedIndex = -1;
    }, 170);
  }

  onKeyDown(event: KeyboardEvent, option: SuggestionOption, index: number): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.onSelect(option, index);
    }
  }

  /** Keeps the input focused, which the dropdown's visibility gate depends on. */
  preventBlur(event: MouseEvent): void {
    event.preventDefault();
  }

  // Padding cells have no date of their own, so they key off position.
  trackByCell = (index: number, option: SuggestionOption): string =>
    cellIso(option) ?? `pad-${index}`;
}
