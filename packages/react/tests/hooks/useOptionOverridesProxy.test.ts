import { renderHook } from "@testing-library/react-hooks";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

/**
 * `optionOverrides` reaches the core through a stable proxy (see
 * useOptionOverridesProxy). Without it, an inline record would read as a
 * swapped record on every render, and the core answers a swap by abandoning
 * the ask in flight and asking again — a re-ask per render, each answer
 * re-rendering.
 */
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("useAIAutocomplete — optionOverrides proxy", () => {
  it("an inline record is asked once for the pill on screen, and re-renders don't re-ask", async () => {
    const asked: string[] = [];
    const { result, rerender } = renderHook(
      ({ label }: { label: string }) =>
        useAIAutocomplete({
          onSubmit: () => {},
          // A fresh object and a fresh function on every render.
          optionOverrides: {
            task: (q) => {
              asked.push(`${label}:${q}`);
              return [{ text: `${label} option`, is_tappable: true, kind: null }];
            },
          },
        }),
      { initialProps: { label: "a" } },
    );
    await vi.waitFor(() => expect(asked).toEqual(["a:"]));
    expect(result.current.dropdownProps.suggestions[0]?.options.map((o) => o.text)).toEqual([
      "a option",
    ]);

    rerender({ label: "b" });
    rerender({ label: "c" });
    await new Promise((r) => setTimeout(r, 50));
    // No re-ask — and the answer on screen is still the one already given.
    expect(asked).toEqual(["a:"]);

    // The next ask reaches the LATEST function rendered, not the first.
    result.current.handleTextChange("em");
    await vi.waitFor(() => expect(asked).toEqual(["a:", "c:em"]));
  });

  it("adding an overridden type is a real swap: the pill on screen is re-asked", async () => {
    const asked: string[] = [];
    const { rerender } = renderHook(
      ({ types }: { types: string[] }) =>
        useAIAutocomplete({
          onSubmit: () => {},
          optionOverrides: Object.fromEntries(
            types.map((type) => [
              type,
              (q: string) => {
                asked.push(`${type}:${q}`);
                return [];
              },
            ]),
          ),
        }),
      { initialProps: { types: ["other"] } },
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(asked).toEqual([]);

    rerender({ types: ["other", "task"] });
    await vi.waitFor(() => expect(asked).toEqual(["task:"]));
  });
});
