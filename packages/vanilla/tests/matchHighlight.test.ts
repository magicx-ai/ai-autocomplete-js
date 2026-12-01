import { describe, expect, it, vi } from "vitest";
import { createDropdown, renderDropdown } from "../src/render/renderDropdown";
import type { Suggestion, SuggestionOption } from "../src/shared-types";
import { highlightParts, typedFragment } from "../src/utils/matchHighlight";
import { labelTraditionalAutocomplete } from "../src/utils/traditionalAutocompleteSuggestion";
import { uiStringsFor } from "../src/utils/uiStrings";

function bolded(text: string, fragment: string | undefined): string {
  return highlightParts(text, fragment)
    .map((part) => {
      if (part.partial) return `[${part.text}]`;
      return part.bold ? `**${part.text}**` : part.text;
    })
    .join("");
}

describe("typedFragment", () => {
  it.each([
    ["greek yo", "yo"],
    ["choc", "choc"],
    ["greek ", ""],
    ["", ""],
  ])("reads %j as %j", (text, fragment) => {
    expect(typedFragment(text)).toBe(fragment);
  });
});

describe("highlightParts", () => {
  it.each([
    ["match at the start of the text", "chocolate chip", "choc", "**choc**olate chip"],
    ["match in a later word", "blueberry greek yogurt", "yo", "blueberry greek **yo**gurt"],
    [
      "every word that starts with it",
      "yogurt yoghurt drink",
      "yo",
      "**yo**gurt **yo**ghurt drink",
    ],
    ["case differences", "Chocolate", "CHOC", "**Choc**olate"],
    ["accents in the option", "Crème fraîche", "creme", "**Crème** fraîche"],
    ["accents in the fragment", "creme fraiche", "crème", "**creme** fraiche"],
    ["no match", "vanilla", "xyz", "vanilla"],
    ["a match only mid-word", "vanilla", "nil", "vanilla"],
    ["an empty fragment", "vanilla", "", "vanilla"],
    ["no fragment", "vanilla", undefined, "vanilla"],
    ["a fragment longer than the word", "yo", "yogurt", "yo"],
    // Regression: the combining accent after the last matched letter was left outside the bold.
    ["a decomposed accent on the last matched letter", "Café latte", "cafe", "**Café** latte"],
    // An IME composing a syllable: the half-built 녀 bolds the whole syllable 년,
    // marked partial (in brackets here) so it can be drawn fainter.
    ["a Hangul syllable without its final consonant", "청년주택", "청녀", "**청**[년]주택"],
    ["another Hangul syllable without its final consonant", "청현재이", "청혀", "**청**[현]재이"],
    ["a lone half-built syllable", "년도", "녀", "[년]도"],
    ["a syllable typed exactly", "청녀X", "청녀", "**청녀**X"],
    // These spell a different syllable, so nothing is bolded.
    ["a final consonant cluster", "인형", "읺", "인형"],
    ["a compound vowel", "고양이", "과", "고양이"],
    // Korean compound nouns hold the typed word inside a word (플랫화이트), so a
    // Hangul fragment that starts no word bolds its first occurrence inside one.
    ["a Hangul word inside a compound", "플랫화이트", "화이", "플랫**화이**트"],
    ["a Hangul word start keeps priority", "화이트셔츠", "화이", "**화이**트셔츠"],
    [
      "a word start in a later word wins over a compound",
      "플랫화이트 화이트",
      "화이",
      "플랫화이트 **화이**트",
    ],
    ["only the first occurrence inside a word", "플랫화이트화이트", "화이", "플랫**화이**트화이트"],
    ["a half-built syllable inside a compound", "우리청년", "청녀", "우리**청**[년]"],
    ["a compound in a later word", "모던 플랫화이트", "화이", "모던 플랫**화이**트"],
    // Latin text keeps word starts only: a letter pair inside a word is noise.
    ["a Latin fragment only mid-word", "Medium Heat", "ea", "Medium Heat"],
  ])("%s", (_name, text, fragment, expected) => {
    expect(bolded(text, fragment)).toBe(expected);
  });

  it.each([
    [
      "the whole typed phrase",
      "Peanut Butter Chocolate Chip",
      "chocolate chip",
      "Peanut Butter **Chocolate Chip**",
    ],
    [
      "a partial last word",
      "Peanut Butter Chocolate Chip",
      "peanut butter chocolate ch",
      "**Peanut Butter Chocolate Ch**ip",
    ],
    ["a phrase from the start", "Greek Yogurt", "greek yo", "**Greek Yo**gurt"],
    ["accents across words", "Café Mocha", "cafe mo", "**Café Mo**cha"],
    ["falls back to the last word", "Chocolate Chip", "find chip", "Chocolate **Chip**"],
    ["a phrase ending on a whole syllable", "청년 주택", "청년 주", "**청년 주**택"],
    ["a phrase ending on a half-built syllable", "청년 주택", "청년 주태", "**청년 주**[택]"],
  ])("bolds %s", (_name, text, typed, expected) => {
    expect(bolded(text, typed)).toBe(expected);
  });

  it("marks only the half-built syllable inside a compound as partial", () => {
    expect(highlightParts("우리청년", "청녀")).toEqual([
      { text: "우리", bold: false },
      { text: "청", bold: true },
      { text: "년", bold: true, partial: true },
    ]);
  });

  it("marks only the half-built syllable as partial", () => {
    expect(highlightParts("청년주택", "청녀")).toEqual([
      { text: "청", bold: true },
      { text: "년", bold: true, partial: true },
      { text: "주택", bold: false },
    ]);
  });

  it("never marks English or accented Latin text as partial", () => {
    for (const [text, typed] of [
      ["chocolate chip", "choc"],
      ["Peanut Butter Chocolate Chip", "peanut butter chocolate ch"],
      ["Crème fraîche", "creme"],
      ["Café latte", "cafe"],
    ]) {
      expect(highlightParts(text, typed).some((part) => part.partial)).toBe(false);
    }
  });

  it("always joins back into the original text", () => {
    const text = "Crème  fraîche   yo";
    expect(
      highlightParts(text, "cr")
        .map((part) => part.text)
        .join(""),
    ).toBe(text);
  });
});

