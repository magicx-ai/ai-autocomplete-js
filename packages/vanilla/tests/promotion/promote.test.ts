import { describe, expect, it } from "vitest";
import { tryPromoteExactMatch } from "../../src/promotion/promote";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../../src/shared-types";

function opt(text: string, kind: SuggestionOption["kind"] = null): SuggestionOption {
  return { text, kind, is_tappable: true };
}

function suggestion(type: string, options: SuggestionOption[]): Suggestion {
  return { parameter: type, text: type, required: true, options };
}

function completed(text: string, type = "type"): CompletedParamState {
  return {
    id: crypto.randomUUID(),
    placeholder: "",
    parameter: type,
    text,
    kind: null,
    suggestionParameter: type,
    suggestionPlaceholder: type,
    options: [],
  };
}

describe("tryPromoteExactMatch — fresh mode", () => {
  it("returns null when no active suggestion exists", () => {
    expect(
      tryPromoteExactMatch({
        mode: "fresh",
        text: "anything",
        completedParams: [],
        suggestions: [],
        filterBase: 0,
        filterInProgress: false,
      }),
    ).toBeNull();
  });

  it("returns null when typed query doesn't exact-match any option", () => {
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "ema",
      completedParams: [],
      suggestions: [suggestion("type", [opt("email"), opt("call")])],
      filterBase: 0,
      filterInProgress: false,
    });
    expect(result).toBeNull();
  });

  it("carries the matched option's icon onto the promoted param", () => {
    const iconed: SuggestionOption = { ...opt("email"), icon: "mail", icon_svg: "<svg/>" };
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "email",
      completedParams: [],
      suggestions: [suggestion("type", [iconed, opt("call")])],
      filterBase: 0,
      filterInProgress: false,
    });
    expect(result?.patch.completedParams?.[0]).toMatchObject({ icon: "mail", icon_svg: "<svg/>" });
  });

  it("promotes when typed query matches an option exactly (case-insensitive)", () => {
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "EMAIL",
      completedParams: [],
      suggestions: [suggestion("type", [opt("email"), opt("call")])],
      filterBase: 0,
      filterInProgress: false,
    });
    expect(result).not.toBeNull();
    expect(result?.patch.text).toBe("EMAIL");
    expect(result?.patch.completedParams).toHaveLength(1);
    // Preserves the user's typed casing for downstream deriveSegments.
    expect(result?.patch.completedParams?.[0].text).toBe("EMAIL");
    expect(result?.caretPos).toBe(5);
  });

  it("removes the consumed suggestion from the patch", () => {
    const sug = suggestion("type", [opt("email")]);
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "email",
      completedParams: [],
      suggestions: [sug],
      filterBase: 0,
      filterInProgress: false,
    });
    expect(result?.patch.suggestions).toEqual([]);
  });

  it("places caret past a trailing space when one already exists", () => {
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "email ",
      completedParams: [],
      suggestions: [suggestion("type", [opt("email")])],
      filterBase: 0,
      filterInProgress: false,
    });
    expect(result?.caretPos).toBe(6);
  });
});

