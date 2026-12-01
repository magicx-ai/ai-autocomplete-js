import { delay, HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  AutocompleteResult,
  InputItem,
  Suggestion,
} from "../../src/shared-types";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const TOPPING_SUGGESTION: Suggestion = {
  parameter: "topping",
  text: "topping",
  required: true,
  options: [
    { text: "cheese", is_tappable: true, kind: null },
    { text: "pepperoni", is_tappable: true, kind: null },
  ],
};

const EMPTY_RESULT: AutocompleteResult = {
  query: "",
  raw_query: "",
  completed_params: [],
  identified_params: [],
  is_ready: false,
};

function response(
  input: InputItem[],
  suggestions: Suggestion[] = [],
  isReady?: boolean,
): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input,
      suggestions,
      ...(isReady !== undefined && { is_ready: isReady }),
    },
    meta: { request_id: "req", request_at: "2026-07-22T12:00:00Z" },
  };
}

type Handler = (rawQuery: string) => Promise<AutocompleteResponse | Response>;

function serveByQuery(map: Handler) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const res = await map(body.data.raw_query);
      return res instanceof Response ? res : HttpResponse.json(res);
    }),
  );
}

function headless(onResult?: (result: AutocompleteResult) => void) {
  const results: AutocompleteResult[] = [];
  const instance = new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    onResult: (r) => {
      results.push(r);
      onResult?.(r);
    },
  });
  return { instance, results };
}

/** Wait past the debounce (100ms) and slow-debounce (300ms) windows. */
async function pastDebounce() {
  await new Promise((r) => setTimeout(r, 450));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("result event — one AutocompleteResult per committed response", () => {
  it("fires once for the mount request, after the response is in the store", async () => {
    serveByQuery(async () => response([], [TOPPING_SUGGESTION]));
    const seenSuggestions: number[] = [];
    const { instance, results } = headless(() =>
      seenSuggestions.push(instance.getState().suggestions.length),
    );

    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]).toEqual(EMPTY_RESULT);
    // The listener ran after the write, so it could already see the response.
    expect(seenSuggestions).toEqual([1]);

    await pastDebounce();
    expect(results).toHaveLength(1);
    instance.destroy();
  });

  it("carries identified params in their wire shape and the server's readiness verdict", async () => {
    serveByQuery(async (raw) =>
      raw === ""
        ? response([], [TOPPING_SUGGESTION])
        : response(
            [
              { parameter: "intent", text: "Pizza with cheese", state: "completed" },
              {
                parameter: "special_instructions",
                text: "none",
                state: "completed",
                source: "identified",
              },
            ],
            [],
            true,
          ),
    );
    const { instance, results } = headless();
    await vi.waitFor(() => expect(results).toHaveLength(1));

    instance.handleTextChange("Pizza with cheese none");
    await vi.waitFor(() => expect(results).toHaveLength(2));

    expect(results[1]).toEqual({
      query: "Pizza with cheese none",
      raw_query: "Pizza with cheese none",
      completed_params: [],
      identified_params: [{ parameter: "special_instructions", text: "none" }],
      is_ready: true,
    });
    instance.destroy();
  });

  it("includes a param the response itself promoted from text typed while it was in flight", async () => {
    // The mount response is slow; "cheese" is typed before it lands. When it
    // does, the fetch controller sees an exact match for the incoming
    // suggestion and promotes it — the result must reflect that promotion,
    // which only exists AFTER the response's write.
    serveByQuery(async (raw) => {
      if (raw === "") {
        await delay(50);
        return response([], [TOPPING_SUGGESTION]);
      }
      return response([], []);
    });
    const { instance, results } = headless();
    instance.handleTextChange("cheese");

    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0].raw_query).toBe("{{TOPPING_1}}");
    expect(results[0].completed_params).toHaveLength(1);
    expect(results[0].completed_params[0]).toMatchObject({
      placeholder: "{{TOPPING_1}}",
      parameter: "topping",
      text: "cheese",
    });
    instance.destroy();
  });

  it("does not fire for a request that failed", async () => {
    serveByQuery(async (raw) =>
      raw === "" ? response([], [TOPPING_SUGGESTION]) : new HttpResponse(null, { status: 500 }),
    );
    const { instance, results } = headless();
    await vi.waitFor(() => expect(results).toHaveLength(1));

    instance.handleTextChange("Pizza with");
    await vi.waitFor(() => expect(instance.getState().error).not.toBeNull());
    await pastDebounce();

    expect(results).toHaveLength(1);
    instance.destroy();
  });

  it("does not fire for a request superseded before it returned", async () => {
    // The mount request is still on the wire when typing issues a newer one;
    // the core aborts the old request, and only the newer response counts.
    serveByQuery(async (raw) => {
      if (raw === "") {
        await delay(300);
        return response([], [TOPPING_SUGGESTION]);
      }
      return response([{ parameter: "intent", text: raw, state: "completed" }], [], true);
    });
    const { instance, results } = headless();
    instance.handleTextChange("Pizza with");

    await vi.waitFor(() => expect(results).toHaveLength(1));
    expect(results[0]).toMatchObject({ query: "Pizza with", is_ready: true });

    await pastDebounce();
    expect(results).toHaveLength(1);
    instance.destroy();
  });

  it('is reachable through on("result"), and getResult() returns the same object shape', async () => {
    serveByQuery(async () => response([], [TOPPING_SUGGESTION]));
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });
    const seen: AutocompleteResult[] = [];
    const off = instance.on("result", (r) => seen.push(r));

    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(instance.getResult()).toEqual(seen[0]);

    off();
    instance.handleTextChange("Pizza with");
    await pastDebounce();
    expect(seen).toHaveLength(1);
    // getResult() reflects the input even with no listener and no new response.
    expect(instance.getResult().query).toBe("Pizza with");
    instance.destroy();
  });

  it("delivers to onSubmit exactly what the last result event delivered", async () => {
    serveByQuery(async (raw) =>
      raw === ""
        ? response([], [TOPPING_SUGGESTION])
        : response(
            [
              { parameter: "intent", text: "Pizza with cheese", state: "completed" },
              { parameter: "size", text: "large", state: "completed", source: "identified" },
            ],
            [],
            true,
          ),
    );
    const submitted: AutocompleteResult[] = [];
    const results: AutocompleteResult[] = [];
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
      onResult: (r) => results.push(r),
      onSubmit: (r) => submitted.push(r),
    });
    await vi.waitFor(() => expect(results).toHaveLength(1));
    instance.handleTextChange("Pizza with cheese large");
    await vi.waitFor(() => expect(results).toHaveLength(2));

    instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));

    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toEqual(results[1]);
    expect(submitted[0].identified_params).toEqual([{ parameter: "size", text: "large" }]);
    instance.destroy();
  });
});
