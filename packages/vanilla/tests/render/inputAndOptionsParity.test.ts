import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The input field and the dropdown's option rows ship as three hand-maintained
 * copies of the same rules — React and Angular run the core in headless mode,
 * so vanilla's auto-injected stylesheet never fires on their behalf (same
 * rationale as the layout primitives and the product strip). CLAUDE.md's rule
 * for a duplicated stylesheet is "change every copy in the same commit, and
 * back it with a parity test"; this is that test for the input/chip/pill/option
 * surfaces, modelled on productStripParity.test.ts.
 *
 * The per-package specs assert the *contract* (which token a rule reads, which
 * box owns the scroll). That leaves geometry and typography free to drift: a
 * padding, a border-radius, a line-height or a font-size changed in one package
 * ships a visibly different field with a green suite. This compares the
 * declarations themselves.
 *
 * When a rule genuinely must differ per package, add it to PER_PACKAGE below
 * with a reason rather than deleting this test.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

const VANILLA = read("packages/vanilla/src/styles.css");
const REACT_SHELL = read("packages/react/src/AIAutocomplete.module.css");
const REACT_PILL = read("packages/react/src/components/ParamPill.module.css");
const REACT_OPTION = read("packages/react/src/components/SuggestionItem.module.css");
const REACT_FOOTER = read("packages/react/src/components/DropdownFooter.module.css");
const REACT_DROPDOWN = read("packages/react/src/AIAutocompleteDropdown.module.css");
const NG_SHELL = read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css");
const NG_PILL = read("packages/angular/src/lib/internal/pill-list/pill-list.component.css");
const NG_OPTION = read(
  "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
);
const NG_FOOTER = read(
  "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
);
const VANILLA_APPEAR = read("packages/vanilla/src/appearance.css");
const REACT_APPEAR = read("packages/react/src/appearance.css");
const NG_APPEAR_SHARED = read("packages/angular/src/lib/shared/appearance.css");

interface Copy {
  css: string;
  selector: string;
}
interface Rule {
  key: string;
  vanilla: Copy;
  react: Copy;
  angular: Copy;
  /** Properties excluded from the comparison, with the reason, per rule. */
  ignoreProps?: { props: string[]; reason: string };
}

