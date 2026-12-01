import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const suggestion: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("useAIAutocomplete multi_select", () => {
  it("exposes picks and both actions and wires dropdown selection and Done", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { completed_params?: unknown[] } };
        const response: AutocompleteResponse = {
          data: {
            raw_query: "",
            input: [],
            suggestions: body.data.completed_params?.length ? [] : [suggestion],
          },
          meta: { request_id: "multi-react", request_at: "2026-11-12T00:00:00Z" },
        };
        return HttpResponse.json(response);
      }),
    );
    const { result } = renderHook(() => useAIAutocomplete({}));
    await vi.waitFor(() =>
      expect(result.current.dropdownProps.suggestions[0]?.parameter).toBe("amenity"),
    );
    expect(result.current.multiSelectView).toEqual({ picked: [] });
    expect(result.current.dropdownProps.multiSelectView).toEqual({ picked: [] });
    expect(result.current.toggleMultiSelectOption).toEqual(expect.any(Function));
    expect(result.current.commitMultiSelect).toEqual(expect.any(Function));
    act(() => result.current.toggleMultiSelectOption(suggestion.options[0]));
    expect(result.current.multiSelectView).toEqual({ picked: ["Pool"] });
    expect(result.current.completedParams).toEqual([]);
    act(() => result.current.dropdownProps.onSelect(suggestion.options[1]));
    expect(result.current.dropdownProps.multiSelectView).toEqual({ picked: ["Pool", "Spa"] });
    expect(result.current.completedParams).toEqual([]);
    act(() => result.current.dropdownProps.onMultiSelectCommit?.());
    expect(result.current.completedParams.map((param) => param.text)).toEqual(["Pool", "Spa"]);
    await vi.waitFor(() => expect(result.current.dropdownProps.multiSelectView).toBeNull());
  });
});
