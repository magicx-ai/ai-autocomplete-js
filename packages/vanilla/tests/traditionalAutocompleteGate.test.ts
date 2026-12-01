import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../src/shared-types";
import { server } from "./mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const TELEMETRY = "https://api.ai-autocomplete.com/api/telemetry/events";
const DEBOUNCE_WAIT_MS = 500;

const SPICINESS: Suggestion = {
  parameter: "spiciness",
  text: "Spiciness",
  required: true,
  options: ["Mild", "Medium Heat", "Hot"].map((text) => ({ text, is_tappable: true, kind: null })),
};

function respond(suggestions: Suggestion[], serverCompletes: boolean): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: {
      request_id: "req",
      request_at: "2026-10-27T12:00:00Z",
      ...(serverCompletes && { traditional_autocomplete: true }),
    },
  };
}

/** Serves the question, with the meta on the requests `serverCompletes` names, and records every raw query. */
function serve(serverCompletes: (requestIndex: number) => boolean) {
  const rawQueries: string[] = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      rawQueries.push(body.data.raw_query);
      return HttpResponse.json(respond([SPICINESS], serverCompletes(rawQueries.length - 1)));
    }),
    http.post(TELEMETRY, () => new HttpResponse(null, { status: 202 })),
  );
  return rawQueries;
}

async function open(serverCompletes: boolean | ((requestIndex: number) => boolean)) {
  const rawQueries = serve(
    typeof serverCompletes === "function" ? serverCompletes : () => serverCompletes,
  );
  const instance = new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
  });
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
  return { instance, rawQueries };
}

async function typeAndWait(instance: AIAutocomplete, text: string) {
  instance.handleTextChange(text);
  await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_WAIT_MS));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("typing over a question's options (server meta traditional_autocomplete)", () => {
  it("on: a fragment that only reaches an option mid-word asks the server", async () => {
    const { instance, rawQueries } = await open(true);

    await typeAndWait(instance, "a");

    expect(rawQueries).toEqual(["", "a"]);
    instance.destroy();
  });

  it("on: a fragment that starts a word of an option still filters locally and waits", async () => {
    const { instance, rawQueries } = await open(true);

    await typeAndWait(instance, "me");

    expect(rawQueries).toEqual([""]);
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Medium Heat"]);
    instance.destroy();
  });

  it("on: a finished word that only starts an option's word asks the server", async () => {
    const { instance, rawQueries } = await open(true);

    await typeAndWait(instance, "med ");

    expect(rawQueries).toEqual(["", "med "]);
    instance.destroy();
  });

  it("a later response without the meta turns word-start matching off again", async () => {
    const { instance, rawQueries } = await open((requestIndex) => requestIndex === 0);
    expect(instance.getState().traditionalAutocomplete).toBe(true);

    await typeAndWait(instance, "a");

    expect(rawQueries).toEqual(["", "a"]);
    expect(instance.getState().traditionalAutocomplete).toBe(false);
    instance.destroy();
  });

  it("reset() turns it off until a response says otherwise", async () => {
    const { instance } = await open(true);

    instance.reset();

    expect(instance.getState().traditionalAutocomplete).toBe(false);
    await vi.waitFor(() => expect(instance.getState().traditionalAutocomplete).toBe(true));
    instance.destroy();
  });

  it("off (meta absent): the substring filter still holds the request back", async () => {
    const { instance, rawQueries } = await open(false);

    await typeAndWait(instance, "a");

    expect(rawQueries).toEqual([""]);
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Medium Heat"]);
    instance.destroy();
  });
});
