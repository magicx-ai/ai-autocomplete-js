import type { CompletedParam, SkippedParamState } from "../shared-types";

/**
 * Sentinel `text` marking a `completed_params` entry the user skipped (→)
 * rather than filled. Sent regardless of `maskCompletedText` — it's a fixed
 * marker, never user-entered content.
 */
export const SKIPPED_PARAM_TEXT = "skipped";

/**
 * Folds skipped suggestions into a wire `completed_params` array so the server
 * learns which parameters the user dismissed and can stop re-suggesting them.
 *
 * Skipped entries carry no placeholder: nothing was substituted into
 * `raw_query`, so a `{{TYPE_N}}` token would point at text that doesn't exist.
 * They're appended after the real params for the same reason — they have no
 * position in the query.
 *
 * A skip is dropped when a param of the same type ends up filled anyway (the
 * user skipped `goal`, then typed one): sending both would tell the server the
 * parameter is simultaneously answered and declined.
 */
export function withSkippedParams(
  completed: CompletedParam[],
  skipped: SkippedParamState[],
): CompletedParam[] {
  if (completed.some((param) => "group" in param))
    completed = completed.map((param) => {
      const { group: _group, ...wire } = param as CompletedParam & { group?: string };
      return wire;
    });
  if (skipped.length === 0) return completed;
  const filledTypes = new Set(completed.map((p) => p.parameter));
  const entries = skipped
    .filter((p) => !filledTypes.has(p.parameter))
    .map<CompletedParam>((p) => ({
      placeholder: "",
      parameter: p.parameter,
      text: SKIPPED_PARAM_TEXT,
      kind: null,
    }));
  return entries.length > 0 ? [...completed, ...entries] : completed;
}
