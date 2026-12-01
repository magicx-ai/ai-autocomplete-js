import figma from "@figma/code-connect";
import { AIAutocompleteDropdown } from "./AIAutocompleteDropdown";

/**
 * Code Connect mapping for the composed `AIAutocompleteDropdown` Figma
 * component (node 4082:391) in AI-Autocomplete — Official.
 *
 * The Figma component composes the primitives we connected separately:
 * a `PillList`, a `SuggestionGrid` (a grid of `SuggestionItem`s), and the
 * `DropdownFooter` — each of which has its own Code Connect mapping. In code,
 * `AIAutocompleteDropdown` is data-driven — it renders those pieces from
 * `suggestions` / `pills` — so this example mirrors the design's content rather
 * than mapping Figma props (the component has none).
 */
figma.connect(
  AIAutocompleteDropdown,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4082-391",
  {
    example: () => (
      <AIAutocompleteDropdown
        id="ai-autocomplete"
        isOpen
        activeIndex={0}
        suggestions={[
          {
            parameter: "subject",
            text: "subject",
            required: true,
            options: [
              { text: "of a cat", is_tappable: true, kind: null },
              { text: "of a car", is_tappable: true, kind: null },
              { text: "of a house", is_tappable: true, kind: null },
              { text: "of a dog", is_tappable: true, kind: null },
              { text: "of a boat", is_tappable: true, kind: null },
              { text: "of a tree", is_tappable: true, kind: null },
            ],
          },
        ]}
        pills={[
          { parameter: "what", text: "of what", required: true },
          { parameter: "style", text: "style", required: false },
          { parameter: "color", text: "color", required: false },
        ]}
        onPillClick={() => {}}
        onSelect={() => {}}
        onHighlight={() => {}}
      />
    ),
  },
);
