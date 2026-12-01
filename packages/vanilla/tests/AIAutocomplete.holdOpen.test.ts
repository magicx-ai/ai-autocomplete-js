import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, CoreOptions } from "../src/shared-types";
import { server } from "./mocks/server";

/**
 * On a touch-primary device the open dropdown survives the blur that
 * dismissing the keyboard causes, end to end through the real derivation and
 * the vanilla Tier 1 DOM. The controller's own rules are in
 * controllers/holdOpenController.test.ts.
 */
const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "colour",
        text: "colour",
        required: true,
        options: [
          { text: "black", is_tappable: true, kind: null },
          { text: "white", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "req", request_at: "2026-10-26T12:00:00Z" },
};

let touchPrimary = true;
const realMatchMedia = window.matchMedia;

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  touchPrimary = true;
  window.matchMedia = ((query: string) => ({
    matches: query === "(hover: none) and (pointer: coarse)" && touchPrimary,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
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

async function openDropdown() {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
  } as CoreOptions);
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBe(1));
  const input = el.querySelector<HTMLElement>("[data-aia-input]");
  if (!input) throw new Error("no input");
  input.focus();
  await vi.waitFor(() => expect(instance.getState().isDropdownOpen).toBe(true));
  const dropdown = el.querySelector<HTMLElement>("[data-aia-dropdown]");
  return { instance, input, dropdown };
}

describe("AIAutocomplete — dropdown held open through a blur", () => {
  it("keeps the panel on screen when the keyboard is dismissed, without a closed frame", async () => {
    const { instance, input, dropdown } = await openDropdown();
    const seen: boolean[] = [];
    const stop = instance.subscribe((s) => seen.push(s.isDropdownOpen));

    input.blur();

    expect(instance.getState().isFocused).toBe(false);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
    expect(dropdown?.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
    stop();

    // The next tap on the page closes it.
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    document.body.dispatchEvent(new Event("pointerup", { bubbles: true, composed: true }));
    await vi.waitFor(() => expect(instance.getState().isDropdownOpen).toBe(false));
    expect(dropdown?.classList.contains("magicx-aia-dropdown--visible")).toBe(false);
    instance.destroy();
  });

  it("still closes on blur where the pointer hovers (desktop)", async () => {
    touchPrimary = false;
    const { instance, input } = await openDropdown();
    input.blur();
    expect(instance.getState().isDropdownOpen).toBe(false);
    instance.destroy();
  });
});
