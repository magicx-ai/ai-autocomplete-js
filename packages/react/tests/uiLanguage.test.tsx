import type { AutocompleteResponse, Product } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";
import { server } from "./mocks/server";

// The React widget draws its own words, so it must follow the
// `language` prop as the vanilla widget does. Only the explicit
// prop counts. An absent or unknown language keeps the English words.

const suggestions = [
  {
    parameter: "color",
    text: "color",
    required: true,
    options: [
      { text: "negro", is_tappable: true, kind: null },
      { text: "blanco", is_tappable: true, kind: null },
    ],
  },
];
const pills = [{ parameter: "color", text: "color", required: true, options: [] }];
const products: Product[] = [
  { id: "p1", title: "Zapatilla Uno", url: "https://shop.test/p1" },
  { id: "p2", title: "Zapatilla Dos", url: "https://shop.test/p2", available: false },
];

/** Every English word the React widget draws: text and accessible names. */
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

function drawnStrings(root: Element): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent?.trim();
    if (value) out.push(value);
  }
  for (const node of root.querySelectorAll("[aria-label]")) {
    out.push(node.getAttribute("aria-label") ?? "");
  }
  return out;
}

/** Renders the dropdown in each footer state and collects the words it drew. */
function collectDropdownWords(language: string | undefined) {
  const props = {
    suggestions,
    onSelect: vi.fn(),
    isOpen: true,
    id: "dropdown",
    pills,
    onPillClick: vi.fn(),
    onSkip: vi.fn(),
    products,
    ...(language === undefined ? {} : { language }),
  };
  const hint = (container: Element) =>
    container.querySelector("[data-aia-footer] span:not([class*=brand]):not([class*=badge])")
      ?.textContent;
  const { container, rerender } = render(
    <AIAutocompleteDropdown {...props} activeIndex={-1} isInputEmpty />,
  );
  const seen = drawnStrings(container);
  const words: Record<string, string | null | undefined> = {
    emptyHint: hint(container),
    productsLabel: container.querySelector("[data-aia-products-label]")?.textContent?.trim(),
    soldOut: screen.getAllByText(/Sold out|Agotado/)[0]?.textContent,
    scrollArrow: container.querySelector("[data-aia-scroll-arrow]")?.getAttribute("aria-label"),
  };

  rerender(<AIAutocompleteDropdown {...props} activeIndex={0} />);
  words.highlightedHint = hint(container);
  seen.push(...drawnStrings(container));

  rerender(<AIAutocompleteDropdown {...props} activeIndex={-1} isInputEmpty={false} />);
  words.typedHint = hint(container);
  const skip = container.querySelector("[data-aia-skip]");
  words.skipText = skip?.textContent?.trim();
  words.skipLabel = skip?.getAttribute("aria-label");
  seen.push(...drawnStrings(container));
  return { seen, words };
}

describe("React UI words follow the language prop", () => {
  it.each(["es", "es-MX", "ES"])("draws Spanish words in the dropdown for %s", (language) => {
    const { seen, words } = collectDropdownWords(language);

    expect(words).toMatchObject({
      emptyHint: "para seleccionar",
      highlightedHint: "para continuar",
      typedHint: "para omitir",
      skipText: "omitir",
      skipLabel: "Omitir color",
      productsLabel: "Mejor coincidencia",
      soldOut: "Agotado",
      scrollArrow: "Desplázate para ver más opciones",
    });
    for (const english of ENGLISH_STRINGS) {
      expect(seen, `"${english}" drawn for ${language}`).not.toContain(english);
    }
  });

  it.each([
    ["en", "en"],
    ["no language", undefined],
    ["an unknown language", "ar"],
  ])("keeps the English words in the dropdown for %s", (_name, language) => {
    const { words } = collectDropdownWords(language);

    expect(words).toMatchObject({
      emptyHint: "to select",
      highlightedHint: "to proceed",
      typedHint: "to skip",
      skipText: "skip",
      skipLabel: "Skip color",
      productsLabel: "Items",
      soldOut: "Sold out",
      scrollArrow: "Scroll down for more options",
    });
  });
});

const RESPONSE: AutocompleteResponse = {
  data: { raw_query: "", input: [], suggestions },
  meta: { request_id: "req", request_at: "2026-10-21T00:00:00Z" },
};

describe("Tier 1 passes the language prop to its own words", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it.each([
    ["es", "Buscar", "para seleccionar"],
    [undefined, "Submit", "to select"],
  ])("names the submit button and the footer hint for %s", async (language, submit, hint) => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
    );

    render(
      <AIAutocomplete
        apiConfig={{ apiKey: "test" }}
        onSubmit={vi.fn()}
        {...(language === undefined ? {} : { language })}
      />,
    );

    expect(document.querySelector("[data-aia-submit]")?.getAttribute("aria-label")).toBe(submit);
    fireEvent.focus(screen.getByRole("combobox"));
    await vi.waitFor(() => expect(screen.getByText(hint)).toBeInTheDocument());
  });
});
