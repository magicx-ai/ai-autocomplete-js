import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { getCursorOffset, setCursorOffset } from "../src/dom/cursorUtils";
import type { AutocompleteRequest, AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";
const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "color",
        text: "color",
        required: true,
        options: [
          { text: "赤", is_tappable: true, kind: null },
          { text: "青", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "server-response-id", request_at: "2026-10-26T00:00:00Z" },
};

const instances: AIAutocomplete[] = [];
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

// Both fetch debounce windows (100 ms and 300 ms) must expire.
const settleDebounce = () => new Promise((resolve) => setTimeout(resolve, 600));

async function mount(language = "ja", renderMode: "full" | "dropdown" = "full") {
  const requests: AutocompleteRequest[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      requests.push((await request.json()) as AutocompleteRequest);
      return HttpResponse.json(RESPONSE);
    }),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  const onSubmit = vi.fn();
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    renderMode,
    language,
    columns: 1,
    onSubmit,
  });
  instances.push(instance);
  await vi.waitFor(() => {
    expect(requests).toHaveLength(1);
    expect(instance.getState().isLoading).toBe(false);
    expect(instance.getState().filteredOptions).toHaveLength(2);
  });
  instance.setFocused(true);
  await vi.waitFor(() => expect(instance.getState().isDropdownOpen).toBe(true));
  return {
    instance,
    get input() {
      const input = el.querySelector<HTMLElement>("[data-aia-input]");
      if (!input) throw new Error("The full widget must render its editor");
      return input;
    },
    requests,
    onSubmit,
  };
}

function compose(input: HTMLElement) {
  input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  for (const data of ["ㅅ", "시", "신", "신발"]) {
    input.textContent = data;
    input.dispatchEvent(new CompositionEvent("compositionupdate", { data, bubbles: true }));
    input.dispatchEvent(
      new InputEvent("input", {
        data,
        inputType: "insertCompositionText",
        isComposing: true,
        bubbles: true,
      }),
    );
  }
}

