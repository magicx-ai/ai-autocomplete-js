import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "../mocks/handlers";
import { server } from "../mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
// The browser language (jsdom's en-US) is the URL's language segment.
const STARTING_STATE = "https://cdn.ai-autocomplete.com/api/starting-state/:productId/:language";
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

interface Traffic {
  suggestCount: number;
  startingStateUrls: string[];
}

function captureTraffic(): Traffic {
  const traffic: Traffic = { suggestCount: 0, startingStateUrls: [] };
  server.use(
    http.post(SUGGEST, () => {
      traffic.suggestCount++;
      return HttpResponse.json(MOCK_INITIAL_RESPONSE);
    }),
    http.get(STARTING_STATE, ({ request }) => {
      traffic.startingStateUrls.push(request.url);
      return HttpResponse.json(MOCK_INITIAL_RESPONSE);
    }),
  );
  return traffic;
}

/** Wait past the core's fast (100ms) and slow (300ms) debounce windows. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 450));
  });
}

describe("useAIAutocomplete — productId", () => {
  it("reads the starting state from the product's URL instead of a suggestion request", async () => {
    const traffic = captureTraffic();
    renderHook(() => useAIAutocomplete({ productId: PRODUCT_ID }));
    await settle();

    expect(traffic.startingStateUrls).toEqual([
      `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}/en`,
    ]);
    expect(traffic.suggestCount).toBe(0);
  });

  it("sends a suggestion request without a productId", async () => {
    const traffic = captureTraffic();
    renderHook(() => useAIAutocomplete({}));
    await settle();

    expect(traffic.startingStateUrls).toEqual([]);
    expect(traffic.suggestCount).toBe(1);
  });

  it("uses a productId set after mount on the next empty request", async () => {
    const traffic = captureTraffic();
    let productId: string | undefined;
    const { result, rerender } = renderHook(() => useAIAutocomplete({ productId }));
    await settle();

    productId = PRODUCT_ID;
    rerender();
    act(() => result.current.reset());
    await settle();

    expect(traffic.startingStateUrls).toEqual([
      `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}/en`,
    ]);
  });
});
