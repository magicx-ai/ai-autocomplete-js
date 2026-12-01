import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import { deriveAll } from "../src/derive/state";
import type {
  AutocompleteResponse,
  AutocompleteResult,
  CompletedParamState,
  Suggestion,
  SuggestionOption,
} from "../src/shared-types";
import { isTraditionalAutocompleteSuggestion } from "../src/utils/traditionalAutocompleteSuggestion";
import { server } from "./mocks/server";

// A traditional autocomplete suggestion with `completes_word: true` completes
// only the LAST word of the text after the last completed param ("재미있는 인"
// → "인형쿠션"), not the whole phrase. Without the field it behaves as before.

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";

const STARTING_PILL: Suggestion = {
  parameter: "type",
  text: "type",
  required: true,
  options: [{ text: "toy", is_tappable: true, kind: null }],
};

function candidate(text: string, parameter = "product_type"): SuggestionOption {
  return { text, value: text, parameter, is_tappable: true, kind: null };
}

function traditionalAutocomplete(
  options: SuggestionOption[],
  completesWord: boolean | undefined,
): Suggestion {
  return {
    parameter: "",
    text: "",
    required: false,
    type: { kind: "traditional_autocomplete" },
    options,
    ...(completesWord !== undefined && { completes_word: completesWord }),
  };
}

function answer(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "req", request_at: "2026-11-23T12:00:00Z", traditional_autocomplete: true },
  };
}

function serve(options: SuggestionOption[], completesWord: boolean | undefined) {
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      return HttpResponse.json(
        body.data.raw_query === ""
          ? answer([STARTING_PILL])
          : answer([traditionalAutocomplete(options, completesWord)]),
      );
    }),
  );
}

function create(extra: Partial<AIAutocompleteOptions> = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return new AIAutocomplete(el, {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    closeDropdownOnBlur: false,
    ...extra,
  } as AIAutocompleteOptions);
}

async function showCandidates(instance: AIAutocomplete, typed: string) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
  instance.handleTextChange(typed);
  await vi.waitFor(() =>
    expect(instance.getState().suggestions.some(isTraditionalAutocompleteSuggestion)).toBe(true),
  );
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function key(name: "Enter" | "Tab") {
  return new KeyboardEvent("keydown", { key: name, cancelable: true });
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

describe("completes_word on a traditional autocomplete suggestion — selection", () => {
  it("a pick replaces only the last typed word and keeps earlier words as typed text", async () => {
    serve([candidate("인형쿠션"), candidate("인형")], true);
    const instance = create();
    await showCandidates(instance, "재미있는 인");

    instance.selectOption(candidate("인형쿠션"));

    const state = instance.getState();
    expect(state.text).toBe("재미있는 인형쿠션 ");
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0]).toMatchObject({
      parameter: "product_type",
      text: "인형쿠션",
      value: "인형쿠션",
    });
    // "재미있는" stays plain typed text in front of the pick.
    expect(state.segments.map((segment) => [segment.type, segment.value])).toEqual([
      ["text", "재미있는 "],
      ["completed", "인형쿠션"],
      ["text", " "],
    ]);
    instance.destroy();
  });

  it("commits the pick with the same naming as a traditional autocomplete pick without the field", async () => {
    serve([candidate("인형쿠션")], true);
    const flagged = create();
    await showCandidates(flagged, "재미있는 인");
    flagged.selectOption(candidate("인형쿠션"));
    const withField = flagged.getState().completedParams[0];
    flagged.destroy();

    server.resetHandlers();
    serve([candidate("인형쿠션")], undefined);
    const plain = create();
    await showCandidates(plain, "재미있는 인");
    plain.selectOption(candidate("인형쿠션"));
    const withoutField = plain.getState().completedParams[0];
    plain.destroy();

    const naming = (param: CompletedParamState) => ({
      parameter: param.parameter,
      suggestionParameter: param.suggestionParameter,
      suggestionValueType: param.suggestionValueType,
      suggestionPlaceholder: param.suggestionPlaceholder,
      placeholder: param.placeholder,
    });
    expect(naming(withField)).toEqual(naming(withoutField));
  });

  // Typed "빨간 인" and option "빨간 인형": without the field the typed phrase
  // inside the option is absorbed; with it only the last word "인" is replaced.
  it.each([
    [true, "빨간 빨간 인형 "],
    [false, "빨간 인형 "],
    [undefined, "빨간 인형 "],
  ])("completes_word %s: a pick of a phrase-matching option leaves %j", async (completesWord, expected) => {
    serve([candidate("빨간 인형")], completesWord);
    const instance = create();
    await showCandidates(instance, "빨간 인");

    instance.selectOption(candidate("빨간 인형"));

    expect(instance.getState().text).toBe(expected);
    expect(instance.getState().completedParams[0]).toMatchObject({ text: "빨간 인형" });
    instance.destroy();
  });

  it("replaces only the last word after the last completed param", async () => {
    serve([candidate("인형쿠션")], true);
    const instance = create();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
    instance.selectOption({ text: "toy", is_tappable: true, kind: null });
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    await showCandidates(instance, "Toy 재미있는 인");

    instance.selectOption(candidate("인형쿠션"));

    const state = instance.getState();
    expect(state.text).toBe("Toy 재미있는 인형쿠션 ");
    expect(state.completedParams.map((param) => param.text)).toEqual(["Toy", "인형쿠션"]);
    instance.destroy();
  });
});