describe("tryPromoteExactMatch — edit mode", () => {
  it("returns null while the editing param is still in completedParams", () => {
    const editing = completed("email");
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: "email",
      completedParams: [editing],
      editingParam: editing,
      editingAnchor: 0,
      editingTail: 5,
    });
    expect(result).toBeNull();
  });

  it("returns null when the editing range does not exact-match a cached option", () => {
    const editing = completed("email");
    editing.options = [opt("email"), opt("call")];
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: "ema",
      completedParams: [],
      editingParam: editing,
      editingAnchor: 0,
      editingTail: 3,
    });
    expect(result).toBeNull();
  });

  it("promotes when the editing range matches a cached option exactly", () => {
    const editing = completed("email");
    editing.options = [opt("email"), opt("call")];
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: "call",
      completedParams: [],
      editingParam: editing,
      editingAnchor: 0,
      editingTail: 4,
    });
    expect(result).not.toBeNull();
    expect(result?.patch.text).toBe("call");
    expect(result?.patch.completedParams).toHaveLength(1);
    expect(result?.patch.completedParams?.[0].text).toBe("call");
    expect(result?.patch.editingParam).toBeNull();
    expect(result?.patch.editingAnchor).toBeNull();
    expect(result?.patch.editingTail).toBeNull();
    expect(result?.caretPos).toBe(4);
  });

  // Same rule as ReEditManager.selectOption: committing a re-edited answer
  // mid-text parks the caret at the END of the input, or the caret-at-end
  // dropdown gate would close the options box right as the follow-up
  // suggestion arrives. Typing the exact match is just the other way of
  // committing the same change.
  it("parks the caret at the end of the text when the promoted param is mid-text", () => {
    const editing = completed("Paris");
    editing.options = [opt("Paris"), opt("Rome")];
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: "Fly to Rome next week",
      completedParams: [],
      editingParam: editing,
      editingAnchor: 7,
      editingTail: 11,
    });
    expect(result).not.toBeNull();
    expect(result?.caretPos).toBe("Fly to Rome next week".length);
    expect(result?.patch.caretOffset).toBe("Fly to Rome next week".length);
    expect(result?.patch.filterBase).toBe("Fly to Rome next week".length);
  });

  it("inserts the new param in text-order among the existing completed params", () => {
    const editing = completed("middle");
    editing.options = [opt("middle"), opt("changed")];
    // text-order: paramA … editingRange … paramB
    const paramA = completed("alpha", "a");
    const paramB = completed("beta", "b");
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: "alpha changed beta",
      completedParams: [paramA, paramB],
      editingParam: editing,
      editingAnchor: 6,
      editingTail: 13,
    });
    expect(result).not.toBeNull();
    const params = result?.patch.completedParams ?? [];
    expect(params.map((p) => p.text)).toEqual(["alpha", "changed", "beta"]);
  });
});

describe("tryPromoteExactMatch — fresh mode, phrase from the cut word", () => {
  const pants = suggestion("product_type", [
    opt("Pantalones de hombre"),
    opt("Pantalones de mujer"),
  ]);

  it("promotes the whole typed phrase when phraseExactMatch is on", () => {
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "pantalones de mujer",
      completedParams: [],
      suggestions: [pants],
      filterBase: 10,
      filterInProgress: false,
      phraseExactMatch: true,
    });
    expect(result?.patch.completedParams?.map((p) => p.text)).toEqual(["pantalones de mujer"]);
    expect(result?.caretPos).toBe("pantalones de mujer".length);
  });

  it("returns null when phraseExactMatch is off", () => {
    const result = tryPromoteExactMatch({
      mode: "fresh",
      text: "pantalones de mujer",
      completedParams: [],
      suggestions: [pants],
      filterBase: 10,
      filterInProgress: false,
    });
    expect(result).toBeNull();
  });
});

it.each(["fresh", "submit"] as const)("returns the matched suggestion in %s mode", (mode) => {
  const completion: Suggestion = {
    ...suggestion("", [
      { ...opt("Blueberry Latte"), parameter: "Color" },
      { ...opt("Blue"), parameter: "Color" },
    ]),
    type: { kind: "traditional_autocomplete" },
  };
  const color = suggestion("Color", [opt("Pink"), opt("Blue")]);
  const suggestions =
    mode === "submit" ? [suggestion("Size", [opt("Large")]), completion] : [completion, color];
  const result = tryPromoteExactMatch({
    mode,
    text: "blue",
    completedParams: [],
    suggestions,
    filterBase: 0,
    filterInProgress: false,
  });

  expect(result).not.toBeNull();
  expect(result).toHaveProperty("suggestion", mode === "submit" ? completion : color);
});
