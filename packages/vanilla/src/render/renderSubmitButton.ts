import { type UIStrings, uiStringsFor } from "../utils/uiStrings";

const SUBMIT_SVG = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" role="img" aria-label="Submit"><path d="M9 14V4M9 4L4 9M9 4L14 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/**
 * Builds the default circular submit button (up-arrow). Vanilla analogue of
 * React's `<SubmitButton>`. The default/custom/null branching stays in the
 * caller (`renderInput`); this only constructs the built-in button.
 */
export function createSubmitButton(strings: UIStrings = uiStringsFor()): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "magicx-aia-submit";
  btn.setAttribute("aria-label", strings.submit);
  btn.setAttribute("data-aia-submit", "");
  btn.innerHTML = SUBMIT_SVG.replace('aria-label="Submit"', `aria-label="${strings.submit}"`);
  return btn;
}
