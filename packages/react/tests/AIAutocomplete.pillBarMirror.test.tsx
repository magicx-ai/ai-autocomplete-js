import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * Regression: with another question already cached, the pill bar jumped to it
 * the moment an answer started loading. Its name ghosted in over the answered
 * question's fading rows and was then replaced by the question the response
 * led with. The bar must keep the answered question in front, as the same
 * element, until the response's content replaces it.
 */
const TYPE: Suggestion = {
  parameter: "type",
  text: "type",
  required: true,
  options: [
    { text: "email newsletter", is_tappable: true, kind: null },
    { text: "text message", is_tappable: true, kind: null },
  ],
};
const GOAL: Suggestion = {
  parameter: "goal",
  text: "goal",
  required: true,
  options: [{ text: "revenue", is_tappable: true, kind: null }],
};
const NEXT: Suggestion = {
  parameter: "audience",
  text: "audience",
  required: true,
  options: [{ text: "my team", is_tappable: true, kind: null }],
};

function response(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "pill-bar-mirror", request_at: "2026-11-24T12:00:00Z" },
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

const pillTexts = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-aia-dropdown] [data-aia-pill]")).map(
    (pill) => pill.textContent,
  );

describe("<AIAutocomplete /> pill bar while an answer loads", () => {
  it("keeps the answered question in front until the response replaces it", async () => {
    let release: () => void = () => {};
    let count = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
        count += 1;
        if (count === 1) return HttpResponse.json(response([TYPE, GOAL]));
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(response([NEXT, GOAL]));
      }),
    );
    const { container } = render(<AIAutocomplete />);
    fireEvent.focus(await screen.findByRole("combobox"));
    const options = await screen.findAllByRole("option");
    expect(pillTexts(container)).toEqual(["type", "goal"]);
    const answered = container.querySelector("[data-aia-dropdown] [data-aia-pill]");

    fireEvent.click(options[0]);
    await waitFor(() =>
      expect(container.querySelector("[data-aia-dropdown][data-aia-loading]")).not.toBeNull(),
    );
    // Still leading, and the same element: its label fades out in place.
    expect(pillTexts(container)).toEqual(["type", "goal"]);
    const leading = container.querySelector("[data-aia-dropdown] [data-aia-pill]");
    expect(leading).toBe(answered);
    expect(leading?.hasAttribute("data-aia-pill-active")).toBe(true);

    release();
    await waitFor(() => expect(pillTexts(container)).toEqual(["audience", "goal"]));
  });
});
