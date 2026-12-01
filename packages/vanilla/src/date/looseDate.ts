import { isoDate, MONTH_NAMES } from "./dateGrid";

/**
 * Best-effort parse of a date the user typed in their own words.
 *
 * The server identifies a span of the query as a date and returns the literal
 * text the user wrote — not a normalized value — so "september 5th", "5 Sep"
 * and "09/05" all arrive as-is. This turns what it can into a `YYYY-MM-DD` so
 * the calendar can open on the right month with that day already marked.
 *
 * **Returning null is a normal outcome, not a failure.** It only costs the
 * pre-selection: the calendar still opens, on the current month with nothing
 * marked, and whatever the user picks replaces the span with the SDK's own
 * canonical text either way. So the committed answer is correct whether or not
 * the original text could be read.
 *
 * Deliberately conservative — it answers null rather than guess, because a
 * wrong date sitting pre-selected is worse than no pre-selection. A user who
 * doesn't notice it commits the wrong answer; an empty calendar just asks them
 * to pick.
 */
export interface LooseDateOptions {
  /** Reference point for resolving a date written without a year. Defaults to now. */
  today?: Date;
}

/** Strips the ordinal suffix off "5th" / "1st" so the day can be read as a number. */
function dropOrdinals(text: string): string {
  return text.replace(/(\d+)(?:st|nd|rd|th)\b/g, "$1");
}

/** Index of a month named in full or abbreviated ("sep", "sept.", "September"). */
function monthIndex(word: string): number {
  const w = word.toLowerCase().replace(/\.$/, "");
  // Three letters is the shortest unambiguous abbreviation ("mar" is March and
  // never May; "jun"/"jul" separate cleanly). Two would make "ma" and "ju"
  // coin-flips, so they are refused rather than guessed.
  if (w.length < 3) return -1;
  // MONTH_NAMES is capitalised for display, so both sides are lowered here —
  // comparing against the raw names silently matched nothing at all.
  return MONTH_NAMES.findIndex((m) => m.toLowerCase().startsWith(w));
}

/**
 * Resolve a month/day with no year to the NEXT occurrence.
 *
 * Someone writing "september 5th" in October means next September, not one
 * eleven months gone. Anchoring to the year in progress would open the calendar
 * on a month the user can't have meant.
 *
 * Only this year and the next are tried, which means "February 29" written
 * during a run of non-leap years answers null rather than skipping ahead to the
 * next leap year. Deliberate, and the same trade as everywhere else here:
 * refusing costs the pre-selection, guessing three years forward would put a
 * date on screen nobody asked for.
 */
function withResolvedYear(month: number, day: number, today: Date): Date | null {
  const thisYear = new Date(today.getFullYear(), month, day);
  if (thisYear.getMonth() !== month || thisYear.getDate() !== day) return null;
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (thisYear >= startOfToday) return thisYear;
  const nextYear = new Date(today.getFullYear() + 1, month, day);
  return nextYear.getMonth() === month && nextYear.getDate() === day ? nextYear : null;
}

/**
 * A day of the month written alone with its ordinal suffix: "the 1st",
 * "on the 23rd", "5th". The suffix is required, since a bare number is as
 * likely a count or a time as a day. Any suffix goes with any number
 * ("the 2st" is the 2nd), since dictation and typing both slip on it.
 */
const DAY_ONLY = /^(?:(?:on|from) )?(?:the )?(\d{1,2})(?:st|nd|rd|th)$/;

/** The day of the month a day-only phrase names ("the 1st" → 1), or null. */
export function dayOnlyOrdinal(text: string): number | null {
  const m = DAY_ONLY.exec(text.trim().toLowerCase().replace(/\s+/g, " "));
  if (!m) return null;
  const day = Number(m[1]);
  return day >= 1 && day <= 31 ? day : null;
}

/**
 * The next date on or after `today` that falls on `day` of its month: "the 1st"
 * on November 19 is December 1, and on November 1 it is November 1. A month
 * without that day is skipped ("the 31st" in November is December 31). Null for
 * an invalid `today`, or a day no month in the next year has.
 */
function nextDayOfMonth(day: number, today: Date): Date | null {
  if (!Number.isFinite(today.getTime())) return null;
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Every day 1-31 falls in one of the next twelve months.
  for (let i = 0; i < 12; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, day);
    if (d.getDate() === day && d >= startOfToday) return d;
  }
  return null;
}

