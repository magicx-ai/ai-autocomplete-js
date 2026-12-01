import type { RecentlySuggested, Segment, Suggestion } from "../shared-types";
import { isTraditionalAutocompleteSuggestion } from "./traditionalAutocompleteSuggestion";

/**
 * The last text offset covered by server context or a pill: the maximum of
 * `filterBase` (callers pass the clamped/effective value) and the end offset
 * of the last completed/identified pill segment. Text past this offset is the
 * unresolved trailing text a pending span tracks.
 */
export function coveredEnd(segments: Segment[], filterBase: number): number {
  let pos = 0;
  let covered = filterBase;
  for (const seg of segments) {
    pos += seg.value.length;
    if (seg.type !== "text") covered = Math.max(covered, pos);
  }
  return covered;
}

/**
 * True when every non-whitespace character at/after `anchor` sits inside a
 * completed or identified pill segment — i.e. the span's trailing text has
 * been fully resolved.
 */
export function isTrailingCovered(segments: Segment[], anchor: number): boolean {
  let pos = 0;
  for (const seg of segments) {
    const end = pos + seg.value.length;
    if (seg.type === "text" && end > anchor) {
      const uncovered = seg.value.slice(Math.max(anchor - pos, 0));
      if (uncovered.trim().length > 0) return false;
    }
    pos = end;
  }
  return true;
}

/**
 * Builds the `recently_suggested` payload: span snapshot ∪ current on-screen
 * suggestions, snapshot entries first, deduped by type. Placeholder
 * suggestions are never actionable and are excluded from both sides.
 * Each entry carries the tappable option texts both sides showed for it.
 *
 * Deliberately uncapped: both sides are already bounded by what the server
 * chose to send in a single response, so the deduped union can't grow beyond
 * two responses' worth of suggestions. A client-side cap would only be a
 * second copy of the server's limit — one that silently clips the hint the
 * day the server raises it.
 */
export function buildRecentlySuggested(
  snapshot: Suggestion[],
  current: Suggestion[],
): RecentlySuggested[] {
  const result: RecentlySuggested[] = [];
  const byParameter = new Map<string, RecentlySuggested>();
  for (const s of [...snapshot, ...current]) {
    if (s.parameter === "placeholder" || isTraditionalAutocompleteSuggestion(s)) continue;
    let entry = byParameter.get(s.parameter);
    if (!entry) {
      entry = { parameter: s.parameter, text: s.text };
      byParameter.set(s.parameter, entry);
      result.push(entry);
    }
    for (const option of s.options ?? []) {
      if (!option.is_tappable || entry.options?.includes(option.text)) continue;
      entry.options ??= [];
      entry.options.push(option.text);
    }
  }
  return result;
}

/**
 * Re-bases a span anchor across a single contiguous text splice (typing,
 * re-edit replacement, Backspace-into-pill all splice one region):
 * - edit at/after the anchor → anchor unchanged
 * - edit entirely before the anchor → anchor shifted by the length delta
 * - edit straddling the anchor → `null` (the anchor can no longer be located;
 *   callers should close the span rather than track a stale offset)
 */
export function rebaseAnchor(prevText: string, nextText: string, anchor: number): number | null {
  if (prevText === nextText) return anchor;
  const minLen = Math.min(prevText.length, nextText.length);
  let prefix = 0;
  while (prefix < minLen && prevText[prefix] === nextText[prefix]) prefix++;
  if (prefix >= anchor) return anchor;
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    prevText[prevText.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]
  ) {
    suffix++;
  }
  // Edit region in the previous text: [prefix, prevText.length - suffix).
  if (prevText.length - suffix <= anchor) {
    return anchor + (nextText.length - prevText.length);
  }
  return null;
}
