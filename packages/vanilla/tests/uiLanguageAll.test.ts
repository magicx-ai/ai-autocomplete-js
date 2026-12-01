import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../src/shared-types";
import { uiStringsFor } from "../src/utils/uiStrings";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const COLOR_SUGGESTION: Suggestion = {
  parameter: "color",
  text: "color",
  required: true,
  options: [
    { text: "negro", is_tappable: true, kind: null, item_count: 12 },
    { text: "blanco", is_tappable: true, kind: null, item_count: 1 },
  ],
};

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [COLOR_SUGGESTION],
    custom_fields: {
      applied_filters: [],
      dropped_filters: [],
      items: {
        total: 2,
        matched: [
          { source_id: "item-1", title: "Zapatilla Uno", price: "100.00", available: true },
          { source_id: "item-2", title: "Zapatilla Dos", price: "90.00", available: false },
        ],
      },
    },
  },
  meta: { request_id: "req", request_at: "2026-10-20T12:00:00Z" },
};

/** Every English word the SDK draws on a storefront: text and accessible names. */
const ENGLISH_STRINGS = [
  "to select",
  "to proceed",
  "to skip",
  "skip",
  "Skip",
  "Skip color",
  "Items",
  "Sold out",
  "Submit",
  "Scroll down for more options",
];

const instances: AIAutocomplete[] = [];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

async function mountOpen(language: string | undefined) {
  server.use(http.post(ENDPOINT, () => HttpResponse.json(RESPONSE)));
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    columns: 1,
    ...(language === undefined ? {} : { language }),
  });
  instances.push(instance);
  await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));
  instance.setFocused(true);
  await vi.waitFor(() => expect(instance.getState().isDropdownOpen).toBe(true));
  await vi.waitFor(() => expect(el.querySelector(".magicx-aia-products-label")).not.toBeNull());
  return { el, instance };
}

const text = (el: Element, selector: string) => el.querySelector(selector)?.textContent?.trim();
const label = (el: Element, selector: string) =>
  el.querySelector(selector)?.getAttribute("aria-label");

function tab(el: Element) {
  el.querySelector<HTMLElement>("[data-aia-input]")?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
  );
}

/** Every visible text run and accessible name inside the widget. */
function drawnStrings(el: Element): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent?.trim();
    if (value) out.push(value);
  }
  for (const node of el.querySelectorAll("[aria-label]")) {
    out.push(node.getAttribute("aria-label") ?? "");
  }
  return out;
}

/** Drives the widget through every footer state and the skip button, collecting what it drew. */
async function collectAllStates(language: string | undefined) {
  const { el, instance } = await mountOpen(language);
  const seen = drawnStrings(el);
  const states: Record<string, string | null | undefined> = {
    emptyHint: text(el, ".magicx-aia-footer-hint"),
    productsLabel: text(el, ".magicx-aia-products-label"),
    soldOut: text(el, "[data-aia-product-sold-out] .magicx-aia-product-badge"),
    submit: label(el, ".magicx-aia-submit"),
    scrollArrow: label(el, ".magicx-aia-scroll-arrow"),
    root: el.getAttribute("data-aia-language"),
  };

  tab(el);
  await vi.waitFor(() => expect(instance.getState().activeDropdownIndex).toBe(0));
  await vi.waitFor(() => expect(text(el, ".magicx-aia-footer-key")).toBe("enter"));
  states.highlightedHint = text(el, ".magicx-aia-footer-hint");
  seen.push(...drawnStrings(el));

  el.querySelector<HTMLElement>("[data-aia-input]")?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  // The caret report opens the dropdown, as real typing does.
  instance.handleTextChange("e");
  instance.handleCaretMove(1);
  await vi.waitFor(() => expect(el.querySelector(".magicx-aia-skip")).not.toBeNull());
  await vi.waitFor(() => expect(text(el, ".magicx-aia-footer-key")).toBe("→"));
  states.typedHint = text(el, ".magicx-aia-footer-hint");
  states.skipText = text(el, ".magicx-aia-skip");
  states.skipLabel = label(el, ".magicx-aia-skip");
  seen.push(...drawnStrings(el));

  instance.destroy();
  return { seen, states };
}

const NEW_LANGUAGES = [
  "fr",
  "pt-BR",
  "it",
  "tr",
  "id",
  "pl",
  "de",
  "nl",
  "sv",
  "nb",
  "da",
  "fi",
  "ja",
  "ko",
  "zh-CN",
  "zh-TW",
];

describe("all shopper languages in the mounted widget", () => {
  it.each(NEW_LANGUAGES)("draws localized states and marks the root for %s", async (language) => {
    const { seen, states } = await collectAllStates(language);
    const strings = uiStringsFor(language);
    expect.soft(states).toEqual({
      emptyHint: strings.select,
      highlightedHint: strings.proceed,
      typedHint: strings.skipHint,
      skipText: strings.skip,
      skipLabel: `${strings.skipLabel} color`,
      productsLabel: strings.products,
      soldOut: strings.soldOut,
      submit: strings.submit,
      scrollArrow: strings.scrollArrow,
      root: language,
    });
    for (const english of ENGLISH_STRINGS) {
      expect.soft(seen, `"${english}" drawn for ${language}`).not.toContain(english);
    }
  });

  it.each(
    NEW_LANGUAGES,
  )("provides localized plural and singular count units for %s", (language) => {
    const css = readFileSync(resolve(__dirname, "../src/styles.css"), "utf8");
    const root = `.magicx-aia[data-aia-language="${language}"]`;
    const selectors = [
      `${root} .magicx-aia-option-count::after`,
      `${root} .magicx-aia-option[data-aia-item-count="1"] .magicx-aia-option-count::after`,
    ];
    const rules = Array.from(
      css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g),
    );
    for (const [index, selector] of selectors.entries()) {
      const rule = rules.find((match) =>
        match[1].split(",").some((part) => part.trim().replace(/\s+/g, " ") === selector),
      );
      expect.soft(rule, selector).toBeDefined();
      if (!rule) continue;
      const content = /content:\s*([^;]+);/.exec(rule[2])?.[1]?.trim();
      const prefix = ["ja", "ko", "zh-CN", "zh-TW"].includes(language)
        ? String.raw`(?:" "\s*)?`
        : String.raw`" "\s*`;
      const unit = 'var\\(--aia-option-count-unit,\\s*"([^"\\s]+)"\\)';
      const value = index === 0 ? unit : `var\\(--aia-option-count-unit-one,\\s*${unit}\\)`;
      const match = new RegExp(`^${prefix}${value}$`).exec(content ?? "");
      expect.soft(match, `${selector}: ${content}`).not.toBeNull();
      // "item" is also Portuguese.
      if (match) {
        expect.soft(match[1]).not.toMatch(language === "pt-BR" ? /^items$/i : /^(?:items|item)$/i);
      }
    }
  });
});
