import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";
const OPTIONS = {
  de: ["Damenhosen", "Herrenhosen", "Herren Hosen", "Socken", "Damenschuhe", "Trinkgefäße"],
  nb: ["Herrebukser", "Damebukser", "Sokker"],
  ko: ["여성용 바지", "남성 바지", "양말", "남성 신발", "음료 용기"],
  en: ["Womens Pants", "Mens Pants", "Socks", "Drinkware"],
};
const instances: AIAutocomplete[] = [];

/**
 * The fetch debounce (100ms and 300ms) runs on a fake clock. A slow or busy
 * worker cannot fire a debounce timer early or late relative to the test
 * steps, and the test does not spend real seconds in sleeps that count
 * against its timeout.
 */
const elapse = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/**
 * Wait until no request is in flight. A request sets `isLoading` when it
 * starts, so this also waits for a request that a debounce timer just sent.
 * It waits for the store, not for a clock.
 */
function idle(instance: AIAutocomplete) {
  if (!instance.getState().isLoading) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const stop = instance.subscribe((state) => {
      if (state.isLoading) return;
      stop();
      resolve();
    });
  });
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => {
  vi.useRealTimers();
  for (const instance of instances.splice(0)) instance.destroy();
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

async function settle(instance: AIAutocomplete) {
  await elapse(450);
  await idle(instance);
}

async function mount(
  language: keyof typeof OPTIONS,
  renderMode: "headless" | "full" = "headless",
  { withProducts = true } = {},
) {
  const rawQueries: string[] = [];
  const response: AutocompleteResponse = {
    data: {
      raw_query: "",
      input: [],
      suggestions: [
        {
          parameter: "product_type",
          text: "product_type",
          required: true,
          options: OPTIONS[language].map((text) => ({ text, is_tappable: true, kind: null })),
        },
      ],
      ...(withProducts
        ? {
            custom_fields: {
              applied_filters: [],
              dropped_filters: [],
              items: {
                total: 1,
                matched: [
                  {
                    source_id: "item-1",
                    origin_id: "gid://shopify/Product/1",
                    title: "Merino Crew",
                    price: "100.00",
                    vendor: "Northbound",
                    handle: "merino-crew",
                    image_url: "https://cdn.test/merino.jpg",
                  },
                ],
              },
            },
          }
        : {}),
    },
    meta: { request_id: "req", request_at: "2026-10-28T00:00:00Z" },
  };
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      rawQueries.push(body.data.raw_query);
      return HttpResponse.json(response);
    }),
  );
  const element = document.createElement("div");
  document.body.appendChild(element);
  const instance = new AIAutocomplete(element, {
    apiConfig: { apiKey: "test" },
    language,
    renderMode,
    columns: 1,
  });
  instances.push(instance);
  await settle(instance);
  expect(rawQueries).toEqual([""]);
  expect(instance.getState().filteredOptions).toHaveLength(OPTIONS[language].length);
  expect(instance.getState().products).toHaveLength(withProducts ? 1 : 0);
  return {
    instance,
    rawQueries,
    get input() {
      const input = element.querySelector<HTMLElement>("[data-aia-input]");
      if (!input) throw new Error("The full widget must render its editor");
      return input;
    },
  };
}

async function typePrefix(instance: AIAutocomplete, rawQueries: string[], prefix: string) {
  instance.handleTextChange(prefix);
  await settle(instance);
  expect(rawQueries.at(-1)).toBe(prefix);
  expect(instance.getState().lastRawQuery).toBe(prefix);
}

async function typeWord(instance: AIAutocomplete, prefix: string, word: string) {
  for (let length = 1; length <= word.length; length++) {
    instance.handleTextChange(prefix + word.slice(0, length));
    if (length < word.length) await elapse(150);
  }
  await elapse(500);
  await idle(instance);
}