describe("completes_word on a traditional autocomplete suggestion — keyboard", () => {
  it("Enter on a highlighted option replaces only the last word", async () => {
    serve([candidate("인형쿠션"), candidate("인형")], true);
    const instance = create();
    await showCandidates(instance, "재미있는 인");

    instance.setActiveDropdownIndex(1);
    instance.handleKeyDown(key("Enter"));

    expect(instance.getState().text).toBe("재미있는 인형 ");
    expect(instance.getState().completedParams.map((param) => param.text)).toEqual(["인형"]);
    instance.destroy();
  });

  it("Tab picks the first option and replaces only the last word", async () => {
    serve([candidate("인형쿠션"), candidate("인형")], true);
    const instance = create();
    await showCandidates(instance, "재미있는 인");

    instance.handleKeyDown(key("Tab"));

    expect(instance.getState().text).toBe("재미있는 인형쿠션 ");
    expect(instance.getState().completedParams.map((param) => param.text)).toEqual(["인형쿠션"]);
    instance.destroy();
  });

  it("Enter with nothing highlighted submits a whole last word equal to one option as its param", async () => {
    serve([candidate("인형"), candidate("인형쿠션")], true);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await showCandidates(instance, "재미있는 인형");

    instance.handleKeyDown(key("Enter"));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const params = onSubmit.mock.calls[0][0].completed_params.filter(
      (param) => param.text !== "skipped",
    );
    expect(params).toEqual([expect.objectContaining({ parameter: "product_type", text: "인형" })]);
    expect(instance.getState().text).toBe("재미있는 인형");
    instance.destroy();
  });

  it("without the field, Enter submit still compares the whole open phrase", async () => {
    serve([candidate("인형"), candidate("인형쿠션")], undefined);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await showCandidates(instance, "재미있는 인형");

    instance.handleKeyDown(key("Enter"));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const params = onSubmit.mock.calls[0][0].completed_params.filter(
      (param) => param.text !== "skipped",
    );
    expect(params).toEqual([]);
    instance.destroy();
  });
});

describe("completes_word on a traditional autocomplete suggestion — derived options", () => {
  function derive(text: string, completesWord: boolean | undefined, completed = 0) {
    const base = create().getState();
    const completedParams: CompletedParamState[] =
      completed > 0
        ? [
            {
              id: "toy-1",
              placeholder: "type",
              parameter: "type",
              text: "Toy",
              kind: null,
              suggestionParameter: "type",
              suggestionPlaceholder: "type",
              options: [],
            },
          ]
        : [];
    return deriveAll(
      {
        ...base,
        text,
        filterBase: text.length,
        completedParams,
        isFocused: true,
        suggestions: [traditionalAutocomplete([candidate("빨간 인형")], completesWord)],
      },
      {},
    );
  }

  it.each([
    [true, "인"],
    [false, "빨간 인"],
    [undefined, "빨간 인"],
  ])("completes_word %s: the highlighted text is %j", (completesWord, matched) => {
    expect(derive("빨간 인", completesWord).filteredOptions[0].matchedText).toBe(matched);
  });

  it("reads the last word only from the text after the last completed param", () => {
    expect(derive("Toy 빨간 인", true, 1).filteredOptions[0].matchedText).toBe("인");
    expect(derive("Toy 빨간 인", undefined, 1).filteredOptions[0].matchedText).toBe(" 빨간 인");
  });

  it("keeps every option on screen whatever the typed word is", () => {
    expect(derive("빨간 xyz", true).filteredOptions.map((option) => option.text)).toEqual([
      "빨간 인형",
    ]);
  });
});
