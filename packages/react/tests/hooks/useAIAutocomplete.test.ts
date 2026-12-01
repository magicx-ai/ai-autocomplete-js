import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "../mocks/handlers";
import { server } from "../mocks/server";

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

const GOAL_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "Create a {{TASK_1}}",
    input: [
      { parameter: "intent", text: "Create a", state: "completed" },
      { parameter: "task", text: "{{TASK_1}}", state: "completed" },
    ],
    suggestions: [
      {
        parameter: "goal",
        text: "goal",
        required: true,
        options: [
          { text: "onboard new users", is_tappable: true, kind: null },
          { text: "get feedback", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "test-2", request_at: "2026-03-03T12:00:00Z" },
};

function setup() {
  const onSubmit = vi.fn();
  return renderHook(() => useAIAutocomplete({ onSubmit }));
}

describe("useAIAutocomplete", () => {
  it("forwards the live product image fallback to dropdownProps, defaulting to image", async () => {
    const { result, rerender } = renderHook(
      ({ fallback }: { fallback?: "image" | "initial" }) =>
        useAIAutocomplete({ productImageFallback: fallback }),
      { initialProps: { fallback: undefined } as { fallback?: "image" | "initial" } },
    );
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.dropdownProps.productImageFallback).toBe("image");
    rerender({ fallback: "initial" });
    expect(result.current.dropdownProps.productImageFallback).toBe("initial");
    rerender({ fallback: undefined });
    expect(result.current.dropdownProps.productImageFallback).toBe("image");
  });

  it("forwards the live showProductVendor to dropdownProps, defaulting to true", async () => {
    const { result, rerender } = renderHook(
      ({ show }: { show?: boolean }) => useAIAutocomplete({ showProductVendor: show }),
      { initialProps: { show: undefined } as { show?: boolean } },
    );
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.dropdownProps.showProductVendor).toBe(true);
    rerender({ show: false });
    expect(result.current.dropdownProps.showProductVendor).toBe(false);
    rerender({ show: undefined });
    expect(result.current.dropdownProps.showProductVendor).toBe(true);
  });

  it("fires initial empty API request on mount", async () => {
    const { result } = setup();

    expect(result.current.isLoading).toBe(true);

    await vi.waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.suggestions).toEqual(MOCK_INITIAL_RESPONSE.data.suggestions);
  });

  it("provides correct inputProps shape", async () => {
    const { result } = setup();

    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.inputProps.role).toBe("combobox");
    expect(result.current.inputProps["aria-autocomplete"]).toBe("list");
    expect(typeof result.current.inputProps.onChange).toBe("function");
    expect(typeof result.current.inputProps.onKeyDown).toBe("function");
  });

  it("provides correct dropdownProps shape", async () => {
    const { result } = setup();

    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.dropdownProps).toHaveProperty("suggestions");
    expect(result.current.dropdownProps).toHaveProperty("activeIndex");
    expect(result.current.dropdownProps).toHaveProperty("onSelect");
    expect(result.current.dropdownProps).toHaveProperty("isOpen");
    expect(result.current.dropdownProps).toHaveProperty("id");
  });

  it("skips the active pill via skipActivePill and records it in skippedParams", async () => {
    const { result } = setup();

    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.suggestionPills.map((p) => p.parameter)).toEqual(["task"]);
    // Wired into dropdownProps so the built-in dropdown renders the button.
    expect(result.current.dropdownProps.showSkipButton).toBe(true);
    expect(result.current.dropdownProps.onSkip).toBe(result.current.skipActivePill);

    act(() => result.current.skipActivePill());

    expect(result.current.skippedParams.map((p) => p.parameter)).toEqual(["task"]);
    expect(result.current.suggestionPills).toHaveLength(0);
  });

  it("propagates showOptionIcons into dropdownProps, on by default", async () => {
    const on = renderHook(() => useAIAutocomplete({ onSubmit: vi.fn() }));
    await vi.waitFor(() => expect(on.result.current.isLoading).toBe(false));
    expect(on.result.current.dropdownProps.showOptionIcons).toBe(true);

    const off = renderHook(() => useAIAutocomplete({ onSubmit: vi.fn(), showOptionIcons: false }));
    await vi.waitFor(() => expect(off.result.current.isLoading).toBe(false));
    expect(off.result.current.dropdownProps.showOptionIcons).toBe(false);
  });

  it("propagates showOptionImages and showOptionCounts into dropdownProps, on by default", async () => {
    const on = renderHook(() => useAIAutocomplete({ onSubmit: vi.fn() }));
    await vi.waitFor(() => expect(on.result.current.isLoading).toBe(false));
    expect(on.result.current.dropdownProps.showOptionImages).toBe(true);
    expect(on.result.current.dropdownProps.showOptionCounts).toBe(true);

    const off = renderHook(() =>
      useAIAutocomplete({ onSubmit: vi.fn(), showOptionImages: false, showOptionCounts: false }),
    );
    await vi.waitFor(() => expect(off.result.current.isLoading).toBe(false));
    expect(off.result.current.dropdownProps.showOptionImages).toBe(false);
    expect(off.result.current.dropdownProps.showOptionCounts).toBe(false);
  });

  it("propagates showSkipButton: false into dropdownProps", async () => {
    const { result } = renderHook(() =>
      useAIAutocomplete({ onSubmit: vi.fn(), showSkipButton: false }),
    );

    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.dropdownProps.showSkipButton).toBe(false);
  });

  it("shows filtered dropdown options for the active suggestion", async () => {
    // Override with a response where the first suggestion has options
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        return HttpResponse.json({
          data: {
            raw_query: "",
            input: [],
            suggestions: [
              {
                parameter: "task",
                text: "type",
                required: true,
                options: [
                  { text: "email", is_tappable: true, kind: "email" },
                  { text: "automation", is_tappable: true, kind: "automation" },
                ],
              },
            ],
          },
          meta: { request_id: "test", request_at: "2026-01-01T00:00:00Z" },
        });
      }),
    );

    const { result } = setup();
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    // Auto trigger requires focus — simulate the textarea being focused
    act(() => result.current.inputProps.onFocus());

    const dropdown = result.current.dropdownProps;
    expect(dropdown.isOpen).toBe(true);
    expect(dropdown.suggestions[0].options.length).toBe(2);
  });

  // Named for the old rule ("without firing an API call") until every answered
  // suggestion started refetching. It only ever passed because the assertion
  // ran synchronously, before MSW saw the request — so it kept passing through
  // the behavior change instead of failing like its Angular counterpart.
  it("selects an option and sends the answer back to the server", async () => {
    let requestCount = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        requestCount++;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    const { result } = setup();
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(requestCount).toBe(1);

    const taskOption = MOCK_INITIAL_RESPONSE.data.suggestions[1].options[0]; // "email"

    act(() => {
      result.current.dropdownProps.onSelect(taskOption);
    });

    expect(result.current.completedParams).toHaveLength(1);
    expect(result.current.completedParams[0].text).toBe("email");
    // Wait past both debounce windows (100ms / 300ms): the request is fired
    // directly by the selection, and no second one follows from the scheduler.
    await vi.waitFor(() => expect(requestCount).toBe(2));
    await new Promise((r) => setTimeout(r, 400));
    expect(requestCount).toBe(2);
  });

  it("reorders pills when setActivePill is called", async () => {
    // Use response with multiple suggestions
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        return HttpResponse.json({
          data: {
            raw_query: "",
            input: [],
            suggestions: [
              {
                parameter: "task",
                text: "type",
                required: true,
                options: [{ text: "email", is_tappable: true, kind: "email" }],
              },
              {
                parameter: "goal",
                text: "goal",
                required: true,
                options: [{ text: "onboard", is_tappable: true, kind: null }],
              },
            ],
          },
          meta: { request_id: "test", request_at: "2026-01-01T00:00:00Z" },
        });
      }),
    );

    const { result } = setup();
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.suggestionPills[0].text).toBe("type");

    act(() => {
      result.current.setActivePill(1);
    });

    expect(result.current.suggestionPills[0].text).toBe("goal");
  });

  it("handles API error gracefully", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        return new HttpResponse(null, { status: 500, statusText: "Server Error" });
      }),
    );

    const { result } = setup();

    await vi.waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error?.message).toContain("500");
  });

  it("removes last completed param on removeLastParam", async () => {
    let requestCount = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        requestCount++;
        if (requestCount <= 1) return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        return HttpResponse.json(GOAL_RESPONSE);
      }),
    );

    const { result } = setup();
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    // Select an option first
    const taskOption = MOCK_INITIAL_RESPONSE.data.suggestions[1].options[0];
    act(() => {
      result.current.dropdownProps.onSelect(taskOption);
    });
    await vi.waitFor(() => expect(result.current.completedParams).toHaveLength(1));

    // Remove it
    act(() => {
      result.current.removeLastParam();
    });

    expect(result.current.completedParams).toHaveLength(0);
    // The suggestion should be restored
    expect(result.current.suggestionPills[0].text).toBe("type");
  });

  describe("option selection text replacement", () => {
    // Case 1: No active filter, last word starts with option
    // Input: "Create a campa", filterBase at end, select "campaign"
    // Expected: "Create a campaign "
    it("replaces last word when option starts with it (no active filter)", async () => {
      let requestCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          requestCount++;
          const body = (await request.json()) as { data: { raw_query: string } };
          if (body.data.raw_query.includes("campa")) {
            return HttpResponse.json({
              data: {
                raw_query: "Create a campa",
                input: [
                  { parameter: "intent", text: "Create a", state: "completed" },
                  { parameter: "task", text: "campa", state: "in_progress" },
                ],
                suggestions: [
                  {
                    parameter: "task",
                    text: "type",
                    required: true,
                    options: [
                      { text: "campaign", is_tappable: true, kind: "email" },
                      { text: "campaigns overview", is_tappable: true, kind: "insight" },
                    ],
                  },
                ],
              },
              meta: { request_id: "test-campa", request_at: "2026-03-03T12:00:00Z" },
            });
          }
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const { result } = setup();
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type "Create a campa"
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a campa" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Wait for debounced fetch and response to arrive with new suggestions
      await vi.waitFor(() => expect(requestCount).toBeGreaterThan(1));
      await vi.waitFor(() => {
        const opts = result.current.suggestionPills[0]?.options;
        return expect(opts?.[0]?.text).toBe("campaign");
      });

      // Select "campaign" — should replace "campa" not append
      act(() => {
        result.current.dropdownProps.onSelect({
          text: "campaign",
          is_tappable: true,
          kind: "email",
        });
      });

      expect(result.current.inputProps.value).toBe("Create a campaign ");
    });

    // Case 2: Active filter with contains match
    // Input: "Create a mai", filterBase after "Create a ", select "email"
    // Expected: "Create a email "
    it("replaces filter text when option contains it (active filter)", async () => {
      let requestCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          requestCount++;
          const body = (await request.json()) as { data: { raw_query: string } };
          if (body.data.raw_query.includes("Create a")) {
            return HttpResponse.json({
              data: {
                raw_query: "Create a",
                input: [{ parameter: "intent", text: "Create a", state: "completed" }],
                suggestions: [
                  {
                    parameter: "task",
                    text: "type",
                    required: true,
                    options: [
                      { text: "email", is_tappable: true, kind: "email" },
                      { text: "automation", is_tappable: true, kind: "automation" },
                    ],
                  },
                ],
              },
              meta: { request_id: "test-filter", request_at: "2026-03-03T12:00:00Z" },
            });
          }
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const { result } = setup();
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type "Create a " — triggers fetch, server responds with "Create a" completed
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a " },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Wait for fetch to set filterBase after "Create a "
      await vi.waitFor(() => expect(requestCount).toBeGreaterThan(1));
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type more to filter: "Create a mai"
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a mai" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // "email" contains "mai" so it should still be in dropdown
      // Select "email" — should replace "mai" with "email"
      act(() => {
        result.current.dropdownProps.onSelect({ text: "email", is_tappable: true, kind: "email" });
      });

      expect(result.current.inputProps.value).toBe("Create a email ");
    });

    // Case 3: Active filter + partial word before filterBase
    // Input: "Create a campai", filterBase after "Create a campa", select "campaign"
    // Expected: "Create a campaign "
    it("replaces filter text and partial word before it when option starts with partial", async () => {
      let requestCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          requestCount++;
          const body = (await request.json()) as { data: { raw_query: string } };
          if (body.data.raw_query.includes("campa")) {
            return HttpResponse.json({
              data: {
                raw_query: "Create a campa",
                input: [
                  { parameter: "intent", text: "Create a", state: "completed" },
                  { parameter: "task", text: "campa", state: "in_progress" },
                ],
                suggestions: [
                  {
                    parameter: "task",
                    text: "type",
                    required: true,
                    options: [
                      { text: "campaign", is_tappable: true, kind: "email" },
                      { text: "campaigns overview", is_tappable: true, kind: "insight" },
                    ],
                  },
                ],
              },
              meta: { request_id: "test-campai", request_at: "2026-03-03T12:00:00Z" },
            });
          }
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const { result } = setup();
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type "Create a campa"
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a campa" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Wait for fetch
      await vi.waitFor(() => expect(requestCount).toBeGreaterThan(1));
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type one more char: "Create a campai" — filter becomes "i"
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a campai" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Select "campaign" — should replace "campai" (filter "i" + partial "campa")
      act(() => {
        result.current.dropdownProps.onSelect({
          text: "campaign",
          is_tappable: true,
          kind: "email",
        });
      });

      expect(result.current.inputProps.value).toBe("Create a campaign ");
    });

    // Case 4: Characters typed after request are included in filter
    // Request sent at "Create a ", response has "Create a" completed,
    // user types "de" after response — selecting "Diego" should replace "de"
    it("includes characters typed after request in filter query", async () => {
      let requestCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          requestCount++;
          const body = (await request.json()) as { data: { raw_query: string } };
          if (body.data.raw_query.includes("Create a")) {
            return HttpResponse.json({
              data: {
                raw_query: "Create a",
                input: [{ parameter: "intent", text: "Create a", state: "completed" }],
                suggestions: [
                  {
                    parameter: "task",
                    text: "type",
                    required: true,
                    options: [
                      { text: "Ana Silva", is_tappable: true, kind: null },
                      { text: "Diego Ventura", is_tappable: true, kind: null },
                      { text: "Elena Souza", is_tappable: true, kind: null },
                    ],
                  },
                ],
              },
              meta: { request_id: "test-filter4", request_at: "2026-03-03T12:00:00Z" },
            });
          }
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const { result } = setup();
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      // Type "Create a " — triggers a fetch
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a " },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Wait for response
      await vi.waitFor(() => expect(requestCount).toBeGreaterThan(1));
      await vi.waitFor(() => {
        return expect(result.current.suggestionPills[0]?.options?.[0]?.text).toBe("Ana Silva");
      });

      // Type "de" — filter should be "de"
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "Create a de" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      // Select "Diego Ventura" — should replace "de" with "Diego Ventura"
      act(() => {
        result.current.dropdownProps.onSelect({
          text: "Diego Ventura",
          is_tappable: true,
          kind: null,
        });
      });

      expect(result.current.inputProps.value).toBe("Create a Diego Ventura ");
    });
  });

  describe("skipped suggestions", () => {
    it("exposes a skipped pill so a hand-rolled submit can carry it", async () => {
      const { result } = setup();
      await vi.waitFor(() => {
        expect(result.current.suggestionPills.length).toBeGreaterThan(0);
      });
      expect(result.current.skippedParams).toEqual([]);
      const skippedType = result.current.suggestionPills[0].parameter;

      // Headless consumers report the caret themselves; caret-at-end (offset 0
      // in an empty input) is what gates the → skip.
      act(() => {
        result.current.handleCaretMove(0);
      });
      act(() => {
        result.current.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      });

      expect(result.current.skippedParams.map((p) => p.parameter)).toEqual([skippedType]);
    });
  });

  describe("session_id (React Tier 2)", () => {
    it("rotates session_id when consumer calls reset() after handling submit", async () => {
      const sessionIds: string[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          const body = (await request.json()) as { meta: { session_id: string } };
          sessionIds.push(body.meta.session_id);
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const onSubmit = vi.fn();
      const { result } = renderHook(() => useAIAutocomplete({ onSubmit }));
      await vi.waitFor(() => expect(sessionIds.length).toBeGreaterThanOrEqual(1));
      const beforeSubmit = sessionIds[sessionIds.length - 1];

      // Consumer's flow: type, the user submits via their own button (which calls
      // their onSubmit), then they call reset() to start the next session.
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "query" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });
      act(() => {
        result.current.reset();
      });
      await vi.waitFor(() => expect(sessionIds.length).toBeGreaterThan(1));
      expect(sessionIds[sessionIds.length - 1]).not.toBe(beforeSubmit);
    });
  });

  describe("additionalContext", () => {
    it("sends additional_context on the initial request when provided", async () => {
      const capturedBodies: Record<string, unknown>[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          capturedBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const onSubmit = vi.fn();
      const { result } = renderHook(() =>
        useAIAutocomplete({ onSubmit, additionalContext: { tier: "gold" } }),
      );
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(capturedBodies).toHaveLength(1);
      const body = capturedBodies[0] as { data: Record<string, unknown> };
      expect(body.data.additional_context).toEqual({ tier: "gold" });
    });

    it("omits additional_context when not provided", async () => {
      const capturedBodies: Record<string, unknown>[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          capturedBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const { result } = setup();
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(capturedBodies).toHaveLength(1);
      const body = capturedBodies[0] as { data: Record<string, unknown> };
      expect(body.data).not.toHaveProperty("additional_context");
    });

    it("picks up a re-rendered additionalContext value on the next request", async () => {
      const capturedBodies: Record<string, unknown>[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          capturedBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        }),
      );

      const onSubmit = vi.fn();
      const { result, rerender } = renderHook(
        (props: { additionalContext?: Record<string, unknown> }) =>
          useAIAutocomplete({ onSubmit, ...props }),
        { initialProps: {} },
      );
      await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

      rerender({ additionalContext: { tier: "gold" } });
      act(() => {
        result.current.inputProps.onChange({
          target: { value: "query" },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });
      await vi.waitFor(() => expect(capturedBodies.length).toBeGreaterThan(1));

      const lastBody = capturedBodies.at(-1) as { data: Record<string, unknown> };
      expect(lastBody.data.additional_context).toEqual({ tier: "gold" });
    });
  });
});

