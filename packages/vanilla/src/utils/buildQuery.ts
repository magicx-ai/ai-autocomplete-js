import type { CompletedParamState } from "../shared-types";
import { indexOfParamText } from "./locateParamText";

interface BuildQueryResult {
  rawQuery: string;
  completedParams: CompletedParamState[];
}

/**
 * Takes the raw input text and completed params (without placeholders),
 * replaces each completed param's text in the string with a {{TYPE_N}} token,
 * and returns the transformed query + params with placeholders filled in.
 *
 * Replacements advance a position cursor (params are appended in text order in
 * normal flows), so a short param value (e.g. quantity "1") can never match
 * INSIDE an already-inserted placeholder (e.g. the "1" in "{{SIZE_1}}") and
 * splice into it. Out-of-order params fall back to a from-zero rescan that
 * rejects any match overlapping a previously inserted placeholder; with no
 * clean match the param is left unreplaced (same as the text-not-found path).
 * Counter is per-type (e.g. {{TASK_1}}, {{GOAL_1}}, {{GOAL_2}}).
 */
export function buildQuery(text: string, completedParams: CompletedParamState[]): BuildQueryResult {
  let result = text;
  const typeCounts: Record<string, number> = {};
  const updatedParams: CompletedParamState[] = [];
  const insertedRanges: { start: number; end: number }[] = [];
  let pos = 0;

  for (const param of completedParams) {
    const count = (typeCounts[param.parameter] ?? 0) + 1;
    typeCounts[param.parameter] = count;

    const typeKey = param.parameter.toUpperCase().replace(/\s+/g, "_");
    const placeholder = `{{${typeKey}_${count}}}`;

    // Find the first occurrence at/after `from` that doesn't overlap a
    // previously inserted placeholder.
    const findClean = (from: number): number =>
      indexOfParamText(
        result,
        param.text,
        from,
        (at) => !insertedRanges.some((r) => at < r.end && at + param.text.length > r.start),
      );

    // Cursor search first; from-zero fallback for out-of-order params.
    let index = findClean(pos);
    if (index === -1) index = findClean(0);

    if (index !== -1) {
      result = result.slice(0, index) + placeholder + result.slice(index + param.text.length);
      const delta = placeholder.length - param.text.length;
      // A clean match never overlaps an inserted range, so every range is
      // entirely before or entirely after the match — shift the latter.
      for (const r of insertedRanges) {
        if (r.start >= index + param.text.length) {
          r.start += delta;
          r.end += delta;
        }
      }
      insertedRanges.push({ start: index, end: index + placeholder.length });
      // In-order match: advance the cursor past the insertion. Fallback match
      // before the cursor: keep the cursor at the same logical position,
      // shifted by the length change.
      pos = index >= pos ? index + placeholder.length : pos + delta;
    }

    updatedParams.push({ ...param, placeholder });
  }

  return { rawQuery: result, completedParams: updatedParams };
}
