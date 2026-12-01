/**
 * The multi-select Done button is only as wide as the options above it: it
 * runs from the rows' start edge to the end of the widest option's text, plus
 * the row's own start padding mirrored on the far side. CSS keeps it at least
 * `--aia-multi-done-min-width` (120px) and at most the panel's width, so short
 * options get a compact button and long or two-column options a wide one.
 *
 * The width is set as `--aia-multi-done-fit` on the button, so a consumer's
 * `--aia-multi-done-width` (for example `100%`) still wins. Text nodes are
 * measured rather than the option cells, which stretch to their grid column.
 */
import { inPanelGhost, queryLive } from "./ghost";

export const MULTI_DONE_FIT_VAR = "--aia-multi-done-fit";

/** The live multi-select Done button under `root`, skipping the crossfade ghost. */
export function findMultiSelectDone(root: ParentNode): HTMLButtonElement | null {
  return queryLive<HTMLButtonElement>(root, "[data-aia-multi-done]");
}

export function fitMultiSelectDone(root: ParentNode, button: HTMLElement | null): void {
  if (!button?.isConnected) return;
  const doc = button.ownerDocument;
  const rtl = doc.defaultView?.getComputedStyle(button).direction === "rtl";
  // No layout engine (jsdom, SSR shims): leave Done at its CSS width.
  if (typeof doc.createRange().getBoundingClientRect !== "function") return;
  const anchor = button.getBoundingClientRect();
  let extent = 0;
  for (const option of root.querySelectorAll<HTMLElement>("[data-aia-option]")) {
    if (inPanelGhost(option)) continue;
    const style = doc.defaultView?.getComputedStyle(option);
    const pad =
      Number.parseFloat(rtl ? (style?.paddingRight ?? "0") : (style?.paddingLeft ?? "0")) || 0;
    const walker = doc.createTreeWalker(option, NodeFilter.SHOW_TEXT);
    const range = doc.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0) continue;
      const reach = rtl ? anchor.right - rect.left : rect.right - anchor.left;
      extent = Math.max(extent, reach + pad);
    }
  }
  if (extent > 0) button.style.setProperty(MULTI_DONE_FIT_VAR, `${Math.ceil(extent)}px`);
  else button.style.removeProperty(MULTI_DONE_FIT_VAR);
}
