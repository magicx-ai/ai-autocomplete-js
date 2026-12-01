import { describe, expect, it } from "vitest";
import type { CompletedParamState, Segment, Suggestion } from "../../src/shared-types";
import {
  buildRecentlySuggested,
  coveredEnd,
  isTrailingCovered,
  rebaseAnchor,
} from "../../src/utils/pendingSpan";

function completedParam(id: string, text: string): CompletedParamState {
  return {
    id,
    placeholder: "",
    parameter: "value",
    text,
    kind: null,
    suggestionParameter: "value",
    suggestionPlaceholder: "value",
    options: [],
  };
}

function suggestion(type: string, text: string): Suggestion {
  return { parameter: type, text, required: true, options: [] };
}

function completedSeg(text: string): Segment {
  return { type: "completed", value: text, param: completedParam(`p-${text}`, text) };
}

function identifiedSeg(text: string): Segment {
  return { type: "identified", value: text, param: { id: `i-${text}`, parameter: "field", text } };
}

describe("coveredEnd", () => {
  it("returns filterBase when there are no pill segments", () => {
    const segments: Segment[] = [{ type: "text", value: "Pizza with cheese" }];
    expect(coveredEnd(segments, 6)).toBe(6);
  });

  it("returns the end offset of the last pill when it exceeds filterBase", () => {
    // "Pizza with cheese" — completed pill "cheese" covers [11, 17).
    const segments: Segment[] = [{ type: "text", value: "Pizza with " }, completedSeg("cheese")];
    expect(coveredEnd(segments, 0)).toBe(17);
  });

  it("counts identified pills as coverage", () => {
    // "cheese none" — identified "none" covers [7, 11).
    const segments: Segment[] = [{ type: "text", value: "cheese " }, identifiedSeg("none")];
    expect(coveredEnd(segments, 0)).toBe(11);
  });
});

describe("isTrailingCovered", () => {
  it("is true when only whitespace follows the anchor", () => {
    const segments: Segment[] = [{ type: "text", value: "Pizza " }];
    expect(isTrailingCovered(segments, 5)).toBe(true);
  });

  it("is false while uncovered non-whitespace text follows the anchor", () => {
    const segments: Segment[] = [{ type: "text", value: "Pizza none" }];
    expect(isTrailingCovered(segments, 6)).toBe(false);
  });

  it("is true once the trailing text is covered by an identified pill", () => {
    // anchor 7, identified pill covers [7, 11)
    const segments: Segment[] = [{ type: "text", value: "cheese " }, identifiedSeg("none")];
    expect(isTrailingCovered(segments, 7)).toBe(true);
  });

  it("is true once the trailing text is covered by a completed pill", () => {
    const segments: Segment[] = [{ type: "text", value: "A " }, completedSeg("large")];
    expect(isTrailingCovered(segments, 2)).toBe(true);
  });

  it("is false when covered pill text is followed by more uncovered text", () => {
    const segments: Segment[] = [
      { type: "text", value: "cheese " },
      identifiedSeg("none"),
      { type: "text", value: " thanks" },
    ];
    expect(isTrailingCovered(segments, 7)).toBe(false);
  });
});

describe("buildRecentlySuggested", () => {
  it("maps suggestions to {type, text} wire entries", () => {
    const snap = [suggestion("special_instructions", "special instructions")];
    expect(buildRecentlySuggested(snap, [])).toEqual([
      { parameter: "special_instructions", text: "special instructions" },
    ]);
  });

  it("puts snapshot entries first, then current on-screen suggestions", () => {
    const snap = [suggestion("a", "A")];
    const current = [suggestion("b", "B")];
    expect(buildRecentlySuggested(snap, current)).toEqual([
      { parameter: "a", text: "A" },
      { parameter: "b", text: "B" },
    ]);
  });

  it("dedupes by type, keeping the snapshot entry", () => {
    const snap = [suggestion("a", "A-snapshot")];
    const current = [suggestion("a", "A-current"), suggestion("b", "B")];
    expect(buildRecentlySuggested(snap, current)).toEqual([
      { parameter: "a", text: "A-snapshot" },
      { parameter: "b", text: "B" },
    ]);
  });

  it("carries the whole deduped union — no client-side cap re-deriving the server's limit", () => {
    const snap = [suggestion("a", "A"), suggestion("b", "B"), suggestion("c", "C")];
    const current = [suggestion("d", "D"), suggestion("e", "E")];
    expect(buildRecentlySuggested(snap, current)).toEqual([
      { parameter: "a", text: "A" },
      { parameter: "b", text: "B" },
      { parameter: "c", text: "C" },
      { parameter: "d", text: "D" },
      { parameter: "e", text: "E" },
    ]);
  });

  it("carries the texts of the tappable options that were shown", () => {
    const shown: Suggestion = {
      ...suggestion("Flight destination", "Flight destination"),
      options: [
        { text: "San Francisco", is_tappable: true },
        { text: "San Diego", is_tappable: true },
        { text: "or type something else...", is_tappable: false },
      ],
    };
    expect(buildRecentlySuggested([], [shown])).toEqual([
      {
        parameter: "Flight destination",
        text: "Flight destination",
        options: ["San Francisco", "San Diego"],
      },
    ]);
  });

  it("joins the options a question showed in the snapshot and on screen now", () => {
    const snap: Suggestion = {
      ...suggestion("Flight destination", "Flight destination"),
      options: [
        { text: "Tokyo", is_tappable: true },
        { text: "Paris", is_tappable: true },
      ],
    };
    const current: Suggestion = {
      ...suggestion("Flight destination", "Flight destination"),
      options: [
        { text: "Paris", is_tappable: true },
        { text: "Paris, Texas", is_tappable: true },
      ],
    };
    expect(buildRecentlySuggested([snap], [current])).toEqual([
      {
        parameter: "Flight destination",
        text: "Flight destination",
        options: ["Tokyo", "Paris", "Paris, Texas"],
      },
    ]);
  });

  it("excludes placeholder suggestions from both sides", () => {
    const snap = [suggestion("placeholder", "Create a"), suggestion("a", "A")];
    const current = [suggestion("placeholder", "Create a"), suggestion("b", "B")];
    expect(buildRecentlySuggested(snap, current)).toEqual([
      { parameter: "a", text: "A" },
      { parameter: "b", text: "B" },
    ]);
  });
});

describe("rebaseAnchor", () => {
  it("returns the anchor unchanged when the text is identical", () => {
    expect(rebaseAnchor("cheese notes", "cheese notes", 7)).toBe(7);
  });

  it("returns the anchor unchanged for edits at/after the anchor", () => {
    // Typing in the trailing region ("notes" → "notess").
    expect(rebaseAnchor("cheese notes", "cheese notess", 7)).toBe(7);
  });

  it("shifts the anchor right for an insertion entirely before it", () => {
    expect(rebaseAnchor("cheese notes", "extra cheese notes", 7)).toBe(13);
  });

  it("shifts the anchor left for a deletion entirely before it", () => {
    expect(rebaseAnchor("extra cheese notes", "cheese notes", 13)).toBe(7);
  });

  it("returns null when the edit straddles the anchor", () => {
    // "se no" (spanning offset 7) replaced by "XX".
    expect(rebaseAnchor("cheese notes", "cheeXXtes", 7)).toBeNull();
  });
});
