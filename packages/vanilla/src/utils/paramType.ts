/**
 * Reading a server parameter `type` — `end_date`, `travelDate`, `due date` — as
 * the words it is made of.
 *
 * The dropdown pill bar shows them to the user when it has nothing better to
 * label a parameter with.
 */

/**
 * Split a parameter name into lower-cased words, at separators (`end_date`,
 * `due-date`, `due date`) and case changes (`endDate`).
 */
export function tokenizeParamType(type: string): string[] {
  return type
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}

/**
 * The dropdown pill-bar label for a parameter that has no suggestion behind it.
 *
 * Every pill normally shows its suggestion's `text` — a phrase written to be
 * read, "Due date". A date the server identified in the user's own words
 * ("september 5th") has no suggestion to borrow one from, only the wire `type`,
 * so the type is read back into words instead: `travel_date` and `travelDate`
 * both become "travel date". Without this the raw type is the label, both while
 * the calendar is open over the span and again if that parameter is re-edited
 * after being answered.
 *
 * Lower-casing costs nothing here — every package's pill CSS sets
 * `text-transform: uppercase`, so a label's original case never reaches the
 * screen either way.
 */
export function identifiedParamLabel(type: string): string {
  const words = tokenizeParamType(type);
  // `tokenizeParamType` keeps ASCII alphanumerics only, so a type written in
  // another script leaves nothing behind — the raw type beats a blank label.
  return words.length > 0 ? words.join(" ") : type;
}

/**
 * The parameter picking `option` answers: the one the option names, else its
 * suggestion's. The server names it on every option; options built on the
 * client (a calendar's dates, an `optionOverrides` answer) leave it to the
 * suggestion.
 */
export function answeredParameter(
  option: { parameter?: string },
  suggestionParameter: string,
): string {
  return option.parameter || suggestionParameter;
}
