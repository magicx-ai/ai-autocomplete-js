import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  AutocompleteResult,
  InputItem,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";
const DEBOUNCE_WAIT_MS = 500;

type Options = AIAutocompleteOptions & { commitOnWordEnd: boolean };

const SIZE_SUGGESTION: Suggestion = {
  parameter: "Size",
  text: "Size",
  required: true,
  options: ["M", "S", "L", "XL"].map((text) => ({ text, is_tappable: true, kind: null })),
};

const PRODUCT_TYPE_SUGGESTION: Suggestion = {
  parameter: "product_type",
  text: "product type",
  required: true,
  options: ["Leggings", "Sneakers"].map((text) => ({ text, is_tappable: true, kind: null })),
};

const SIZE_M: InputItem = {
  parameter: "Size",
  text: "m",
  state: "completed",
  source: "identified",
};

function placeholderSuggestion(text: string): Suggestion {
  return { parameter: "placeholder", text, required: false, options: [] };
}

function respond(suggestions: Suggestion[], input: InputItem[] = []): AutocompleteResponse {
  return {
    data: { raw_query: "", input, suggestions },
    meta: { request_id: "req", request_at: "2026-10-15T12:00:00Z" },
  };
}

interface Serve {
  /** Keep the Size suggestion active for every query, not only the empty one. */
  sizeAlways?: boolean;
  /** Identified input per raw_query. */
  identified?: Record<string, InputItem[]>;
}

function serve({ sizeAlways = false, identified = {} }: Serve = {}) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const rawQuery = body.data.raw_query;
      // The placeholder is the lead-in the typed text starts with. Filtering
      // starts after it, so "size m" filters Size options by "m".
      const suggestions =
        rawQuery === "" || sizeAlways
          ? [placeholderSuggestion(sizeAlways ? "size" : "Find"), SIZE_SUGGESTION]
          : [PRODUCT_TYPE_SUGGESTION];
      return HttpResponse.json(respond(suggestions, identified[rawQuery] ?? []));
    }),
  );
}

function create(commitOnWordEnd: boolean | undefined, extra: Partial<AIAutocompleteOptions> = {}) {
  const el = document.createElement("div");
  const options = {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    ...extra,
    ...(commitOnWordEnd === undefined ? {} : { commitOnWordEnd }),
  } as Options;
  const instance = new AIAutocomplete(el, options);
  return instance;
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, DEBOUNCE_WAIT_MS));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function typeEach(instance: AIAutocomplete, text: string, from = 1) {
  for (let end = from; end <= text.length; end++) instance.handleTextChange(text.slice(0, end));
}

function key(name: "Enter" | "Tab") {
  return new KeyboardEvent("keydown", { key: name, cancelable: true });
}

const identifiedTexts = (instance: AIAutocomplete) =>
  instance.getState().identifiedParams.map((p) => `${p.parameter}:${p.text}`);
