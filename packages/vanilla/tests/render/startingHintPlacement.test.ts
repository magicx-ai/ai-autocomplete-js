import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { HINT_EL_ATTR } from "../../src/render/startingHint";
import type { AutocompleteResponse } from "../../src/shared-types";
import { server } from "../mocks/server";

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "what",
        text: "what",
        required: true,
        options: [
          { text: "a jacket", is_tappable: true },
          { text: "a gift idea", is_tappable: true },
        ],
      },
    ],
  },
  meta: { request_id: "req", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

function mount(pillPlacement: "inline" | "dropdown") {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    placeholder: "Find",
    pillPlacement,
  });
  return { el, instance };
}

describe("starting hint placement", () => {
  it("shows the hint when pills sit in the dropdown", async () => {
    const { el, instance } = mount("dropdown");
    await vi.waitFor(() => expect(el.querySelector(`[${HINT_EL_ATTR}]`)).not.toBeNull());
    instance.destroy();
  });

  it("shows no hint when pills sit inline beside the text", async () => {
    const { el, instance } = mount("inline");
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(2));
    expect(el.querySelector(`[${HINT_EL_ATTR}]`)).toBeNull();
    instance.destroy();
  });
});
