import type {
  AutocompleteResult,
  CompletedParamState,
  CustomFieldsReport,
  IdentifiedParamState,
  SkippedParamState,
} from "../shared-types";
import { buildQuery } from "./buildQuery";
import { toWireIdentifiedParams } from "./identifiedParams";
import { withSkippedParams } from "./skippedParams";

/**
 * Fields of an {@link AutocompleteResult} that come from the latest server
 * response rather than from the input. Both default to "nothing yet".
 */
export interface SubmitResultExtras {
  /** Server-identified params (`state.identifiedParams`). Default: none. */
  identifiedParams?: IdentifiedParamState[];
  /** Server's "query is complete" verdict (`state.isReady`). Default: false. */
  isReady?: boolean;
  /**
   * The catalog report the latest response carried
   * (`state.customFields`). Default: none, and the result then has no
   * `custom_fields` key at all — mirroring the wire, where the block is absent
   * rather than null when no catalog was read.
   */
  customFields?: CustomFieldsReport | null;
  /**
   * The block does not answer this query: it came from an answer to an
   * earlier query, or from one that only completes the word being typed.
   * Marks the result `custom_fields_stale: true`. Default: false.
   */
  customFieldsStale?: boolean;
}

/**
 * Builds the `AutocompleteResult` handed to `onSubmit` and `onResult`: the
 * placeholder-tokenized raw query plus the completed params, with skipped
 * suggestions folded in (see {@link withSkippedParams}), the server-identified
 * params in their wire shape, and the server's readiness verdict.
 *
 * Shared by every submit path — vanilla Enter / submit button, the React Tier 1
 * component, the Angular Tier 1 component — and by the core's per-response
 * `result` event, so none of them can drift on what a result contains.
 */
export function buildSubmitResult(
  text: string,
  completedParams: CompletedParamState[],
  skippedParams: SkippedParamState[] = [],
  extras: SubmitResultExtras = {},
): AutocompleteResult {
  const { rawQuery, completedParams: finalParams } = buildQuery(text, completedParams);
  return {
    query: text.trim(),
    raw_query: rawQuery,
    completed_params: withSkippedParams(finalParams, skippedParams),
    identified_params: toWireIdentifiedParams(extras.identifiedParams ?? []),
    is_ready: extras.isReady ?? false,
    ...(extras.customFields ? { custom_fields: extras.customFields } : {}),
    ...(extras.customFields && extras.customFieldsStale ? { custom_fields_stale: true } : {}),
  };
}
