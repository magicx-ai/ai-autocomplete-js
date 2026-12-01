import figma from "@figma/code-connect";
import { SuggestionGrid } from "./SuggestionGrid";

/**
 * Code Connect mapping for the `SuggestionGrid` Figma component (node 4082:371)
 * in AI-Autocomplete — Official.
 *
 * The Figma component is a grid of `SuggestionItem` instances; in code it's a
 * thin wrapper over the `Grid` layout primitive. It has no Figma component
 * properties, so the example mirrors the design's option set with the first
 * option active.
 */
figma.connect(
  SuggestionGrid,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4082-371",
  {
    example: () => (
      <SuggestionGrid
        listboxId="ai-autocomplete"
        activeIndex={0}
        options={[
          { text: "of a cat", is_tappable: true, kind: null },
          { text: "of a car", is_tappable: true, kind: null },
          { text: "of a house", is_tappable: true, kind: null },
          { text: "of a dog", is_tappable: true, kind: null },
          { text: "of a boat", is_tappable: true, kind: null },
          { text: "of a tree", is_tappable: true, kind: null },
        ]}
        onSelect={() => {}}
        onHighlight={() => {}}
      />
    ),
  },
);