describe("useAIAutocomplete — onResult", () => {
  const EMPTY_RESULT = {
    query: "",
    raw_query: "",
    completed_params: [],
    identified_params: [],
    is_ready: false,
  };

  it("calls onResult once the mount request lands, with the structured query", async () => {
    const onResult = vi.fn();
    const { result } = renderHook(() => useAIAutocomplete({ onResult }));

    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult).toHaveBeenCalledWith(EMPTY_RESULT);
    expect(result.current.identifiedParams).toEqual([]);
  });

  it("calls onResult again after a selection's round-trip, with the promoted param", async () => {
    const onResult = vi.fn();
    const { result } = renderHook(() => useAIAutocomplete({ onResult }));
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(GOAL_RESPONSE),
      ),
    );
    act(() => {
      result.current.dropdownProps.onSelect({ text: "email", is_tappable: true, kind: "email" });
    });

    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(2));
    const second = onResult.mock.calls[1][0];
    expect(second.raw_query).toContain("{{TASK_1}}");
    expect(second.completed_params).toHaveLength(1);
    expect(second.completed_params[0]).toMatchObject({ parameter: "task", text: "email" });
  });

  it("always calls the latest onResult prop, even when passed inline", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(({ cb }) => useAIAutocomplete({ onResult: cb }), {
      initialProps: { cb: first },
    });
    await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(1));

    rerender({ cb: second });
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(GOAL_RESPONSE),
      ),
    );
    // >= 2 new characters → a debounced round-trip, which must reach the
    // swapped handler rather than the one registered at mount.
    act(() => result.current.handleTextChange("Send a note"));

    await vi.waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    expect(second.mock.calls[0][0]).toMatchObject({ query: "Send a note" });
    expect(first).toHaveBeenCalledTimes(1);
  });
  it("keeps the traditional autocomplete suggestion out of the inline pills and as the dropdown header", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        if (body.data.raw_query === "") return HttpResponse.json(MOCK_INITIAL_RESPONSE);
        return HttpResponse.json({
          data: {
            raw_query: body.data.raw_query,
            input: [],
            suggestions: [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                options: [
                  {
                    text: "greek yogurt",
                    value: "greek yogurt",
                    parameter: "product_type",
                    is_tappable: true,
                    kind: null,
                  },
                ],
              },
            ],
          },
          meta: { request_id: "r", request_at: "2026-10-26T12:00:00Z" },
        } satisfies AutocompleteResponse);
      }),
    );
    const { result } = setup();
    await vi.waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.handleTextChange("greek yo"));

    await vi.waitFor(() =>
      expect(result.current.dropdownProps.suggestions[0]?.options?.map((o) => o.text)).toEqual([
        "greek yogurt",
      ]),
    );
    expect(result.current.suggestionPills).toEqual([]);
    expect(result.current.dropdownProps.pills).toHaveLength(1);
    expect(result.current.dropdownProps.pills[0].type?.kind).toBe("traditional_autocomplete");
  });
});
