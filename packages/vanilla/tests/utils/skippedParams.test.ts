import { describe, expect, it } from "vitest";
import type { CompletedParam, SkippedParamState } from "../../src/shared-types";
import { SKIPPED_PARAM_TEXT, withSkippedParams } from "../../src/utils/skippedParams";

function skipped(type: string): SkippedParamState {
  return { id: `id-${type}`, parameter: type, suggestionPlaceholder: type };
}

const GOAL: CompletedParam = {
  placeholder: "{{GOAL_1}}",
  parameter: "goal",
  text: "revenue",
  kind: null,
};

describe("withSkippedParams", () => {
  it("returns the completed array untouched when nothing was skipped", () => {
    const completed = [GOAL];
    expect(withSkippedParams(completed, [])).toBe(completed);
  });

  it("appends a skipped entry with an empty placeholder and the 'skipped' sentinel", () => {
    expect(withSkippedParams([GOAL], [skipped("contact")])).toEqual([
      GOAL,
      { placeholder: "", parameter: "contact", text: SKIPPED_PARAM_TEXT, kind: null },
    ]);
  });

  it("keeps skip order and appends all of them after the completed params", () => {
    const merged = withSkippedParams([GOAL], [skipped("contact"), skipped("timing")]);
    expect(merged.map((p) => p.parameter)).toEqual(["goal", "contact", "timing"]);
  });

  it("drops a skip whose type ended up filled anyway", () => {
    // The user skipped "goal", then typed a goal that the server identified —
    // reporting the parameter as both answered and declined is contradictory.
    const merged = withSkippedParams([GOAL], [skipped("goal"), skipped("contact")]);
    expect(merged).toEqual([
      GOAL,
      { placeholder: "", parameter: "contact", text: SKIPPED_PARAM_TEXT, kind: null },
    ]);
  });

  it("works with no completed params at all", () => {
    expect(withSkippedParams([], [skipped("goal")])).toEqual([
      { placeholder: "", parameter: "goal", text: SKIPPED_PARAM_TEXT, kind: null },
    ]);
  });
});