const RULES: Rule[] = [
  {
    key: "MULTI_OPTION_CONTENT",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-content:has(.magicx-aia-checkbox)" },
    react: { css: REACT_OPTION, selector: ".content:has(.checkbox)" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-content:has(.aia-checkbox)" },
  },
  {
    key: "MULTI_GRID_BAND",
    vanilla: { css: VANILLA_APPEAR, selector: '[data-aia-dropdown][aria-multiselectable="true"]' },
    react: { css: REACT_APPEAR, selector: '[data-aia-dropdown][aria-multiselectable="true"]' },
    angular: {
      css: NG_APPEAR_SHARED,
      selector: '[data-aia-dropdown][aria-multiselectable="true"]',
    },
  },
  {
    key: "MULTI_CHECKBOX",
    vanilla: { css: VANILLA, selector: ".magicx-aia-checkbox" },
    react: { css: REACT_OPTION, selector: ".checkbox" },
    angular: { css: NG_OPTION, selector: ".aia-checkbox" },
  },
  {
    key: "MULTI_CHECKED",
    vanilla: { css: VANILLA, selector: '.magicx-aia-checkbox[data-checked="true"]' },
    react: { css: REACT_OPTION, selector: '.checkbox[data-checked="true"]' },
    angular: { css: NG_OPTION, selector: '.aia-checkbox[data-checked="true"]' },
  },
  {
    key: "MULTI_CHECKED_ROW",
    vanilla: {
      css: VANILLA,
      selector: '.magicx-aia-option:has(.magicx-aia-checkbox[data-checked="true"])',
    },
    react: { css: REACT_OPTION, selector: '.item:has(.checkbox[data-checked="true"])' },
    angular: {
      css: NG_OPTION,
      selector: '.aia-suggestion-item:has(.aia-checkbox[data-checked="true"])',
    },
  },
  {
    key: "MULTI_DONE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-multi-done" },
    react: { css: REACT_DROPDOWN, selector: ".multiDone" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-multi-done" },
  },
  {
    key: "INPUT_WRAPPER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input-wrapper" },
    react: { css: REACT_SHELL, selector: ".inputWrapper" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input-wrapper" },
  },
  {
    key: "INPUT_TEXT",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input" },
    react: { css: REACT_SHELL, selector: ".input" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input" },
  },
  {
    // WebKit: `all: revert` turns the editor read-only without these — see the rule.
    key: "EDITOR_USER_MODIFY",
    vanilla: { css: VANILLA, selector: '.magicx-aia-input[contenteditable="true"]' },
    react: { css: REACT_SHELL, selector: '.input[contenteditable="true"]' },
    angular: { css: NG_SHELL, selector: '.magicx-aia-input[contenteditable="true"]' },
  },
  {
    key: "EDITOR_USER_MODIFY_PLAINTEXT",
    vanilla: { css: VANILLA, selector: '.magicx-aia-input[contenteditable="plaintext-only"]' },
    react: { css: REACT_SHELL, selector: '.input[contenteditable="plaintext-only"]' },
    angular: { css: NG_SHELL, selector: '.magicx-aia-input[contenteditable="plaintext-only"]' },
  },
  {
    // Opt-in field focus ring (--aia-focus-ring) — see focusRingAndPanelWidth.test.ts.
    key: "INPUT_WRAPPER_FOCUS",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input-wrapper:focus-within" },
    react: { css: REACT_SHELL, selector: ".inputWrapper:focus-within" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input-wrapper:focus-within" },
  },
  {
    // A page's :focus / :focus-visible ring never reaches the bare editor.
    key: "EDITOR_FOCUS",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input[contenteditable]:focus" },
    react: { css: REACT_SHELL, selector: ".input[contenteditable]:focus" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input[contenteditable]:focus" },
  },
  {
    key: "EDITOR_FOCUS_VISIBLE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input[contenteditable]:focus-visible" },
    react: { css: REACT_SHELL, selector: ".input[contenteditable]:focus-visible" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input[contenteditable]:focus-visible" },
  },
  {
    key: "EDITOR_AREA",
    vanilla: { css: VANILLA, selector: ".magicx-aia-editor" },
    react: { css: REACT_SHELL, selector: ".editorArea" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-editor-area" },
  },
  {
    key: "EDITOR_SCROLLBAR",
    vanilla: { css: VANILLA, selector: ".magicx-aia-editor::-webkit-scrollbar" },
    react: { css: REACT_SHELL, selector: ".editorArea::-webkit-scrollbar" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-editor-area::-webkit-scrollbar" },
  },
  {
    key: "COMPLETED_CHIP",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) strong.magicx-aia-segment--completed",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) strong[class~="magicx-aia-segment--completed"]',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) strong[class~="magicx-aia-segment--completed"]',
    },
  },
  {
    key: "CHIP_REMOVE",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) span.magicx-aia-segment-remove",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) span[class~="magicx-aia-segment-remove"]',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-remove"]',
    },
  },
  {
    key: "CHIP_REMOVE_GLYPH",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) span.magicx-aia-segment-remove svg",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) span[class~="magicx-aia-segment-remove"] svg',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-remove"] svg',
    },
  },
  {
    key: "CHIP_REMOVE_GLYPH_PATH",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) span.magicx-aia-segment-remove svg path",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) span[class~="magicx-aia-segment-remove"] svg path',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-remove"] svg path',
    },
  },
  {
    key: "CHIP_ICON",
    vanilla: { css: VANILLA, selector: ":where(.magicx-aia-input) span.magicx-aia-segment-icon" },
    react: { css: REACT_SHELL, selector: ':where(.input) span[class~="magicx-aia-segment-icon"]' },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-icon"]',
    },
  },
  {
    key: "CHIP_ICON_GLYPH",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) span.magicx-aia-segment-icon svg",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) span[class~="magicx-aia-segment-icon"] svg',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-icon"] svg',
    },
  },
  {
    key: "CHIP_IMAGE",
    vanilla: { css: VANILLA, selector: ":where(.magicx-aia-input) span.magicx-aia-segment-image" },
    react: { css: REACT_SHELL, selector: ':where(.input) span[class~="magicx-aia-segment-image"]' },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia-input) span[class~="magicx-aia-segment-image"]',
    },
  },
  {
    key: "CHIP_IMAGE_LOADED",
    vanilla: {
      css: VANILLA,
      selector: ":where(.magicx-aia-input) span.magicx-aia-segment-image[data-aia-image-loaded]",
    },
    react: {
      css: REACT_SHELL,
      selector: ':where(.input) span[class~="magicx-aia-segment-image"][data-aia-image-loaded]',
    },
    angular: {
      css: NG_SHELL,
      selector:
        ':where(.magicx-aia-input) span[class~="magicx-aia-segment-image"][data-aia-image-loaded]',
    },
  },
  {
    key: "PARAM_PILL",
    vanilla: { css: VANILLA, selector: ".magicx-aia-pill" },
    react: { css: REACT_PILL, selector: ".pill" },
    angular: { css: NG_PILL, selector: ".aia-pill" },
  },
  {
    key: "SUGGESTION_ITEM",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option" },
    react: { css: REACT_OPTION, selector: ".item" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-item" },
  },
  {
    key: "OPTION_ICON",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-icon" },
    react: { css: REACT_OPTION, selector: ".icon" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-icon" },
  },
  {
    key: "OPTION_ICON_GLYPH",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-icon svg" },
    react: { css: REACT_OPTION, selector: ".icon svg" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-icon svg" },
  },

  {
    // Carries the whole entrance, rise and fade — the cell animates nothing
    // (see the option rule).
    key: "OPTION_CONTENT",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-content" },
    react: { css: REACT_OPTION, selector: ".content" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-content" },
  },
  {
    key: "OPTION_CONTENT_WITH_ICON",
    vanilla: {
      css: VANILLA,
      selector:
        ".magicx-aia-option-content:not(:has(.magicx-aia-option-count)):has(.magicx-aia-option-icon)",
    },
    react: { css: REACT_OPTION, selector: ".content:not(:has(.count)):has(.icon)" },
    angular: {
      css: NG_OPTION,
      selector:
        ".aia-suggestion-content:not(:has(.aia-suggestion-count)):has(.aia-suggestion-icon)",
    },
  },
  // Option pictures and counts: the flex layout a row switches to, the tile,
  // the picture inside it, the count, their skeleton forms and the taller
  // visible-rows cap a grid of picture rows gets.
  {
    key: "OPTION_CONTENT_WITH_IMAGE",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option-content:has(.magicx-aia-option-image)",
    },
    react: { css: REACT_OPTION, selector: ".content:has(.image)" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-content:has(.aia-suggestion-image)",
    },
  },
  {
    key: "OPTION_CONTENT_WITH_COUNT",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option-content:has(.magicx-aia-option-count)",
    },
    react: { css: REACT_OPTION, selector: ".content:has(.count)" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-content:has(.aia-suggestion-count)",
    },
  },
  {
    key: "OPTION_TEXT_BESIDE_IMAGE",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option-content:has(.magicx-aia-option-image) .magicx-aia-option-text",
    },
    react: { css: REACT_OPTION, selector: ".content:has(.image) .text" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-content:has(.aia-suggestion-image) .aia-suggestion-text",
    },
  },
  {
    key: "OPTION_TEXT_BESIDE_COUNT",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option-content:has(.magicx-aia-option-count) .magicx-aia-option-text",
    },
    react: { css: REACT_OPTION, selector: ".content:has(.count) .text" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-content:has(.aia-suggestion-count) .aia-suggestion-text",
    },
  },
  {
    key: "OPTION_IMAGE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-image" },
    react: { css: REACT_OPTION, selector: ".image" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-image" },
  },
  {
    key: "OPTION_IMAGE_LOADED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-image[data-aia-image-loaded]" },
    react: { css: REACT_OPTION, selector: ".image[data-aia-image-loaded]" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-image[data-aia-image-loaded]" },
  },
  {
    key: "OPTION_IMAGE_PICTURE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-image img" },
    react: { css: REACT_OPTION, selector: ".image img" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-image img" },
  },
  {
    key: "OPTION_IMAGE_PICTURE_FAILED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-image img[hidden]" },
    react: { css: REACT_OPTION, selector: ".image img[hidden]" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-image img[hidden]" },
  },
  {
    key: "OPTION_LOADING",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option[data-aia-loading]" },
    react: { css: REACT_OPTION, selector: ".item[data-aia-loading]" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-item[data-aia-loading]" },
  },
  {
    // A pill kept from the last response fades out with the options.
    key: "PILL_LOADING",
    vanilla: { css: VANILLA, selector: ".magicx-aia-pill[data-aia-loading]" },
    react: { css: REACT_PILL, selector: ".skeleton" },
    angular: { css: NG_PILL, selector: ".aia-pill-skeleton" },
  },
  {
    // Only the fallback placeholder hides; vanilla's loading class is on
    // every pill, so its rule must be scoped to the placeholder like the others.
    key: "PILL_PLACEHOLDER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-pill--skeleton[data-aia-pill-skeleton]" },
    react: { css: REACT_PILL, selector: ".skeleton[data-aia-pill-skeleton]" },
    angular: { css: NG_PILL, selector: ".aia-pill-skeleton[data-aia-pill-skeleton]" },
  },
  {
    key: "OPTION_LOADING_CONTENT",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option[data-aia-loading] .magicx-aia-option-content",
    },
    react: { css: REACT_OPTION, selector: ".item[data-aia-loading] .content" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-item[data-aia-loading] .aia-suggestion-content",
    },
  },
  {
    key: "OPTION_PARAMETER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-parameter" },
    react: { css: REACT_OPTION, selector: ".parameter" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-parameter" },
  },

  {
    key: "OPTION_COUNT",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-count" },
    react: { css: REACT_OPTION, selector: ".count" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-count" },
  },
  {
    key: "OPTION_COUNT_UNIT",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option-count::after" },
    react: { css: REACT_OPTION, selector: ".count::after" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-count::after" },
  },
  {
    key: "OPTION_COUNT_UNIT_ONE",
    vanilla: {
      css: VANILLA,
      selector: '.magicx-aia-option[data-aia-item-count="1"] .magicx-aia-option-count::after',
    },
    react: { css: REACT_OPTION, selector: '.item[data-aia-item-count="1"] .count::after' },
    angular: {
      css: NG_OPTION,
      selector: '.aia-suggestion-item[data-aia-item-count="1"] .aia-suggestion-count::after',
    },
  },

  {
    key: "OPTION_GRID_WITH_PARAMETER",
    vanilla: { css: VANILLA, selector: "[data-aia-group]:has(.magicx-aia-option-parameter)" },
    react: { css: REACT_OPTION, selector: "[data-aia-group]:has(.parameter)" },
    angular: { css: NG_OPTION, selector: "[data-aia-group]:has(.aia-suggestion-parameter)" },
  },
  {
    key: "OPTION_GRID_WITH_IMAGES",
    vanilla: { css: VANILLA, selector: "[data-aia-group]:has(.magicx-aia-option-image)" },
    react: { css: REACT_OPTION, selector: "[data-aia-group]:has(.image)" },
    angular: { css: NG_OPTION, selector: "[data-aia-group]:has(.aia-suggestion-image)" },
  },
  {
    key: "OPTION_UNPICTURED_ROW_IN_PICTURE_GRID",
    vanilla: {
      css: VANILLA,
      selector:
        "[data-aia-group]:has(.magicx-aia-option-image) .magicx-aia-option-content:not(:has(.magicx-aia-option-image))",
    },
    react: {
      css: REACT_OPTION,
      selector: "[data-aia-group]:has(.image) .content:not(:has(.image))",
    },
    angular: {
      css: NG_OPTION,
      selector:
        "[data-aia-group]:has(.aia-suggestion-image) .aia-suggestion-content:not(:has(.aia-suggestion-image))",
    },
  },
  {
    key: "OPTION_UNPICTURED_ICON_IN_PICTURE_GRID",
    vanilla: {
      css: VANILLA,
      selector:
        "[data-aia-group]:has(.magicx-aia-option-image) .magicx-aia-option-content:not(:has(.magicx-aia-option-image)) .magicx-aia-option-icon",
    },
    react: {
      css: REACT_OPTION,
      selector: "[data-aia-group]:has(.image) .content:not(:has(.image)) .icon",
    },
    angular: {
      css: NG_OPTION,
      selector:
        "[data-aia-group]:has(.aia-suggestion-image) .aia-suggestion-content:not(:has(.aia-suggestion-image)) .aia-suggestion-icon",
    },
  },
  {
    key: "OPTION_UNPICTURED_ICON_GLYPH_IN_PICTURE_GRID",
    vanilla: {
      css: VANILLA,
      selector:
        "[data-aia-group]:has(.magicx-aia-option-image) .magicx-aia-option-content:not(:has(.magicx-aia-option-image)) .magicx-aia-option-icon svg",
    },
    react: {
      css: REACT_OPTION,
      selector: "[data-aia-group]:has(.image) .content:not(:has(.image)) .icon svg",
    },
    angular: {
      css: NG_OPTION,
      selector:
        "[data-aia-group]:has(.aia-suggestion-image) .aia-suggestion-content:not(:has(.aia-suggestion-image)) .aia-suggestion-icon svg",
    },
  },
  {
    key: "OPTION_PRESSED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-option--pressed" },
    react: { css: REACT_OPTION, selector: ".pressed" },
    angular: { css: NG_OPTION, selector: ".aia-suggestion-item-pressed" },
  },
  {
    key: "OPTION_PRESS_DIM",
    vanilla: {
      css: VANILLA,
      selector:
        '[role="listbox"]:has(.magicx-aia-option--pressed) .magicx-aia-option:not(.magicx-aia-option--pressed)',
    },
    react: {
      css: REACT_OPTION,
      selector: '[role="listbox"]:has(.pressed) .item:not(.pressed)',
    },
    angular: {
      css: NG_OPTION,
      selector:
        '[role="listbox"]:has(.aia-suggestion-item-pressed) .aia-suggestion-item:not(.aia-suggestion-item-pressed)',
    },
  },
  {
    key: "OPTION_SCROLL_HINT",
    vanilla: {
      css: VANILLA,
      selector: ".magicx-aia-option--scroll-hint .magicx-aia-option-content",
    },
    react: { css: REACT_OPTION, selector: ".scrollHint .content" },
    angular: {
      css: NG_OPTION,
      selector: ".aia-suggestion-item-scroll-hint .aia-suggestion-content",
    },
  },
  {
    key: "PILL_SCROLL",
    vanilla: { css: VANILLA, selector: ".magicx-aia-pill-scroll" },
    react: { css: REACT_DROPDOWN, selector: ".pillScroll" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-pill-scroll" },
  },
  {
    key: "PILL_SCROLL_SCROLLBAR",
    vanilla: { css: VANILLA, selector: ".magicx-aia-pill-scroll::-webkit-scrollbar" },
    react: { css: REACT_DROPDOWN, selector: ".pillScroll::-webkit-scrollbar" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-pill-scroll::-webkit-scrollbar" },
  },
  {
    key: "SKIP_BUTTON",
    vanilla: { css: VANILLA, selector: ".magicx-aia-skip" },
    react: { css: REACT_DROPDOWN, selector: ".skip" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-skip" },
  },
  {
    key: "SKIP_BUTTON_HOVER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-skip:hover" },
    react: { css: REACT_DROPDOWN, selector: ".skip:hover" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-skip:hover" },
  },
  {
    key: "SKIP_BUTTON_DISABLED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-skip:disabled" },
    react: { css: REACT_DROPDOWN, selector: ".skip:disabled" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-skip:disabled" },
  },
  {
    key: "DATE_PANEL_WIDTH",
    vanilla: { css: VANILLA, selector: ".magicx-aia-dropdown:has([data-aia-datepicker])" },
    react: { css: REACT_DROPDOWN, selector: ".dropdown:has([data-aia-datepicker])" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-dropdown:has([data-aia-datepicker])" },
  },
  {
    key: "TIME_PANEL_WIDTH",
    vanilla: { css: VANILLA, selector: ".magicx-aia-dropdown:has([data-aia-time-wheel])" },
    react: { css: REACT_DROPDOWN, selector: ".dropdown:has([data-aia-time-wheel])" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-dropdown:has([data-aia-time-wheel])" },
  },
  {
    key: "PLACEHOLDER",
    vanilla: {
      css: VANILLA,
      selector: '.magicx-aia-input[data-aia-empty="true"][data-placeholder]::before',
    },
    react: {
      css: REACT_SHELL,
      selector: '.input[data-aia-empty="true"][data-placeholder]::before',
    },
    angular: {
      css: NG_SHELL,
      selector: '.magicx-aia-input[data-aia-empty="true"][data-placeholder]::before',
    },
  },
  {
    key: "PLACEHOLDER_COMPOSING",
    vanilla: {
      css: VANILLA,
      selector:
        '.magicx-aia-input[data-aia-empty="true"][data-placeholder][data-aia-composing]::before',
    },
    react: {
      css: REACT_SHELL,
      selector: '.input[data-aia-empty="true"][data-placeholder][data-aia-composing]::before',
    },
    angular: {
      css: NG_SHELL,
      selector:
        '.magicx-aia-input[data-aia-empty="true"][data-placeholder][data-aia-composing]::before',
    },
  },
  {
    key: "PLACEHOLDER_LEAVING",
    vanilla: { css: VANILLA, selector: ".magicx-aia-input[data-aia-placeholder-leaving]::before" },
    react: { css: REACT_SHELL, selector: ".input[data-aia-placeholder-leaving]::before" },
    angular: { css: NG_SHELL, selector: ".magicx-aia-input[data-aia-placeholder-leaving]::before" },
  },
  {
    key: "PLACEHOLDER_HINT",
    vanilla: {
      css: VANILLA,
      selector: '.magicx-aia-input[data-aia-empty="true"][data-placeholder][data-aia-hint]::before',
    },
    react: {
      css: REACT_SHELL,
      selector: '.input[data-aia-empty="true"][data-placeholder][data-aia-hint]::before',
    },
    angular: {
      css: NG_SHELL,
      selector: '.magicx-aia-input[data-aia-empty="true"][data-placeholder][data-aia-hint]::before',
    },
  },
  {
    key: "HINT_COMPOSING",
    vanilla: {
      css: VANILLA,
      selector: "[data-aia-hint-el]:has(+ .magicx-aia-input[data-aia-composing])",
    },
    react: { css: REACT_SHELL, selector: "[data-aia-hint-el]:has(+ .input[data-aia-composing])" },
    angular: {
      css: NG_SHELL,
      selector: "[data-aia-hint-el]:has(+ .magicx-aia-input[data-aia-composing])",
    },
  },
  {
    key: "DROPDOWN_CLOSED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-dropdown" },
    react: { css: REACT_DROPDOWN, selector: ".dropdown" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-dropdown" },
    ignoreProps: {
      props: ["margin-top"],
      reason:
        "pre-existing divergence: vanilla and React read var(--aia-dropdown-offset, 13px) " +
        "while Angular pins a fixed 6px dropdown offset — predates this test's coverage.",
    },
  },
  {
    key: "DROPDOWN_VISIBLE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-dropdown--visible" },
    react: { css: REACT_DROPDOWN, selector: ".visible" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-dropdown-visible" },
  },
  {
    // The optionsPosition="above" dropdown override, which moves the panel
    // above the input and flips its footer band. Angular ships TWO copies of this rule; the Tier 1
    // component's copy is pinned by the entry below.
    key: "DROPDOWN_ABOVE",
    vanilla: {
      css: VANILLA_APPEAR,
      selector: ':where(.magicx-aia[data-options-position="above"]) [data-aia-dropdown]',
    },
    react: {
      css: REACT_APPEAR,
      selector: '[data-aia-dropdown][data-options-position="above"]',
    },
    angular: {
      css: NG_APPEAR_SHARED,
      selector: '[data-aia-dropdown][data-options-position="above"]',
    },
    ignoreProps: {
      props: ["margin-bottom"],
      reason:
        "pre-existing divergence: vanilla and React read var(--aia-dropdown-offset, 13px) " +
        "while Angular pins a fixed 6px dropdown offset — predates this test's coverage.",
    },
  },
  {
    key: "DROPDOWN_ABOVE_NG_TIER1",
    vanilla: {
      css: VANILLA_APPEAR,
      selector: ':where(.magicx-aia[data-options-position="above"]) [data-aia-dropdown]',
    },
    react: {
      css: REACT_APPEAR,
      selector: '[data-aia-dropdown][data-options-position="above"]',
    },
    angular: {
      css: NG_SHELL,
      selector: ':where(.magicx-aia[data-options-position="above"]) [data-aia-dropdown]',
    },
    ignoreProps: {
      props: ["margin-bottom"],
      reason:
        "pre-existing divergence: vanilla and React read var(--aia-dropdown-offset, 13px) " +
        "while Angular pins a fixed 6px dropdown offset — predates this test's coverage.",
    },
  },
  {
    key: "SCROLL_ARROW",
    vanilla: { css: VANILLA, selector: ".magicx-aia-scroll-arrow" },
    react: { css: REACT_DROPDOWN, selector: ".scrollArrow" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-scroll-arrow" },
  },
  {
    key: "SCROLL_ARROW_VISIBLE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-scroll-arrow[data-aia-visible]" },
    react: { css: REACT_DROPDOWN, selector: ".scrollArrow[data-aia-visible]" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-scroll-arrow[data-aia-visible]" },
  },
  {
    // Shown but not yet armed (disabled through its fade-in): no pointer cursor.
    key: "SCROLL_ARROW_DISABLED",
    vanilla: { css: VANILLA, selector: ".magicx-aia-scroll-arrow:disabled" },
    react: { css: REACT_DROPDOWN, selector: ".scrollArrow:disabled" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-scroll-arrow:disabled" },
  },
  {
    key: "SCROLL_ARROW_HOVER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-scroll-arrow:hover" },
    react: { css: REACT_DROPDOWN, selector: ".scrollArrow:hover" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-scroll-arrow:hover" },
  },
  {
    key: "FOOTER",
    vanilla: { css: VANILLA, selector: ".magicx-aia-footer" },
    react: { css: REACT_FOOTER, selector: ".footer" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-footer" },
  },
  {
    key: "FOOTER_ROW",
    vanilla: { css: VANILLA, selector: ".magicx-aia-footer-row" },
    react: { css: REACT_FOOTER, selector: ".row" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-footer-row" },
    ignoreProps: {
      props: ["display", "align-items", "justify-content"],
      reason:
        "vanilla builds the row as an .aia-cluster and React renders it through <Cluster " +
        'justify="between">, so the layout primitive lays it out; Angular declares the same ' +
        "space-between flex row on the element itself.",
    },
  },
  {
    key: "FOOTER_BRAND_PILL",
    vanilla: { css: VANILLA, selector: ".magicx-aia-footer-brand-link" },
    react: { css: REACT_FOOTER, selector: ".brandLink" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-footer-brand-link" },
    ignoreProps: {
      props: ["display", "align-items"],
      reason:
        "vanilla builds the brand link as an .aia-cluster (the layout primitive already " +
        "flexes it and centers via data-align); the wrapper copies declare the same two " +
        "properties on the element itself. Both end up a centered flex box — the anchor " +
        "is a flex item of the footer row either way, so inline-flex blockifies to flex.",
    },
  },
  {
    key: "FOOTER_BADGE",
    vanilla: { css: VANILLA, selector: ".magicx-aia-footer-badge" },
    react: { css: REACT_FOOTER, selector: ".badge" },
    angular: { css: NG_FOOTER, selector: ".magicx-aia-footer-badge" },
  },
];

/**
 * Whole rules allowed to differ, with the reason. Keyed `KEY` (both wrappers)
 * or `KEY:react` / `KEY:angular` (that wrapper only). Prefer a rule's narrower
 * `ignoreProps` over an entry here — skipping a whole rule drops its geometry
 * from the comparison too. Empty today.
 */
const PER_PACKAGE: Record<string, string> = {};

/** Strip comments and any at-rule block (@media, @supports, @keyframes …). */
function topLevel(css: string): string {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let out = "";
  for (let i = 0; i < noComments.length; i++) {
    if (noComments[i] !== "@") {
      out += noComments[i];
      continue;
    }
    // Skip to the end of this at-rule: either its balanced block or its `;`.
    let depth = 0;
    let seenBrace = false;
    while (i < noComments.length) {
      const ch = noComments[i];
      if (ch === "{") {
        depth++;
        seenBrace = true;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) break;
      } else if (ch === ";" && !seenBrace) {
        break;
      }
      i++;
    }
  }
  return out;
}

/**
 * The cascade result for one selector: every declaration from every top-level
 * rule whose selector list contains it, in source order, last value per
 * property winning. Rules are deliberately allowed to appear more than once —
 * the footer brand pill, for instance, is a shared `.hintGroup, .brandLink`
 * chip rule plus a later override — and only the outcome has to match.
 */
function declarations(css: string, selector: string): string[] {
  const resolved = new Map<string, string>();
  let found = false;
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const rules = topLevel(css);
  let match = re.exec(rules);
  while (match !== null) {
    // The formatter may wrap a long selector inside a pseudo-class's
    // parentheses (`:not(\n  :has(…)\n)`); that whitespace is insignificant.
    const selectors = match[1]
      .split(",")
      .map((s) => s.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim());
    if (selectors.includes(selector)) {
      found = true;
      for (const decl of match[2].split(";")) {
        const colon = decl.indexOf(":");
        if (colon === -1) continue;
        const prop = decl.slice(0, colon).replace(/\s+/g, " ").trim();
        const value = decl
          .slice(colon + 1)
          .replace(/\s+/g, " ")
          .trim();
        // Animation names are package-local (see PER_PACKAGE); compare the rest
        // of the shorthand — every comma-separated layer of it — so timing and
        // easing still can't drift.
        resolved.set(
          prop,
          prop === "animation"
            ? value
                .split(",")
                .map((layer) => layer.trim().replace(/^\S+/, "<name>"))
                .join(", ")
            : value,
        );
      }
    }
    match = re.exec(rules);
  }
  if (!found) throw new Error(`no rule for selector: ${selector}`);
  return [...resolved].map(([prop, value]) => `${prop}: ${value}`).sort();
}

describe("input + options stylesheets stay in sync across the three packages", () => {
  for (const rule of RULES) {
    for (const wrapper of ["react", "angular"] as const) {
      const reason = PER_PACKAGE[rule.key] ?? PER_PACKAGE[`${rule.key}:${wrapper}`];
      const run = reason ? it.skip : it;
      run(`${rule.key} — ${wrapper} matches vanilla`, () => {
        const copy = rule[wrapper];
        const ignored = rule.ignoreProps?.props ?? [];
        const compared = (decls: string[]) =>
          decls.filter((d) => !ignored.includes(d.slice(0, d.indexOf(":"))));
        expect(compared(declarations(copy.css, copy.selector))).toEqual(
          compared(declarations(rule.vanilla.css, rule.vanilla.selector)),
        );
      });
    }
  }
});

// Regression: `cover` cropped tall pictures to their tile, in the option rows
// and in the input's chips. The OPTION_IMAGE_PICTURE and CHIP_IMAGE parity
// checks carry this to React and Angular.
describe("pictures scale to fit their tile rather than cropping", () => {
  it("in an option row", () => {
    expect(declarations(VANILLA, ".magicx-aia-option-image img")).toContain("object-fit: contain");
  });

  // A contained picture that doesn't fill its tile showed a grey box around
  // it, and a tall one's corners stayed square because the radius rounded
  // the tile, not the picture. The fill stays the placeholder until the
  // picture loads. OPTION_IMAGE / OPTION_IMAGE_LOADED / OPTION_IMAGE_PICTURE
  // carry these to React and Angular.
  it("on a tile filled until the picture loads", () => {
    expect(declarations(VANILLA, ".magicx-aia-option-image")).toContain(
      "background: var(--aia-option-image-bg, var(--aia-skeleton-bg, rgba(189, 189, 189, 0.083)))",
    );
    expect(declarations(VANILLA, ".magicx-aia-option-image[data-aia-image-loaded]")).toEqual([
      "background: transparent",
    ]);
  });

  it("sized to a narrow picture's own width, so its radius rounds the picture", () => {
    const picture = declarations(VANILLA, ".magicx-aia-option-image img");
    expect(picture).toEqual(
      expect.arrayContaining([
        "width: auto",
        "max-width: 100%",
        "height: 100%",
        "margin: 0 auto",
        "border-radius: var(--aia-option-picture-radius, 6px)",
      ]),
    );
  });

  it("in an input chip", () => {
    const background = declarations(
      VANILLA,
      ":where(.magicx-aia-input) span.magicx-aia-segment-image",
    ).find((d) => d.startsWith("background:"));
    expect(background).toContain("var(--aia-chip-image, none) center / contain no-repeat");
  });
});

/**
 * A row with neither a picture nor an icon, in a grid where other rows have a
 * picture, sits flush left rather than being indented by the tile's width to
 * line up with the picture rows' text. The picture-grid row rule above zeroes
 * the content's padding; a rule re-adding it for icon-less rows must not come
 * back in any copy.
 */
describe("text-only rows in a picture grid are not indented", () => {
  const plainRow = RULES.find((r) => r.key === "OPTION_UNPICTURED_ROW_IN_PICTURE_GRID");
  if (!plainRow) throw new Error("OPTION_UNPICTURED_ROW_IN_PICTURE_GRID rule missing");
  it.each([
    ["vanilla", plainRow.vanilla, ".magicx-aia-option-icon"],
    ["react", plainRow.react, ".icon"],
    ["angular", plainRow.angular, ".aia-suggestion-icon"],
  ])("%s declares no icon-less indent", (_label, copy, icon) => {
    expect(declarations(copy.css, copy.selector)).toContain("padding-left: 0");
    expect(() => declarations(copy.css, `${copy.selector}:not(:has(${icon}))`)).toThrow(
      /no rule for selector/,
    );
  });
});

/**
 * An icon row in a picture grid draws its glyph larger than the one-text-line
 * glyph of a grid without pictures, so it holds its tile-sized column beside
 * the pictures instead of floating in it. Parity alone would pass if every
 * copy dropped the rule together.
 */
describe("icon glyphs in a picture grid are drawn larger than inline ones", () => {
  const inline = RULES.find((r) => r.key === "OPTION_ICON_GLYPH");
  const tile = RULES.find((r) => r.key === "OPTION_UNPICTURED_ICON_GLYPH_IN_PICTURE_GRID");
  if (!inline || !tile) throw new Error("option icon glyph rules missing");
  it.each([
    ["vanilla", inline.vanilla, tile.vanilla],
    ["react", inline.react, tile.react],
    ["angular", inline.angular, tile.angular],
  ])("%s", (_label, inlineCopy, tileCopy) => {
    expect(declarations(inlineCopy.css, inlineCopy.selector)).toContain("width: 1em");
    expect(declarations(tileCopy.css, tileCopy.selector)).toEqual([
      "height: var(--aia-option-tile-icon-size, 1.5em)",
      "width: var(--aia-option-tile-icon-size, 1.5em)",
    ]);
  });
});

/**
 * `renderEditable` cancels the chip's horizontal padding with negative
 * letter-spacing, so its CHIP_PADDING_X constant has to be the padding the
 * stylesheets actually declare. Restyling the chip in CSS alone would silently
 * leave a recognized phrase wider (or narrower) than its plain text.
 */
describe("chip padding matches the constant renderEditable compensates for", () => {
  const source = read("packages/vanilla/src/render/renderEditable.ts");
  const paddingX = Number(/const CHIP_PADDING_X = (\d+)/.exec(source)?.[1]);

  it("reads a padding constant from renderEditable", () => {
    expect(paddingX).toBeGreaterThan(0);
  });

  const chip = RULES.find((r) => r.key === "COMPLETED_CHIP");
  if (!chip) throw new Error("COMPLETED_CHIP rule missing");
  it.each([
    ["vanilla", chip.vanilla],
    ["react", chip.react],
    ["angular", chip.angular],
  ])("%s declares that padding on the chip", (_label, copy) => {
    const padding = declarations(copy.css, copy.selector).find((d) => d.startsWith("padding:"));
    expect(padding).toBe(`padding: 3px ${paddingX}px`);
  });
});

/**
 * A completed chip is one inline-block, so a line that runs out moves the
 * whole chip to the next line instead of breaking it in the middle (between
 * its icon and its text, or at a space). The other declarations are what make
 * that safe: max-width keeps a chip wider than the field inside it, where its
 * text wraps; the negative margin takes the vertical padding back out of the
 * line box, so rows stay --aia-editor-line-height apart; baseline alignment
 * keeps the chip's text level with the plain text beside it. jsdom lays
 * nothing out, so this pins the declarations; the geometry is checked in a
 * real browser.
 */
describe("a completed chip stays whole on its line", () => {
  const chip = RULES.find((r) => r.key === "COMPLETED_CHIP");
  if (!chip) throw new Error("COMPLETED_CHIP rule missing");
  describe.each([
    ["vanilla", chip.vanilla],
    ["react", chip.react],
    ["angular", chip.angular],
  ])("%s", (_label, copy) => {
    const decls = declarations(copy.css, copy.selector);

    it("is an atomic inline-block that cannot fragment across lines", () => {
      expect(decls).toContain("display: inline-block");
      expect(decls.filter((d) => d.includes("box-decoration-break"))).toEqual([]);
    });

    it("wraps inside the field when it is wider than the field", () => {
      expect(decls).toContain("max-width: 100%");
      expect(decls).toContain("box-sizing: border-box");
      expect(decls).toContain("white-space: normal");
    });

    it("leaves the line box as an inline chip did", () => {
      const padding = decls.find((d) => d.startsWith("padding:"));
      const vertical = /^padding: (\d+px) /.exec(padding ?? "")?.[1];
      expect(vertical).toBeDefined();
      expect(decls).toContain(`margin: -${vertical} 0`);
      expect(decls).toContain("vertical-align: baseline");
      expect(decls).toContain("line-height: normal");
    });
  });
});

it("hides the placeholder content during composition", () => {
  expect(
    declarations(
      VANILLA,
      '.magicx-aia-input[data-aia-empty="true"][data-placeholder][data-aia-composing]::before',
    ),
  ).toContain("content: none");
});

// Defaults stay at the point of use so consumer tokens can inherit from a host.
describe("full input design controls keep compatible fallbacks", () => {
  it.each([
    ["vanilla", VANILLA, ".magicx-aia-input-wrapper", ".magicx-aia-input"],
    ["react", REACT_SHELL, ".inputWrapper", ".input"],
    ["angular", NG_SHELL, ".magicx-aia-input-wrapper", ".magicx-aia-input"],
  ])("%s exposes radius and written-text weight", (_label, css, wrapper, input) => {
    expect(declarations(css, wrapper)).toContain("border-radius: var(--aia-input-radius, 10px)");
    expect(declarations(css, input)).toContain(
      "font-weight: var(--aia-written-text-font-weight, 300)",
    );
  });
});

// Loading used to draw a grey shimmering bar over every option and leave the
// skip button half visible. Now the options kept from the last response fade
// out (160ms, the motion spec's leave), text intact, and the skip button with
// them; the fallback bars only hold the box's height.
describe("loading fades the options out instead of drawing a skeleton", () => {
  it("fades a loading row out with its text", () => {
    const row = declarations(VANILLA, ".magicx-aia-option[data-aia-loading]");
    expect(row).toContain("animation: <name> 160ms ease-in forwards");
    expect(row.join(";")).not.toContain("skeleton");
    expect(VANILLA).not.toContain("[data-aia-loading] .magicx-aia-option-text");
  });

  it("hides the skip button while loading, a hair above zero for iOS", () => {
    expect(declarations(VANILLA, ".magicx-aia-skip:disabled")).toContain("opacity: 0.01");
  });

  it("draws nothing for the fallback bars", () => {
    expect(declarations(VANILLA, ".magicx-aia-skeleton-bars")).toContain("visibility: hidden");
  });
});

/**
 * The chip "×" firms up on hover only where a pointer can hover, so the rule
 * lives in an at-rule, which the comparison above leaves out.
 */
describe("chip remove hover", () => {
  const copies = [
    ["vanilla", VANILLA, ":where(.magicx-aia-input) span.magicx-aia-segment-remove:hover"],
    ["react", REACT_SHELL, ':where(.input) span[class~="magicx-aia-segment-remove"]:hover'],
    [
      "angular",
      NG_SHELL,
      ':where(.magicx-aia-input) span[class~="magicx-aia-segment-remove"]:hover',
    ],
  ] as const;
  for (const [name, css, selector] of copies) {
    it(`${name} firms the "×" up only inside @media (hover: hover)`, () => {
      const flat = css.replace(/\s+/g, " ");
      const rule = `${selector} { opacity: var(--aia-chip-remove-opacity-hover, 0.7); }`;
      expect(flat).toContain(`@media (hover: hover) { ${rule} }`);
      expect(flat.split(rule).length).toBe(2);
    });
  }
});
