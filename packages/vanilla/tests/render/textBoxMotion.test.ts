import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse } from "../../src/shared-types";
import { server } from "../mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";

/** Asks for a city until the request names a trip ("Rome for …"), which is ready. */
function serve() {
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const rawQuery = ((await request.json()) as { data: { raw_query: string } }).data.raw_query;
      const ready = rawQuery.startsWith("Rome for");
      const body: AutocompleteResponse = {
        data: {
          raw_query: rawQuery,
          input: [],
          suggestions: !ready
            ? [
                {
                  parameter: "city",
                  text: "city",
                  required: true,
                  options: ["Paris", "Panama", "Rome"].map((text) => ({
                    text,
                    is_tappable: true,
                    kind: null,
                  })),
                },
              ]
            : [],
          is_ready: ready,
        },
        meta: { request_id: "req", request_at: "2026-11-05T12:00:00Z" },
      };
      return HttpResponse.json(body);
    }),
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("text box motion", () => {
  it("marks the option the typed phrase is spelling out", async () => {
    serve();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
    instance.handleTextChange("Pan");
    const live = () => instance.getState().filteredOptions.filter((o) => o.liveMatch);
    expect(live().map((o) => o.text)).toEqual(["Panama"]);
    // Still lit once the answer for "Pan" has landed and moved the filter base.
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 600));
    expect(live().map((o) => o.text)).toEqual(["Panama"]);
    instance.destroy();
  });

  it("lights the submit button once the request is ready", async () => {
    serve();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test" },
    });
    const submit = () => container.querySelector<HTMLButtonElement>("[data-aia-submit]");
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
    expect(submit()?.hasAttribute("data-aia-ready")).toBe(false);
    instance.handleTextChange("Rome for a week");
    await vi.waitFor(() => expect(instance.getState().isReady).toBe(true), { timeout: 3000 });
    await vi.waitFor(() => expect(submit()?.hasAttribute("data-aia-ready")).toBe(true));
    instance.destroy();
    container.remove();
  });
});
