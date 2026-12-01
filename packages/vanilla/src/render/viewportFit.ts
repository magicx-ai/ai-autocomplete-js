/**
 * Fit the open dropdown to the part of the screen the shopper can actually see.
 *
 * On a phone the on-screen keyboard takes half the screen, and a dropdown laid
 * out for the full height runs underneath it: the options fit, the product
 * strip below them is cut off, and there is no way to scroll to it — the
 * options grid scrolls on its own and the strip is outside it (2026-10-26,
 * from a Shopify storefront on Android). The same happens in any window too
 * short for the panel.
 *
 * So when the open panel would run past the bottom of the visible viewport
 * (the top, for `optionsPosition="above"`), it switches to a fitted layout:
 *
 * - `data-aia-fit` on the dropdown, and its height capped at the space left
 *   between it and the viewport's edge (`--aia-dropdown-fit-height`, never
 *   below MIN_FIT_HEIGHT_PX).
 * - The stylesheets (the fit block in each appearance copy) then make the
 *   section stack the one scroll box and lift the options grid's own row cap,
 *   so options, product strip and footer scroll together and the strip is
 *   reached by scrolling down past the last option.
 *
 * The visible viewport is `window.visualViewport` where there is one: it is
 * what the keyboard shrinks (Chrome on Android resizes only the visual
 * viewport by default, iOS Safari never resizes the layout one), so
 * `innerHeight` alone would never see the keyboard.
 *
 * A fitted panel goes back to the normal layout as soon as that layout fits
 * again: a window enlarged or zoomed out, the keyboard closed, the page
 * scrolled, a shorter question. The two layouts are not interchangeable even
 * when the space is there: fitting lifts the options grid's row cap, so a
 * long option list is drawn in full and pushes the product strip below the
 * fold (2026-11-04, a page zoomed out to 50% kept its fitted
 * panel and the strip was out of sight). Measuring the normal layout means
 * dropping the attribute for one synchronous read — nothing paints in
 * between — and restoring the stack's scroll if the panel stays fitted. That
 * height depends on the content, not the space, so it is measured once per
 * content and only compared on the scroll and resize frames that follow.
 *
 * The DOM differs per package, so like the scroll arrow the behaviour lives in
 * this one controller: each package hands it its dropdown element and a way
 * to tell whether the panel is open, and calls `update()` after every render.
 * The controller listens for viewport and page scrolling changes itself.
 */

import { queryLive } from "./ghost";
import { notePanelMorphHeight, panelMorphGlide, panelMorphTargetHeight } from "./panelMorph";

/** Present on the dropdown while it is fitted to the visible viewport. */
export const VIEWPORT_FIT_ATTR = "data-aia-fit";
/** Inline custom property on the dropdown: the height it is capped at while fitted. */
export const VIEWPORT_FIT_HEIGHT_VAR = "--aia-dropdown-fit-height";
/** Room kept between the panel and the viewport's edge (the top of the keyboard). */
const VIEWPORT_GAP_PX = 8;
/**
 * The cap never goes below this. A panel squeezed thinner than a few rows is
 * worse than one that runs off-screen, which the shopper can still scroll the
 * page to see.
 */
const MIN_FIT_HEIGHT_PX = 160;

export interface ViewportFitArgs {
  /** The `[data-aia-dropdown]` element. */
  dropdown: HTMLElement;
  /**
   * Whether the panel is open right now. False during the close fade too, so
   * a closing panel keeps the layout it fades out in.
   */
  isOpen: () => boolean;
}

export interface ViewportFitController {
  /** Re-measure after a render. */
  update(): void;
  /** Drop the listeners. Leaves the dropdown's attributes as they are. */
  destroy(): void;
}

