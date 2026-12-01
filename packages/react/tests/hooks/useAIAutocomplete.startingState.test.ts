import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "../mocks/handlers";
import { server } from "../mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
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
  suggestQueries: string[];
  startingStateUrls: string[];
}

function captureTraffic(): Traffic {
  const traffic: Traffic = { suggestQueries: [], startingStateUrls: [] };
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      traffic.suggestQueries.push(body.data.raw_query);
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

describe("useAIAutocomplete — startingState", () => {
  it("requests and shows nothing until the shopper types when it is false", async () => {
    const traffic = captureTraffic();
    const { result } = renderHook(() =>
      useAIAutocomplete({ startingState: false, productId: PRODUCT_ID }),
    );
    act(() => result.current.setFocused(true));
    await settle();

    expect(traffic.suggestQueries).toEqual([]);
    expect(traffic.startingStateUrls).toEqual([]);
    expect(result.current.isDropdownOpen).toBe(false);
    expect(result.current.suggestionPills).toEqual([]);
    expect(result.current.placeholderText).toBe("");
    expect(result.current.inputProps.placeholder).toBeUndefined();

    act(() => result.current.handleTextChange("em"));
    await settle();
    expect(traffic.suggestQueries).toEqual(["em"]);
    expect(result.current.isDropdownOpen).toBe(true);

    act(() => result.current.handleTextChange(""));
    expect(result.current.isDropdownOpen).toBe(false);
    expect(result.current.suggestionPills).toEqual([]);
    await settle();
    expect(traffic.suggestQueries).toEqual(["em"]);
    expect(traffic.startingStateUrls).toEqual([]);
  });

  it("requests the starting state on mount by default", async () => {
    const traffic = captureTraffic();
    const { result } = renderHook(() => useAIAutocomplete({}));
    act(() => result.current.setFocused(true));
    await settle();

    expect(traffic.suggestQueries).toEqual([""]);
    expect(result.current.isDropdownOpen).toBe(true);
    expect(result.current.placeholderText).toBe("Create a");
  });

  it("follows the prop when it changes after mount", async () => {
    const traffic = captureTraffic();
    let startingState = false;
    const { result, rerender } = renderHook(() => useAIAutocomplete({ startingState }));
    act(() => result.current.setFocused(true));
    await settle();
    expect(traffic.suggestQueries).toEqual([]);

    startingState = true;
    rerender();
    await settle();
    expect(traffic.suggestQueries).toEqual([""]);
    expect(result.current.isDropdownOpen).toBe(true);

    startingState = false;
    rerender();
    await settle();
    expect(traffic.suggestQueries).toEqual([""]);
    expect(result.current.isDropdownOpen).toBe(false);
  });
});
