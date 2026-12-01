import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, SuggestionOption } from "../../src/shared-types";
import { rowIsInView, stubScrollLayout } from "../mocks/scrollLayout";
import { server } from "../mocks/server";

/**
 * Arrow keys walked the highlight past the last visible row while the list
 * stayed at the top, so Enter picked an option the user could not see. A
 * highlight the keyboard moves now brings its row into view; one the pointer
 * sets leaves the list where it is.
 */

const options: SuggestionOption[] = Array.from({ length: 8 }, (_, i) => ({
  text: `Option ${i + 1}`,
  is_tappable: true,
  kind: null,
}));

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [{ parameter: "task", text: "type", required: true, options }],
  },
  meta: { request_id: "r", request_at: "2026-11-24T00:00:00Z" },
};

// Four 40px rows show; the other four are a scroll away.
const LAYOUT = { rowHeight: 40, visibleRows: 4 };

const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }),
  );

const cleanups: Array<() => void> = [];

async function mount() {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  // Motion off: a scripted scroll lands at once (highlightScroll.test.ts covers the glide).
  const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, animations: false });
  await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(8));
  instance.setFocused(true);
  await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(8));
  const input = el.querySelector<HTMLElement>("[data-aia-input]");
  const grid = el.querySelector<HTMLElement>(".aia-grid");
  if (!input || !grid) throw new Error("widget not rendered");
  input.focus();
  const restore = stubScrollLayout(grid, LAYOUT);
  cleanups.push(() => {
    restore();
    instance.destroy();
    el.remove();
  });
  const row = (i: number) => grid.querySelectorAll<HTMLElement>("[data-aia-option]")[i];
  return { instance, input, grid, row };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("arrow keys keep the highlighted option in view", () => {
  it("scrolls the list as ArrowDown passes the last visible row, and back with ArrowUp", async () => {
    const { instance, input, grid } = await mount();
    const tops: number[] = [];
    for (let i = 0; i < 8; i++) {
      key(input, "ArrowDown");
      await vi.waitFor(() => expect(instance.getState().activeDropdownIndex).toBe(i));
      expect(rowIsInView(grid, i, LAYOUT)).toBe(true);
      tops.push(grid.scrollTop);
    }
    expect(tops).toEqual([0, 0, 0, 0, 40, 80, 120, 160]);

    for (let i = 6; i >= 0; i--) {
      key(input, "ArrowUp");
      await vi.waitFor(() => expect(instance.getState().activeDropdownIndex).toBe(i));
      expect(rowIsInView(grid, i, LAYOUT)).toBe(true);
    }
    expect(grid.scrollTop).toBe(0);
  });

  it("goes to the far end when Shift+Tab wraps from the first option to the last", async () => {
    const { instance, input, grid } = await mount();
    key(input, "ArrowDown");
    expect(instance.getState().activeDropdownIndex).toBe(0);
    key(input, "Tab", { shiftKey: true });
    expect(instance.getState().activeDropdownIndex).toBe(7);
    await vi.waitFor(() => expect(grid.scrollTop).toBe(160));
    expect(rowIsInView(grid, 7, LAYOUT)).toBe(true);
  });

  it("does not scroll when the pointer highlights a row cut by the edge", async () => {
    const { instance, grid, row } = await mount();
    grid.scrollTop = 20;
    // Row 4 shows its top half at the bottom edge.
    row(4).dispatchEvent(new MouseEvent("mouseenter", { screenX: 50, screenY: 250 }));
    await vi.waitFor(() =>
      expect(row(4).classList.contains("magicx-aia-option--highlighted")).toBe(true),
    );
    expect(instance.getState().activeDropdownIndex).toBe(4);
    expect(grid.scrollTop).toBe(20);
  });

  it("keeps the highlight on the keyboard's row when the list slides under a resting cursor", async () => {
    const { instance, input, grid, row } = await mount();
    row(1).dispatchEvent(new MouseEvent("mouseenter", { screenX: 50, screenY: 160 }));
    expect(instance.getState().activeDropdownIndex).toBe(1);
    for (const i of [2, 3, 4]) {
      key(input, "ArrowDown");
      await vi.waitFor(() => expect(instance.getState().activeDropdownIndex).toBe(i));
    }
    await vi.waitFor(() => expect(grid.scrollTop).toBe(40));
    // Row 2 is now where the cursor rests: the browser reports row 1 left and
    // row 2 entered, from the position the cursor never moved off.
    row(1).dispatchEvent(new MouseEvent("mouseleave", { screenX: 50, screenY: 160 }));
    row(2).dispatchEvent(new MouseEvent("mouseenter", { screenX: 50, screenY: 160 }));
    expect(instance.getState().activeDropdownIndex).toBe(4);

    // The cursor really moving takes the highlight, as before, without a scroll.
    row(2).dispatchEvent(new MouseEvent("mouseleave", { screenX: 50, screenY: 190 }));
    row(3).dispatchEvent(new MouseEvent("mouseenter", { screenX: 50, screenY: 190 }));
    expect(instance.getState().activeDropdownIndex).toBe(3);
    await vi.waitFor(() =>
      expect(row(3).classList.contains("magicx-aia-option--highlighted")).toBe(true),
    );
    expect(grid.scrollTop).toBe(40);
  });
});
