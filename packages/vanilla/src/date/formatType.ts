import type { SuggestionOption, SuggestionType } from "../shared-types";

/**
 * How the dropdown lets the user answer a suggestion.
 *
 * `"options"` is every suggestion the server has ever sent: pick one of its
 * options, or type to filter them. `"date"` ignores the options entirely and
 * renders a calendar instead. `"date-range"` renders the same calendar,
 * answered in two taps — a start and an end — and committed as one span.
 * `"time"` ignores the options the same way and renders the time wheel.
 * `"location"` is a location parameter that came with no options: it renders
 * a search field over the server's location search. A location parameter
 * that has options stays `"options"`.
 */
export type FormatType = "options" | "date" | "date-range" | "time" | "location";

/** Whether this format is answered by a calendar rather than by a list. */
export function isCalendarFormat(format: FormatType): boolean {
  return format === "date" || format === "date-range";
}

/**
 * Whether this format is answered by a picker the SDK draws (a calendar, the
 * time wheel or the location search) rather than by the suggestion's options.
 * The server still sends
 * options for such a pill, so anything that reasons about options — filtering,
 * exact-match promotion, the request gates, telemetry — has to ask this first.
 */
export function isPickerFormat(format: FormatType): boolean {
  return format !== "options";
}

/**
 * Decide how a parameter should be answered — from the value type the server
 * names on it, and nothing else.
 *
 * The server sets `type` on every date and date-range parameter, so one
 * without it is an option list, whatever its name, options or text look like.
 * The SDK never guesses: guessing from options read a "Ring size" offering
 * "4.75", "7.25" and "8.5" as three dates and replaced its sizes with a
 * calendar.
 *
 * Accepts anything with a `type`, not a `Suggestion`, so re-edit can ask the
 * same question about a completed param via its `suggestionValueType`, and an
 * identified span via its own `type`. Pass `options` too: a location
 * parameter is only searched when it has none.
 */
export function resolveFormatType(
  source: { type?: SuggestionType; options?: SuggestionOption[] } | undefined | null,
): FormatType {
  if (source?.type?.kind === "date") return "date";
  if (source?.type?.kind === "date_range") return "date-range";
  if (source?.type?.kind === "time") return "time";
  if (source?.type?.kind === "location" && !source.options?.length) return "location";
  return "options";
}
