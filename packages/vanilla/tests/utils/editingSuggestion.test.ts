import { describe, expect, it } from "vitest";
import type { CompletedParamState } from "../../src/shared-types";
import {
  completionNaming,
  editingSuggestion,
  isSmartSuggestion,
} from "../../src/utils/traditionalAutocompleteSuggestion";

function edited(overrides: Partial<CompletedParamState> = {}): CompletedParamState {
  return {
    id: "p1",
    placeholder: "{{WOMEN_TYPE_1}}",
    parameter: "Women type",
    text: "Shoes",
    kind: null,
    suggestionParameter: "Women type",
    suggestionPlaceholder: "Women type",
    options: [{ text: "Shoes", kind: null, is_tappable: true, parameter: "Women type" }],
    ...overrides,
  };
}

describe("editingSuggestion", () => {
  it("asks a Smart Suggestion pick again as the Smart Suggestion, under its header", () => {
    const pick = edited(completionNaming("Women type", "Smart Suggestion"));

    const suggestion = editingSuggestion(pick);

    expect(isSmartSuggestion(suggestion)).toBe(true);
    expect(suggestion.text).toBe("Smart Suggestion");
    expect(suggestion.options).toEqual(pick.options);
  });

  it("leaves the title empty for a Smart Suggestion pick made without a header, for the dropdowns to label", () => {
    // The server left the list's text empty, so the pick saved no header
    const pick = edited(completionNaming("Women type"));

    const suggestion = editingSuggestion(pick);

    expect(isSmartSuggestion(suggestion)).toBe(true);
    expect(suggestion.text).toBe("");
  });

  it("asks any other pick again under its own question", () => {
    const pick = edited({ suggestionParameter: "color", suggestionPlaceholder: "Color" });

    const suggestion = editingSuggestion(pick);

    expect(isSmartSuggestion(suggestion)).toBe(false);
    expect(suggestion).toEqual({
      parameter: "color",
      text: "Color",
      required: true,
      options: pick.options,
    });
  });
});
