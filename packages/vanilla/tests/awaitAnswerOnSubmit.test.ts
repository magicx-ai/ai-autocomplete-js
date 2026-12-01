import { delay, HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  AutocompleteResult,
  CustomFieldsReport,
  Suggestion,
  SuggestionOption,
} from "../src/shared-types";
import { isTraditionalAutocompleteSuggestion } from "../src/utils/traditionalAutocompleteSuggestion";
import { server } from "./mocks/server";

// A submit hands the host `custom_fields`. They must answer the query that is
// submitted, not the one an earlier response answered: Enter right after
// typing "men" used to carry the block of the completions shown for the open
// word (no filters), and the answer with the filters landed a moment later.

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";

const STARTING_PILL: Suggestion = {
  parameter: "Color",
  text: "Color",
  required: true,
  options: [{ text: "Pink", is_tappable: true, kind: null }],
};

const NEXT_PILL: Suggestion = {
  parameter: "size",
  text: "Size",
  required: false,
  options: [{ text: "M", is_tappable: true, kind: null }],
};

function candidate(text: string, parameter: string): SuggestionOption {
  return { text, parameter, is_tappable: true, kind: null };
}

const MEN_CANDIDATES = [candidate("Men", "category"), candidate("Mens Shoes", "category")];

/** What a completions answer carries: no filter was read from the query. */
function completionsReport(query: string): CustomFieldsReport {
  return {
    applied_filters: [],
    dropped_filters: [],
    items: { total: 0, matched: [] },
    search_query: query,
  };
}

/** What the full answer carries: one filter per completed param, else one read from the words. */
function fullReport(request: AutocompleteRequest): CustomFieldsReport {
  const filled = request.data.completed_params.filter((param) => param.text !== "skipped");
  return {
    applied_filters:
      filled.length > 0
        ? filled.map((param) => ({ parameter: param.parameter, value: param.text ?? "", op: "eq" }))
        : [{ parameter: "read_from", value: request.data.raw_query, op: "eq" }],
    dropped_filters: [],
    items: { total: 1, matched: [{ source_id: "item-1", title: "Field Jacket" }] },
    search_query: "",
  };
}

function response(
  suggestions: Suggestion[],
  customFields?: CustomFieldsReport,
  traditionalAutocomplete = false,
): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions,
      ...(customFields ? { custom_fields: customFields } : {}),
      is_ready: customFields !== undefined && !traditionalAutocomplete,
    },
    meta: {
      request_id: "req",
      request_at: "2026-11-27T12:00:00Z",
      ...(traditionalAutocomplete ? { traditional_autocomplete: true } : {}),
    },
  };
}

interface ServeOptions {
  /** Answer a word still being typed with completions, when the request accepts them. */
  completions?: SuggestionOption[];
  /** The completions complete the last word only, not the whole typed text. */
  completesWord?: boolean;
  /** Milliseconds a full answer to typed text takes. */
  fullDelayMs?: number;
  /** Fail full answers to typed text with this status. */
  fullStatus?: number;
  /** Milliseconds the starting state takes, read when the request arrives. */
  startDelayMs?: () => number;
  /** Answer completions even to a request that does not accept them. */
  alwaysCompletions?: boolean;
  /** The question a full answer to typed text asks. Default: the size pill. */
  fullQuestion?: Suggestion;
}

/** Serves /suggest the way the server does, and records every request body. */
function serve({
  completions,
  completesWord,
  fullDelayMs = 0,
  fullStatus,
  startDelayMs,
  alwaysCompletions,
  fullQuestion = NEXT_PILL,
}: ServeOptions = {}) {
  const requests: AutocompleteRequest[] = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      requests.push(body);
      const raw = body.data.raw_query;
      if (raw === "") {
        const startDelay = startDelayMs?.() ?? 0;
        if (startDelay > 0) await delay(startDelay);
        return HttpResponse.json(response([STARTING_PILL]));
      }
      const wordOpen = !raw.endsWith(" ") && !raw.endsWith("}}");
      if (
        completions &&
        wordOpen &&
        (alwaysCompletions || body.data.accepts_traditional_autocomplete)
      ) {
        return HttpResponse.json(
          response(
            [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                ...(completesWord ? { completes_word: true } : {}),
                options: completions,
              },
            ],
            completionsReport(raw),
            true,
          ),
        );
      }
      if (fullDelayMs > 0) await delay(fullDelayMs);
      if (fullStatus) return new HttpResponse(null, { status: fullStatus });
      // Once a param is filled the next question is the size pill again.
      if (raw.includes("{{") || fullQuestion === NEXT_PILL) {
        return HttpResponse.json(response([NEXT_PILL], fullReport(body)));
      }
      // The typed text is read as the value in progress for the question.
      const asked = response([fullQuestion], fullReport(body));
      asked.data.input = [{ parameter: fullQuestion.parameter, text: raw, state: "in_progress" }];
      return HttpResponse.json(asked);
    }),
  );
  return requests;
}