export function attachViewportFit({ dropdown, isOpen }: ViewportFitArgs): ViewportFitController {
  const view = dropdown.ownerDocument?.defaultView ?? null;
  let destroyed = false;
  let wasOpen = false;
  let lastGroup: string | null = null;
  let frame: number | null = null;
  // The normal layout's height, measured while fitted, and the content it was
  // measured for. Re-measured only when the content changes.
  let unfitted: { key: string; height: number } | null = null;
  // The glide this controller is already waiting on, so a burst of updates
  // during one glide asks to be called back once.
  let awaited: Animation | null = null;
  // A height the fit changed while a glide ran, which the panel morph could
  // not record then (a running glide owns the height): noted once it lands.
  let noteAfterGlide = false;

  const unfit = () => {
    dropdown.removeAttribute(VIEWPORT_FIT_ATTR);
    dropdown.style.removeProperty(VIEWPORT_FIT_HEIGHT_VAR);
  };

  // Fitting or unfitting changes the panel's height outside a render, so the
  // panel morph records it and its next glide starts from the height on
  // screen. Mid-glide the morph would ignore it, so it waits for the landing.
  const noteHeight = () => {
    if (panelMorphGlide(dropdown)) {
      noteAfterGlide = true;
      return;
    }
    noteAfterGlide = false;
    notePanelMorphHeight(dropdown, dropdown.getBoundingClientRect().height);
  };

  /**
   * The panel's height in the normal layout, read while it is fitted. The
   * key is what that height depends on: the question, the fitted content's
   * height (a row or a product strip added or gone) and the width (a reflow).
   * Hover and the panel's own scrolling change none of them.
   */
  const unfittedKey = (stack: HTMLElement | null): string =>
    `${lastGroup}|${(stack ?? dropdown).scrollHeight}|${dropdown.offsetWidth}`;
  const cachedUnfittedHeight = (stack: HTMLElement | null): number | null =>
    unfitted?.key === unfittedKey(stack) ? unfitted.height : null;
  const unfittedHeight = (stack: HTMLElement | null): number => {
    const key = unfittedKey(stack);
    if (unfitted?.key === key) return unfitted.height;
    const scrollTop = stack?.scrollTop ?? 0;
    dropdown.removeAttribute(VIEWPORT_FIT_ATTR);
    const height = dropdown.offsetHeight;
    dropdown.setAttribute(VIEWPORT_FIT_ATTR, "");
    if (stack && scrollTop) stack.scrollTop = scrollTop;
    unfitted = { key, height };
    return height;
  };

  const update = () => {
    if (destroyed) return;
    if (!isOpen()) {
      wasOpen = false;
      return;
    }
    // The open panel's height glide (panelMorph.ts) pins the panel at its
    // animated height, a height it is only passing through. Mid-glide the
    // fit compares the glide's target instead, so a burst of renders (a
    // keystroke each, every one restarting the glide) never leaves a growing
    // panel uncapped; it measures again once the glide lands or is replaced.
    const glide = panelMorphGlide(dropdown);
    const target = glide ? panelMorphTargetHeight(dropdown) : null;
    if (glide && awaited !== glide) {
      awaited = glide;
      glide.finished.then(schedule, schedule);
    }
    if (!glide && noteAfterGlide) noteHeight();
    if (!wasOpen) {
      wasOpen = true;
      unfit();
    }

    const fitted = dropdown.hasAttribute(VIEWPORT_FIT_ATTR);
    const group = queryLive(dropdown, ".aia-grid")?.getAttribute("data-aia-group") ?? null;
    const newGroup = group !== lastGroup;
    lastGroup = group;

    const space = availableSpace(dropdown, view);
    if (space === null) return;
    const stack = sectionStack(dropdown);
    if (fitted) {
      // The normal layout's height. Mid-glide it can only come from the
      // cache: dropping the attribute would read the animated height, and the
      // glide's target is the capped height it was measured at. Without a
      // cached height the panel stays fitted until the glide lands.
      const normal = glide ? cachedUnfittedHeight(stack) : unfittedHeight(stack);
      if (normal !== null && normal <= space) {
        // Mid-glide the glide keeps running toward its target, which the
        // cap no longer limits; noteHeight defers the record until it lands.
        unfit();
        noteHeight();
        return;
      }
    }
    // offsetHeight is the layout height, untouched by any transform on an
    // ancestor — it is the height the panel settles at, or mid-glide the
    // glide's target is.
    else if ((target ?? dropdown.offsetHeight) <= space) return;

    const height = `${Math.max(MIN_FIT_HEIGHT_PX, Math.floor(space))}px`;
    const resized = dropdown.style.getPropertyValue(VIEWPORT_FIT_HEIGHT_VAR) !== height;
    if (resized) dropdown.style.setProperty(VIEWPORT_FIT_HEIGHT_VAR, height);
    if (!fitted) dropdown.setAttribute(VIEWPORT_FIT_ATTR, "");
    // A new question starts at the top, as the unfitted grid does when its
    // own scroll resets (renderSuggestionGrid).
    else if (newGroup && stack) stack.scrollTop = 0;
    if (resized || !fitted) noteHeight();
  };

  // The keyboard opening or closing, the page scrolling the field into view,
  // a rotation: anything that moves the panel's edge or the viewport's. Once
  // per frame — scroll events arrive far faster than that.
  const schedule = () => {
    if (destroyed || frame !== null || !view) return;
    frame = view.requestAnimationFrame(() => {
      frame = null;
      update();
    });
  };
  const viewport = view?.visualViewport ?? null;
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  view?.addEventListener("resize", schedule);
  // Capture: the field can sit in any scrolling box, not only the document.
  view?.addEventListener("scroll", schedule, { capture: true, passive: true });

  update();

  return {
    update,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame !== null) view?.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      view?.removeEventListener("resize", schedule);
      view?.removeEventListener("scroll", schedule, { capture: true });
    },
  };
}

/**
 * The dropdown's section stack: its direct `.aia-stack` child. Walked rather
 * than queried with `:scope >`, which the nwsapi in Angular's Jest setup
 * cannot parse.
 */
function sectionStack(dropdown: HTMLElement): HTMLElement | null {
  for (const child of Array.from(dropdown.children)) {
    if (child.classList.contains("aia-stack")) return child as HTMLElement;
  }
  return null;
}

/**
 * Pixels between the panel's anchored edge and the visible viewport's far
 * edge, less the gap. Null when there is no viewport to measure against.
 *
 * The anchored edge is read off the offset parent plus the dropdown's layout
 * offset rather than the dropdown's own rect, so it is the edge the panel
 * rests at, in layout terms.
 */
function availableSpace(dropdown: HTMLElement, view: Window | null): number | null {
  if (!view) return null;
  const vv = view.visualViewport;
  const viewTop = vv ? vv.offsetTop : 0;
  const viewHeight = vv ? vv.height : view.innerHeight;
  if (!viewHeight) return null;

  const parent = dropdown.offsetParent;
  const parentTop = parent ? parent.getBoundingClientRect().top : 0;
  const top = parent ? parentTop + dropdown.offsetTop : dropdown.getBoundingClientRect().top;
  const above =
    dropdown.closest("[data-options-position]")?.getAttribute("data-options-position") === "above";
  if (above) {
    const bottom = parent ? top + dropdown.offsetHeight : dropdown.getBoundingClientRect().bottom;
    return bottom - viewTop - VIEWPORT_GAP_PX;
  }
  return viewTop + viewHeight - top - VIEWPORT_GAP_PX;
}
