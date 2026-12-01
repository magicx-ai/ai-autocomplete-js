import {
  formatTime,
  TIME_WHEEL_COLUMNS,
  TIME_WHEEL_ROW_HEIGHT,
  type TimeView,
  type TimeWheelColumn,
  timeWheelIndex,
  timeWheelIndexFromScroll,
  timeWheelRows,
  withTimeWheelIndex,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import styles from "./TimeWheel.module.css";

/** How long a column's scroll must be still before the row it rests on counts. */
const SCROLL_SETTLE_MS = 120;

export interface TimeWheelProps {
  /** The core's `timeView`: the time on the wheels' top rows. */
  view: TimeView;
  /** Accessible name for the wheel ("Time"). */
  label: string;
  /** Text of the button that answers with the time ("Done"). */
  doneLabel: string;
  /**
   * False for the press window after an answer: the answered pill's wheel is
   * still on screen and must not take a second answer.
   */
  interactive?: boolean;
  /** The user turned a wheel; `minutes` is the whole new time. Commits nothing. */
  onTimeChange: (minutes: number) => void;
  /** Done — answer the pill with the time on the wheels. */
  onTimeCommit: () => void;
}

/**
 * The dropdown's time body, rendered in place of the options grid when the
 * active parameter is a time. React analogue of vanilla's `renderTimeWheel`:
 * three wheels — hour, minutes in fives, AM/PM — whose top rows read as the
 * time, and a Done button.
 *
 * The wheels hold no time of their own. `view.minutes` is the time; turning a
 * wheel reports the new time and the next render scrolls every wheel to it.
 * That is what lets the keyboard (ArrowUp/ArrowDown in the input, handled by
 * the core) and the pointer move the same time.
 */
export function TimeWheel({
  view,
  label,
  doneLabel,
  interactive = true,
  onTimeChange,
  onTimeCommit,
}: TimeWheelProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a <fieldset> groups form controls; this groups a pointer widget the input drives, and would bring a fieldset's default chrome into the three copies of this stylesheet.
    <div
      className={styles.timeWheel}
      data-aia-time-wheel=""
      role="group"
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
    >
      {/* The wheels are a pointer surface; keyboard users move the time from
          the input. So the columns are hidden from AT and the time is
          announced from here instead. */}
      <span className={styles.value} data-aia-time-value="" aria-live="polite">
        {formatTime(view.minutes)}
      </span>
      <div className={styles.columns} aria-hidden="true">
        <div className={styles.band} />
        {TIME_WHEEL_COLUMNS.map((column) => (
          <Fragment key={column}>
            {column === "minute" && <span className={styles.separator}>:</span>}
            <WheelColumn
              column={column}
              minutes={view.minutes}
              interactive={interactive}
              onTimeChange={onTimeChange}
            />
          </Fragment>
        ))}
      </div>
      <button
        type="button"
        // Out of the tab order, as the calendar's buttons are: Tab is bound to
        // the dropdown, and Enter in the input already commits a moved wheel.
        tabIndex={-1}
        className={styles.done}
        data-aia-time-done=""
        onClick={() => {
          if (interactive) onTimeCommit();
        }}
      >
        {doneLabel}
      </button>
    </div>
  );
}

interface WheelColumnProps {
  column: TimeWheelColumn;
  minutes: number;
  interactive: boolean;
  onTimeChange: (minutes: number) => void;
}

function WheelColumn({ column, minutes, interactive, onTimeChange }: WheelColumnProps) {
  const ref = useRef<HTMLDivElement>(null);
  // The offset this component last scrolled to itself, so the scroll event
  // that echoes it isn't mistaken for the user turning the wheel.
  const syncedTop = useRef<number | null>(null);
  // The pending read of a scroll the user is still making.
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Read at settle time, so a scroll that rests after a re-render answers
  // against the current time, not the one it started on.
  const latest = useRef({ minutes, interactive, onTimeChange });
  latest.current = { minutes, interactive, onTimeChange };
  const index = timeWheelIndex(column, minutes);

  // Scroll to the row the time puts on top — but never yank a wheel the user
  // is still turning: their scroll settles into a time of its own.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || settle.current) return;
    const top = index * TIME_WHEEL_ROW_HEIGHT;
    if (Math.abs(el.scrollTop - top) < 1) return;
    syncedTop.current = top;
    el.scrollTop = top;
  }, [index]);

  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    [],
  );

  const settleNow = () => {
    settle.current = null;
    const el = ref.current;
    const current = latest.current;
    if (!el || !current.interactive) return;
    const next = timeWheelIndexFromScroll(column, el.scrollTop);
    if (next === timeWheelIndex(column, current.minutes)) return;
    current.onTimeChange(withTimeWheelIndex(column, current.minutes, next));
  };

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    if (syncedTop.current != null && Math.abs(el.scrollTop - syncedTop.current) < 1) {
      syncedTop.current = null;
      return;
    }
    syncedTop.current = null;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(settleNow, SCROLL_SETTLE_MS);
  };

  return (
    <div ref={ref} className={styles.column} data-aia-time-column={column} onScroll={onScroll}>
      {timeWheelRows(column).map((row, i) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the wheels are aria-hidden; the keyboard moves the time from the input.
        // biome-ignore lint/a11y/noStaticElementInteractions: as above.
        <div
          key={row.label}
          className={i === index ? `${styles.row} ${styles.selected}` : styles.row}
          data-aia-time-row=""
          data-aia-index={i}
          onClick={() => {
            if (latest.current.interactive) {
              onTimeChange(withTimeWheelIndex(column, latest.current.minutes, i));
            }
          }}
        >
          {row.label}
        </div>
      ))}
    </div>
  );
}
