import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../src/shared-types";
import { server } from "./mocks/server";

// The `language` option picks the words the SDK draws itself. A
// Spanish storefront must not show any of the SDK's English words. English,
// an absent language and an unknown language keep today's words exactly.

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

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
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

describe("UI words follow the language option", () => {
  it.each(["es", "es-MX", "ES"])("draws Spanish words for %s", async (language) => {
    const { seen, states } = await collectAllStates(language);

    expect(states).toMatchObject({
      emptyHint: "para seleccionar",
      highlightedHint: "para continuar",
      typedHint: "para omitir",
      skipText: "omitir",
      skipLabel: "Omitir color",
      productsLabel: "Mejor coincidencia",
      soldOut: "Agotado",
      submit: "Buscar",
      scrollArrow: "Desplázate para ver más opciones",
    });
    for (const english of ENGLISH_STRINGS) {
      expect(seen, `"${english}" drawn on a ${language} page`).not.toContain(english);
    }
  });

  it.each([
    ["en", "en"],
    ["en-US", "en-US"],
    ["no language", undefined],
    ["an unknown language", "ar"],
  ])("keeps the English words for %s", async (_name, language) => {
    const { states } = await collectAllStates(language);

    expect(states).toMatchObject({
      emptyHint: "to select",
      highlightedHint: "to proceed",
      typedHint: "to skip",
      skipText: "skip",
      skipLabel: "Skip color",
      productsLabel: "Items",
      soldOut: "Sold out",
      submit: "Submit",
      scrollArrow: "Scroll down for more options",
    });
  });

  it("names the Spanish unit after an option count", async () => {
    const { el } = await mountOpen("es");
    const root = el.closest("[data-aia-language]") ?? el;
    expect(root.getAttribute("data-aia-language")).toBe("es");

    const css = readFileSync(resolve(__dirname, "../src/styles.css"), "utf8");
    expect(css).toMatch(
      /\[data-aia-language="es"\][^{]*\.magicx-aia-option-count::after\s*\{\s*content:\s*" " var\(--aia-option-count-unit, "artículos"\);/,
    );
    expect(css).toMatch(
      /\[data-aia-language="es"\][^{]*\[data-aia-item-count="1"\] \.magicx-aia-option-count::after\s*\{\s*content:\s*" " var\(--aia-option-count-unit-one, var\(--aia-option-count-unit, "artículo"\)\);/,
    );
  });

  it("marks no language on the root for English, so the English units stay", async () => {
    const { el } = await mountOpen(undefined);
    expect(el.getAttribute("data-aia-language")).toBeNull();
    const { el: enEl } = await mountOpen("en");
    expect(enEl.getAttribute("data-aia-language")).toBeNull();
  });
});

describe("UI words follow only an explicit language", () => {
  afterEach(() => vi.restoreAllMocks());

  // The server answers in Spanish only for a store with a Spanish catalog. A
  // Spanish browser on an English site gets English content, so the SDK words
  // stay English too.
  it("keeps English when no language is set and the browser is Spanish", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("es-ES");
    const { states } = await collectAllStates(undefined);

    expect(states).toMatchObject({
      emptyHint: "to select",
      highlightedHint: "to proceed",
      typedHint: "to skip",
      skipText: "skip",
      skipLabel: "Skip color",
      productsLabel: "Items",
      soldOut: "Sold out",
      submit: "Submit",
      scrollArrow: "Scroll down for more options",
      root: null,
    });
  });

  it("keeps English when an explicit language overrides a Spanish browser", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("es-ES");
    const { states } = await collectAllStates("en");
    expect(states).toMatchObject({
      emptyHint: "to select",
      productsLabel: "Items",
      root: null,
    });
  });
});

describe("update({ language }) switches the UI words", () => {
  async function typedState(el: Element, instance: AIAutocomplete) {
    instance.handleTextChange("e");
    instance.handleCaretMove(1);
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-skip")).not.toBeNull());
    await vi.waitFor(() => expect(text(el, ".magicx-aia-footer-key")).toBe("→"));
    return {
      typedHint: text(el, ".magicx-aia-footer-hint"),
      skipText: text(el, ".magicx-aia-skip"),
      skipLabel: label(el, ".magicx-aia-skip"),
      productsLabel: text(el, ".magicx-aia-products-label"),
      soldOut: text(el, "[data-aia-product-sold-out] .magicx-aia-product-badge"),
      submit: label(el, ".magicx-aia-submit"),
      submitIcon: el.querySelector(".magicx-aia-submit svg")?.getAttribute("aria-label"),
      scrollArrow: label(el, ".magicx-aia-scroll-arrow"),
      root: el.getAttribute("data-aia-language"),
    };
  }

  it("redraws every SDK word in Spanish after update, and back in English", async () => {
    const { el, instance } = await mountOpen("en");
    instance.update({ language: "es" });
    expect(await typedState(el, instance)).toEqual({
      typedHint: "para omitir",
      skipText: "omitir",
      skipLabel: "Omitir color",
      productsLabel: "Mejor coincidencia",
      soldOut: "Agotado",
      submit: "Buscar",
      submitIcon: "Buscar",
      scrollArrow: "Desplázate para ver más opciones",
      root: "es",
    });

    instance.handleTextChange("");
    instance.handleCaretMove(0);
    instance.update({ language: "en" });
    expect(await typedState(el, instance)).toEqual({
      typedHint: "to skip",
      skipText: "skip",
      skipLabel: "Skip color",
      productsLabel: "Items",
      soldOut: "Sold out",
      submit: "Submit",
      submitIcon: "Submit",
      scrollArrow: "Scroll down for more options",
      root: null,
    });
    instance.destroy();
  });
});