function create(extra: Partial<AIAutocompleteOptions> = {}, renderMode = "headless") {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    renderMode,
    apiConfig: { apiKey: "test" },
    closeDropdownOnBlur: false,
    autoFocus: false,
    onError: () => {},
    ...extra,
  } as AIAutocompleteOptions);
  return { el, instance };
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

/** Types `text` and waits for the completions of its open word to show. */
async function showCompletions(instance: AIAutocomplete, text: string) {
  instance.handleTextChange(text);
  await vi.waitFor(() =>
    expect(instance.getState().suggestions.some(isTraditionalAutocompleteSuggestion)).toBe(true),
  );
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

/** Types `text` and waits for the answer to it, past both debounce windows. */
async function typeAndSettle(instance: AIAutocomplete, text: string) {
  instance.handleTextChange(text);
  await new Promise((resolve) => setTimeout(resolve, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function enter(instance: AIAutocomplete) {
  instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
}

const seeAll = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".magicx-aia-see-all");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function typedRequests(requests: AutocompleteRequest[]) {
  return requests.filter((request) => request.data.raw_query !== "");
}

type OnSubmit = (result: AutocompleteResult) => void;

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

describe("awaitAnswerOnSubmit off (default)", () => {
  it("submits at once and marks a block that only completes the typed word as stale", async () => {
    serve({ completions: MEN_CANDIDATES });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    expect(result.custom_fields?.applied_filters).toEqual([]);
    expect(result.custom_fields_stale).toBe(true);
    instance.destroy();
  });

  it("marks a block from the answer to earlier text as stale", async () => {
    serve({ fullDelayMs: 150 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await typeAndSettle(instance, "red ");
    instance.handleTextChange("red shoes ");

    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.query).toBe("red shoes");
    expect(result.custom_fields?.applied_filters[0].value).toBe("red ");
    expect(result.custom_fields_stale).toBe(true);
    instance.destroy();
  });

  it("leaves a block that answers the submitted query unmarked", async () => {
    serve();
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await typeAndSettle(instance, "red shoes ");

    enter(instance);

    const result = onSubmit.mock.calls[0][0];
    expect(result.custom_fields?.applied_filters[0].value).toBe("red shoes ");
    expect("custom_fields_stale" in result).toBe(false);
    expect("custom_fields_stale" in instance.getResult()).toBe(false);
    instance.destroy();
  });

  it("sends no request of its own for the submit", async () => {
    const requests = serve({ completions: MEN_CANDIDATES });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await showCompletions(instance, "jackets men");
    const before = requests.length;

    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    await wait(500);
    // No word was promoted, so nothing changed: nothing more is asked.
    expect(requests).toHaveLength(before);
    instance.destroy();
  });

  it("after reset(), the same text typed again carries no block until its answer is in", async () => {
    let startDelay = 0;
    serve({ fullDelayMs: 150, startDelayMs: () => startDelay });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await typeAndSettle(instance, "red shoes ");
    expect(instance.getState().customFields).not.toBeNull();

    // The new session's starting state is still on its way when the shopper
    // types the same words and submits.
    startDelay = 300;
    instance.reset();
    instance.handleTextChange("red shoes ");
    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.query).toBe("red shoes");
    // reset() cleared the block: there is none to hand over and none to mark.
    expect("custom_fields" in result).toBe(false);
    expect("custom_fields_stale" in result).toBe(false);
    instance.destroy();
  });
});

describe("awaitAnswerOnSubmit on", () => {
  it("Enter over completions waits for the full answer and submits its filters", async () => {
    const requests = serve({ completions: MEN_CANDIDATES, fullDelayMs: 60 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");
    const before = requests.length;

    enter(instance);

    // The typed word became the param at once; the submit waits for its answer.
    expect(instance.getState().completedParams.map((param) => param.parameter)).toEqual([
      "category",
    ]);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(instance.getState().isSubmitting).toBe(true);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    expect(result.custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    expect(result.is_ready).toBe(true);
    expect("custom_fields_stale" in result).toBe(false);
    // One request for the submitted query, asking for the whole answer.
    const sent = requests.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0].data.raw_query).toBe("{{CATEGORY_1}}");
    expect(sent[0].data.accepts_traditional_autocomplete).toBeUndefined();
    instance.destroy();
  });

  it("submits the filters of the query whose last word Enter promoted", async () => {
    serve({ completions: MEN_CANDIDATES, completesWord: true, fullDelayMs: 40 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "jackets men");

    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("jackets {{CATEGORY_1}}");
    expect(result.custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    instance.destroy();
  });

  it("asks for a full answer when no typed word was promoted", async () => {
    const requests = serve({ completions: [candidate("Mens Shoes", "category")] });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "jackets men");

    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.completed_params).toEqual([]);
    expect(result.custom_fields?.applied_filters).toEqual([
      { parameter: "read_from", value: "jackets men", op: "eq" },
    ]);
    expect(requests[requests.length - 1].data.accepts_traditional_autocomplete).toBeUndefined();
    instance.destroy();
  });

  it("submits at once when the stored answer already answers the query", async () => {
    const requests = serve();
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await typeAndSettle(instance, "red shoes ");
    const before = requests.length;

    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters[0].value).toBe("red shoes ");
    expect(requests).toHaveLength(before);
    instance.destroy();
  });

  it("reuses the request already on the wire for the submitted query", async () => {
    const requests = serve({ fullDelayMs: 200 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    instance.handleTextChange("red shoes ");
    await vi.waitFor(() => expect(typedRequests(requests)).toHaveLength(1));

    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters[0].value).toBe("red shoes ");
    await wait(400);
    expect(typedRequests(requests)).toHaveLength(1);
    instance.destroy();
  });

  it("sends the request at once, past the debounce, when none is on the wire", async () => {
    const requests = serve();
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    instance.handleTextChange("red shoes ");

    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters[0].value).toBe("red shoes ");
    await wait(400);
    // The debounce ticks pending for the same text sent nothing more.
    expect(typedRequests(requests)).toHaveLength(1);
    instance.destroy();
  });

  it("submits once without custom_fields when the answer takes longer than the timeout", async () => {
    serve({ fullDelayMs: 300 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true, submitAnswerTimeoutMs: 60 });
    await ready(instance);
    await typeAndSettle(instance, "red ");
    instance.handleTextChange("red shoes ");

    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.query).toBe("red shoes");
    expect("custom_fields" in result).toBe(false);
    expect("custom_fields_stale" in result).toBe(false);
    // The late answer lands in state and submits nothing more.
    await vi.waitFor(() =>
      expect(instance.getState().customFields?.applied_filters[0].value).toBe("red shoes "),
    );
    await wait(200);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it.each([
    500, 404,
  ])("submits once without custom_fields when the request fails with %i", async (status) => {
    serve({ completions: MEN_CANDIDATES, fullStatus: status });
    const onSubmit = vi.fn<OnSubmit>();
    const onError = vi.fn();
    const { instance } = create({ onSubmit, onError, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    expect("custom_fields" in result).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    await wait(100);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it("submits once without custom_fields on a network error", async () => {
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    serve();
    await ready(instance);
    server.use(http.post(SUGGEST, () => HttpResponse.error()));
    instance.handleTextChange("red shoes ");

    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect("custom_fields" in onSubmit.mock.calls[0][0]).toBe(false);
    instance.destroy();
  });

  it("after reset(), the same text typed again waits for its own answer", async () => {
    let startDelay = 0;
    serve({ fullDelayMs: 100, startDelayMs: () => startDelay });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await typeAndSettle(instance, "red shoes ");

    startDelay = 300;
    instance.reset();
    instance.handleTextChange("red shoes ");
    enter(instance);

    // The answer of the session before the reset is not this submit's.
    expect(onSubmit).not.toHaveBeenCalled();
    expect(instance.getState().isSubmitting).toBe(true);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters[0].value).toBe("red shoes ");
    instance.destroy();
  });

  it("reset() while it waits cancels the submit", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    instance.reset();

    expect(instance.getState().isSubmitting).toBe(false);
    await wait(400);
    expect(onSubmit).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("destroy() while it waits cancels the submit", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({
      onSubmit,
      awaitAnswerOnSubmit: true,
      submitAnswerTimeoutMs: 200,
    });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    instance.destroy();

    // Neither the answer nor the timeout submits for an instance that is gone.
    await wait(400);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a host setting equal completed params again does not cancel the wait", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 100 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    // A controlled wrapper pushes its copy of the params back on re-render.
    instance.update({ completedParams: [...instance.getState().completedParams] });

    expect(instance.getState().isSubmitting).toBe(true);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    instance.destroy();
  });

  it("gives up after four requests that never answer the query, and submits without custom_fields", async () => {
    // A server that answers completions whatever the request accepts.
    const requests = serve({
      completions: [candidate("Mens Shoes", "category")],
      alwaysCompletions: true,
    });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "jackets men");
    const before = requests.length;

    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const result = onSubmit.mock.calls[0][0];
    expect(result.query).toBe("jackets men");
    expect("custom_fields" in result).toBe(false);
    expect("custom_fields_stale" in result).toBe(false);
    expect(requests.slice(before)).toHaveLength(4);
    await wait(300);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(requests.slice(before)).toHaveLength(4);
    instance.destroy();
  });

  it("asks again when the language the answer was read in has changed", async () => {
    const requests = serve();
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true, language: "en-US" });
    await ready(instance);
    await typeAndSettle(instance, "red shoes ");
    const before = requests.length;

    instance.update({ language: "es" });
    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(requests.slice(before)).toHaveLength(1);
    expect(requests[requests.length - 1].meta.language).toBe("es");
    instance.destroy();
  });

  it("ignores a second Enter while it waits", async () => {
    const requests = serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");
    const before = requests.length;

    enter(instance);
    enter(instance);
    await wait(30);
    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await wait(200);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(requests.slice(before)).toHaveLength(1);
    instance.destroy();
  });

  it("ignores a second Enter with submitProgress off, where nothing is marked", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true, submitProgress: false });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    expect(instance.getState().isSubmitting).toBe(false);
    enter(instance);

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await wait(200);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it("typing cancels the wait without calling onSubmit", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    expect(instance.getState().isSubmitting).toBe(true);
    instance.handleTextChange(`${instance.getState().text} j`);

    expect(instance.getState().isSubmitting).toBe(false);
    await wait(600);
    expect(onSubmit).not.toHaveBeenCalled();

    // The next Enter is a submit of its own.
    enter(instance);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    instance.destroy();
  });

  it("selecting a product cancels the wait without calling onSubmit", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    instance.selectProduct({ id: "item-1", title: "Field Jacket" });

    expect(instance.getState().isSubmitting).toBe(false);
    await wait(300);
    expect(onSubmit).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("a press elsewhere on the page cancels the wait", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));

    expect(instance.getState().isSubmitting).toBe(false);
    await wait(300);
    expect(onSubmit).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("marks the submit in progress across the wait and the hand-off, then ends it", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 60 });
    let finish: (() => void) | null = null;
    const seen: boolean[] = [];
    const { instance } = create({
      awaitAnswerOnSubmit: true,
      onSubmit: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    });
    let last = false;
    instance.subscribe((state) => {
      if (state.isSubmitting !== last) seen.push(state.isSubmitting);
      last = state.isSubmitting;
    });
    await ready(instance);
    await showCompletions(instance, "men");

    enter(instance);
    await vi.waitFor(() => expect(finish).not.toBeNull());
    await wait(50);
    // No gap between the wait and the hand-off.
    expect(seen).toEqual([true]);
    (finish as (() => void) | null)?.();
    await vi.waitFor(() => expect(instance.getState().isSubmitting).toBe(false));
    instance.destroy();
  });
});

