import type { Suggestion } from "../shared-types";

/**
 * The pills the dropdown's pill bar shows.
 *
 * While the dropdown mirrors the question just answered (`dropdownSuggestion`,
 * from the pick until the response's options replace the faded rows), the bar
 * keeps that question in front of the pills still waiting. The label then
 * fades out in place with its rows, and the next question arrives with its
 * own options in one step. Without it the bar jumps to the next cached pill
 * the moment loading starts: a name the response may not even lead with,
 * shown over rows that belong to the question before it.
 *
 * `reEditPill` is the lone pill re-edit shows (the param being re-edited), or
 * null outside re-edit.
 */
export function dropdownPillsFor(
  dropdownSuggestion: Suggestion | null,
  reEditPill: Suggestion | null,
  actionableSuggestions: Suggestion[],
): Suggestion[] {
  if (reEditPill) return [reEditPill];
  if (!dropdownSuggestion) return actionableSuggestions;
  // The same question can be both mirrored and still waiting (a consumer
  // option source answering for the pill on screen): it shows once.
  const waiting = actionableSuggestions.filter(
    (pill) =>
      pill.parameter !== dropdownSuggestion.parameter || pill.text !== dropdownSuggestion.text,
  );
  return [dropdownSuggestion, ...waiting];
}
