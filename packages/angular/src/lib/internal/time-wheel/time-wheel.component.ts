import { CommonModule } from "@angular/common";
import {
  type AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  EventEmitter,
  Input,
  type OnDestroy,
  Output,
  type QueryList,
  ViewChildren,
  ViewEncapsulation,
} from "@angular/core";
import {
  formatTime,
  TIME_WHEEL_COLUMNS,
  TIME_WHEEL_ROW_HEIGHT,
  type TimeView,
  type TimeWheelColumn,
  type TimeWheelRow,
  timeWheelIndex,
  timeWheelIndexFromScroll,
  timeWheelRows,
  withTimeWheelIndex,
} from "@magicx-eng/ai-autocomplete-vanilla";

/** How long a column's scroll must be still before the row it rests on counts. */
const SCROLL_SETTLE_MS = 120;

/**
 * Per-column scroll bookkeeping. `syncedTop` is the offset this component last
 * scrolled the column to itself, so the scroll event that echoes it is not
 * mistaken for the user turning the wheel; `settle` is the pending read of a
 * scroll the user is still making.
 */
interface ColumnScroll {
  syncedTop: number | null;
  settle: ReturnType<typeof setTimeout> | null;
}

/**
 * The dropdown's time body, rendered in place of the options grid when the
 * active parameter is a time. Angular analogue of vanilla's `renderTimeWheel`
 * and React's `<TimeWheel>`: three wheels — hour, minutes in fives, AM/PM —
 * whose top rows read as the time, and a Done button.
 *
 * The wheels hold no time of their own. `view.minutes` is the time; turning a
 * wheel emits the new time and the next render scrolls every wheel to it. That
 * is what lets the keyboard (ArrowUp/ArrowDown in the input, handled by the
 * core) and the pointer move the same time.
 *
 * @internal
 */
@Component({
  selector: "aia-time-wheel",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./time-wheel.component.html",
  styleUrls: ["./time-wheel.component.css"],
})
export class TimeWheelComponent implements AfterViewChecked, OnDestroy {
  /** The core's `timeView`: the time on the wheels' top rows. */
  @Input() view: TimeView | null = null;
  /** Accessible name for the wheel ("Time"). */
  @Input() label = "";
  /** Text of the button that answers with the time ("Done"). */
  @Input() doneLabel = "";
  /**
   * False for the press window after an answer: the answered pill's wheel is
   * still on screen and must not take a second answer.
   */
  @Input() interactive = true;

  /** The user turned a wheel; the value is the whole new time. Commits nothing. */
  @Output() readonly timeChange = new EventEmitter<number>();
  /** Done — answer the pill with the time on the wheels. */
  @Output() readonly commit = new EventEmitter<void>();

  @ViewChildren("wheelColumn") wheelColumns?: QueryList<ElementRef<HTMLElement>>;

  readonly columns = TIME_WHEEL_COLUMNS;

  private readonly scroll = new Map<TimeWheelColumn, ColumnScroll>();

  get valueLabel(): string {
    return this.view ? formatTime(this.view.minutes) : "";
  }

  rowsOf(column: TimeWheelColumn): readonly TimeWheelRow[] {
    return timeWheelRows(column);
  }

  indexOf(column: TimeWheelColumn): number {
    return this.view ? timeWheelIndex(column, this.view.minutes) : -1;
  }

  /** Scroll each wheel so its chosen row is on top. Idempotent, so cheap to run on every check. */
  ngAfterViewChecked(): void {
    if (!this.view || !this.wheelColumns) return;
    for (const ref of this.wheelColumns) {
      const el = ref.nativeElement;
      const column = el.getAttribute("data-aia-time-column") as TimeWheelColumn;
      const state = this.scrollStateOf(column);
      // Never yank a wheel the user is still turning: their scroll settles
      // into a time of its own.
      if (state.settle) continue;
      const top = timeWheelIndex(column, this.view.minutes) * TIME_WHEEL_ROW_HEIGHT;
      if (Math.abs(el.scrollTop - top) < 1) continue;
      state.syncedTop = top;
      el.scrollTop = top;
    }
  }

  ngOnDestroy(): void {
    for (const state of this.scroll.values()) {
      if (state.settle) clearTimeout(state.settle);
    }
  }

  onClick(event: MouseEvent): void {
    if (!this.interactive || !this.view) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-aia-time-done]")) {
      this.commit.emit();
      return;
    }
    const row = target?.closest<HTMLElement>("[data-aia-time-row]");
    const column = row?.getAttribute("data-aia-time-column") as TimeWheelColumn | null;
    if (!row || !column) return;
    const index = Number(row.getAttribute("data-aia-index"));
    this.timeChange.emit(withTimeWheelIndex(column, this.view.minutes, index));
  }

  onScroll(column: TimeWheelColumn, event: Event): void {
    const el = event.target as HTMLElement;
    const state = this.scrollStateOf(column);
    if (state.syncedTop != null && Math.abs(el.scrollTop - state.syncedTop) < 1) {
      state.syncedTop = null;
      return;
    }
    state.syncedTop = null;
    if (state.settle) clearTimeout(state.settle);
    state.settle = setTimeout(() => this.settle(column, el), SCROLL_SETTLE_MS);
  }

  /** Keeps the input focused, which the dropdown's visibility gate depends on. */
  preventBlur(event: MouseEvent): void {
    event.preventDefault();
  }

  trackByColumn = (_: number, column: TimeWheelColumn): string => column;
  trackByRow = (_: number, row: TimeWheelRow): string => row.label;

  private settle(column: TimeWheelColumn, el: HTMLElement): void {
    this.scrollStateOf(column).settle = null;
    if (!this.interactive || !this.view) return;
    const index = timeWheelIndexFromScroll(column, el.scrollTop);
    if (index === timeWheelIndex(column, this.view.minutes)) return;
    this.timeChange.emit(withTimeWheelIndex(column, this.view.minutes, index));
  }

  private scrollStateOf(column: TimeWheelColumn): ColumnScroll {
    let state = this.scroll.get(column);
    if (!state) {
      state = { syncedTop: null, settle: null };
      this.scroll.set(column, state);
    }
    return state;
  }
}