describe("option row", () => {
  function render(option: SuggestionOption, language?: string) {
    const suggestion: Suggestion = {
      parameter: "",
      text: "",
      required: false,
      type: { kind: "traditional_autocomplete" },
      options: [option],
    };
    const dropdown = createDropdown("lb");
    renderDropdown(dropdown, {
      strings: uiStringsFor(language),
      suggestions: [suggestion],
      filteredOptions: [option],
      activeIndex: -1,
      isOpen: true,
      isLoading: false,
      listboxId: "lb",
      pills: [suggestion],
      showPills: true,
      showSkipButton: true,
      skipDisabled: false,
      products: [],
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      onPillClick: vi.fn(),
      onSkip: vi.fn(),
      onProductSelect: vi.fn(),
      onProductFocusChange: vi.fn(),
    });
    return dropdown;
  }
  const base = { is_tappable: true, kind: null } as const;

  it("draws the matched start in a strong element and keeps the plain text", () => {
    const dropdown = render({ ...base, text: "chocolate chip", matchedText: "choc" });
    const label = dropdown.querySelector(".magicx-aia-option-text");
    expect(label?.innerHTML).toBe(
      '<strong class="magicx-aia-option-match">choc</strong>olate chip',
    );
    expect(label?.textContent).toBe("chocolate chip");
  });

  it("never turns option text into markup", () => {
    const dropdown = render({ ...base, text: "<b>x</b>", matchedText: "<" });
    const label = dropdown.querySelector(".magicx-aia-option-text");
    expect(label?.querySelector("b")).toBeNull();
    expect(label?.textContent).toBe("<b>x</b>");
  });

  it("draws plain text without a fragment", () => {
    const dropdown = render({ ...base, text: "chocolate" });
    expect(dropdown.querySelector(".magicx-aia-option-text strong")).toBeNull();
  });

  it("words the header in the configured language", () => {
    expect(render({ ...base, text: "a" }, "es").querySelector("[data-aia-pill]")?.textContent).toBe(
      "Sigue escribiendo",
    );
  });

  it("lets a server-provided header text win", () => {
    const named: Suggestion = {
      parameter: "",
      text: "Did you mean",
      required: false,
      type: { kind: "traditional_autocomplete" },
    };
    expect(labelTraditionalAutocomplete([named], "Keep typing")[0].text).toBe("Did you mean");
  });
});
