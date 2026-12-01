import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { LOCATION_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const DESTINATION: Suggestion = {
  parameter: "destination",
  text: "destination",
  required: true,
  type: { kind: "location" },
  options: [],
};

function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: {
      request_id: "loc-react",
      request_at: "2026-11-10T12:00:00Z",
    },
  };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("useAIAutocomplete — location search", () => {
  it("passes `locationSearch: false` through: the field takes typed text only", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([DESTINATION])),
      ),
    );
    const { result } = renderHook(() => useAIAutocomplete({ locationSearch: false }));
    await vi.waitFor(() => expect(result.current.dropdownProps.formatType).toBe("location"));
    expect(result.current.dropdownProps.locationView?.status).toBe("unavailable");
  });

  it("hands the dropdown the location field and the actions that search and answer", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { completed_params?: unknown[] } };
        const answered = (body.data.completed_params ?? []).length > 0;
        return HttpResponse.json(responseWith(answered ? [] : [DESTINATION]));
      }),
      http.post("https://api.ai-autocomplete.com/api/locations/autocomplete", () =>
        HttpResponse.json({ places: [{ id: "p-seattle", name: "Seattle", secondary: "WA, USA" }] }),
      ),
    );
    const { result } = renderHook(() => useAIAutocomplete({}));

    await vi.waitFor(() => expect(result.current.dropdownProps.formatType).toBe("location"));
    expect(result.current.dropdownProps.locationView).toEqual({
      query: "",
      places: [],
      status: "idle",
      highlighted: -1,
    });

    act(() => result.current.dropdownProps.onLocationQuery?.("sea"));
    await vi.waitFor(() =>
      expect(result.current.dropdownProps.locationView?.places).toEqual([
        { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
      ]),
    );

    // The field holding focus counts as the widget's focus.
    act(() => result.current.dropdownProps.onLocationFocusChange?.(true));
    expect(result.current.dropdownProps.isFocused).toBe(true);

    act(() => result.current.dropdownProps.onLocationCommit?.());
    const param = result.current.completedParams[0];
    expect(param.text).toBe("Seattle, WA");
    expect(param.metadata?.[LOCATION_META_KEY]).toEqual({ id: "p-seattle", name: "Seattle" });
  });
});
