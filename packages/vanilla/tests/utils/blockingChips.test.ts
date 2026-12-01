import { describe, expect, it } from "vitest";
import type { CompletedParamState, CustomFieldsReport, Segment } from "../../src/shared-types";
import { blockingChips } from "../../src/utils/blockingChips";

function completed(id: string, parameter: string, text: string, value?: string): Segment {
  const param = {
    id,
    parameter,
    text,
    value,
    placeholder: "",
    kind: null,
    suggestionParameter: parameter,
    options: [],
  } as unknown as CompletedParamState;
  return { type: "completed", value: text, param };
}

function report(blocking: CustomFieldsReport["blocking_filters"]): CustomFieldsReport {
  return {
    applied_filters: [],
    dropped_filters: [],
    items: { total: 0, matched: [] },
    blocking_filters: blocking,
  };
}

describe("blockingChips", () => {
  const segments: Segment[] = [
    { type: "text", value: "Find " },
    completed("footwear", "category", "Mens Footwear", "Shoes > Mens Footwear"),
    { type: "text", value: " for " },
    completed("men", "Gender", "Men"),
    { type: "text", value: " " },
    {
      type: "identified",
      value: "under $50",
      param: { id: "price", parameter: "price", text: "under $50" },
    },
  ];

  it("names each chip whose filter blocks the result, largest total first", () => {
    const chips = blockingChips(
      segments,
      report([
        { parameter: "price", value: "50", op: "lt", total: 12 },
        { parameter: "category", value: "Shoes > Mens Footwear", op: "eq", total: 3 },
      ]),
    );

    expect(chips).toEqual([
      { paramId: "price", text: "under $50", total: 12 },
      { paramId: "footwear", text: "Mens Footwear", total: 3 },
    ]);
  });

  it("matches a chip by its parameter and value, whatever their case", () => {
    const chips = blockingChips(
      segments,
      report([{ parameter: "gender", value: "men", op: "eq", total: 40 }]),
    );

    expect(chips).toEqual([{ paramId: "men", text: "Men", total: 40 }]);
  });

  it("names no chip for a filter no chip shows", () => {
    expect(
      blockingChips(
        segments,
        report([{ parameter: "Gender", value: "Women", op: "eq", total: 9 }]),
      ),
    ).toEqual([]);
  });

  it("names no chip without a report or blocking filters", () => {
    expect(blockingChips(segments, null)).toEqual([]);
    expect(blockingChips(segments, report(undefined))).toEqual([]);
  });
});
