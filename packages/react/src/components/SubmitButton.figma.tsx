import figma from "@figma/code-connect";
import { SubmitButton } from "./SubmitButton";

/**
 * Code Connect mapping for the `SubmitButton` Figma component set (node
 * 4129:457). The `State` variant maps to the `disabled` prop.
 */
figma.connect(
  SubmitButton,
  "https://www.figma.com/design/OW9a3L9r2evJInrkkAHduL/AI-Autocomplete---Official?node-id=4129-457",
  {
    props: {
      disabled: figma.enum("State", { Enabled: false, Disabled: true }),
    },
    example: ({ disabled }) => <SubmitButton disabled={disabled} onClick={() => {}} />,
  },
);
