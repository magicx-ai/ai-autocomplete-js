import type { SuggestionOption } from "../shared-types";
import { formatAbsoluteDate } from "./dateGrid";
import { dayOnlyOrdinal, type LooseDateOptions, parseLooseDate } from "./looseDate";

/**
 * A span of days, both ends inclusive, as `YYYY-MM-DD`. `start <= end` always —
 * every producer here orders the two.
 */
export interface DateRange {
  start: string;
  end: string;
}

/**
 * What joins the two ends of a committed range.
 *
 * A spaced hyphen, because the committed text lands verbatim in the user's own
 * sentence and is what the server parses back. `parseLooseDateRange` reads far
 * more separators than this one — it has to, since it is also what reads a
 * server's option text and the user's own words — but the SDK only ever writes
 * this one.
 */
export const RANGE_SEPARATOR = " - ";

/** Metadata key holding a committed range's start, as `YYYY-MM-DD`. */
export const DATE_RANGE_META_START = "aiaDateRangeStart";
/** Metadata key holding a committed range's end, as `YYYY-MM-DD`. */
export const DATE_RANGE_META_END = "aiaDateRangeEnd";

/** The two dates as a range, in whichever order puts the earlier one first. */
export function orderedRange(a: string, b: string): DateRange {
  // ISO strings order the same way the dates they name do.
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` → a local `Date`, or null when it isn't one. */
function dateFromIso(iso: string): Date | null {
  if (!ISO_RE.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/**
 * Every way the halves of a range can be written apart, as split points.
 *
 * Word separators are unambiguous. A dash is not — it is also how a date writes
 * itself (`2026-09-11`, `13-05-2026`) — so rather than guess which dash is the
 * separator, EVERY dash is tried as one and the reading is only accepted when
 * exactly one split yields two readable dates (see {@link parseLooseDateRange}).
 * That is what lets "2026-09-11-2026-10-13" resolve while "13-05-2026" refuses.
 */
const WORD_SEPARATOR = /\s+(?:to|through|thru|until|til|till)\s+/g;
const DASH_SEPARATOR = /[-–—]/g;

function splitPoints(text: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const re of [WORD_SEPARATOR, DASH_SEPARATOR]) {
    // Fresh lastIndex per call — these are module-level regexes with /g.
    re.lastIndex = 0;
    let match = re.exec(text);
    while (match !== null) {
      out.push([text.slice(0, match.index), text.slice(match.index + match[0].length)]);
      match = re.exec(text);
    }
  }
  return out;
}

/**
 * Best-effort parse of a span of days written in the user's (or the server's)
 * own words — "September 11 - October 13", "September 11 to November 16",
 * "13/05/2026 - 20/05/2026".
 *
 * Each half goes through {@link parseLooseDate}, so a range reads exactly the
 * date formats a single date does, and refuses exactly what it refuses. Same
 * trade as everywhere in this corner of the SDK: **null is a normal outcome**.
 * It costs the range picker's pre-selection, or keeps a suggestion rendering as
 * a plain option list — never correctness.
 *
 * Refused on purpose:
 *  - A backwards span ("October 13 - September 11"). Nothing here can tell a
 *    typo from a year boundary the writer left implicit, and silently swapping
 *    the ends would answer a question the user didn't ask.
 *  - A shared-month shorthand with a bare number ("September 11 - 13"). The
 *    right half alone is not a date: a bare number is as likely a count.
 *    With its ordinal suffix ("September 11 - 13th") the right half is a day
 *    and resolves to its next date on or after the start, September 13.
 *  - Anything where two different splits both read as a range — the text is
 *    then genuinely ambiguous about where its own separator is.
 *
 * A yearless half resolves the way {@link parseLooseDate} resolves one: to its
 * next occurrence. That is what makes "December 30 - January 5" read as the
 * turn of the year rather than as a backwards span.
 */
export function parseLooseDateRange(
  text: string | undefined | null,
  opts: LooseDateOptions = {},
): DateRange | null {
  if (!text) return null;
  const found = new Set<string>();
  let range: DateRange | null = null;
  for (const [left, right] of splitPoints(text.trim())) {
    const start = parseLooseDate(left.trim(), opts);
    if (!start) continue;
    // A day written alone ends the span on its next date on or after the
    // start: "the 1st to the 23rd" runs from December 1 to December 23, not
    // back to November 23.
    const end =
      dayOnlyOrdinal(right) !== null
        ? parseLooseDate(right.trim(), { ...opts, today: dateFromIso(start) ?? opts.today })
        : parseLooseDate(right.trim(), opts);
    if (!end || end < start) continue;
    found.add(`${start}|${end}`);
    range = { start, end };
  }
  // More than one reading means the text doesn't say where its separator is.
  return found.size === 1 ? range : null;
}

/**
 * The committed text for a range — "September 11 - October 13".
 *
 * Each end is written by {@link formatAbsoluteDate}, never by `formatDate`:
 * the weekday shorthand it would use for a nearby day ("Tuesday") names a
 * different date every week it is read, which a single answer can carry and a
 * span cannot.
 *
 * A span of one day commits as that day alone. "September 11 - September 11"
 * is not how anyone writes it, and the range is still recoverable from the
 * option's metadata when the answer is re-edited.
 */
export function formatDateRange(range: DateRange): string {
  const start = dateFromIso(range.start);
  const end = dateFromIso(range.end);
  if (!start || !end) return "";
  if (range.start === range.end) return formatAbsoluteDate(start);
  return `${formatAbsoluteDate(start)}${RANGE_SEPARATOR}${formatAbsoluteDate(end)}`;
}

/**
 * The synthetic option a completed range commits through.
 *
 * A range is answered in two taps, but it is committed once — so the second tap
 * builds this and hands it to the very same `selectOption` paths a single date
 * takes (fresh pill, re-edit, identified span). Deliberately carries no
 * `aiaDate` metadata: that key is what marks a *calendar cell*, and its absence
 * is what tells the range branch this option is the commit rather than a tap.
 */
export function buildRangeOption(a: string, b: string): SuggestionOption {
  const range = orderedRange(a, b);
  return {
    text: formatDateRange(range),
    is_tappable: true,
    kind: null,
    metadata: {
      [DATE_RANGE_META_START]: range.start,
      [DATE_RANGE_META_END]: range.end,
    },
  };
}

/**
 * The range an already-answered param holds, so both its ends can be marked
 * when it is re-opened.
 *
 * Metadata first — it is what the SDK itself wrote, exact and free of the
 * yearless-date resolution the text form needs. Text second, which is what a
 * range that reached the input any other way (a server-identified span, a
 * consumer's controlled value) has.
 */
export function selectedRangeFor(
  param: { text?: string; metadata?: Record<string, unknown> } | undefined | null,
  opts: LooseDateOptions = {},
): DateRange | null {
  const start = param?.metadata?.[DATE_RANGE_META_START];
  const end = param?.metadata?.[DATE_RANGE_META_END];
  if (
    typeof start === "string" &&
    typeof end === "string" &&
    ISO_RE.test(start) &&
    ISO_RE.test(end)
  )
    return orderedRange(start, end);
  return parseLooseDateRange(param?.text, opts);
}
