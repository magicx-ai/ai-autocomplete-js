import { describe, expect, it } from "vitest";
import {
  computeDropdownVisibility,
  type DropdownVisibilityInputs,
  type DropdownVisibilityOpts,
} from "../../src/derive/dropdown";

function inputs(overrides: Partial<DropdownVisibilityInputs> = {}): DropdownVisibilityInputs {
  return {
    inEditMode: false,
    filteredOptionsLength: 0,
    isFocused: true,
    dropdownHeld: false,
    text: "",
    caretOffset: null,
    isLoading: false,
    pillTapped: false,
    activePillHasNoOptions: false,
    hasProducts: false,
    ...overrides,
  };
}

function opts(overrides: Partial<DropdownVisibilityOpts> = {}): DropdownVisibilityOpts {
  return { ...overrides };
}

describe("computeDropdownVisibility", () => {
  describe("auto trigger (default)", () => {
    it("is closed when there are no options and not loading", () => {
      expect(computeDropdownVisibility(inputs(), opts())).toBe(false);
    });

    it("opens when there are options, focused, caret at end", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, isFocused: true, caretOffset: null }),
          opts(),
        ),
      ).toBe(true);
    });

    it("opens while loading even without options", () => {
      expect(computeDropdownVisibility(inputs({ isLoading: true, isFocused: true }), opts())).toBe(
        true,
      );
    });

    it("closes when blurred (default closeDropdownOnBlur=true)", () => {
      expect(
        computeDropdownVisibility(inputs({ filteredOptionsLength: 3, isFocused: false }), opts()),
      ).toBe(false);
    });

    it("stays open when blurred while held (touch keyboard dismissed)", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, isFocused: false, dropdownHeld: true }),
          opts(),
        ),
      ).toBe(true);
    });

    it("a hold opens nothing by itself: there must be something to show", () => {
      expect(
        computeDropdownVisibility(inputs({ isFocused: false, dropdownHeld: true }), opts()),
      ).toBe(false);
    });

    it("stays open when blurred if closeDropdownOnBlur=false", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, isFocused: false }),
          opts({ closeDropdownOnBlur: false }),
        ),
      ).toBe(true);
    });

    it("closes when caret is in the middle of the text", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, text: "hello world", caretOffset: 4 }),
          opts(),
        ),
      ).toBe(false);
    });

    it("ignores trailing whitespace for caret-at-end check", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, text: "hello   ", caretOffset: 5 }),
          opts(),
        ),
      ).toBe(true);
    });

    it("treats null caretOffset as at-end", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, text: "hello", caretOffset: null }),
          opts(),
        ),
      ).toBe(true);
    });

    it("stays open when the active pill has no options at all", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 0, activePillHasNoOptions: true, isFocused: true }),
          opts(),
        ),
      ).toBe(true);
    });

    it("still closes when options exist but were filtered away (activePillHasNoOptions=false)", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 0, activePillHasNoOptions: false, isFocused: true }),
          opts(),
        ),
      ).toBe(false);
    });

    it("respects focus gate even when the active pill has no options", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 0, activePillHasNoOptions: true, isFocused: false }),
          opts(),
        ),
      ).toBe(false);
    });

    it("respects caret-at-end gate even when the active pill has no options", () => {
      expect(
        computeDropdownVisibility(
          inputs({
            filteredOptionsLength: 0,
            activePillHasNoOptions: true,
            text: "hello world",
            caretOffset: 4,
          }),
          opts(),
        ),
      ).toBe(false);
    });
  });

  describe("manual trigger", () => {
    it("requires pillTapped", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, pillTapped: false }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(false);
    });

    it("opens when pillTapped + has options", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, pillTapped: true }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });

    it("opens when pillTapped + loading even without options", () => {
      expect(
        computeDropdownVisibility(
          inputs({ isLoading: true, pillTapped: true }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });

    it("opens when pillTapped + the active pill has no options", () => {
      expect(
        computeDropdownVisibility(
          inputs({ activePillHasNoOptions: true, pillTapped: true }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });

    it("ignores focus state", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, pillTapped: true, isFocused: false }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });
  });

  describe("hidden trigger", () => {
    it("is always closed", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 3, isLoading: true, pillTapped: true }),
          opts({ dropdownTrigger: "hidden" }),
        ),
      ).toBe(false);
    });
  });

  describe("re-edit mode", () => {
    it("opens when options match (ignoring caret position)", () => {
      expect(
        computeDropdownVisibility(
          inputs({
            inEditMode: true,
            filteredOptionsLength: 2,
            text: "hello world",
            caretOffset: 4,
            isFocused: true,
          }),
          opts(),
        ),
      ).toBe(true);
    });

    it("closes when no options match", () => {
      expect(
        computeDropdownVisibility(
          inputs({ inEditMode: true, filteredOptionsLength: 0, isFocused: true }),
          opts(),
        ),
      ).toBe(false);
    });

    it("respects closeDropdownOnBlur=true by default", () => {
      expect(
        computeDropdownVisibility(
          inputs({ inEditMode: true, filteredOptionsLength: 2, isFocused: false }),
          opts(),
        ),
      ).toBe(false);
    });

    it("stays open when blurred if closeDropdownOnBlur=false", () => {
      expect(
        computeDropdownVisibility(
          inputs({ inEditMode: true, filteredOptionsLength: 2, isFocused: false }),
          opts({ closeDropdownOnBlur: false }),
        ),
      ).toBe(true);
    });

    it("ignores manual trigger gating (pillTapped not required)", () => {
      expect(
        computeDropdownVisibility(
          inputs({
            inEditMode: true,
            filteredOptionsLength: 2,
            pillTapped: false,
            isFocused: true,
          }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });

    it("stays open when the edited param has no options at all", () => {
      expect(
        computeDropdownVisibility(
          inputs({
            inEditMode: true,
            filteredOptionsLength: 0,
            activePillHasNoOptions: true,
            isFocused: true,
          }),
          opts(),
        ),
      ).toBe(true);
    });
  });
  // The panel's two halves are independent — this is the full visibility
  // table from the product-strip spec, exercised through the derive gate.
  describe("products hold the panel open on their own", () => {
    const table: Array<[string, number, boolean, boolean]> = [
      // label, filteredOptionsLength, hasProducts, expected
      ["suggestions + products → both", 2, true, true],
      ["products only → open, strip only", 0, true, true],
      ["suggestions only → open, suggestions only", 2, false, true],
      ["neither → closed", 0, false, false],
    ];

    for (const [label, filteredOptionsLength, hasProducts, expected] of table) {
      it(label, () => {
        expect(
          computeDropdownVisibility(
            inputs({ filteredOptionsLength, hasProducts, isFocused: true }),
            opts(),
          ),
        ).toBe(expected);
      });
    }

    // The specific behaviour the Shopify prototype had to work around by
    // rendering outside the SDK's gate.
    it("stays open when option filtering empties the list but products remain", () => {
      expect(
        computeDropdownVisibility(
          inputs({ filteredOptionsLength: 0, hasProducts: true, isFocused: true, text: "zzzz" }),
          opts(),
        ),
      ).toBe(true);
    });

    it("still respects the focus gate", () => {
      expect(
        computeDropdownVisibility(inputs({ hasProducts: true, isFocused: false }), opts()),
      ).toBe(false);
      expect(
        computeDropdownVisibility(
          inputs({ hasProducts: true, isFocused: false }),
          opts({ closeDropdownOnBlur: false }),
        ),
      ).toBe(true);
    });

    it("still respects the caret-at-end gate", () => {
      expect(
        computeDropdownVisibility(
          inputs({ hasProducts: true, isFocused: true, text: "running shoes", caretOffset: 3 }),
          opts(),
        ),
      ).toBe(false);
    });

    // manual / hidden are explicit consumer opt-outs of an auto-opening panel;
    // a product result is not a reason to overrule them.
    it("does not open a manual-trigger panel without a pill tap", () => {
      expect(
        computeDropdownVisibility(
          inputs({ hasProducts: true, isFocused: true, pillTapped: false }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(false);
      expect(
        computeDropdownVisibility(
          inputs({ hasProducts: true, isFocused: true, pillTapped: true }),
          opts({ dropdownTrigger: "manual" }),
        ),
      ).toBe(true);
    });

    it("never opens a hidden-trigger panel", () => {
      expect(
        computeDropdownVisibility(
          inputs({ hasProducts: true, isFocused: true }),
          opts({ dropdownTrigger: "hidden" }),
        ),
      ).toBe(false);
    });

    it("keeps the panel open in re-edit mode when only products remain", () => {
      expect(
        computeDropdownVisibility(
          inputs({
            inEditMode: true,
            filteredOptionsLength: 0,
            hasProducts: true,
            isFocused: true,
          }),
          opts(),
        ),
      ).toBe(true);
    });
  });
});
