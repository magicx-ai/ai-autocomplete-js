import type { SuggestionOption } from "../shared-types";

/**
 * Time-of-day helpers for the time wheel.
 *
 * A time is carried as minutes since midnight (0–1439) everywhere inside the
 * SDK. It is turned into text only at the edges: the wheel's labels, and the
 * committed answer, which is written the way a person would write it ("7:30
 * PM") — always in English, like the datepicker's committed dates, so the value
 * a consumer receives has one vocabulary everywhere. The exact value rides
 * along on the completed param's `metadata` as `HH:MM` under
 * {@link TIME_META_KEY}, so nobody has to parse the prose back.
 */

/** `metadata` key holding a committed time as 24-hour `HH:MM`. */
export const TIME_META_KEY = "aiaTime";

/** The minute wheel's step. A time between steps snaps to the nearest one. */
export const TIME_STEP_MINUTES = 5;

const MINUTES_PER_DAY = 24 * 60;

/** Row values of the three wheels, top to bottom. */
export const TIME_WHEEL_HOURS: readonly number[] = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const TIME_WHEEL_MINUTES: readonly number[] = Array.from(
  { length: 60 / TIME_STEP_MINUTES },
  (_, i) => i * TIME_STEP_MINUTES,
);
export const TIME_WHEEL_PERIODS: readonly TimePeriod[] = ["AM", "PM"];

export type TimePeriod = "AM" | "PM";

/** A time split the way the wheels show it. */
export interface TimeParts {
  /** 1–12. */
  hour: number;
  /** 0–59. */
  minute: number;
  period: TimePeriod;
}

/**
 * What the time wheel shows: the time on its top row, and whether the user has
 * moved it. An untouched wheel is only a suggestion, so Enter in the input
 * still submits; a touched one is an answer in progress, so Enter commits it.
 */
export interface TimeView {
  minutes: number;
  touched: boolean;
}

