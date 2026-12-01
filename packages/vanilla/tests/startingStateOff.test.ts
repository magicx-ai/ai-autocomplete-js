import { delay, HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, AutocompleteResult } from "../src/shared-types";
import type { CoreOptions } from "../src/types";
import { server } from "./mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const TELEMETRY = "https://api.ai-autocomplete.com/api/telemetry/events";
const STARTING_STATE = "https://cdn.ai-autocomplete.com/api/starting-state/:productId";
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

const META = {
  request_id: "req",
  request_at: "2026-11-27T12:00:00Z",
  funnel_telemetry: true,
};

/** The customer's starting question: where to begin. */
const STARTING_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      { parameter: "placeholder", text: "Find", required: true, options: [] },
      {
        parameter: "department",
        text: "Department",
        required: true,
        options: ["Women", "Men", "Kids", "Home"].map((text) => ({ text, is_tappable: true })),
      },
    ],
  },
  meta: META,
};

/** What a typed query gets: a question, a lead-in and an item. */
const TYPED_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      { parameter: "placeholder", text: "Find", required: true, options: [] },
      {
        parameter: "size",
        text: "Size",
        required: true,
        options: [
          { text: "Small", is_tappable: true },
          { text: "Large", is_tappable: true },
        ],
      },
    ],
    custom_fields: {
      applied_filters: [],
      dropped_filters: [],
      items: {
        total: 1,
        matched: [
          {
            source_id: "item-1",
            origin_id: "gid://shopify/Product/1",
            title: "Kiko Jacket",
            price: "100.00",
            vendor: "Kiko",
            handle: "kiko-jacket",
            image_url: "https://cdn.test/kiko.jpg",
          },
        ],
      },
    },
  },
  meta: META,
};

interface Traffic {
  suggestQueries: string[];
  startingStateUrls: string[];
  telemetryTypes: string[];
  /** How long a suggestion request takes to answer. */
  answerAfterMs: number;
  /** Answer typed text without a catalog report. */
  withoutReport: boolean;
}

function captureTraffic(): Traffic {
  const traffic: Traffic = {
    suggestQueries: [],
    startingStateUrls: [],
    telemetryTypes: [],
    answerAfterMs: 0,
    withoutReport: false,
  };
  const startingState = ({ request }: { request: Request }) => {
    traffic.startingStateUrls.push(request.url);
    return HttpResponse.json(STARTING_RESPONSE);
  };
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      traffic.suggestQueries.push(body.data.raw_query);
      if (traffic.answerAfterMs > 0) await delay(traffic.answerAfterMs);
      if (body.data.raw_query === "") return HttpResponse.json(STARTING_RESPONSE);
      if (!traffic.withoutReport) return HttpResponse.json(TYPED_RESPONSE);
      const { custom_fields: _report, ...data } = TYPED_RESPONSE.data;
      return HttpResponse.json({ ...TYPED_RESPONSE, data });
    }),
    http.get(STARTING_STATE, startingState),
    http.get(`${STARTING_STATE}/:language`, startingState),
    http.post(TELEMETRY, async ({ request }) => {
      traffic.telemetryTypes.push(((await request.json()) as { type: string }).type);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return traffic;
}

const instances: AIAutocomplete[] = [];

function mount(opts: CoreOptions = {}): AIAutocomplete {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    animations: false,
    ...opts,
  });
  instances.push(instance);
  return instance;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Past the debounce (100ms) and slow debounce (300ms) windows, and any request they sent.