// A full answer that reads the typed word as the value in progress for a
// question listing it as an option turns that word into a completed param as
// it lands. The block it carried was read from
// the same words, so it still answers the query.
describe("an answer that promotes the typed word itself", () => {
  const CATEGORY_PILL: Suggestion = {
    parameter: "category",
    text: "Category",
    required: false,
    options: [
      { text: "Men", is_tappable: true, kind: null },
      { text: "Women", is_tappable: true, kind: null },
    ],
  };

  async function promotedByAnswer(extra: Partial<AIAutocompleteOptions>) {
    const requests = serve({ fullQuestion: CATEGORY_PILL, fullDelayMs: 30 });
    const results: AutocompleteResult[] = [];
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, onResult: (r) => results.push(r), ...extra });
    await ready(instance);
    instance.handleTextChange("Men");
    await vi.waitFor(() =>
      expect(instance.getState().completedParams.map((p) => p.parameter)).toEqual(["category"]),
    );
    return { instance, onSubmit, requests, results };
  }

  it("leaves the block unmarked: it answers the words that were promoted", async () => {
    const { instance, onSubmit, results } = await promotedByAnswer({});

    // The result delivered with the promoting response, and a read right after.
    const delivered = results[results.length - 1];
    expect(delivered.raw_query).toBe("{{CATEGORY_1}}");
    expect(delivered.custom_fields?.applied_filters[0].value).toBe("Men");
    expect("custom_fields_stale" in delivered).toBe(false);
    expect("custom_fields_stale" in instance.getResult()).toBe(false);

    enter(instance);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect("custom_fields_stale" in onSubmit.mock.calls[0][0]).toBe(false);
    instance.destroy();
  });

  it("with the option on, a submit goes out at once and asks nothing more", async () => {
    const { instance, onSubmit, requests } = await promotedByAnswer({ awaitAnswerOnSubmit: true });
    const before = requests.length;

    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters[0].value).toBe("Men");
    // Nothing was sent for the submit itself.
    expect(requests).toHaveLength(before);
    instance.destroy();
  });

  it("does not cover text typed on after the request went out", async () => {
    serve({ fullQuestion: CATEGORY_PILL, fullDelayMs: 200 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit });
    await ready(instance);
    await typeAndSettle(instance, "red ");
    instance.handleTextChange("red shoes ");

    enter(instance);

    // The block is the answer to "red ": other words, so it stays marked.
    expect(onSubmit.mock.calls[0][0].custom_fields_stale).toBe(true);
    instance.destroy();
  });

  it("a word Enter promotes over completions still waits for its answer", async () => {
    // The original report: the stored block is the completions', which read no filters.
    const requests = serve({ completions: MEN_CANDIDATES, completesWord: true, fullDelayMs: 60 });
    const onSubmit = vi.fn<OnSubmit>();
    const { instance } = create({ onSubmit, awaitAnswerOnSubmit: true });
    await ready(instance);
    await showCompletions(instance, "jackets men");
    const before = requests.length;

    enter(instance);

    expect(instance.getState().completedParams.map((p) => p.parameter)).toEqual(["category"]);
    expect(instance.getResult().custom_fields_stale).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    expect(requests.slice(before)).toHaveLength(1);
    instance.destroy();
  });
});

