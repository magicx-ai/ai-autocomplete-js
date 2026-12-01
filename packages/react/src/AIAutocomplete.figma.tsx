import figma from "@figma/code-connect";
import { AIAutocomplete } from "./AIAutocomplete";

/**
 * Code Connect mapping for the top-level Tier-1 `AIAutocomplete` Figma
 * component (node 4124:390) — the input bar + dropdown. `AIAutocomplete` is
 * highly data/behaviour-driven (contentEditable, controlled value, etc.), so
 * the example shows the minimal required usage.
 */
figma.connect(
  AIAutocomplete,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4124-390",
  {
    example: () => <AIAutocomplete onSubmit={() => {}} />,
  },
);
