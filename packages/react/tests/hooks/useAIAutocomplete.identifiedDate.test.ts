import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

const TEXT = "Fly to vegas on september 5th";

/**
 * The server marks a span of the user's own words as a date and echoes back the
 * literal text they typed — no normalized value, and no `suggestions` entry to
 * carry a readable label for it.
 */
const IDENTIFIED_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: TEXT,
    input: [
      { parameter: "text", text: "Fly to vegas on ", state: "completed" },
      {
        parameter: "travel_date",
        text: "september 5th",
        state: "completed",
        source: "identified",
        type: { kind: "date", date_format: "YYYY-MM-DD" },
      },
    ],
    suggestions: [],
  },
  meta: { request_id: "ident-react", request_at: "2026-03-03T12:00:00Z" },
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

describe("useAIAutocomplete — a date the user wrote themselves", () => {
  it("labels the pill over the calendar with words, not the raw wire type", async () => {
    // There is no suggestion behind an identified span, so the pill has only
    // the wire `type` to name the parameter with. Shown raw it read
    // `travel_date`; the core's `identifiedParamLabel` reads it back into words.
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(IDENTIFIED_RESPONSE),
      ),
    );
    const { result } = renderHook(() => useAIAutocomplete({}));

    act(() => {
      result.current.setFocused(true);
      result.current.handleTextChange(TEXT);
    });
    await vi.waitFor(() =>
      expect(result.current.segments.some((s) => s.type === "identified")).toBe(true),
    );
    const span = result.current.segments.find((s) => s.type === "identified");
    if (span?.type !== "identified") throw new Error("no identified span");

    act(() => {
      // What a tap on the chip calls — the core routes it to the calendar.
      result.current.startEditingParam(span.param.id);
    });

    await vi.waitFor(() =>
      expect(result.current.dropdownProps.pills?.map((p) => p.text)).toEqual(["travel date"]),
    );
    // The calendar really is what's open, so this is the label over a calendar
    // rather than over an ordinary options list.
    expect(result.current.dropdownProps.formatType).toBe("date");
  });
});
