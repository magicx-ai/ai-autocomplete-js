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

describe("useAIAutocomplete currency contract", () => {
  it("passes currency through on mount, update and removal", async () => {
    const bodies = captureBodies();
    let currency: { code: string; rate: number; country?: string } | undefined = {
      code: "USD",
      rate: 1,
      country: "US",
    };
    const { result, rerender } = renderHook(() => useAIAutocomplete({ currency }));
    await settle();
    expect(bodies[0].meta).toMatchObject({ currency: "USD", currency_rate: 1, country: "US" });

    currency = { code: "CAD", rate: 1.35, country: "CA" };
    rerender();
    act(() => result.current.handleTextChange("zapatos"));
    await settle();
    expect(bodies.at(-1)?.meta).toMatchObject({
      currency: "CAD",
      currency_rate: 1.35,
      country: "CA",
    });

    currency = undefined;
    rerender();
    act(() => result.current.handleTextChange("zapatos rojos"));
    await settle();
    for (const key of ["currency", "currency_rate", "country"]) {
      expect(bodies.at(-1)?.meta).not.toHaveProperty(key);
    }
  });
});
