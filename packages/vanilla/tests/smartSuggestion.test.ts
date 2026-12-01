import { describe, expect, it, vi } from "vitest";
import { createDropdown, renderDropdown } from "../src/render/renderDropdown";
import type { Suggestion } from "../src/shared-types";
import {
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
} from "../src/utils/traditionalAutocompleteSuggestion";

/** A curated question the server marks for the Smart Suggestion look. */
const CURATED_QUESTION: Suggestion = {
  parameter: "starting_state",
  text: "Smart Suggestion",
  required: true,
  smart_suggestion: true,
  options: [
    { text: "Chips", is_tappable: true, kind: null, parameter: "subcategory" },
    { text: "Soft Drinks", is_tappable: true, kind: null, parameter: "subcategory" },
  ],
};

function renderQuestion(question: Suggestion) {
  const dropdown = createDropdown("lb");
  renderDropdown(dropdown, {
    suggestions: [question],
    filteredOptions: question.options ?? [],
    activeIndex: -1,
    isOpen: true,
    isLoading: false,
    listboxId: "lb",
    pills: [question],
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

describe("isSmartSuggestion", () => {
  it("is true for a traditional autocomplete suggestion", () => {
    expect(
      isSmartSuggestion({
        parameter: "",
        text: "",
        required: false,
        type: { kind: "traditional_autocomplete" },
      }),
    ).toBe(true);
  });

  it("is true for a question the server marks", () => {
    expect(isSmartSuggestion(CURATED_QUESTION)).toBe(true);
  });

  it("is false for an ordinary question", () => {
    expect(isSmartSuggestion({ ...CURATED_QUESTION, smart_suggestion: undefined })).toBe(false);
  });

  it("leaves a marked question an ordinary question", () => {
    expect(isTraditionalAutocompleteSuggestion(CURATED_QUESTION)).toBe(false);
  });
});

describe("smart suggestion question", () => {
  it("draws its pill with the header look and sparkle", () => {
    const dropdown = renderQuestion(CURATED_QUESTION);

    const pill = dropdown.querySelector("[data-aia-pill]");
    expect(pill?.getAttribute("data-aia-smart-suggestion")).toBe("");
    expect(pill?.querySelector(".magicx-aia-smart-suggestion-text")?.textContent).toBe(
      "Smart Suggestion",
    );
    expect(pill?.querySelector(".magicx-aia-smart-suggestion-sparkle svg")).not.toBeNull();
  });

  it("stays a question the shopper can skip, with its options offered", () => {
    const dropdown = renderQuestion(CURATED_QUESTION);

    expect(dropdown.querySelector("[data-aia-skip]")).not.toBeNull();
    expect(dropdown.querySelectorAll(".aia-grid [role=option]").length).toBe(2);
  });

  it("draws an unmarked question plainly", () => {
    const dropdown = renderQuestion({ ...CURATED_QUESTION, smart_suggestion: undefined });

    const pill = dropdown.querySelector("[data-aia-pill]");
    expect(pill?.hasAttribute("data-aia-smart-suggestion")).toBe(false);
    expect(pill?.textContent).toBe("Smart Suggestion");
  });
});