async function settle(instance: AIAutocomplete) {
  await sleep(450);
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

/** Counts the requests the instance has started. */
function countRequests(instance: AIAutocomplete): () => number {
  let started = 0;
  let loading = instance.getState().isLoading;
  instance.subscribe((state) => {
    if (state.isLoading && !loading) started++;
    loading = state.isLoading;
  });
  return () => started;
}

function editorOf(instance: AIAutocomplete): HTMLElement {
  const editor = (
    instance as unknown as { container: HTMLElement }
  ).container.querySelector<HTMLElement>("[contenteditable]");
  if (!editor) throw new Error("no editor");
  return editor;
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  vi.useRealTimers();
  for (const instance of instances.splice(0)) instance.destroy();
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

describe("startingState: false", () => {
  for (const renderMode of ["full", "dropdown", "headless"] as const) {
    it(`requests nothing on mount and keeps the panel closed with focus (${renderMode})`, async () => {
      const traffic = captureTraffic();
      const instance = mount({ startingState: false, renderMode, autoFocus: false });
      instance.setFocused(true);
      await settle(instance);

      expect(traffic.suggestQueries).toEqual([]);
      expect(traffic.startingStateUrls).toEqual([]);
      expect(traffic.telemetryTypes).toEqual([]);
      const state = instance.getState();
      expect(state.isFocused).toBe(true);
      expect(state.isDropdownOpen).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.dropdownLoading).toBe(false);
      expect(state.suggestions).toEqual([]);
      expect(state.dropdownOptions).toEqual([]);
      expect(state.products).toEqual([]);
      expect(state.placeholderText).toBe("");
    });
  }

  it("does not read the product's cacheable starting state either", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, productId: PRODUCT_ID });
    await settle(instance);
    instance.handleTextChange("Kiko");
    await settle(instance);
    instance.handleTextChange("");
    await settle(instance);

    expect(traffic.startingStateUrls).toEqual([]);
    expect(traffic.suggestQueries).toEqual(["Kiko"]);
  });

  it("sends the first typed characters after the usual debounce, with no question to hold them back", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    const requests = countRequests(instance);

    // "Ki" would filter the starting question's "Kids" and be held back.
    instance.handleTextChange("K");
    instance.handleTextChange("Ki");
    await vi.advanceTimersByTimeAsync(99);
    expect(requests()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests()).toBe(1);
    vi.useRealTimers();

    await vi.waitFor(() => expect(traffic.suggestQueries).toEqual(["Ki"]));
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    const state = instance.getState();
    expect(state.isDropdownOpen).toBe(true);
    expect(state.actionableSuggestions.map((s) => s.parameter)).toEqual(["size"]);
    expect(state.products.map((p) => p.title)).toEqual(["Kiko Jacket"]);
    // The answer's lead-in is not kept: there is nothing to type through.
    expect(state.placeholderText).toBe("");
    expect(state.leadInText).toBe("");
  });

  it("sends a single typed character on the slow tick, as any one character change", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    const requests = countRequests(instance);

    instance.handleTextChange("K");
    await vi.advanceTimersByTimeAsync(299);
    expect(requests()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(requests()).toBe(1);
    vi.useRealTimers();

    await vi.waitFor(() => expect(traffic.suggestQueries).toEqual(["K"]));
  });

  it("closes the panel and drops the last answer in the update that clears the input", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    instance.handleTextChange("Kiko");
    await settle(instance);
    expect(instance.getState().isDropdownOpen).toBe(true);

    instance.handleTextChange("");

    // No debounce in between: a host reading state now has nothing to show.
    const state = instance.getState();
    expect(state.isDropdownOpen).toBe(false);
    expect(state.suggestions).toEqual([]);
    expect(state.filteredOptions).toEqual([]);
    expect(state.dropdownOptions).toEqual([]);
    expect(state.products).toEqual([]);
    expect(state.customFields).toBeNull();
    expect(state.dropdownLoading).toBe(false);

    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["Kiko"]);
    expect(instance.getState().isDropdownOpen).toBe(false);
  });

  it("drops an answer still on its way when the input is cleared", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    traffic.answerAfterMs = 200;
    instance.handleTextChange("Kiko");
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(true));

    instance.handleTextChange("");
    expect(instance.getState().isLoading).toBe(false);
    await settle(instance);

    expect(instance.getState().suggestions).toEqual([]);
    expect(instance.getState().products).toEqual([]);
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(traffic.suggestQueries).toEqual(["Kiko"]);
  });

  it("asks nothing for spaces alone", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    instance.handleTextChange("  ");
    await settle(instance);

    expect(traffic.suggestQueries).toEqual([]);
    expect(instance.getState().isDropdownOpen).toBe(false);
  });

  it("requests nothing after reset() or after the last pick is removed", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    instance.handleTextChange("Kiko");
    await settle(instance);

    instance.selectOption(instance.getState().filteredOptions[0]);
    await settle(instance);
    expect(instance.getState().completedParams).toHaveLength(1);
    const asked = traffic.suggestQueries.length;

    instance.setCompletedParams([]);
    instance.handleTextChange("");
    await settle(instance);
    expect(traffic.suggestQueries).toHaveLength(asked);
    expect(instance.getState().isDropdownOpen).toBe(false);

    instance.handleTextChange("Kiko");
    await settle(instance);
    instance.reset();
    await settle(instance);

    expect(traffic.suggestQueries.filter((q) => q === "")).toEqual([]);
    expect(traffic.startingStateUrls).toEqual([]);
    expect(instance.getState().suggestions).toEqual([]);
    expect(instance.getState().isDropdownOpen).toBe(false);
    // Typing works again after the reset.
    instance.handleTextChange("Ki");
    await settle(instance);
    expect(traffic.suggestQueries.at(-1)).toBe("Ki");
    expect(instance.getState().isDropdownOpen).toBe(true);
  });

  it("sends no impression while nothing is shown, and one for the first typed answer", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });
    instance.setFocused(true);
    await settle(instance);
    expect(traffic.telemetryTypes).toEqual([]);

    instance.handleTextChange("Kiko");
    await settle(instance);
    await vi.waitFor(() => expect(traffic.telemetryTypes).toContain("impression"));
    const sent = traffic.telemetryTypes.filter((type) => type === "impression").length;

    instance.handleTextChange("");
    await settle(instance);
    expect(traffic.telemetryTypes.filter((type) => type === "impression")).toHaveLength(sent);
  });

  it("types no hint, lead-in or placeholder into the empty box", async () => {
    captureTraffic();
    const instance = mount({ startingState: false });
    await settle(instance);
    const editor = editorOf(instance);

    expect(editor.dataset.placeholder ?? "").toBe("");
    expect(editor.textContent).toBe("");

    instance.handleTextChange("Kiko");
    await settle(instance);
    instance.handleTextChange("");
    await settle(instance);

    expect(editor.dataset.placeholder ?? "").toBe("");
    expect(editor.textContent).toBe("");
    expect(editor.getAttribute("aria-expanded")).toBe("false");
  });

  it("turns off and on again through update()", async () => {
    const traffic = captureTraffic();
    const instance = mount({ renderMode: "headless" });
    instance.setFocused(true);
    await settle(instance);
    expect(instance.getState().isDropdownOpen).toBe(true);

    instance.update({ startingState: false });
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(instance.getState().suggestions).toEqual([]);
    expect(instance.getState().placeholderText).toBe("");
    await settle(instance);
    expect(traffic.suggestQueries).toEqual([""]);

    instance.update({ startingState: true });
    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["", ""]);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().placeholderText).toBe("Find");

    // A wrapper re-sending the same value asks nothing more.
    instance.update({ startingState: true });
    instance.update({ startingState: undefined });
    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["", ""]);
  });
});

