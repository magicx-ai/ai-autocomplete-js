/**
 * The question crossfade (panelMorph.ts) appends a frozen copy of the previous
 * question to the panel root for a moment. It keeps the `data-aia-*` hooks the
 * panel's CSS keys on, so any whole-panel query can resolve into it. Code
 * reading the live panel asks through `queryLive` instead.
 */
export const PANEL_GHOST_CLASS = "magicx-aia-panel-ghost";

/** Whether `el` sits inside the crossfade's frozen copy. */
export function inPanelGhost(el: Element): boolean {
  return el.closest(`.${PANEL_GHOST_CLASS}`) !== null;
}

/** The first element under `root` matching `selector` outside the crossfade's copy. */
export function queryLive<E extends Element = Element>(
  root: ParentNode,
  selector: string,
): E | null {
  for (const el of root.querySelectorAll<E>(selector)) {
    if (!inPanelGhost(el)) return el;
  }
  return null;
}
