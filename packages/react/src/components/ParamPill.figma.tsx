import figma from "@figma/code-connect";
import { ParamPill } from "./ParamPill";

/**
 * Code Connect mapping for the `ParamPill` Figma component set (formerly
 * "Pill").
 *
 * Figma component set: "ParamPill" (node 4078:374) in AI-Autocomplete —
 * Official.
 *
 * Property mapping:
 *   - Figma variant `State` (Active | First | Next | Last) → `state`
 *   - Figma text property `Label`                          → `label`
 *
 * The Figma `Active` variant is the selected/leading pill, which maps to the
 * code's `selected` state. The code's `PARAM_PILL_OPACITY` tiers (1 / 0.7 / 0.4 /
 * 0.2) match the design's variant opacities, so `state` lines up one-for-one
 * with the Figma variants.
 */
figma.connect(
  ParamPill,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4078-374",
  {
    props: {
      label: figma.string("Label"),
      state: figma.enum("State", {
        Active: "selected",
        First: "first",
        Next: "next",
        Last: "last",
      }),
    },
    example: ({ label, state }) => <ParamPill label={label} state={state} />,
  },
);
