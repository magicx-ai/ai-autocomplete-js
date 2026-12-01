import { type UIStrings, uiStringsFor } from "./uiStrings";
/**
 * The dropdown footer's keyboard hint has three states, in priority order:
 * 1. an option is highlighted → "enter to proceed" (Enter commits it);
 * 2. otherwise, the input is empty → "tab to select" (Tab picks the first
 *    option). This is the ONLY state that shows "tab to select";
 * 3. otherwise (the input has text) → "→ to skip" — the right arrow skips the
 *    active pill.
 *
 * Pure computation — no DOM access. Shared by the vanilla renderer and the
 * React / Angular footer components so the wording can't drift between them.
 */
export function getFooterHint(
  optionHighlighted: boolean,
  isInputEmpty: boolean,
  strings: UIStrings = uiStringsFor(),
): { key: string; hint: string } {
  if (optionHighlighted) return { key: "enter", hint: strings.proceed };
  if (isInputEmpty) return { key: "tab", hint: strings.select };
  return { key: "→", hint: strings.skipHint };
}
