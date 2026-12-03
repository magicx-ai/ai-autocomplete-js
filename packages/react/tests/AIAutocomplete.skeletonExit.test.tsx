import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";
import { untilDom } from "./untilDom";

/**
 * Regression: the rows are keyed by their question. When the response landed,
 * the active question changed under the skeleton, every skeleton row
 * remounted at the start of its fade-out, and the remount replayed the
 * entrance and the text-to-bar crossfade, which starts from the option's
 * visible text. The previous options flashed on screen. The skeleton rows must
 * be the same elements from the moment loading starts until the fade ends.
 */
const TYPE: Suggestion = {
  parameter: "type",
  text: "type",
  required: true,
  options: [
    { text: "email newsletter", is_tappable: true, kind: null },
    { text: "text message", is_tappable: true, kind: null },
    { text: "phone call", is_tappable: true, kind: null },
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
    meta: { request_id: "skeleton-exit", request_at: "2026-09-25T12:00:00Z" },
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

describe("<AIAutocomplete /> loading skeleton fade-out", () => {
  it("keeps the same skeleton rows mounted from loading through the fade-out", async () => {
    // The gate exists before the request does. Under load the skeleton can
    // render before the handler runs, and a release sent then must not be lost.
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let count = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
        count += 1;
        if (count === 1) return HttpResponse.json(response([TYPE, GOAL]));
        await gate;
        return HttpResponse.json(response([NEXT]));
      }),
    );
    const { container } = render(<AIAutocomplete />);
    await untilDom(() => expect(screen.getByRole("combobox")).toBeInTheDocument());
    fireEvent.focus(screen.getByRole("combobox"));
    await untilDom(() => expect(screen.getAllByRole("option")).toHaveLength(3));
    const options = screen.getAllByRole("option");

    fireEvent.click(options[1]);
    await untilDom(() =>
      expect(container.querySelectorAll("[data-aia-option][data-aia-loading]")).toHaveLength(3),
    );
    const skeletonRows = Array.from(
      container.querySelectorAll<HTMLElement>("[data-aia-option][data-aia-loading]"),
    );

    // Capture the rows the instant the fade-out starts. A MutationObserver
    // callback runs as a microtask right after the DOM write, before the
    // fade timer can fire. Polling with waitFor afterwards raced that timer
    // and flaked under load.
    const fadingRows = await new Promise<Element[]>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!container.querySelector("[data-aia-skeleton-exiting]")) return;
        observer.disconnect();
        resolve(Array.from(container.querySelectorAll("[data-aia-option]")));
      });
      observer.observe(container, { subtree: true, childList: true, attributes: true });
      release();
    });
    // Identity, not structure: a remounted row is structurally identical.
    expect(fadingRows).toHaveLength(skeletonRows.length);
    fadingRows.forEach((row, i) => {
      expect(row).toBe(skeletonRows[i]);
    });
    for (const row of fadingRows) expect(row.hasAttribute("data-aia-loading")).toBe(true);

    // After the fade, the response's options replace them.
    await untilDom(() => expect(screen.getAllByRole("option")[0]).toHaveTextContent("my team"));
  });
});
