import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../src/shared-types";
import { server } from "./mocks/server";

// While an answer's request is in flight, the loading skeleton mirrors the
// options the user was just looking at — not the next cached pill's — and it
// stays mounted, faded out, until the 160ms fade has run.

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

function response(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "skeleton-mirror", request_at: "2026-09-25T12:00:00Z" },
  };
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

/**
 * First request answers at once; later ones wait for `release()` unless
 * `gated` is false, in which case they answer at once too.
 */
async function mount(gated = true) {
  let release: () => void = () => {};
  let count = 0;
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
      count += 1;
      if (count > 1 && gated) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(response([GOAL]));
      }
      return HttpResponse.json(response([TYPE, GOAL]));
    }),
  );
  const instance = new AIAutocomplete(document.createElement("div"), {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
  });
  instance.setFocused(true);
  await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(3));
  return { instance, release: () => release() };
}

describe("loading skeleton mirrors the answered options", () => {
  it("draws the options on screen at pick time, not the next cached pill's", async () => {
    const { instance, release } = await mount();

    instance.selectOption(TYPE.options[1]);
    // Past the press window, the skeleton is drawn.
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));

    const s = instance.getState();
    // The active pill is still the next cached one…
    expect(s.actionableSuggestions[0].parameter).toBe("goal");
    expect(s.filteredOptions.map((o) => o.text)).toEqual(["revenue"]);
    // …but the dropdown draws the three rows the user just saw.
    expect(s.dropdownOptions.map((o) => o.text)).toEqual([
      "email newsletter",
      "text message",
      "phone call",
    ]);

    release();
    instance.destroy();
  });

  it("holds the faded rows after the response, then shows the new options", async () => {
    const { instance, release } = await mount();
    instance.selectOption(TYPE.options[0]);
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));

    release();
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    let s = instance.getState();
    expect(s.skeletonExiting).toBe(true);
    expect(s.dropdownLoading).toBe(true);
    expect(s.dropdownOptions).toHaveLength(3);

    await vi.waitFor(() => expect(instance.getState().skeletonExiting).toBe(false));
    s = instance.getState();
    expect(s.dropdownLoading).toBe(false);
    expect(s.skeletonOptions).toBeNull();
    expect(s.dropdownOptions.map((o) => o.text)).toEqual(["revenue"]);
    instance.destroy();
  });

  it("releases the mirror at once when the response beats the press window", async () => {
    const { instance } = await mount(false);
    instance.selectOption(TYPE.options[0]);
    // Still inside the press window: the skeleton hasn't drawn yet.
    expect(instance.getState().inSelectionAnimation).toBe(true);

    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    const s = instance.getState();
    expect(s.skeletonExiting).toBe(false);
    expect(s.skeletonOptions).toBeNull();
    instance.destroy();
  });

  it("keeps the mirrored rows non-selectable: selection still targets the active pill", async () => {
    const { instance, release } = await mount();
    instance.selectOption(TYPE.options[0]);
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));

    // Only the active pill's options exist for selection; the mirror is display-only.
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().actionableSuggestions.map((sg) => sg.parameter)).toEqual(["goal"]);

    release();
    instance.destroy();
  });

  // Regression: `skeletonExiting` used to be written by a follow-up set after
  // the response's own write. The store queues nested sets, so every
  // subscriber first saw "loading over, not fading" — React 17 (no batching
  // outside events) rendered that frame, flashing the new options before the
  // skeleton came back for its fade-out.
  it("never hands a subscriber a frame between the loading and the fade-out", async () => {
    const { instance, release } = await mount();
    instance.selectOption(TYPE.options[0]);
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));

    const seen: { loading: boolean; rows: string[] }[] = [];
    const unsubscribe = instance.subscribe((s) =>
      seen.push({ loading: s.dropdownLoading, rows: s.dropdownOptions.map((o) => o.text) }),
    );
    release();
    await vi.waitFor(() => expect(instance.getState().skeletonOptions).toBeNull());
    unsubscribe();

    const firstShown = seen.findIndex((f) => !f.loading);
    expect(firstShown).toBeGreaterThan(0);
    // Every frame before the new options is the mirrored skeleton…
    for (const f of seen.slice(0, firstShown)) {
      expect(f.loading).toBe(true);
      expect(f.rows).toEqual(["email newsletter", "text message", "phone call"]);
    }
    // …and the new options, once shown, stay shown.
    for (const f of seen.slice(firstShown)) {
      expect(f).toEqual({ loading: false, rows: ["revenue"] });
    }
    instance.destroy();
  });

  it("keeps a new answer's mirror when it lands during the previous fade-out", async () => {
    const { instance, release } = await mount();
    instance.selectOption(TYPE.options[0]);
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));
    release();
    await vi.waitFor(() => expect(instance.getState().skeletonExiting).toBe(true));

    // Answer the next pill while the first skeleton is still fading.
    instance.selectOption(instance.getState().filteredOptions[0]);
    const mirror = instance.getState().skeletonOptions;
    expect(mirror?.map((o) => o.text)).toEqual(["revenue"]);

    // Past the old fade's release: the new mirror is still held.
    await new Promise((r) => setTimeout(r, 150));
    expect(instance.getState().skeletonOptions).toBe(mirror);
    release();
    instance.destroy();
  });
});
