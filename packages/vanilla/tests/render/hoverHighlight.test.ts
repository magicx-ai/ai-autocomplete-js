import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { buildDateOptions, todayView } from "../../src/date/dateGrid";
import type { DateSelection } from "../../src/date/dateSelection";
import { renderDateGrid } from "../../src/render/renderDateGrid";
import { renderSuggestionGrid } from "../../src/render/renderSuggestionGrid";
import type { AutocompleteResponse, SuggestionOption } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * A hover highlight ends with the hover. It used to linger after the pointer
 * left the option, so on a storefront with no search button — where Enter IS
 * the search — Enter picked an option the pointer was no longer on instead of
 * searching. Keyboard highlights are untouched: Enter still commits them.
 */

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "automation", is_tappable: true, kind: "automation" },
  { text: "insight", is_tappable: true, kind: "insight" },
];

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [{ parameter: "task", text: "type", required: true, options }],
  },
  meta: { request_id: "r", request_at: "2026-09-30T00:00:00Z" },
};

const enter = (el: Element) => el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
const leave = (el: Element) => el.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

async function mount() {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  const onSubmit = vi.fn(() => false);
  const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, onSubmit });
  await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(3));
  instance.setFocused(true);
  await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(3));
  const input = el.querySelector<HTMLElement>("[data-aia-input]");
  if (!input) throw new Error("no input");
  input.focus();
  const row = (i: number) => {
    const r = el.querySelectorAll<HTMLElement>("[data-aia-option]")[i];
    if (!r) throw new Error(`no row ${i}`);
    return r;
  };
  const teardown = () => {
    instance.destroy();
    el.remove();
  };
  return { instance, input, row, onSubmit, teardown };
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

describe("a hover highlight ends when the pointer leaves the option", () => {
  it("clears the highlight, so Enter searches instead of picking the option", async () => {
    const { instance, input, row, onSubmit, teardown } = await mount();
    enter(row(1));
    expect(instance.getState().activeDropdownIndex).toBe(1);

    leave(row(1));
    expect(instance.getState().activeDropdownIndex).toBe(-1);

    key(input, "Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(instance.getState().completedParams).toHaveLength(0);
    teardown();
  });

  it("still picks the option on Enter while the pointer is on it", async () => {
    const { instance, input, row, onSubmit, teardown } = await mount();
    enter(row(1));
    key(input, "Enter");
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["Automation"]),
    );
    teardown();
  });

  it("follows the pointer from one option to the next", async () => {
    const { instance, row, teardown } = await mount();
    enter(row(0));
    leave(row(0));
    enter(row(2));
    expect(instance.getState().activeDropdownIndex).toBe(2);
    teardown();
  });

  it("keeps a keyboard highlight when the pointer leaves a different option", async () => {
    const { instance, input, row, onSubmit, teardown } = await mount();
    enter(row(0));
    key(input, "ArrowDown");
    const moved = instance.getState().activeDropdownIndex;
    expect(moved).not.toBe(0);

    leave(row(0));
    expect(instance.getState().activeDropdownIndex).toBe(moved);

    key(input, "Enter");
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(instance.getState().completedParams).toHaveLength(1));
    teardown();
  });

  it("keeps a keyboard highlight made without the pointer", async () => {
    const { instance, input, onSubmit, teardown } = await mount();
    key(input, "ArrowDown");
    expect(instance.getState().activeDropdownIndex).toBe(0);
    key(input, "Enter");
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(instance.getState().completedParams).toHaveLength(1));
    teardown();
  });
});

describe("the renderers report which option the pointer left", () => {
  // The renderer can't decide whether to clear: its DOM can lag the pointer by
  // a frame. It reports the option left, and the owner clears only if the live
  // highlight is still on it (covered end to end above).
  it("option rows", () => {
    const parent = document.createElement("div");
    const onHighlight = vi.fn();
    renderSuggestionGrid(parent, options, -1, vi.fn(), onHighlight, "lb", false);
    const rows = parent.querySelectorAll<HTMLElement>("[data-aia-option]");
    leave(rows[2] as Element);
    expect(onHighlight).toHaveBeenCalledWith(-1, 2);
  });

  it("calendar cells", () => {
    const view = todayView();
    const days = buildDateOptions(view);
    const first = days.findIndex((o) => o.is_tappable);
    const parent = document.createElement("div");
    const callbacks = {
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      onPreviousMonth: vi.fn(),
      onNextMonth: vi.fn(),
    };
    const unanswered: DateSelection = { selectedIso: null, selectedRange: null, rangeStart: null };
    renderDateGrid(parent, days, -1, "lb", view, unanswered, callbacks);
    leave(parent.querySelector(`#lb-option-${first}`) as Element);
    expect(callbacks.onHighlight).toHaveBeenCalledWith(-1, first);
  });
});

describe("clearHighlight", () => {
  it("clears only a highlight still on the given option", async () => {
    const { instance, teardown } = await mount();
    instance.setActiveDropdownIndex(2);
    instance.clearHighlight(0);
    expect(instance.getState().activeDropdownIndex).toBe(2);
    instance.clearHighlight(2);
    expect(instance.getState().activeDropdownIndex).toBe(-1);
    teardown();
  });
});

describe("a checkbox list leaves a row only the pointer highlighted to the pointer", () => {
  const MULTI_RESPONSE: AutocompleteResponse = {
    data: {
      raw_query: "",
      input: [],
      suggestions: [
        {
          parameter: "color",
          text: "color",
          required: true,
          type: { kind: "multi_select" },
          options,
        },
      ],
    },
    meta: { request_id: "m", request_at: "2026-11-30T00:00:00Z" },
  };

  async function mountMulti() {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(MULTI_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      onSubmit: vi.fn(() => false),
    });
    await vi.waitFor(() => expect(instance.getState().multiSelectView).not.toBeNull());
    instance.setFocused(true);
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(3));
    const input = el.querySelector<HTMLElement>("[data-aia-input]");
    if (!input) throw new Error("no input");
    input.focus();
    const rows = el.querySelectorAll<HTMLElement>("[data-aia-option]");
    const teardown = () => {
      instance.destroy();
      el.remove();
    };
    return { instance, input, rows, teardown };
  }

  it("types a Space instead of ticking the hovered row", async () => {
    const { instance, input, rows, teardown } = await mountMulti();
    enter(rows[2]);
    expect(instance.getState().activeDropdownIndex).toBe(2);

    const prevented = !key(input, " ");

    expect(prevented).toBe(false);
    expect(instance.getState().multiSelectView?.picked).toEqual([]);
    teardown();
  });

  it("does not answer with the hovered row on Enter", async () => {
    const { instance, input, rows, teardown } = await mountMulti();
    enter(rows[0]);

    key(input, "Enter");

    expect(instance.getState().completedParams).toEqual([]);
    teardown();
  });
});
