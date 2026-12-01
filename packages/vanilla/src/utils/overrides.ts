import type { OptionOverrides, Suggestion, SuggestionOption } from "../shared-types";

/**
 * Strips the server's options from every suggestion whose type the consumer
 * overrides. Server options are never shown for an overridden type, mirroring
 * the derive layer, and the consumer answers later — through the
 * `OptionSourceController`, once the pill is active — so the suggestion lands
 * with NO options rather than a list the consumer never approved. Storing the
 * server's list in the meantime would put it on screen and let exact-match
 * promotion answer the pill with it.
 */
export function applyOptionOverrides(
  suggestions: Suggestion[],
  overrides?: OptionOverrides,
): Suggestion[] {
  if (!overrides) return suggestions;
  return suggestions.map((s) => (overrides[s.parameter] ? { ...s, options: [] } : s));
}

/**
 * Gives each of the consumer's options the question's icon, unless the option
 * brings a visual of its own (`icon_svg` or `image_url`). The server cannot
 * put an icon on options it never sees, so it sends one for the whole
 * question instead. Returns `options` itself when the question has no icon or
 * no option takes it.
 */
export function withQuestionIcon(
  options: SuggestionOption[],
  question: Pick<Suggestion, "icon" | "icon_svg">,
): SuggestionOption[] {
  const { icon, icon_svg } = question;
  if (!icon_svg || options.every(hasOwnVisual)) return options;
  return options.map((option) => (hasOwnVisual(option) ? option : { ...option, icon, icon_svg }));
}

/** A bare `icon` name draws nothing without its `icon_svg`, so it is not a visual. */
function hasOwnVisual(option: SuggestionOption): boolean {
  return Boolean(option.icon_svg || option.image_url);
}
