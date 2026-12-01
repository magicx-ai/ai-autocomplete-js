import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * The DOM side of consumer isolation. The reset in appearance.css scopes to
 * `[data-aia-input-wrapper]` and `[data-aia-dropdown]` and steps around
 * `[data-aia-submit-slot]`; these are the markers it relies on, on the
 * elements it relies on them being. The cascade itself is a browser matter
 * (`packages/vanilla/tests/packaging/consumerIsolation.test.ts` explains).
 */
const RESPONSE: AutocompleteResponse = {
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
    ],
  },
  meta: { request_id: "r", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
});
afterEach(() => {
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("consumer isolation markers", () => {
  it("Tier 1 renders everything under the two reset roots, and nothing beside them", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    const wrapper = el.querySelector("[data-aia-input-wrapper]");
    const dropdown = el.querySelector("[data-aia-dropdown]");
    expect(wrapper).not.toBeNull();
    expect(dropdown).not.toBeNull();
    expect(Array.from(el.children)).toEqual([dropdown, wrapper]);
    expect(wrapper?.contains(el.querySelector("[data-aia-input]"))).toBe(true);
    expect(wrapper?.contains(el.querySelector("[data-aia-submit]"))).toBe(true);
    // The built-in button is the SDK's: it is reset, so it carries no slot marker.
    expect(el.querySelector("[data-aia-submit-slot]")).toBeNull();
    instance.destroy();
  });

  it("marks a consumer-provided submit button as the consumer's, so the reset skips it", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const mine = document.createElement("button");
    mine.className = "my-button";
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, submitButton: mine });

    expect(mine.hasAttribute("data-aia-submit")).toBe(true);
    expect(mine.hasAttribute("data-aia-submit-slot")).toBe(true);
    expect(el.querySelector("[data-aia-input-wrapper]")?.contains(mine)).toBe(true);
    instance.destroy();
  });

  it("Tier 2 renders only the dropdown root into the consumer's container", () => {
    const el = document.createElement("div");
    const theirs = document.createElement("input");
    el.appendChild(theirs);
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      renderMode: "dropdown",
      apiConfig: { apiKey: "test" },
    });

    expect(Array.from(el.children)).toEqual([theirs, el.querySelector("[data-aia-dropdown]")]);
    expect(el.querySelector("[data-aia-input-wrapper]")).toBeNull();
    instance.destroy();
  });
});