describe("the submit's own request and skipNextFetch", () => {
  it("consumes the flag, so the next typed change is still sent", async () => {
    const requests = serve({ fullDelayMs: 20 });
    const { instance } = create();
    await ready(instance);
    await typeAndSettle(instance, "red ");
    instance.handleTextChange("red shoes ");
    // A selection or reset that issues its own request sets this; here it is
    // still set when the submit's request goes out.
    const { store } = instance as unknown as {
      store: { set: (patch: { skipNextFetch: boolean }) => void };
    };
    store.set({ skipNextFetch: true });

    const result = await instance.awaitSubmitResult();

    expect(result?.custom_fields?.applied_filters[0].value).toBe("red shoes ");
    expect(instance.getState().skipNextFetch).toBe(false);
    const before = requests.length;
    instance.handleTextChange("red shoes for running ");
    await vi.waitFor(() => expect(requests.length).toBe(before + 1));
    expect(requests[requests.length - 1].data.raw_query).toBe("red shoes for running ");
    instance.destroy();
  });
});

describe("the built-in submit controls", () => {
  async function typedOverCompletions(extra: Partial<AIAutocompleteOptions>) {
    const built = create({ resetOnSubmit: false, ...extra }, "full");
    await ready(built.instance);
    built.instance.setFocused(true);
    await showCompletions(built.instance, "men");
    return built;
  }

  it("See all results waits for the answer and shows busy meanwhile", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 80 });
    const onSubmit = vi.fn<OnSubmit>();
    const { el, instance } = await typedOverCompletions({
      onSubmit,
      seeAllResults: true,
      awaitAnswerOnSubmit: true,
    });
    await vi.waitFor(() => expect(seeAll(el)).toBeTruthy());

    seeAll(el)?.click();

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(seeAll(el)?.getAttribute("data-aia-see-all-state")).toBe("busy"));
    // A second click is the same submit again.
    seeAll(el)?.click();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    await wait(150);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it("the submit button waits for the answer", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 80 });
    const onSubmit = vi.fn<OnSubmit>();
    const { el, instance } = await typedOverCompletions({ onSubmit, awaitAnswerOnSubmit: true });

    el.querySelector<HTMLButtonElement>("[data-aia-submit]")?.click();

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    instance.destroy();
  });

  it("resets after the awaited submit when resetOnSubmit is on", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 40 });
    const onSubmit = vi.fn<OnSubmit>();
    const { el, instance } = await typedOverCompletions({
      onSubmit,
      awaitAnswerOnSubmit: true,
      resetOnSubmit: true,
    });

    el.querySelector<HTMLButtonElement>("[data-aia-submit]")?.click();

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(instance.getState().text).toBe("");
    expect(instance.getState().isSubmitting).toBe(false);
    instance.destroy();
  });

  it("with the option off, the controls submit at once as before", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 80 });
    const onSubmit = vi.fn<OnSubmit>();
    const { el, instance } = await typedOverCompletions({ onSubmit, seeAllResults: true });
    await vi.waitFor(() => expect(seeAll(el)).toBeTruthy());

    seeAll(el)?.click();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields_stale).toBe(true);
    instance.destroy();
  });
});

