import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse } from "../../src/shared-types";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const EMPTY_RESPONSE: AutocompleteResponse = {
  data: { raw_query: "", input: [], suggestions: [] },
  meta: { request_id: "req", request_at: "2026-10-15T12:00:00Z" },
};

// Record the raw query of every /suggest call.
function recordRequests(): string[] {
  const rawQueries: string[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      rawQueries.push(body.data.raw_query);
      return HttpResponse.json(EMPTY_RESPONSE);
    }),
  );
  return rawQueries;
}

function headless(): AIAutocomplete {
  return new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Wait past the debounce (100ms) and slow debounce (300ms) windows.
async function settle(instance: AIAutocomplete) {
  await sleep(450);
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("FetchController — a new query with the same length as the last one", () => {
  it("fetches suggestions for a different text of the same length", async () => {
    const rawQueries = recordRequests();
    const instance = headless();
    await settle(instance);

    instance.handleTextChange("merino");
    await settle(instance);
    expect(rawQueries).toEqual(["", "merino"]);

    // "merino" and "size m" both have 6 characters.
    instance.handleTextChange("size m");
    await settle(instance);

    expect(rawQueries).toEqual(["", "merino", "size m"]);
  });

  it("does not fetch again for the exact same text", async () => {
    const rawQueries = recordRequests();
    const instance = headless();
    await settle(instance);

    instance.handleTextChange("merino");
    await settle(instance);
    instance.handleTextChange("merino");
    await settle(instance);

    expect(rawQueries).toEqual(["", "merino"]);
  });

  it("still waits for the slow tick before it fetches a one character change", async () => {
    const rawQueries = recordRequests();
    const instance = headless();
    await settle(instance);

    instance.handleTextChange("merino");
    await settle(instance);

    // The fast tick (100ms) needs a 2 character change. One character waits for the slow tick (300ms).
    instance.handleTextChange("merinos");
    await sleep(200);
    expect(rawQueries).toEqual(["", "merino"]);

    await settle(instance);
    expect(rawQueries).toEqual(["", "merino", "merinos"]);
  });
});
