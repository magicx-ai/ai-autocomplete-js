import type { CompletedParamState, SkippedParamState } from "../shared-types";
import { buildQuery } from "./buildQuery";
import { withSkippedParams } from "./skippedParams";

/**
 * Names the query a `/suggest` answer was asked for: the raw query with its
 * placeholder tokens, each completed param behind them, and the skipped
 * params. Two states with the same key ask the server the same question, so
 * the answer to one is the answer to the other.
 *
 * `completedParams` carry their placeholders, as `buildQuery` returns them.
 *
 * This is the query alone. The fetch controller adds the request settings
 * that change an answer (language, currency, additional context) and says why
 * the rest of the request body is left out: see its `requestKey`.
 */
export function answerKey(
  rawQuery: string,
  completedParams: CompletedParamState[],
  skippedParams: SkippedParamState[],
): string {
  return JSON.stringify([
    rawQuery,
    withSkippedParams(completedParams, skippedParams).map((param) => [
      param.placeholder,
      param.parameter,
      (param as CompletedParamState).value ?? param.text ?? "",
    ]),
  ]);
}

/** The {@link answerKey} of the query a state holds right now. */
export function answerKeyOf(state: {
  text: string;
  completedParams: CompletedParamState[];
  skippedParams: SkippedParamState[];
}): string {
  const { rawQuery, completedParams } = buildQuery(state.text, state.completedParams);
  return answerKey(rawQuery, completedParams, state.skippedParams);
}
