import figma from "@figma/code-connect";
import { SuggestionItem } from "./SuggestionItem";

/**
 * Code Connect mapping for the `SuggestionItem` Figma component.
 *
 * Figma component set: "SuggestionItem" (node 4070:372) in
 * AI-Autocomplete — Official.
 *
 * Property mapping:
 *   - Figma variant `State` (Default | Highlighted) → `isHighlighted` boolean
 *   - Figma text property `Label`                   → `option.text`
 *
 * The remaining props (`id`, `onSelect`, `onHighlight`) have no design-time
 * counterpart, so they are filled with sensible placeholders in the example —
 * the consuming code wires the real handlers from `AIAutocompleteDropdown`.
 */
figma.connect(
  SuggestionItem,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4070-372",
  {
    props: {
      label: figma.string("Label"),
      highlighted: figma.enum("State", {
        Default: false,
        Highlighted: true,
      }),
    },
    example: ({ label, highlighted }) => (
      <SuggestionItem
        id="suggestion-0"
        option={{ text: label, is_tappable: true, kind: null }}
        isHighlighted={highlighted}
        onSelect={() => {}}
        onHighlight={() => {}}
      />
    ),
  },
);
