import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { TIME_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const at = (h: number, m = 0) => h * 60 + m;

const TIME_SUGGESTION: Suggestion = {
  parameter: "pickup_time",
  text: "pickup time",
  required: true,
  type: { kind: "time" },
  options: [
    { text: "6 PM", is_tappable: true, kind: null },
    { text: "7 PM", is_tappable: true, kind: null },
    { text: "8 PM", is_tappable: true, kind: null },
  ],
};

function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "time-react", request_at: "2026-11-09T12:00:00Z" },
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

describe("useAIAutocomplete — time wheel", () => {
  it("hands the dropdown the wheel and the actions that move and commit it", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { completed_params?: unknown[] } };
        const answered = (body.data.completed_params ?? []).length > 0;
        return HttpResponse.json(responseWith(answered ? [] : [TIME_SUGGESTION]));
      }),
    );
    const { result } = renderHook(() => useAIAutocomplete({}));

    await vi.waitFor(() => expect(result.current.dropdownProps.formatType).toBe("time"));
    expect(result.current.dropdownProps.timeView).toEqual({ minutes: at(19), touched: false });

    act(() => result.current.dropdownProps.onTimeChange?.(at(19, 45)));
    expect(result.current.dropdownProps.timeView).toEqual({ minutes: at(19, 45), touched: true });

    // Snapped to the wheel's 5-minute step.
    act(() => result.current.dropdownProps.onTimeChange?.(at(19, 52)));
    expect(result.current.dropdownProps.timeView?.minutes).toBe(at(19, 50));

    act(() => result.current.dropdownProps.onTimeCommit?.());
    const param = result.current.completedParams[0];
    expect(param?.text).toBe("7:50 PM");
    expect(param?.metadata?.[TIME_META_KEY]).toBe("19:50");
  });
});
