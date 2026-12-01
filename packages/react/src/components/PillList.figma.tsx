import figma from "@figma/code-connect";
import { PillList } from "./PillList";

/**
 * Code Connect mapping for the `PillList` Figma component.
 *
 * Figma component: "PillList" (node 4078:375) in AI-Autocomplete — Official.
 * It composes one instance of each `ParamPill` variant (Active / First / Next /
 * Last). The Figma `Active` variant is the leading pill's selected state (code
 * `selected`); `Active` and `First` are the two states of that same leading
 * pill — it's selected while the dropdown is open on it, otherwise `First` —
 * so they never both appear at runtime; `Next` and `Last` de-emphasize the
 * rest.
 *
 * `PillList` is data-driven (no Figma component properties), so the example
 * mirrors the dropdown's usage: a sequence of suggestion params with the
 * leading pill in its selected state (`activeSelected`).
 */
figma.connect(
  PillList,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4078-375",
  {
    example: () => (
      <PillList
        pills={[
          { parameter: "what", text: "of what", required: true },
          { parameter: "style", text: "style", required: false },
          { parameter: "color", text: "color", required: false },
        ]}
        activePillIndex={0}
        activeSelected
        onSelectPill={() => {}}
        rounded
      />
    ),
  },
);