describe("IME composition", () => {
  it("marks the Tier 1 editor on compositionstart", async () => {
    const { input } = await mount();
    expect(input.hasAttribute("data-aia-composing")).toBe(false);
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(input.getAttribute("data-aia-composing")).toBe("true");
  });

  it("removes the Tier 1 composition marker on compositionend", async () => {
    const { input } = await mount();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    // Set the start state so this test checks removal independently.
    input.setAttribute("data-aia-composing", "true");
    input.textContent = "検索";
    input.dispatchEvent(new CompositionEvent("compositionend", { data: "検索", bubbles: true }));
    expect(input.hasAttribute("data-aia-composing")).toBe(false);
  });

  it("keeps the Tier 1 composition marker across a focus state render", async () => {
    const { instance, input } = await mount();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    instance.setFocused(false);
    expect(instance.getState().isFocused).toBe(false);
    expect(input.getAttribute("data-aia-composing")).toBe("true");
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    expect(input.hasAttribute("data-aia-composing")).toBe(false);
  });

  it("previews the composing Korean text, keeps the committed text, then sends the committed query once", async () => {
    const { instance, input, requests } = await mount("ko");
    expect(input.getAttribute("contenteditable")).not.toBeNull();
    const before = instance.getState();
    const mountCount = requests.length;
    compose(input);
    await vi.waitFor(() => expect(requests).toHaveLength(mountCount + 1));
    await settleDebounce();
    // One debounced preview with the visible text. The core state does not move.
    expect
      .soft(requests.slice(mountCount).map((request) => request.data.raw_query))
      .toEqual(["신발"]);
    // The preview asks for completions only, so the server never runs the full suggest for it.
    expect.soft(requests[mountCount].data.traditional_autocomplete_only).toBe(true);
    expect.soft(instance.getState().text).toBe(before.text);
    expect.soft(instance.getState().lastRawQuery).toBe(before.lastRawQuery);
    // The preview answer has no completions, so the screen keeps what it showed.
    expect.soft(instance.getState().suggestions).toBe(before.suggestions);

    input.textContent = "신발";
    input.dispatchEvent(new CompositionEvent("compositionend", { data: "신발", bubbles: true }));
    await vi.waitFor(() => {
      expect(requests).toHaveLength(mountCount + 2);
      expect(instance.getState().isLoading).toBe(false);
    });
    await settleDebounce();
    expect(requests.slice(mountCount).map((request) => request.data.raw_query)).toEqual([
      "신발",
      "신발",
    ]);
    expect(requests[mountCount + 1].data.traditional_autocomplete_only).toBeUndefined();
    expect(instance.getState().text).toBe("신발");
    expect(instance.getState().lastRawQuery).toBe("신발");
  });

  it.each([
    { key: "Enter", isComposing: true },
    { key: "Process", keyCode: 229 },
    { key: "ArrowDown", isComposing: true },
  ])("ignores $key during Japanese composition with no highlighted option", async (init) => {
    const { instance, input, onSubmit } = await mount();
    const before = instance.getState();
    expect(before.activeDropdownIndex).toBe(-1);
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
    expect.soft(onSubmit).not.toHaveBeenCalled();
    expect.soft(instance.getState().completedParams).toEqual(before.completedParams);
    expect.soft(instance.getState().activeDropdownIndex).toBe(before.activeDropdownIndex);
  });

  it.each([
    { key: "Enter", isComposing: true },
    { key: "Process", keyCode: 229 },
    { key: "ArrowDown", isComposing: true },
  ])("does not select or move a highlighted option during composing $key", async (init) => {
    const { instance, input, onSubmit } = await mount();
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(instance.getState().activeDropdownIndex).toBe(0));
    const before = instance.getState();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
    expect.soft(onSubmit).not.toHaveBeenCalled();
    expect.soft(instance.getState().completedParams).toEqual(before.completedParams);
    expect.soft(instance.getState().activeDropdownIndex).toBe(before.activeDropdownIndex);
  });

  it("C.4: submits on ordinary Enter without composition", async () => {
    const { input, onSubmit } = await mount();
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("ignores composing Enter through the Tier 2 handleKeyDown API", async () => {
    const { instance, onSubmit } = await mount("ja", "dropdown");
    instance.handleKeyDown(
      new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

/** The completions the server sends for a word that is still being typed. */
function completions(...texts: string[]): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions: [
        {
          parameter: "",
          text: "",
          required: false,
          type: { kind: "traditional_autocomplete" },
          options: texts.map((text) => ({
            text,
            value: text,
            parameter: "product_type",
            is_tappable: true,
            kind: null,
          })),
        },
      ],
    },
    meta: {
      request_id: "completions",
      request_at: "2026-11-20T00:00:00Z",
      traditional_autocomplete: true,
      funnel_telemetry: true,
    },
  };
}

const SIZE_PILL: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "size",
        text: "size",
        required: true,
        options: [{ text: "大", is_tappable: true, kind: null }],
      },
    ],
  },
  meta: { request_id: "size", request_at: "2026-11-20T00:00:00Z" },
};

interface Gate {
  release: () => void;
  wait: Promise<void>;
}

function gate(): Gate {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, wait };
}

/**
 * Serves `byQuery(rawQuery)` for each request after the mount request.
 * A gate for a raw query holds that answer until the test releases it.
 */
async function mountHeadless(
  byQuery: (rawQuery: string) => AutocompleteResponse,
  gates: Record<string, Gate> = {},
) {
  const rawQueries: string[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      const rawQuery = body.data.raw_query;
      const isMount = rawQueries.length === 0;
      rawQueries.push(rawQuery);
      if (isMount) return HttpResponse.json(RESPONSE);
      await gates[rawQuery]?.wait;
      return HttpResponse.json(byQuery(rawQuery));
    }),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
    language: "ko",
    columns: 1,
  });
  instances.push(instance);
  await vi.waitFor(() => {
    expect(rawQueries).toHaveLength(1);
    expect(instance.getState().isLoading).toBe(false);
    expect(instance.getState().filteredOptions).toHaveLength(2);
  });
  const results: unknown[] = [];
  instance.on("result", (result) => results.push(result));
  return { instance, rawQueries, results };
}

const optionTexts = (instance: AIAutocomplete) =>
  instance.getState().filteredOptions.map((option) => option.text);

