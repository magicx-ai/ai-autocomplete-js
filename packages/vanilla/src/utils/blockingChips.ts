import type { CustomFieldsReport, Segment } from "../shared-types";

/** A chip in the input whose removal finds items, and how many. */
export interface BlockingChip {
  paramId: string;
  text: string;
  total: number;
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * The chips that `blocking_filters` names, in the report's order (largest total first).
 * A completed chip matches on parameter and value. An identified chip is a typed span, so it matches on parameter.
 */
export function blockingChips(
  segments: readonly Segment[],
  report: CustomFieldsReport | null,
): BlockingChip[] {
  const chips: BlockingChip[] = [];
  for (const filter of report?.blocking_filters ?? []) {
    for (const segment of segments) {
      if (segment.type === "text" || chips.some((chip) => chip.paramId === segment.param.id))
        continue;
      if (!sameName(segment.param.parameter, filter.parameter)) continue;
      if (segment.type === "completed") {
        const values = (segment.params ?? [segment.param]).map(
          (param) => param.value ?? param.text,
        );
        if (!values.some((value) => sameName(value, filter.value))) continue;
      }
      chips.push({ paramId: segment.param.id, text: segment.value, total: filter.total });
    }
  }
  return chips;
}
