import { describe, expect, it } from "vitest";
import type { CompletedParamState, IdentifiedParamState } from "../../src/shared-types";
import {
  deriveSegments,
  reconcileIdentifiedParams,
  reconcileParams,
} from "../../src/utils/segments";

function completedParam(id: string, text: string, type = "value"): CompletedParamState {
  return {
    id,
    placeholder: "",
    parameter: type,
    text,
    kind: null,
    suggestionParameter: type,
    suggestionPlaceholder: type,
    options: [],
  };
}

function identifiedParam(
  id: string,
  text: string,
  type = "special_instructions",
): IdentifiedParamState {
  return { id, parameter: type, text };
}

describe("deriveSegments — completed params", () => {
  it("splits text into text and completed segments", () => {
    const params = [completedParam("p1", "email")];
    const segments = deriveSegments("Send email now", params);
    expect(segments).toEqual([
      { type: "text", value: "Send " },
      { type: "completed", value: "email", param: params[0] },
      { type: "text", value: " now" },
    ]);
  });
});

describe("deriveSegments — identified params", () => {
  it("renders an identified param as an identified pill segment", () => {
    const identified = [identifiedParam("i1", "none")];
    const segments = deriveSegments("Pizza with cheese none", [], identified);
    expect(segments).toEqual([
      { type: "text", value: "Pizza with cheese " },
      { type: "identified", value: "none", param: identified[0] },
    ]);
  });

  it("renders identified pills after completed pills in mixed text", () => {
    const completed = [completedParam("p1", "cheese", "topping")];
    const identified = [identifiedParam("i1", "none")];
    const segments = deriveSegments("Pizza with cheese none", completed, identified);
    expect(segments).toEqual([
      { type: "text", value: "Pizza with " },
      { type: "completed", value: "cheese", param: completed[0] },
      { type: "text", value: " " },
      { type: "identified", value: "none", param: identified[0] },
    ]);
  });

  it("skips identified params whose text no longer appears", () => {
    const identified = [identifiedParam("i1", "none")];
    const segments = deriveSegments("Pizza with cheese", [], identified);
    expect(segments).toEqual([{ type: "text", value: "Pizza with cheese" }]);
  });

  it("never carves an identified segment out of a completed param's coverage", () => {
    // "none" only occurs inside the completed param's text — the identified
    // param must not claim it (identified never overlaps completed).
    const completed = [completedParam("p1", "none whatsoever", "note")];
    const identified = [identifiedParam("i1", "none")];
    const segments = deriveSegments("Say none whatsoever", completed, identified);
    expect(segments).toEqual([
      { type: "text", value: "Say " },
      { type: "completed", value: "none whatsoever", param: completed[0] },
    ]);
  });

  it("locates the identified occurrence outside completed coverage when text repeats", () => {
    const completed = [completedParam("p1", "large", "size")];
    const identified = [identifiedParam("i1", "large")];
    const segments = deriveSegments("A large pizza large", completed, identified);
    expect(segments).toEqual([
      { type: "text", value: "A " },
      { type: "completed", value: "large", param: completed[0] },
      { type: "text", value: " pizza " },
      { type: "identified", value: "large", param: identified[0] },
    ]);
  });

  it("renders multiple identified params in order", () => {
    const identified = [identifiedParam("i1", "ring"), identifiedParam("i2", "doorbell", "other")];
    const segments = deriveSegments("please ring the doorbell", [], identified);
    expect(segments).toEqual([
      { type: "text", value: "please " },
      { type: "identified", value: "ring", param: identified[0] },
      { type: "text", value: " the " },
      { type: "identified", value: "doorbell", param: identified[1] },
    ]);
  });
});

describe("reconcileParams", () => {
  it("keeps params still present and drops missing ones", () => {
    const keep = completedParam("p1", "email");
    const drop = completedParam("p2", "urgent");
    const { valid, invalid } = reconcileParams("Send email now", [keep, drop]);
    expect(valid).toEqual([keep]);
    expect(invalid).toEqual([drop]);
  });
});

describe("reconcileIdentifiedParams", () => {
  it("keeps identified params whose text still matches", () => {
    const keep = identifiedParam("i1", "none");
    const { valid, invalid } = reconcileIdentifiedParams("cheese none", [], [keep]);
    expect(valid).toEqual([keep]);
    expect(invalid).toEqual([]);
  });

  it("drops identified params whose text no longer matches (user edited it)", () => {
    const gone = identifiedParam("i1", "none");
    const { valid, invalid } = reconcileIdentifiedParams("cheese non", [], [gone]);
    expect(valid).toEqual([]);
    expect(invalid).toEqual([gone]);
  });

  it("drops identified params that only match inside completed-param coverage", () => {
    const completed = [completedParam("p1", "none whatsoever", "note")];
    const overlapping = identifiedParam("i1", "none");
    const { valid, invalid } = reconcileIdentifiedParams("Say none whatsoever", completed, [
      overlapping,
    ]);
    expect(valid).toEqual([]);
    expect(invalid).toEqual([overlapping]);
  });
});
