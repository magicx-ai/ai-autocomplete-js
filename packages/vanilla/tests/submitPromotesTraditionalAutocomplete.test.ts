import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  AutocompleteResult,
  Suggestion,
  SuggestionOption,
} from "../src/shared-types";
import { isTraditionalAutocompleteSuggestion } from "../src/utils/traditionalAutocompleteSuggestion";
import { server } from "./mocks/server";

// A submit says the query is finished, the same as a space after the last
// word. So a submit turns a typed word into a completed param when it equals
// exactly one traditional autocomplete candidate. Typing does not; Tab picks
// the first candidate, as a tap would.

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";

const STARTING_PILL: Suggestion = {
  parameter: "Color",
  text: "Color",
  required: true,
  options: [{ text: "Pink", is_tappable: true, kind: null }],
};

function candidate(text: string, parameter: string): SuggestionOption {
  return { text, parameter, is_tappable: true, kind: null };
}

// Candidates for "blue": a colour, and product names that start with it.
const BLUE_CANDIDATES = [
  candidate("Blue", "Color"),
  candidate("Blueberry Latte", "Color"),
  candidate("Blue Haven", "Color"),
  candidate("Ocean Blue", "Color"),
];

function traditionalAutocomplete(options: SuggestionOption[]): Suggestion {
  return {
    parameter: "",
    text: "",
    required: false,
    type: { kind: "traditional_autocomplete" },
    options,
  };
}

function answer(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "req", request_at: "2026-11-11T12:00:00Z", traditional_autocomplete: true },
  };
}

/** Serves the starting pill for "", and the given candidates for any other raw query. */
function serve(candidates: SuggestionOption[]) {
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      return HttpResponse.json(
        body.data.raw_query === ""
          ? answer([STARTING_PILL])
          : answer([traditionalAutocomplete(candidates)]),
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
    commitOnWordEnd: true,
    ...extra,
  } as AIAutocompleteOptions);
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

async function showCandidates(instance: AIAutocomplete, typed: string) {
  instance.handleTextChange(typed);
  await vi.waitFor(() =>
    expect(instance.getState().suggestions.some(isTraditionalAutocompleteSuggestion)).toBe(true),
  );
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function key(name: "Enter" | "Tab") {
  return new KeyboardEvent("keydown", { key: name, cancelable: true });
}

function submitted(onSubmit: ReturnType<typeof vi.fn>): AutocompleteResult {
  expect(onSubmit).toHaveBeenCalledTimes(1);
  return onSubmit.mock.calls[0][0] as AutocompleteResult;
}

function realParams(result: AutocompleteResult) {
  return result.completed_params.filter((param) => param.text !== "skipped");
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

describe("submit promotes a traditional autocomplete exact match", () => {
  it("Enter submits a typed word equal to one candidate as that candidate's completed param", async () => {
    serve(BLUE_CANDIDATES);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await ready(instance);
    await showCandidates(instance, "blue");
    expect(instance.getState().completedParams).toEqual([]);

    instance.handleKeyDown(key("Enter"));

    const params = realParams(submitted(onSubmit));
    expect(params).toHaveLength(1);
    expect(params[0].parameter).toBe("Color");
    expect(params[0].text.toLowerCase()).toBe("blue");
    instance.destroy();
  });

  it("Enter promotes when the match is case-insensitive", async () => {
    serve(BLUE_CANDIDATES);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await ready(instance);
    await showCandidates(instance, "BLUE");

    instance.handleKeyDown(key("Enter"));

    expect(realParams(submitted(onSubmit))).toEqual([
      expect.objectContaining({ parameter: "Color" }),
    ]);
    instance.destroy();
  });

  it("Enter promotes from the candidates on screen while the response for the full word is still in flight", async () => {
    let releaseFullWord: () => void = () => {};
    server.use(
      http.post(SUGGEST, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        const rawQuery = body.data.raw_query;
        if (rawQuery === "") return HttpResponse.json(answer([STARTING_PILL]));
        if (rawQuery === "blue") {
          await new Promise<void>((resolve) => {
            releaseFullWord = resolve;
          });
        }
        return HttpResponse.json(answer([traditionalAutocomplete(BLUE_CANDIDATES)]));
      }),
    );
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await ready(instance);
    await showCandidates(instance, "bl");
    instance.handleTextChange("blue");
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(true));

    instance.handleKeyDown(key("Enter"));

    expect(realParams(submitted(onSubmit))).toEqual([
      expect.objectContaining({ parameter: "Color" }),
    ]);
    releaseFullWord();
    instance.destroy();
  });

  it("Enter submits plain text when the typed word only starts candidates", async () => {
    serve(BLUE_CANDIDATES);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await ready(instance);
    await showCandidates(instance, "blu");

    instance.handleKeyDown(key("Enter"));

    const result = submitted(onSubmit);
    expect(realParams(result)).toEqual([]);
    instance.destroy();
  });

  it("Enter submits plain text when candidates of two parameters both equal the typed word", async () => {
    serve([candidate("Blue", "Color"), candidate("Blue", "Collection")]);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit });
    await ready(instance);
    await showCandidates(instance, "blue");

    instance.handleKeyDown(key("Enter"));

    expect(realParams(submitted(onSubmit))).toEqual([]);
    instance.destroy();
  });

  it("Enter promotes the candidate when the commitOnWordEnd option is absent", async () => {
    serve(BLUE_CANDIDATES);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit, commitOnWordEnd: undefined });
    await ready(instance);
    await showCandidates(instance, "blue");
    expect(instance.getState().completedParams).toEqual([]);

    instance.handleKeyDown(key("Enter"));

    expect(realParams(submitted(onSubmit))).toEqual([
      expect.objectContaining({ parameter: "Color" }),
    ]);
    instance.destroy();
  });

  it("the built-in submit button promotes the candidate the same way as Enter", async () => {
    serve(BLUE_CANDIDATES);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    const instance = create({ onSubmit, renderMode: "full" });
    await ready(instance);
    await showCandidates(instance, "blue");

    const button = document.querySelector<HTMLButtonElement>(".magicx-aia-submit");
    expect(button).not.toBeNull();
    button?.click();

    expect(realParams(submitted(onSubmit))).toEqual([
      expect.objectContaining({ parameter: "Color" }),
    ]);
    instance.destroy();
  });
});

describe("only a submit promotes a traditional autocomplete exact match", () => {
  it("typing the whole candidate does not promote it", async () => {
    serve(BLUE_CANDIDATES);
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "blue");
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(instance.getState().completedParams).toEqual([]);
    instance.destroy();
  });

  it("Tab picks the first candidate, as a tap would", async () => {
    serve(BLUE_CANDIDATES);
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "blue");

    instance.handleKeyDown(key("Tab"));

    expect(instance.getState().completedParams.map((param) => param.text)).toEqual(["Blue"]);
    instance.destroy();
  });
});