describe("IME composition preview", () => {
  it("shows the completions for the composing syllable and leaves the rest of the state alone", async () => {
    const { instance, rawQueries, results } = await mountHeadless((rawQuery) =>
      rawQuery === "읺" ? completions("인형쿠션", "인형") : SIZE_PILL,
    );
    const before = instance.getState();
    instance.handleCompositionText("읺");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["인형쿠션", "인형"]));
    expect(rawQueries).toEqual(["", "읺"]);
    const after = instance.getState();
    expect.soft(after.text).toBe(before.text);
    expect.soft(after.lastRawQuery).toBe(before.lastRawQuery);
    expect.soft(after.completedParams).toBe(before.completedParams);
    expect.soft(after.identifiedParams).toBe(before.identifiedParams);
    expect.soft(after.products).toBe(before.products);
    expect.soft(after.isLoading).toBe(false);
    expect.soft(results).toHaveLength(0);
  });

  it("ignores a preview answer that carries no completions", async () => {
    const { instance, rawQueries, results } = await mountHeadless(() => SIZE_PILL);
    const before = instance.getState();
    instance.handleCompositionText("읺");
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "읺"]));
    await settleDebounce();
    expect.soft(instance.getState().suggestions).toBe(before.suggestions);
    expect.soft(optionTexts(instance)).toEqual(["赤", "青"]);
    expect.soft(results).toHaveLength(0);
  });

  it("sends one preview per pause, with the latest composing text", async () => {
    const { instance, rawQueries } = await mountHeadless(() => completions("인형"));
    instance.handleCompositionText("ㅇ");
    instance.handleCompositionText("이");
    instance.handleCompositionText("인");
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "인"]));
    await settleDebounce();
    expect(rawQueries).toEqual(["", "인"]);
  });

  it("never lets a late preview overwrite the committed answer", async () => {
    const held = gate();
    const { instance, rawQueries } = await mountHeadless(
      (rawQuery) => (rawQuery === "읺" ? completions("인형쿠션") : SIZE_PILL),
      { 읺: held },
    );
    instance.handleCompositionText("읺");
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "읺"]));
    instance.handleTextChange("인");
    await vi.waitFor(() => {
      expect(rawQueries).toEqual(["", "읺", "인"]);
      expect(instance.getState().isLoading).toBe(false);
      expect(optionTexts(instance)).toEqual(["大"]);
    });
    held.release();
    await settleDebounce();
    expect(optionTexts(instance)).toEqual(["大"]);
  });

  it("lets a newer preview win over an older one that answers later", async () => {
    const held = gate();
    const { instance, rawQueries } = await mountHeadless(
      (rawQuery) => (rawQuery === "이" ? completions("이불") : completions("인형쿠션")),
      { 이: held },
    );
    instance.handleCompositionText("이");
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "이"]));
    instance.handleCompositionText("읺");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["인형쿠션"]));
    held.release();
    await settleDebounce();
    expect(optionTexts(instance)).toEqual(["인형쿠션"]);
  });

  it("keeps the next syllable's preview when the committed answer for the syllable before it lands later", async () => {
    const held = gate();
    const { instance, rawQueries } = await mountHeadless(
      (rawQuery) =>
        rawQuery === "가구" ? completions("가구", "가구세트") : completions("가구", "가리개커튼"),
      { 가: held },
    );
    instance.handleCompositionText("각");
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "각"]));
    // The next key ends the syllable and starts another in the same moment.
    instance.handleTextChange("가");
    instance.handleCompositionText("가구");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["가구", "가구세트"]));
    expect(rawQueries).toEqual(["", "각", "가", "가구"]);
    held.release();
    await settleDebounce();
    expect(optionTexts(instance)).toEqual(["가구", "가구세트"]);
  });

  it("fetches the committed answer at compositionend even when the committed text did not change", async () => {
    const { instance, rawQueries } = await mountHeadless((rawQuery) =>
      rawQuery === "인형 읺" ? completions("인형 인형쿠션") : RESPONSE,
    );
    instance.handleTextChange("인형 ");
    await vi.waitFor(() => {
      expect(rawQueries).toEqual(["", "인형 "]);
      expect(instance.getState().isLoading).toBe(false);
    });
    instance.handleCompositionText("인형 읺");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["인형 인형쿠션"]));
    // The user cancels the composition. The committed text is the same as before.
    instance.handleTextChange("인형 ");
    await vi.waitFor(() => {
      expect(rawQueries).toEqual(["", "인형 ", "인형 읺", "인형 "]);
      expect(instance.getState().isLoading).toBe(false);
      expect(optionTexts(instance)).toEqual(["赤", "青"]);
    });
    await settleDebounce();
    expect(rawQueries).toEqual(["", "인형 ", "인형 읺", "인형 "]);
  });

  it("sends the preview from the Tier 1 editor while composing", async () => {
    const { instance, input } = await mount("ko");
    // Added after the mount, so this handler answers the preview.
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as AutocompleteRequest;
        return HttpResponse.json(body.data.raw_query === "읺" ? completions("인형쿠션") : RESPONSE);
      }),
    );
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.textContent = "읺";
    input.dispatchEvent(
      new InputEvent("input", {
        data: "읺",
        inputType: "insertCompositionText",
        isComposing: true,
        bubbles: true,
      }),
    );
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["인형쿠션"]));
    expect(instance.getState().text).toBe("");
    expect(input.getAttribute("data-aia-composing")).toBe("true");
  });
});

