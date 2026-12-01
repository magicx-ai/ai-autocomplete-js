import { describe, expect, it } from "vitest";
import type { CompletedParamState, SkippedParamState } from "../../src/shared-types";
import { answerKey, answerKeyOf } from "../../src/utils/answerKey";

function param(parameter: string, text: string, extra: Partial<CompletedParamState> = {}) {
  return {
    id: `${parameter}-${text}`,
    placeholder: "",
    parameter,
    text,
    kind: null,
    suggestionParameter: parameter,
    suggestionPlaceholder: parameter,
    options: [],
    ...extra,
  } as CompletedParamState;
}

function skipped(parameter: string): SkippedParamState {
  return { id: `skip-${parameter}`, parameter, suggestionPlaceholder: parameter };
}

describe("answerKeyOf", () => {
  it("is the same for two states that ask the same question", () => {
    const first = {
      text: "jackets men",
      completedParams: [param("category", "men")],
      skippedParams: [],
    };
    const second = {
      text: "jackets men",
      // Another object with another client id: the same answer to the server.
      completedParams: [param("category", "men", { id: "other" })],
      skippedParams: [],
    };
    expect(answerKeyOf(first)).toBe(answerKeyOf(second));
  });

  it("matches the key of the request buildQuery makes for the state", () => {
    const state = {
      text: "jackets men",
      completedParams: [param("category", "men")],
      skippedParams: [],
    };
    const completed = [param("category", "men", { placeholder: "{{CATEGORY_1}}" })];
    expect(answerKeyOf(state)).toBe(answerKey("jackets {{CATEGORY_1}}", completed, []));
  });

  it.each([
    ["other text", { text: "jackets mens" }],
    ["a trailing space, which ends the word for the server", { text: "jackets men " }],
    ["a typed word that became a completed param", { completedParams: [param("category", "men")] }],
    ["a skipped param", { skippedParams: [skipped("size")] }],
  ])("differs for %s", (_name, change) => {
    const base = { text: "jackets men", completedParams: [], skippedParams: [] };
    expect(answerKeyOf({ ...base, ...change })).not.toBe(answerKeyOf(base));
  });

  it("differs when the same words answer another parameter or carry another value", () => {
    const asCategory = {
      text: "men",
      completedParams: [param("category", "men")],
      skippedParams: [],
    };
    const asGender = { text: "men", completedParams: [param("gender", "men")], skippedParams: [] };
    const withValue = {
      text: "men",
      completedParams: [param("category", "men", { value: "Apparel > Men" })],
      skippedParams: [],
    };
    expect(answerKeyOf(asGender)).not.toBe(answerKeyOf(asCategory));
    expect(answerKeyOf(withValue)).not.toBe(answerKeyOf(asCategory));
  });

  it("ignores a skip of a parameter that was filled anyway, as the request does", () => {
    const filled = { text: "men", completedParams: [param("category", "men")], skippedParams: [] };
    expect(answerKeyOf({ ...filled, skippedParams: [skipped("category")] })).toBe(
      answerKeyOf(filled),
    );
  });
});