/** Builds a date from explicit parts, rejecting overflow like February 31. */
function exactDate(year: number, month: number, day: number): Date | null {
  const d = new Date(year, month, day);
  return d.getMonth() === month && d.getDate() === day ? d : null;
}

/**
 * `YYYY-MM-DD` for a date the user typed however they liked, or null when it
 * can't be read with confidence.
 *
 * Handles, in order: ISO; a month name with a day either side of it, with or
 * without an ordinal suffix or a year; and a numeric pair where only one
 * reading is possible (`13/05` can only be day-first, since 13 is not a month).
 * A day written alone with its ordinal suffix ("the 1st") resolves to the next
 * date on or after today that falls on that day.
 *
 * Deliberately NOT handled:
 *  - A numeric pair where both numbers are 12 or under. `09/05` is September
 *    5th to an American and May 9th to everyone else, and nothing in the
 *    response says which — so it answers null rather than pick a side.
 *  - Relative phrases ("tomorrow", "next friday"). Readable in principle, but
 *    they depend on a reference the user may not share with the server, and
 *    getting them subtly wrong is the expensive kind of wrong.
 */
export function parseLooseDate(
  text: string | undefined | null,
  opts: LooseDateOptions = {},
): string | null {
  if (!text) return null;
  const today = opts.today ?? new Date();
  const dayOnly = dayOnlyOrdinal(text);
  if (dayOnly !== null) {
    const next = nextDayOfMonth(dayOnly, today);
    return next ? isoDate(next) : null;
  }
  const t = dropOrdinals(text.trim().toLowerCase()).replace(/\s+/g, " ");

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) {
    const d = exactDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return d ? isoDate(d) : null;
  }

  // "september 5", "sep 5 2026", "September 5, 2026"
  const monthFirst = /^([a-z]+)\.? (\d{1,2})(?:,? (\d{4}))?$/.exec(t);
  if (monthFirst) {
    const month = monthIndex(monthFirst[1]);
    if (month >= 0) return fromParts(month, Number(monthFirst[2]), monthFirst[3], today);
  }

  // "5 september", "5 of September 2026"
  const dayFirst = /^(\d{1,2}) (?:of )?([a-z]+)\.?(?:,? (\d{4}))?$/.exec(t);
  if (dayFirst) {
    const month = monthIndex(dayFirst[2]);
    if (month >= 0) return fromParts(month, Number(dayFirst[1]), dayFirst[3], today);
  }

  // Numeric pair, with or without a year. Only resolvable when one of the two
  // numbers is too large to be a month.
  const numeric = /^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/.exec(t);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    if (a > 12 && b <= 12) return fromParts(b - 1, a, numeric[3], today);
    if (b > 12 && a <= 12) return fromParts(a - 1, b, numeric[3], today);
    return null; // both plausible as months — ambiguous, see the doc comment
  }

  return null;
}

function fromParts(
  month: number,
  day: number,
  yearText: string | undefined,
  today: Date,
): string | null {
  if (yearText) {
    // A two-digit year is its own ambiguity ("05" — 1905? 2005? 2105?), so it
    // is refused for the same reason an ambiguous numeric pair is.
    if (yearText.length !== 4) return null;
    const d = exactDate(Number(yearText), month, day);
    return d ? isoDate(d) : null;
  }
  const d = withResolvedYear(month, day, today);
  return d ? isoDate(d) : null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A date the response carries for a span, when it is one: `YYYY-MM-DD`. */
export function carriedDay(value: unknown): string | null {
  return typeof value === "string" && ISO_DAY.test(value) ? value : null;
}

/**
 * The date an identified span states, as `YYYY-MM-DD`.
 *
 * A date carried on the param (`isoDate`) wins. Otherwise the span's own text
 * is parsed with {@link parseLooseDate}, which returns null for text it cannot
 * read, such as a relative phrase.
 */
export function resolveIdentifiedDate(
  param: { text: string; isoDate?: unknown },
  opts: LooseDateOptions = {},
): string | null {
  return carriedDay(param.isoDate) ?? parseLooseDate(param.text, opts);
}

/**
 * Both ends carried on an identified date-range param, or null when it carries
 * no start. `end` is null for a range the user has only started ("from this
 * Saturday").
 */
export function carriedIdentifiedRange(param: {
  isoDate?: unknown;
  isoDateEnd?: unknown;
}): { start: string; end: string | null } | null {
  const start = carriedDay(param.isoDate);
  return start ? { start, end: carriedDay(param.isoDateEnd) } : null;
}
