import type { SuggestionOption } from "../shared-types";

/** A calendar month on screen. `month` is 0-based, matching `Date#getMonth`. */
export interface DateMonthView {
  year: number;
  month: number;
}

/**
 * Month names are fixed English, NOT `Intl`-localized.
 *
 * The committed text goes into `raw_query` and `completed_params` — the server
 * has to read one vocabulary regardless of the user's locale, so a French
 * user's date must still commit as "March 23" / "March 23 2027". Only the
 * calendar's own chrome (see {@link monthLabel}) is a display string, and it
 * reuses these for the same reason the cells do: one vocabulary, no drift
 * between the label the user reads and the value they commit.
 */
export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Sunday-first, matching `Date#getDay`. */
export const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

/** Full weekday names, Sunday-first — fixed English like {@link MONTH_NAMES}. */
export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Metadata key holding a cell's `YYYY-MM-DD`. Absent on padding cells. */
export const DATE_META_ISO = "aiaDate";
/** Metadata key holding a cell's day-of-month, which is what the cell renders. */
export const DATE_META_DAY = "aiaDay";

const pad = (n: number): string => String(n).padStart(2, "0");

/**
 * `YYYY-MM-DD` from the date's LOCAL components.
 *
 * Not `toISOString()`, which converts to UTC first: for any user behind UTC
 * that shifts the calendar date back a day, so clicking "March 23" west of
 * Greenwich would produce `2026-03-22`.
 */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Midnight of the date's own day, so day arithmetic ignores the time. */
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Whole days between today and `d` (negative for the past). Rounded, not
 * truncated: a DST change makes the raw difference an hour short or long of a
 * whole day, and truncation would then miscount it.
 */
