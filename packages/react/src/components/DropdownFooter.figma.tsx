import figma from "@figma/code-connect";
import { DropdownFooter } from "./DropdownFooter";

/**
 * Code Connect mapping for the `DropdownFooter` Figma component.
 *
 * Figma component: "DropdownFooter" (node 4075:368) in
 * AI-Autocomplete — Official.
 *
 * Renders a contextual keyboard hint and the "AI Autocomplete" badge. The
 * hint has three states (see `getFooterHint`):
 * "tab to select" (empty input), "→ to skip" (any typed text), and "enter to
 * proceed" (an option is highlighted).
 */
figma.connect(
  DropdownFooter,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4075-368",
  {
    example: () => <DropdownFooter />,
  },
);