const completedTexts = (instance: AIAutocomplete) =>
  instance.getState().completedParams.map((p) => `${p.suggestionParameter}:${p.text}`);

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("commitOnWordEnd", () => {
  describe("default (option absent)", () => {
    it("promotes an exact match at once while the word is still being typed", async () => {
      serve();
      const instance = create(undefined);
      await ready(instance);

      instance.handleTextChange("S");
      await vi.waitFor(() => expect(completedTexts(instance)).toEqual(["Size:S"]));

      instance.destroy();
    });
  });

  describe("option true", () => {
    it("1. does not promote an exact match while the word is still being typed", async () => {
      serve();
      const instance = create(true);
      await ready(instance);

      for (const prefix of ["S", "Sh", "Sho", "Shoe", "Shoes"]) {
        instance.handleTextChange(prefix);
        expect(instance.getState().completedParams).toHaveLength(0);
      }
      await settle(instance);
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("2. does not commit a server identified param while the word is still being typed", async () => {
      serve({ identified: { "Find m": [SIZE_M] } });
      const instance = create(true);
      await ready(instance);

      typeEach(instance, "Find m");
      await settle(instance);
      expect(instance.getState().identifiedParams).toHaveLength(0);
      expect(instance.getState().completedParams).toHaveLength(0);

      for (const prefix of ["Find me", "Find mer", "Find meri", "Find merin", "Find merino"]) {
        instance.handleTextChange(prefix);
        expect(instance.getState().identifiedParams).toHaveLength(0);
        expect(instance.getState().completedParams).toHaveLength(0);
      }
      await settle(instance);
      expect(instance.getState().identifiedParams).toHaveLength(0);
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("3. a trailing space commits the exact match, keeping the typed case", async () => {
      serve({ sizeAlways: true });
      const instance = create(true);
      await ready(instance);

      instance.handleTextChange("size m");
      expect(instance.getState().completedParams).toHaveLength(0);
      instance.handleTextChange("size m ");

      expect(instance.getState().completedParams).toHaveLength(1);
      expect(instance.getState().completedParams[0]).toMatchObject({
        suggestionParameter: "Size",
        text: "m",
      });

      instance.destroy();
    });

    it("4. holds an identified param until a space ends the word", async () => {
      serve({ identified: { "size m": [SIZE_M], "size m ": [SIZE_M] } });
      const instance = create(true);
      await ready(instance);

      instance.handleTextChange("size m");
      await settle(instance);
      expect(instance.getState().identifiedParams).toHaveLength(0);

      instance.handleTextChange("size m ");
      await vi.waitFor(() => expect(identifiedTexts(instance)).toContain("Size:m"));

      instance.destroy();
    });

    it("5a. Enter ends the word and submits the exact match as a completed param", async () => {
      serve({ sizeAlways: true });
      const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
      const instance = create(true, { onSubmit });
      await ready(instance);

      instance.handleTextChange("size m");
      await settle(instance);
      expect(instance.getState().completedParams).toHaveLength(0);
      instance.handleKeyDown(key("Enter"));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].completed_params).toContainEqual(
        expect.objectContaining({ parameter: "Size", text: "m" }),
      );

      instance.destroy();
    });

    it("5b. Enter ends the word and submits a held identified param", async () => {
      serve({ identified: { "size m": [SIZE_M] } });
      const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
      const instance = create(true, { onSubmit });
      await ready(instance);

      instance.handleTextChange("size m");
      await settle(instance);
      expect(instance.getState().identifiedParams).toHaveLength(0);
      instance.handleKeyDown(key("Enter"));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const submitted = onSubmit.mock.calls[0][0];
      expect(submitted.identified_params).toContainEqual({ parameter: "Size", text: "m" });

      instance.destroy();
    });

    it("6a. Tab ends the word and commits the exact match", async () => {
      serve({ sizeAlways: true });
      const instance = create(true);
      await ready(instance);

      instance.handleTextChange("size m");
      await settle(instance);
      expect(instance.getState().completedParams).toHaveLength(0);
      instance.handleKeyDown(key("Tab"));

      expect(completedTexts(instance)).toEqual(["Size:m"]);

      instance.destroy();
    });

    it("6b. Tab with no exact match and nothing held still highlights the first option", async () => {
      serve({ sizeAlways: true });
      const instance = create(true);
      await ready(instance);

      instance.handleTextChange("size zz");
      await settle(instance);
      instance.handleKeyDown(key("Tab"));

      expect(instance.getState().completedParams).toHaveLength(0);
      expect(instance.getState().activeDropdownIndex).toBeGreaterThanOrEqual(0);

      instance.destroy();
    });

    it("7. prefilled text counts as ended and admits the identified param", async () => {
      serve({ identified: { "size m": [SIZE_M] } });
      const instance = create(true);
      await ready(instance);

      instance.prefillText("size m");
      await vi.waitFor(() => expect(identifiedTexts(instance)).toContain("Size:m"));

      instance.destroy();
    });

    it("8. discards a held identified param when the shopper types on", async () => {
      serve({ identified: { "Find m": [SIZE_M] } });
      const instance = create(true);
      await ready(instance);

      typeEach(instance, "Find m");
      await settle(instance);
      instance.handleTextChange("Find me");
      instance.handleTextChange("Find me ");
      await settle(instance);

      expect(identifiedTexts(instance)).not.toContain("Size:m");
      expect(instance.getState().identifiedParams).toHaveLength(0);

      instance.destroy();
    });
  });
});
