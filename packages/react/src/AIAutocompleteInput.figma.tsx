import figma from "@figma/code-connect";
import { AIAutocomplete } from "./AIAutocomplete";

/**
 * Code Connect mapping for the `AIAutocompleteInput` Figma component set (node
 * 4130:461) — the input-bar portion. There is no standalone input component in
 * code; the input is rendered by `AIAutocomplete`, so this maps to the same
 * component, with the `State` variant driving the controlled `value`
 * (Empty = no query, Filling = a query in progress).
 */
figma.connect(
  AIAutocomplete,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4130-461",
  {
    props: {
      value: figma.enum("State", { Empty: "", Filling: "Create an image" }),
    },
    example: ({ value }) => <AIAutocomplete value={value} onSubmit={() => {}} />,
  },
);