function startComposition(input: HTMLElement, text: string, data: string) {
  input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  input.textContent = text;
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

function commitComposition(input: HTMLElement, text: string, data: string) {
  input.textContent = text;
  input.dispatchEvent(new CompositionEvent("compositionend", { data, bubbles: true }));
}

describe("the next word after a trailing space response", () => {
  it("requests the full German query after typing stops", async () => {
    const { instance, rawQueries } = await mount("de");
    await typePrefix(instance, rawQueries, "Schwarze ");
    await typeWord(instance, "Schwarze ", "Hose");
    expect(rawQueries.at(-1)).toBe("Schwarze Hose");
  });

  it("requests the full Norwegian query after typing stops", async () => {
    const { instance, rawQueries } = await mount("nb");
    await typePrefix(instance, rawQueries, "Svart ");
    await typeWord(instance, "Svart ", "bukse");
    expect(rawQueries.at(-1)).toBe("Svart bukse");
  });

  it("previews composing Korean text and requests the committed text through the editor", async () => {
    const widget = await mount("ko", "full");
    const { instance, rawQueries } = widget;
    instance.setFocused(true);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(widget.input.getAttribute("contenteditable")).not.toBeNull();

    startComposition(widget.input, "ㄱ", "ㄱ");
    await settle(instance);
    // The preview carries the composing jamo. The committed text stays empty.
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "ㄱ"]));
    expect(instance.getState().text).toBe("");
    commitComposition(widget.input, "검은", "검은");
    await settle(instance);

    widget.input.textContent = "검은 ";
    widget.input.dispatchEvent(
      new InputEvent("input", {
        data: " ",
        inputType: "insertText",
        bubbles: true,
      }),
    );
    await settle(instance);
    expect(rawQueries.at(-1)).toBe("검은 ");
    expect(instance.getState().lastRawQuery).toBe("검은 ");

    const beforeComposition = [...rawQueries];
    startComposition(widget.input, "검은 ㅂ", "ㅂ");
    await settle(instance);
    await vi.waitFor(() => expect(rawQueries).toEqual([...beforeComposition, "검은 ㅂ"]));
    expect(instance.getState().text).toBe("검은 ");
    expect(instance.getState().lastRawQuery).toBe("검은 ");
    commitComposition(widget.input, "검은 바", "바");
    await elapse(150);
    startComposition(widget.input, "검은 바ㅈ", "ㅈ");
    commitComposition(widget.input, "검은 바지", "지");
    await elapse(500);
    await idle(instance);

    // Only the two previews carry jamo. A composition that ends before its
    // preview goes out sends no preview.
    expect(rawQueries.filter((query) => /[ㄱ-ㅎㅏ-ㅣ]/.test(query))).toEqual(["ㄱ", "검은 ㅂ"]);
    expect(rawQueries.at(-1)).toBe("검은 바지");
  });

  it("requests the full English control query after typing stops", async () => {
    const { instance, rawQueries } = await mount("en");
    await typePrefix(instance, rawQueries, "Black ");
    await typeWord(instance, "Black ", "pants");
    expect(rawQueries.at(-1)).toBe("Black pants");
  });

  it("keeps German option filtering local before the slow debounce expires", async () => {
    const { instance, rawQueries } = await mount("de");
    await typePrefix(instance, rawQueries, "Schwarze ");
    const beforeTyping = [...rawQueries];
    instance.handleTextChange("Schwarze H");
    await elapse(50);
    instance.handleTextChange("Schwarze Ho");
    await elapse(120);
    await idle(instance);
    expect(rawQueries).toEqual(beforeTyping);
    expect(rawQueries.at(-1)).toBe("Schwarze ");
  });

  it("keeps German option filtering local without a product strip", async () => {
    const { instance, rawQueries } = await mount("de", "headless", { withProducts: false });
    await typePrefix(instance, rawQueries, "Schwarze ");
    await typeWord(instance, "Schwarze ", "Hose");
    expect(rawQueries.at(-1)).toBe("Schwarze ");
  });
});
