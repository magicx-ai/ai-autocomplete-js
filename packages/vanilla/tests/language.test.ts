import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteRequest } from "../src/shared-types";
import { fetchSuggestions } from "../src/utils/api";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function captureBodies(): AutocompleteRequest[] {
  const bodies: AutocompleteRequest[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      bodies.push((await request.json()) as AutocompleteRequest);
      return HttpResponse.json(MOCK_INITIAL_RESPONSE);
    }),
  );
  return bodies;
}

function mount(options: { language?: string } = {}): AIAutocomplete {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, ...options });
}

describe("language option", () => {
  it("sends the configured language as meta.language", async () => {
    const bodies = captureBodies();
    const instance = mount({ language: "es" });

    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].meta.language).toBe("es");
    instance.destroy();
  });

  it("sends the browser language when the option is not set", async () => {
    const bodies = captureBodies();
    const instance = mount();

    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].meta.language).toBe(navigator.language);
    instance.destroy();
  });

  it("sends a language set through update() on the next request", async () => {
    const bodies = captureBodies();
    const instance = mount();
    await vi.waitFor(() => expect(bodies).toHaveLength(1));

    instance.update({ language: "es-MX" });
    instance.setValue("zapatos");

    await vi.waitFor(() => expect(bodies.length).toBeGreaterThan(1));
    expect(bodies.at(-1)?.meta.language).toBe("es-MX");
    instance.destroy();
  });

  it("sends en-US when there is no navigator and no option", async () => {
    const bodies = captureBodies();
    vi.stubGlobal("navigator", undefined);

    await fetchSuggestions("", [], {
      sessionId: "s",
      source: "headless-sdk",
      apiConfig: { apiKey: "test" },
    });

    expect(bodies[0].meta.language).toBe("en-US");
  });

  it("sends the configured language even when there is no navigator", async () => {
    const bodies = captureBodies();
    vi.stubGlobal("navigator", undefined);

    await fetchSuggestions("", [], {
      sessionId: "s",
      source: "headless-sdk",
      apiConfig: { apiKey: "test" },
      language: "es",
    });

    expect(bodies[0].meta.language).toBe("es");
  });
});
