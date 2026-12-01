import type { CompletedParamState, IdentifiedParamState, Segment } from "../shared-types";
import { indexOfParamText } from "./locateParamText";

interface CompletedInterval {
  start: number;
  end: number;
  param: CompletedParamState;
}

interface IdentifiedInterval {
  start: number;
  end: number;
  param: IdentifiedParamState;
}

/**
 * Locates completed params in text left-to-right, first occurrence each
 * (whole-word occurrences preferred — see indexOfParamText), advancing past
 * every match — the shared walk behind deriveSegments and
 * reconcileParams.
 */
function locateCompleted(text: string, completedParams: CompletedParamState[]) {
  const located: CompletedInterval[] = [];
  const missing: CompletedParamState[] = [];
  let pos = 0;
  for (const param of completedParams) {
    const idx = indexOfParamText(text, param.text, pos);
    if (idx === -1) {
      missing.push(param);
      continue;
    }
    located.push({ start: idx, end: idx + param.text.length, param });
    pos = idx + param.text.length;
  }
  return { located, missing };
}

/**
 * The offset just past the last completed param located in `text` (0 when
 * none locate) — the end of the span that holds earlier answers.
 */
export function completedParamsEnd(text: string, completedParams: CompletedParamState[]): number {
  const { located } = locateCompleted(text, completedParams);
  return located.length > 0 ? located[located.length - 1].end : 0;
}

/**
 * Locates identified params in text left-to-right, skipping any occurrence
 * that overlaps completed-param coverage — identified params NEVER override
 * or overlap completed params. Params that don't cleanly locate are dropped.
 */
function locateIdentified(
  text: string,
  completedIntervals: CompletedInterval[],
  identifiedParams: IdentifiedParamState[],
) {
  const located: IdentifiedInterval[] = [];
  const missing: IdentifiedParamState[] = [];
  let pos = 0;
  for (const param of identifiedParams) {
    const idx = indexOfParamText(
      text,
      param.text,
      pos,
      (at) => !completedIntervals.some((c) => at < c.end && at + param.text.length > c.start),
    );
    if (idx === -1) {
      missing.push(param);
      continue;
    }
    located.push({ start: idx, end: idx + param.text.length, param });
    pos = idx + param.text.length;
  }
  return { located, missing };
}

/**
 * Derives segments for overlay rendering by matching completed params (then
 * identified params, in the remaining uncovered text) against the text.
 */
export function deriveSegments(
  text: string,
  completedParams: CompletedParamState[],
  identifiedParams: IdentifiedParamState[] = [],
): Segment[] {
  const completed = locateCompleted(text, completedParams).located;
  const grouped: (CompletedInterval & { params?: CompletedParamState[] })[] = [];
  for (const interval of completed) {
    const previous = grouped[grouped.length - 1];
    if (interval.param.group && previous?.param.group === interval.param.group) {
      previous.end = interval.end;
      previous.params?.push(interval.param);
    } else {
      grouped.push({ ...interval, ...(interval.param.group ? { params: [interval.param] } : {}) });
    }
  }
  const identified = locateIdentified(text, grouped, identifiedParams).located;

  const pills: { start: number; end: number; segment: Segment }[] = [
    ...grouped.map((c) => ({
      start: c.start,
      end: c.end,
      segment: {
        type: "completed",
        value: text.slice(c.start, c.end),
        param: c.param,
        ...(c.params ? { params: c.params } : {}),
      } as Segment,
    })),
    ...identified.map((i) => ({
      start: i.start,
      end: i.end,
      segment: { type: "identified", value: i.param.text, param: i.param } as Segment,
    })),
  ].sort((a, b) => a.start - b.start);

  const result: Segment[] = [];
  let pos = 0;
  for (const pill of pills) {
    if (pill.start > pos) {
      result.push({ type: "text", value: text.slice(pos, pill.start) });
    }
    result.push(pill.segment);
    pos = pill.end;
  }
  const remaining = text.slice(pos);
  if (remaining) {
    result.push({ type: "text", value: remaining });
  }

  return result;
}

/**
 * Checks which completed params still exist in the new text.
 */
export function reconcileParams(
  text: string,
  completedParams: CompletedParamState[],
): { valid: CompletedParamState[]; invalid: CompletedParamState[] } {
  const { located, missing } = locateCompleted(text, completedParams);
  const brokenGroups = new Set(missing.map((param) => param.group).filter(Boolean));
  const valid = located
    .map((entry) => entry.param)
    .filter((param) => !brokenGroups.has(param.group));
  return { valid, invalid: completedParams.filter((param) => !valid.includes(param)) };
}

/**
 * Checks which identified params still locate in the new text outside
 * completed-param coverage. Mirrors reconcileParams for identified state:
 * a param whose text was edited away — or now only occurs inside a completed
 * param — is invalid and must be dropped (its plain text stays in the input).
 */
export function reconcileIdentifiedParams(
  text: string,
  completedParams: CompletedParamState[],
  identifiedParams: IdentifiedParamState[],
): { valid: IdentifiedParamState[]; invalid: IdentifiedParamState[] } {
  const completed = locateCompleted(text, completedParams).located;
  const { located, missing } = locateIdentified(text, completed, identifiedParams);
  return { valid: located.map((l) => l.param), invalid: missing };
}