function wrap(minutes: number): number {
  return ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

export function timeParts(minutes: number): TimeParts {
  const m = wrap(minutes);
  const hour24 = Math.floor(m / 60);
  return {
    hour: hour24 % 12 === 0 ? 12 : hour24 % 12,
    minute: m % 60,
    period: hour24 < 12 ? "AM" : "PM",
  };
}

export function fromTimeParts(parts: TimeParts): number {
  const hour24 = (parts.hour % 12) + (parts.period === "PM" ? 12 : 0);
  return wrap(hour24 * 60 + parts.minute);
}

/** "7:30 PM", "12:05 AM". */
export function formatTime(minutes: number): string {
  const { hour, minute, period } = timeParts(minutes);
  return `${hour}:${String(minute).padStart(2, "0")} ${period}`;
}

/** 24-hour `HH:MM` — the exact value stored under {@link TIME_META_KEY}. */
export function isoTime(minutes: number): string {
  const m = wrap(minutes);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Round to the wheel's step, wrapping 11:58 PM to 12:00 AM. */
export function snapTime(minutes: number): number {
  return wrap(Math.round(minutes / TIME_STEP_MINUTES) * TIME_STEP_MINUTES);
}

/** Move by `delta` minutes around the clock. */
export function addMinutes(minutes: number, delta: number): number {
  return wrap(minutes + delta);
}

const TWELVE_HOUR = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m?\.?$/i;
const TWENTY_FOUR_HOUR = /^(\d{1,2}):(\d{2})$/;

/**
 * Read a time a person or a server wrote: "7 PM", "7:30pm", "7:30 p.m.",
 * "19:30", "noon", "midnight". Null for anything else — never a guess, so
 * "7" alone (morning or evening?) is null.
 */
export function parseTime(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.trim().toLowerCase();
  if (t === "noon" || t === "midday") return 12 * 60;
  if (t === "midnight") return 0;

  const twelve = TWELVE_HOUR.exec(t);
  if (twelve) {
    const hour = Number(twelve[1]);
    const minute = twelve[2] === undefined ? 0 : Number(twelve[2]);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    return fromTimeParts({ hour, minute, period: twelve[3] === "a" ? "AM" : "PM" });
  }

  const twentyFour = TWENTY_FOUR_HOUR.exec(t);
  if (twentyFour) {
    const hour = Number(twentyFour[1]);
    const minute = Number(twentyFour[2]);
    if (hour > 23 || minute > 59) return null;
    return hour * 60 + minute;
  }
  return null;
}

/**
 * The time the wheel opens on, snapped to its step:
 *
 * 1. the answer being re-edited, so changing it starts from what it says;
 * 2. else the middle of the times the server suggested — it still sends some
 *    for a time parameter ("6 PM", "7 PM", "8 PM"), and they say where in the
 *    day this question lives;
 * 3. else the next whole hour.
 */
export function initialTime(args: {
  editingText?: string | null;
  options?: readonly SuggestionOption[];
  now?: Date;
}): number {
  const editing = parseTime(args.editingText);
  if (editing != null) return snapTime(editing);

  const suggested = (args.options ?? [])
    .filter((o) => o.is_tappable)
    .map((o) => parseTime(o.text))
    .filter((m): m is number => m != null);
  if (suggested.length > 0) return snapTime(suggested[Math.floor((suggested.length - 1) / 2)]);

  const now = args.now ?? new Date();
  return wrap((now.getHours() + 1) * 60);
}

/**
 * The option a committed time is answered with. It goes through the same
 * `selectOption` path as a tapped option, so lead-ins, re-edit and the
 * follow-up request all behave exactly as they do for any other answer.
 */
export function buildTimeOption(minutes: number): SuggestionOption {
  return {
    text: formatTime(minutes),
    is_tappable: true,
    kind: null,
    metadata: { [TIME_META_KEY]: isoTime(minutes) },
  };
}

// === The wheel ===
//
// Shared by all three packages' renderers, so the wheels can't disagree about
// which row means what. A wheel's chosen value sits on its TOP row; the rows
// after it show below, fading out. So a column's scroll offset is exactly
// `index * TIME_WHEEL_ROW_HEIGHT`.

/** One wheel row's height in px. Must match `--aia-time-row-height` in every stylesheet copy. */
export const TIME_WHEEL_ROW_HEIGHT = 30;

export type TimeWheelColumn = "hour" | "minute" | "period";

export const TIME_WHEEL_COLUMNS: readonly TimeWheelColumn[] = ["hour", "minute", "period"];

export interface TimeWheelRow {
  label: string;
}

const ROWS: Record<TimeWheelColumn, readonly TimeWheelRow[]> = {
  hour: TIME_WHEEL_HOURS.map((h) => ({ label: String(h) })),
  minute: TIME_WHEEL_MINUTES.map((m) => ({ label: String(m).padStart(2, "0") })),
  period: TIME_WHEEL_PERIODS.map((p) => ({ label: p })),
};

export function timeWheelRows(column: TimeWheelColumn): readonly TimeWheelRow[] {
  return ROWS[column];
}

/** The row `minutes` puts on top of `column`. */
export function timeWheelIndex(column: TimeWheelColumn, minutes: number): number {
  const parts = timeParts(snapTime(minutes));
  if (column === "hour") return TIME_WHEEL_HOURS.indexOf(parts.hour);
  if (column === "minute") return TIME_WHEEL_MINUTES.indexOf(parts.minute);
  return TIME_WHEEL_PERIODS.indexOf(parts.period);
}

/** The time after `column` is turned to row `index`, the other two wheels unchanged. */
export function withTimeWheelIndex(
  column: TimeWheelColumn,
  minutes: number,
  index: number,
): number {
  const rows = ROWS[column];
  const i = Math.min(Math.max(index, 0), rows.length - 1);
  const parts = timeParts(snapTime(minutes));
  if (column === "hour") return fromTimeParts({ ...parts, hour: TIME_WHEEL_HOURS[i] });
  if (column === "minute") return fromTimeParts({ ...parts, minute: TIME_WHEEL_MINUTES[i] });
  return fromTimeParts({ ...parts, period: TIME_WHEEL_PERIODS[i] });
}

/** The row a column scrolled to `scrollTop` has settled on. */
export function timeWheelIndexFromScroll(column: TimeWheelColumn, scrollTop: number): number {
  const last = ROWS[column].length - 1;
  return Math.min(Math.max(Math.round(scrollTop / TIME_WHEEL_ROW_HEIGHT), 0), last);
}
