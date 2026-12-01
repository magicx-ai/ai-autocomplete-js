import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

/**
 * Tier 2: the host owns the field. On a touch-primary device a tapped pick
 * blurs that field (the keyboard goes away) and the panel stays open on the
 * next question; `focusInputOnSelect: "always"` leaves it focused.
 */
// Generous budgets: the three suites run side by side under `pnpm -r test`,
// and a starved worker must not turn a slow response into a failure.
vi.setConfig({ testTimeout: 30_000 });
function until(assertion: () => void) {
  return vi.waitFor(assertion, { timeout: 8000, interval: 20 });
}

const ask = (parameter: string, options: string[]): Suggestion => ({
  parameter,
  text: parameter,
  required: true,
  options: options.map((text) => ({ text, is_tappable: true, kind: null })),
});
const QUESTIONS = [ask("colour", ["black", "white"]), ask("size", ["small", "large"])];

let touchPrimary = true;
const realMatchMedia = window.matchMedia;

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  touchPrimary = true;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
    },
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as { data: { completed_params: unknown[] } };
      const next = QUESTIONS[body.data.completed_params.length];
      const response: AutocompleteResponse = {
        data: { raw_query: "", input: [], suggestions: next ? [next] : [] },
        meta: { request_id: "touch-react", request_at: "2026-11-27T00:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
  );
});
afterEach(() => {
  server.resetHandlers();
  window.matchMedia = realMatchMedia;
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

async function mountWithField(focusInputOnSelect?: "auto" | "always" | "never") {
  const { result } = renderHook(() => useAIAutocomplete({ focusInputOnSelect }));
  await until(() => expect(result.current.dropdownProps.suggestions[0]?.parameter).toBe("colour"));
  // The host's own field, wired the way `inputProps` wires it.
  const field = document.createElement("textarea");
  document.body.appendChild(field);
  field.addEventListener("focus", () => act(() => result.current.inputProps.onFocus()));
  field.addEventListener("blur", () => act(() => result.current.inputProps.onBlur()));
  field.focus();
  await until(() => expect(result.current.dropdownProps.isOpen).toBe(true));
  return { result, field };
}

describe("useAIAutocomplete — a tapped pick and the host's field", () => {
  it("blurs the field on a touch device and keeps the panel open", async () => {
    const { result, field } = await mountWithField();

    act(() => result.current.dropdownProps.onSelect(QUESTIONS[0].options?.[0] ?? never()));

    expect(document.activeElement).not.toBe(field);
    await until(() => expect(result.current.dropdownProps.suggestions[0]?.parameter).toBe("size"));
    expect(result.current.dropdownProps.isOpen).toBe(true);
  });

  it('leaves the field focused with focusInputOnSelect "always"', async () => {
    const { result, field } = await mountWithField("always");

    act(() => result.current.dropdownProps.onSelect(QUESTIONS[0].options?.[0] ?? never()));

    expect(document.activeElement).toBe(field);
  });

  it('blurs the field with focusInputOnSelect "never" too', async () => {
    const { result, field } = await mountWithField("never");

    act(() => result.current.dropdownProps.onSelect(QUESTIONS[0].options?.[0] ?? never()));

    expect(document.activeElement).not.toBe(field);
    expect(result.current.dropdownProps.isOpen).toBe(true);
  });

  it("leaves the field focused for a pick the host says came from the keyboard", async () => {
    const { result, field } = await mountWithField();

    act(() =>
      result.current.dropdownProps.onSelect(QUESTIONS[0].options?.[0] ?? never(), {
        fromKeyboard: true,
      }),
    );

    expect(result.current.completedParams).toHaveLength(1);
    expect(document.activeElement).toBe(field);
  });

  it("leaves the field focused where the pointer hovers", async () => {
    touchPrimary = false;
    const { result, field } = await mountWithField();

    act(() => result.current.dropdownProps.onSelect(QUESTIONS[0].options?.[0] ?? never()));

    expect(document.activeElement).toBe(field);
  });
});

function never(): never {
  throw new Error("missing option");
}
