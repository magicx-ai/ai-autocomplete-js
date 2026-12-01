import type { AutocompleteRequest } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "../mocks/handlers";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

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

/** Wait past the core's fast (100ms) and slow (300ms) debounce windows. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 450));
  });
}

describe("useAIAutocomplete — language", () => {
  it("sends the language option as meta.language", async () => {
    const bodies = captureBodies();
    renderHook(() => useAIAutocomplete({ language: "es" }));
    await settle();

    expect(bodies[0].meta.language).toBe("es");
  });

  it("sends the browser language when the option is not set", async () => {
    const bodies = captureBodies();
    renderHook(() => useAIAutocomplete({}));
    await settle();

    expect(bodies[0].meta.language).toBe(navigator.language);
  });

  it("sends a changed language on the next request", async () => {
    const bodies = captureBodies();
    let language = "en";
    const { result, rerender } = renderHook(() => useAIAutocomplete({ language }));
    await settle();

    language = "es";
    rerender();
    act(() => result.current.handleTextChange("zapatos"));
    await settle();

    expect(bodies.at(-1)?.meta.language).toBe("es");
  });
});
