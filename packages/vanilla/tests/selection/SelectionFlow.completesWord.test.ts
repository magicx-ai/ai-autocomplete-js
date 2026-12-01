import { describe, expect, it } from "vitest";
import { computeSelectionPatch, type SelectionInputs } from "../../src/selection/SelectionFlow";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../../src/shared-types";

interface JoiningSuggestion extends Suggestion {
  completes_word?: boolean;
}

function option(text: string): SuggestionOption {
  return { text, kind: null, is_tappable: true };
}

function select(
  text: string,
  active: JoiningSuggestion,
  picked: SuggestionOption,
  overrides: Partial<SelectionInputs> = {},
) {
  return computeSelectionPatch(
    {
      text,
      filterBase: text.length,
      completedParams: [],
      actionableSuggestions: [active],
      filteredOptions: active.options ?? [],
      placeholderText: "",
      ...overrides,
    },
    picked,
  );
}

describe("computeSelectionPatch completes_word contract", () => {
  const seoul: CompletedParamState = {
    id: "origin-1",
    placeholder: "",
    parameter: "origin",
    text: "Seoul",
    kind: null,
    suggestionParameter: "origin",
    suggestionPlaceholder: "From",
    options: [option("Seoul")],
  };

  it.each([
    "Istanb",
    "airport",
  ])("replaces the last typed word %s after a completed param when completes_word is true", (typedWord) => {
    const picked = option("Istanbul Airport");
    const active: JoiningSuggestion = {
      parameter: "destination",
      text: "To",
      required: true,
      options: [picked],
      completes_word: true,
    };

    const result = select(`flight from Seoul to ${typedWord}`, active, picked, {
      completedParams: [seoul],
    });

    expect(result?.patch.text).toBe("flight from Seoul to Istanbul Airport ");
    expect(result?.patch.completedParams).toEqual([
      seoul,
      expect.objectContaining({
        text: "Istanbul Airport",
        parameter: "destination",
        suggestionParameter: "destination",
        suggestionPlaceholder: "To",
      }),
    ]);
  });

  it.each([
    "flights to",
    "flights to ",
  ])("appends Tokyo with one space without removing overlap from %j when completes_word is false", (text) => {
    const picked = option("Tokyo");
    const active: JoiningSuggestion = {
      parameter: "destination",
      text: "To",
      required: true,
      options: [picked],
      completes_word: false,
    };

    const result = select(text, active, picked);

    expect(result?.patch.text).toBe("flights to Tokyo ");
    expect(result?.patch.completedParams?.[0]).toMatchObject({
      parameter: "destination",
      text: "Tokyo",
    });
  });

  it("keeps overlap removal when completes_word is absent", () => {
    const picked = option("red dress");
    const active: JoiningSuggestion = {
      parameter: "product",
      text: "Product",
      required: true,
      options: [picked],
    };

    expect(select("red", active, picked)?.patch.text).toBe("red dress ");
  });

  it.each([
    true,
    false,
    undefined,
  ])("keeps traditional_autocomplete word replacement and naming when completes_word is %s", (completesWord) => {
    const picked = { ...option("Istanbul Airport"), parameter: "destination" };
    const active: JoiningSuggestion = {
      parameter: "",
      text: "",
      required: false,
      type: { kind: "traditional_autocomplete" },
      options: [picked],
      ...(completesWord === undefined ? {} : { completes_word: completesWord }),
    };

    const result = select("flight from Seoul to Istanb", active, picked, {
      filterBase: "flight from Seoul ".length,
      completedParams: [seoul],
    });

    expect(result?.patch.text).toBe("flight from Seoul to Istanbul Airport ");
    expect(result?.patch.completedParams).toEqual([
      seoul,
      expect.objectContaining({
        text: "Istanbul Airport",
        parameter: "destination",
        suggestionParameter: "destination",
        suggestionValueType: { kind: "traditional_autocomplete" },
        suggestionPlaceholder: "destination",
      }),
    ]);
    expect(result?.telemetry.key).toBe("destination");
  });
});
