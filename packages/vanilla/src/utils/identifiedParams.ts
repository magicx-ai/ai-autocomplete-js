import type { IdentifiedParam, IdentifiedParamState } from "../shared-types";

/**
 * Projects client-side identified-param state onto its wire shape.
 *
 * The one place the `{ parameter, text }` form is spelled out. Both the request
 * body (`api.ts`) and the `AutocompleteResult` handed to `onResult` /
 * `onSubmit` go through it, so the params the consumer receives are exactly
 * the ones the server was told about.
 */
export function toWireIdentifiedParams(params: IdentifiedParamState[]): IdentifiedParam[] {
  return params.map((p) => ({ parameter: p.parameter, text: p.text }));
}