describe("startingState: false with awaitAnswerOnSubmit", () => {
  type OnSubmit = (result: AutocompleteResult) => void;

  function enter(instance: AIAutocomplete) {
    instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
  }

  function mountAwaiting(onSubmit: OnSubmit): AIAutocomplete {
    return mount({
      startingState: false,
      awaitAnswerOnSubmit: true,
      renderMode: "headless",
      onSubmit,
    });
  }

  it("still asks for the answer to a typed query, at once, and submits its report", async () => {
    const traffic = captureTraffic();
    const onSubmit = vi.fn<OnSubmit>();
    const instance = mountAwaiting(onSubmit);
    instance.handleTextChange("Kiko ");

    enter(instance);

    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].query).toBe("Kiko");
    expect(onSubmit.mock.calls[0][0].custom_fields?.items.total).toBe(1);
    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["Kiko "]);
  });

  it("submits an empty input at once, with no report and no request", async () => {
    const traffic = captureTraffic();
    const onSubmit = vi.fn<OnSubmit>();
    const instance = mountAwaiting(onSubmit);

    enter(instance);

    // Nothing is asked for an empty input, so there is no answer to wait for.
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.query).toBe("");
    expect("custom_fields" in result).toBe(false);
    expect("custom_fields_stale" in result).toBe(false);
    await settle(instance);
    expect(traffic.suggestQueries).toEqual([]);
    expect(traffic.startingStateUrls).toEqual([]);
  });

  it("awaitSubmitResult() resolves an empty input at once, with no report and no wait shown", async () => {
    const traffic = captureTraffic();
    const instance = mount({ startingState: false, renderMode: "headless" });

    const pending = instance.awaitSubmitResult();
    expect(instance.getState().isSubmitting).toBe(false);
    const result = await pending;

    expect(result?.query).toBe("");
    expect(result && "custom_fields" in result).toBe(false);
    expect(traffic.suggestQueries).toEqual([]);
  });

  it("submits at once after the input was cleared, without the cleared answer's report", async () => {
    const traffic = captureTraffic();
    const onSubmit = vi.fn<OnSubmit>();
    const instance = mountAwaiting(onSubmit);
    instance.handleTextChange("Kiko ");
    await settle(instance);
    expect(instance.getState().customFields).not.toBeNull();

    instance.handleTextChange("");
    enter(instance);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect("custom_fields" in onSubmit.mock.calls[0][0]).toBe(false);
    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["Kiko "]);
  });

  it("asks again for words typed again after the input was cleared", async () => {
    // With no report in the answer, the cleared state holds the same (absent)
    // block the answer carried: only forgetting the answer tells them apart.
    const traffic = captureTraffic();
    traffic.withoutReport = true;
    const onSubmit = vi.fn<OnSubmit>();
    const instance = mountAwaiting(onSubmit);
    instance.handleTextChange("Kiko ");
    await settle(instance);
    expect(instance.getState().isReady).toBe(false);
    expect(instance.getState().suggestions).not.toEqual([]);

    instance.handleTextChange("");
    traffic.answerAfterMs = 100;
    instance.handleTextChange("Kiko ");
    enter(instance);

    // The answer cleared with the input is not this submit's.
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(traffic.suggestQueries).toEqual(["Kiko ", "Kiko "]);
  });
});