describe("IME composition highlight", () => {
  const matchedTexts = (instance: AIAutocomplete) =>
    instance.getState().filteredOptions.map((option) => option.matchedText);

  it("matches the option rows against the composing text, then the committed text after compositionend", async () => {
    const { instance } = await mountHeadless((rawQuery) =>
      rawQuery === "청" ? completions("청바지", "청소기") : completions("청년주택", "청년토이"),
    );
    instance.handleTextChange("청");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청바지", "청소기"]));
    expect(matchedTexts(instance)).toEqual(["청", "청"]);

    instance.handleCompositionText("청녀");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청년주택", "청년토이"]));
    // The committed text is still "청", but the rows match what the user sees.
    expect.soft(instance.getState().text).toBe("청");
    expect.soft(matchedTexts(instance)).toEqual(["청녀", "청녀"]);

    instance.handleTextChange("청년");
    await vi.waitFor(() => {
      expect(instance.getState().isLoading).toBe(false);
      expect(matchedTexts(instance)).toEqual(["청년", "청년"]);
    });
  });

  it("drops the composing text when the composition is cancelled back to the committed text", async () => {
    const { instance } = await mountHeadless(() => completions("청년주택"));
    instance.handleTextChange("청");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청년주택"]));
    instance.handleCompositionText("청녀");
    await vi.waitFor(() => expect(matchedTexts(instance)).toEqual(["청녀"]));
    instance.handleCompositionText("청");
    expect(matchedTexts(instance)).toEqual(["청"]);
  });

  it("stops matching the composing text once a pick rewrites the committed text", async () => {
    const { instance } = await mountHeadless((rawQuery) =>
      rawQuery === "청녀" ? completions("청년주택") : completions("청년주택 세트"),
    );
    instance.handleTextChange("청");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청년주택 세트"]));
    instance.handleCompositionText("청녀");
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청년주택"]));
    const [pick] = instance.getState().filteredOptions;
    instance.selectOption(pick);
    await vi.waitFor(() => {
      expect(instance.getState().isLoading).toBe(false);
      expect(optionTexts(instance)).toEqual(["청년주택 세트"]);
    });
    expect(instance.getState().text).not.toBe("청");
    expect(matchedTexts(instance)).not.toContain("청녀");
  });

  it("leaves the Tier 1 caret where the IME put it while the composing text renders", async () => {
    const { instance, input } = await mount("ko");
    expect(instance.getState().isFocused).toBe(true);
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.textContent = "청녀";
    setCursorOffset(input, 2);
    input.dispatchEvent(
      new InputEvent("input", {
        data: "녀",
        inputType: "insertCompositionText",
        isComposing: true,
        bubbles: true,
      }),
    );
    await vi.waitFor(() => expect(instance.getState().composing?.text).toBe("청녀"));
    // Let the batched render run.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getCursorOffset(input)).toBe(2);
  });

  it("bolds the composed syllable, fainter, in the Tier 1 option row", async () => {
    const { instance, input } = await mount("ko");
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as AutocompleteRequest;
        return HttpResponse.json(
          body.data.raw_query === "청녀" ? completions("청년주택") : RESPONSE,
        );
      }),
    );
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.textContent = "청녀";
    input.dispatchEvent(
      new InputEvent("input", {
        data: "녀",
        inputType: "insertCompositionText",
        isComposing: true,
        bubbles: true,
      }),
    );
    await vi.waitFor(() => expect(optionTexts(instance)).toEqual(["청년주택"]));
    await vi.waitFor(() => {
      const option = document.querySelector("[data-aia-option]");
      expect(option?.textContent).toContain("청년주택");
      const strongs = [...(option?.querySelectorAll("strong") ?? [])];
      expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
      expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
        false,
        true,
      ]);
    });
  });
});