describe("awaitSubmitResult", () => {
  it("resolves to the result with the answer to the prepared submit, whatever the option", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 60 });
    const { instance } = create();
    await ready(instance);
    await showCompletions(instance, "men");

    instance.prepareSubmit();
    // The state read is the staleness this method is for.
    expect(instance.getState().customFields?.applied_filters).toEqual([]);
    expect(instance.getResult().custom_fields_stale).toBe(true);
    const pending = instance.awaitSubmitResult();
    expect(instance.getState().isSubmitting).toBe(true);

    const result = await pending;
    expect(result?.raw_query).toBe("{{CATEGORY_1}}");
    expect(result?.custom_fields?.applied_filters).toEqual([
      { parameter: "category", value: "men", op: "eq" },
    ]);
    expect(instance.getState().isSubmitting).toBe(false);
    instance.destroy();
  });

  it("prepares the submit itself", async () => {
    serve({ completions: MEN_CANDIDATES });
    const { instance } = create();
    await ready(instance);
    await showCompletions(instance, "men");

    const result = await instance.awaitSubmitResult();

    expect(result?.completed_params.map((param) => param.parameter)).toEqual(["category"]);
    instance.destroy();
  });

  it("resolves without custom_fields after the timeout", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 300 });
    const { instance } = create({ submitAnswerTimeoutMs: 50 });
    await ready(instance);
    await showCompletions(instance, "men");

    const result = await instance.awaitSubmitResult();

    expect(result?.raw_query).toBe("{{CATEGORY_1}}");
    expect(result && "custom_fields" in result).toBe(false);
    instance.destroy();
  });

  it("resolves to null when the input changes while it waits, and while a submit is in progress", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const { instance } = create();
    await ready(instance);
    await showCompletions(instance, "men");

    const pending = instance.awaitSubmitResult();
    // A second call while the first waits is the same submit again.
    expect(await instance.awaitSubmitResult()).toBeNull();
    instance.handleTextChange("");

    expect(await pending).toBeNull();
    expect(instance.getState().isSubmitting).toBe(false);
    instance.destroy();
  });

  it("resolves to null when the instance is destroyed while it waits", async () => {
    serve({ completions: MEN_CANDIDATES, fullDelayMs: 120 });
    const { instance } = create();
    await ready(instance);
    await showCompletions(instance, "men");

    const pending = instance.awaitSubmitResult();
    instance.destroy();

    expect(await pending).toBeNull();
  });
});