describe("startingState left on (the default)", () => {
  for (const startingState of [undefined, true]) {
    it(`requests the starting state on mount and opens the panel (${startingState})`, async () => {
      const traffic = captureTraffic();
      const instance = mount({ startingState });
      instance.setFocused(true);
      await settle(instance);

      expect(traffic.suggestQueries).toEqual([""]);
      const state = instance.getState();
      expect(state.isDropdownOpen).toBe(true);
      expect(state.placeholderText).toBe("Find");
      expect(state.filteredOptions.map((o) => o.text)).toEqual(["Women", "Men", "Kids", "Home"]);
    });
  }

  it("still holds a prefix of the starting question back, and asks again when the input is cleared", async () => {
    const traffic = captureTraffic();
    const instance = mount({ renderMode: "headless" });
    instance.setFocused(true);
    await settle(instance);

    instance.handleTextChange("Ki");
    await settle(instance);
    expect(traffic.suggestQueries).toEqual([""]);
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Kids"]);

    instance.handleTextChange("Kiko");
    await settle(instance);
    instance.handleTextChange("");
    await settle(instance);
    expect(traffic.suggestQueries).toEqual(["", "Kiko", ""]);
    expect(instance.getState().isDropdownOpen).toBe(true);
  });

  it("reads the product's cacheable starting state on mount", async () => {
    const traffic = captureTraffic();
    const instance = mount({ productId: PRODUCT_ID });
    await settle(instance);

    expect(traffic.startingStateUrls).toHaveLength(1);
    expect(traffic.suggestQueries).toEqual([]);
  });
});
