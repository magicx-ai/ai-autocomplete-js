import type { OptionOverrides } from "@magicx-eng/ai-autocomplete-vanilla";

export interface DemoConfig {
  /** Shown under the playground's title. */
  label: string;
  optionOverrides: OptionOverrides | undefined;
  maskCompletedText: boolean;
}
