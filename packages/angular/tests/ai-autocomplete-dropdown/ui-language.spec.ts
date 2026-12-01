import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Product, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";
import { installFetchStub } from "../mocks/fetch";

// The Angular widget draws its own words, so it must follow the
// `language` input as the vanilla widget does. Only the explicit
// input counts. An absent or unknown language keeps the English words.

const COLOR: Suggestion = {
  parameter: "color",
  text: "color",
  required: true,
  options: [
    { text: "negro", is_tappable: true, kind: null },
    { text: "blanco", is_tappable: true, kind: null },
  ],
};
const PRODUCTS: Product[] = [
  { id: "p1", title: "Zapatilla Uno", url: "https://shop.test/p1" },
  { id: "p2", title: "Zapatilla Dos", url: "https://shop.test/p2", available: false },
];

function state(overrides: Partial<AIAutocompleteDropdownState> = {}): AIAutocompleteDropdownState {
  return {
    suggestions: [COLOR],
    activeIndex: -1,
    isOpen: true,
    pills: [COLOR],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: true,
    products: PRODUCTS,
    isEditing: false,
    optionsPosition: "below",
    ...overrides,
  };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown
    [controller]="controller"
    [language]="language"
  ></ai-autocomplete-dropdown>`,
})
class DropdownHost {
  controller!: AIAutocompleteController;
  language: string | undefined;
}

/** Every English word the Angular widget draws: text and accessible names. */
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
  for (const node of Array.from(root.querySelectorAll("[aria-label]"))) {
    out.push(node.getAttribute("aria-label") ?? "");
  }
  return out;
}

function collectDropdownWords(language: string | undefined) {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(state());
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    skipActivePill: jest.fn(),
  } as unknown as AIAutocompleteController;
  TestBed.configureTestingModule({ imports: [DropdownHost] });
  const fixture: ComponentFixture<DropdownHost> = TestBed.createComponent(DropdownHost);
  fixture.componentInstance.controller = controller;
  fixture.componentInstance.language = language;
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const text = (selector: string) => root.querySelector(selector)?.textContent?.trim();
  const label = (selector: string) => root.querySelector(selector)?.getAttribute("aria-label");

  const seen = drawnStrings(root);
  const words: Record<string, string | null | undefined> = {
    emptyHint: text(".magicx-aia-footer-hint"),
    productsLabel: text("[data-aia-products-label]"),
    soldOut: text(".aia-product-badge"),
    scrollArrow: label("[data-aia-scroll-arrow]"),
  };

  dropdown$.next(state({ activeIndex: 0 }));
  fixture.detectChanges();
  words["highlightedHint"] = text(".magicx-aia-footer-hint");
  seen.push(...drawnStrings(root));

  dropdown$.next(state({ isInputEmpty: false }));
  fixture.detectChanges();
  words["typedHint"] = text(".magicx-aia-footer-hint");
  words["skipText"] = text("[data-aia-skip]");
  words["skipLabel"] = label("[data-aia-skip]");
  seen.push(...drawnStrings(root));

  fixture.destroy();
  return { seen, words };
}

describe("<ai-autocomplete-dropdown> — UI words follow the language input", () => {
  it.each(["es", "es-MX", "ES"])("draws Spanish words for %s", (language) => {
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
      expect(seen).not.toContain(english);
    }
  });

  it.each([
    ["en", "en"],
    ["no language", undefined],
    ["an unknown language", "ar"],
  ])("keeps the English words for %s", (_name, language) => {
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

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [language]="language"
  ></ai-autocomplete>`,
})
class Tier1Host {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  language: string | undefined;
}

describe("<ai-autocomplete> — submit name follows the language input", () => {
  beforeEach(() => installFetchStub());

  it.each([
    ["es", "Buscar"],
    [undefined, "Submit"],
  ])("names the submit button for %s", (language, name) => {
    TestBed.configureTestingModule({ imports: [Tier1Host] });
    const fixture = TestBed.createComponent(Tier1Host);
    fixture.componentInstance.language = language;
    fixture.detectChanges();

    const submit = (fixture.nativeElement as HTMLElement).querySelector("[data-aia-submit]");
    expect(submit?.getAttribute("aria-label")).toBe(name);
    fixture.destroy();
  });
});