function daysFromToday(d: Date): number {
  const ms = startOfDay(d).getTime() - startOfDay(new Date()).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * The committed form of a date — written the way a person would, since the
 * text lands verbatim in the user's own sentence:
 *
 *  - today through six days out: the weekday alone, "Tuesday". The window
 *    stops before day seven so every weekday name still means exactly one
 *    date when read back.
 *  - further out, same year: "March 23" — the year restates what "this year"
 *    already says.
 *  - a different year: "March 23 2027".
 */
export function formatDate(d: Date): string {
  const diff = daysFromToday(d);
  if (diff >= 0 && diff < 7) return WEEKDAY_NAMES[d.getDay()];
  return formatAbsoluteDate(d);
}

/**
 * A date written as month and day, with the year only when it isn't this one —
 * {@link formatDate} without the weekday shorthand.
 *
 * The shorthand is what a range must not use. "Tuesday - Friday" names four
 * possible spans depending on when it is read, and the two ends of a range are
 * read against each other rather than against today, so the one thing the
 * weekday form is good at — naming a day inside this week unambiguously —
 * stops being true the moment it is half of a span. See `formatDateRange`.
 */
export function formatAbsoluteDate(d: Date): string {
  if (d.getFullYear() === new Date().getFullYear()) {
    return `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
  }
  return `${MONTH_NAMES[d.getMonth()]} ${d.getDate()} ${d.getFullYear()}`;
}

/**
 * Inverse of {@link formatDate}, for re-opening the calendar on the month a
 * completed date param already holds. Reads all three committed shapes — a
 * weekday name resolves to its one date in the next seven days, and a
 * yearless month-day to the current year, mirroring how they were written.
 * Returns null for anything else — the caller falls back to the current
 * month.
 *
 * Deliberately RELATIVE, like the sentence it reads: the committed text is
 * the single source of truth, and "Schedule a campaign Tuesday" means the
 * next Tuesday to everyone who reads it — the user re-reading their own
 * sentence, this parser, and the server parsing the submitted query alike.
 * So once the originally-picked Tuesday has gone by, re-editing marks the
 * date the sentence NOW names, a week later — not the stale pick. Anchoring
 * to the pick would make the calendar disagree with the sentence above it
 * (and with what the server will act on), which is the worse wrong. Pinned
 * by the clock-advance test in datepicker.test.ts.
 */
export function parseDate(text: string | undefined | null): Date | null {
  if (!text) return null;
  const weekday = WEEKDAY_NAMES.findIndex(
    (name) => name.toLowerCase() === text.trim().toLowerCase(),
  );
  if (weekday >= 0) {
    const now = startOfDay(new Date());
    const delta = (weekday - now.getDay() + 7) % 7;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
  }
  const m = /^\s*([A-Za-z]+)\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/.exec(text);
  if (!m) return null;
  const month = MONTH_NAMES.findIndex((name) => name.toLowerCase() === m[1].toLowerCase());
  if (month < 0) return null;
  const day = Number(m[2]);
  const year = m[3] ? Number(m[3]) : new Date().getFullYear();
  const d = new Date(year, month, day);
  // Rejects overflow like "February 31 2026", which `new Date` rolls forward
  // into March rather than failing.
  if (d.getMonth() !== month || d.getDate() !== day) return null;
  return d;
}

/** "March 2026" — the calendar header. */
export function monthLabel(view: DateMonthView): string {
  return `${MONTH_NAMES[view.month]} ${view.year}`;
}

export function todayView(): DateMonthView {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export function viewOf(d: Date): DateMonthView {
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** Step the view by whole months, rolling the year over at either end. */
export function addMonths(view: DateMonthView, delta: number): DateMonthView {
  const d = new Date(view.year, view.month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function sameView(a: DateMonthView | null, b: DateMonthView | null): boolean {
  if (!a || !b) return a === b;
  return a.year === b.year && a.month === b.month;
}

function blankCell(): SuggestionOption {
  return { text: "", is_tappable: false, kind: null };
}

/**
 * A month laid out as `SuggestionOption`s — leading blanks, one cell per day,
 * trailing blanks to complete the last week. Always a whole number of 7-cell
 * rows.
 *
 * Modelling calendar cells as options is what makes the datepicker cheap: they
 * flow through `filteredOptions`, so the existing keyboard controller, the
 * `${listboxId}-option-${i}` id scheme, `aria-activedescendant` and — above all
 * — `selectOption`'s entire commit path work on them unchanged. At 7 columns
 * the grid's own column-major traversal already *is* calendar navigation
 * (→ = +1 day, ↓ = +7 days).
 *
 * Each day cell's `text` is the committed value ("March 23", or "Tuesday"
 * inside the next week — see {@link formatDate}), NOT its label:
 * `computeSelectionPatch` commits `option.text` verbatim, so the value has to
 * live there. The renderer reads `metadata.aiaDay` for the "23" it paints. Padding cells are non-tappable, which is what stops arrow navigation
 * from landing on them.
 *
 * Days before today stay tappable — the calendar de-emphasizes the past, it
 * does not forbid it. The renderers compare each cell's ISO date against
 * today's and paint past days dimmed; picking one still commits normally.
 */
export function buildDateOptions(view: DateMonthView): SuggestionOption[] {
  const lead = new Date(view.year, view.month, 1).getDay();
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();

  const cells: SuggestionOption[] = [];
  for (let i = 0; i < lead; i++) cells.push(blankCell());
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(view.year, view.month, day);
    cells.push({
      text: formatDate(date),
      is_tappable: true,
      kind: null,
      metadata: { [DATE_META_ISO]: isoDate(date), [DATE_META_DAY]: day },
    });
  }
  while (cells.length % WEEKDAY_LABELS.length !== 0) cells.push(blankCell());
  return cells;
}

/**
 * The `YYYY-MM-DD` a completed date param already holds, so the calendar can
 * mark that cell as the current answer while it is being re-edited. Null for
 * text that isn't one of our dates.
 */
export function selectedIsoFromText(text: string | undefined | null): string | null {
  const d = parseDate(text);
  return d ? isoDate(d) : null;
}

/** A cell's `YYYY-MM-DD`, or null if it's padding. */
export function cellIso(option: SuggestionOption | undefined): string | null {
  const iso = option?.metadata?.[DATE_META_ISO];
  return typeof iso === "string" ? iso : null;
}

/** A cell's day-of-month, or null if it's padding. */
export function cellDay(option: SuggestionOption | undefined): number | null {
  const day = option?.metadata?.[DATE_META_DAY];
  return typeof day === "number" ? day : null;
}
