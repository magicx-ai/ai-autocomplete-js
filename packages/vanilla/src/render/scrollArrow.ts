import { optionsEntranceDurationMs } from "../derive/optionsEntrance";
import { type UIStrings, uiStringsFor } from "../utils/uiStrings";
import { animateScrollBy, motionDisabled } from "./animateScroll";
import { queryLive } from "./ghost";
import { countTracks } from "./panelHugWidth";

/**
 * The "more below" arrow for the options grid.
 *
 * When the option list is taller than its scroll box, a bare down chevron
 * sits at the bottom-centre of the list and scrolls it a page on click. It
 * never travels with the scroll — every appearance is an opacity fade in
 * place, SCROLL_ARROW_FADE_MS long, and its only motion is the stylesheets'
 * slow idle bob of a few pixels (the stylesheets own both curves):
 *
 * - At rest with more below (the list just opened, or scrolling has stopped
 *   short of the end), it fades in.
 * - The moment the list scrolls, it fades out, and stays out while scroll
 *   events keep coming.
 * - Once scrolling has been quiet for SCROLL_ARROW_SCROLL_IDLE_MS it fades
 *   back in — unless the list is now at its bottom, where it stays out.
 *
 * Earlier versions were a white disc that rose from behind the footer and
 * slid or shrank away; each read as the disc travelling with the scroll
 * (2026-09-03/04), hence the fade-only rule, and on 2026-09-05 the disc was
 * dropped for a plain chevron. The stylesheets key everything off one attribute,
 * `data-aia-visible`: present → opacity 1, absent → opacity 0, both
 * transitioned.
 *
 * The DOM differs per package (vanilla builds the button here; React and
 * Angular render their own markup with the same classes and data attributes),
 * so the *behaviour* lives in this one controller and each package hands it
 * its dropdown, grid and button elements:
 *
 * - `update()` after every render — re-measures where the grid's bottom edge
 *   is and re-evaluates visibility. The chevron seats itself in the grid's
 *   reserved fade band when there is one (below-mode with the footer), and
 *   floats a small gap above the grid's edge in layouts that zero the band
 *   (`optionsPosition="above"`). When a product strip follows the grid it
 *   instead centres itself on the strip's "Items" label row — the label
 *   carries `data-aia-products-label` for this — so it sits on the seam
 *   between the two sections rather than over the last visible option row
 *   (2026-09-14, from the Shopify storefront). A new
 *   option group (`data-aia-group` on the grid changed) keeps the arrow hidden
 *   until the rows' entrance animation has settled, because a row mid-rise
 *   still extends the scrollable area and would flash the arrow on.
 * - The controller listens for the grid's own `scroll` and for size changes of
 *   the grid and the dropdown itself.
 * - `destroy()` when the grid or dropdown goes away.
 */

export const SCROLL_ARROW_CLASS = "magicx-aia-scroll-arrow";
/** Stable styling hook (module class names aren't part of the API). */
export const SCROLL_ARROW_ATTR = "data-aia-scroll-arrow";
/**
 * Present on the button while it is shown. The stylesheets fade it in on this
 * and back out when it is removed.
 */
export const SCROLL_ARROW_VISIBLE_ATTR = "data-aia-visible";
/**
 * Length of the fade, either way. Documents the `opacity` transition in each
 * package's stylesheet, which is what actually runs it — change both together.
 */
export const SCROLL_ARROW_FADE_MS = 1000;
/**
 * Quiet time after the last scroll event before the list counts as "stopped"
 * and the arrow may come back. Wheel and trackpad scrolls deliver events a
 * frame or so apart, so this only has to outlast a frame with some slack.
 */
export const SCROLL_ARROW_SCROLL_IDLE_MS = 160;
/** Inline custom property: how far the button's bottom edge sits above the dropdown's padding edge. */
export const SCROLL_ARROW_BOTTOM_VAR = "--aia-scroll-arrow-bottom";
export const SCROLL_ARROW_LABEL = "Scroll down for more options";
/**
 * Present on the button while the grid overflows (any scroll position). The
 * floating options box draws the button as a thin scrollbar on the grid's
 * right edge, shown on this attribute rather than data-aia-visible, so it
 * stays up while the list scrolls and at its bottom. The track's place and
 * the thumb's are set inline as the SCROLL_TRACK_* / SCROLL_THUMB_* vars.
 */
export const SCROLL_ARROW_SCROLLABLE_ATTR = "data-aia-scrollable";
export const SCROLL_TRACK_TOP_VAR = "--aia-scroll-track-top";
export const SCROLL_TRACK_HEIGHT_VAR = "--aia-scroll-track-height";
export const SCROLL_TRACK_RIGHT_VAR = "--aia-scroll-track-right";
export const SCROLL_THUMB_TOP_VAR = "--aia-scroll-thumb-top";
export const SCROLL_THUMB_HEIGHT_VAR = "--aia-scroll-thumb-height";
/** The thumb never gets shorter than this, however long the list. */
const THUMB_MIN_PX = 12;
/** The scrollbar track's length as a share of the list's visible height. */
const SCROLL_TRACK_LENGTH = 0.5;
/**
 * The product strip's section label. When the dropdown has one, the arrow
 * centres on its row instead of resting on the grid's edge — see `position`.
 */
const PRODUCTS_LABEL_SELECTOR = "[data-aia-products-label]";

/** The consumer token that shows part of the next row in a scrolling list (optionsGridLayout). */
const OPTION_PEEK_VAR = "--aia-option-peek";

/** A CSS number: digits with an optional sign, fraction and exponent, and no unit. */
const CSS_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * The peek as the stylesheets' caps read it: a unitless number, a negative
 * clamped to zero. Anything else (a unit, a percentage, a word) is no number
 * to the cap's calc, so it is none here either, never its leading digits.
 */
function optionPeek(raw: string | undefined): number {
  const text = raw?.trim() ?? "";
  if (!CSS_NUMBER.test(text)) return 0;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The row height the cap multiplies the peek by: the grid's
 * --aia-option-row-height, resolved by a hidden probe (the token is a calc
 * for most groups, which only layout resolves). The first option's own height
 * stands in where the probe measures nothing (no layout), though an option
 * that wraps is taller than the token.
 */
function optionRowHeight(grid: HTMLElement): number {
  const probe = grid.ownerDocument.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;pointer-events:none;padding:0;border:0;" +
    "height:var(--aia-option-row-height, 37px);";
  grid.appendChild(probe);
  const resolved = probe.offsetHeight;
  probe.remove();
  if (Number.isFinite(resolved) && resolved > 0) return resolved;
  const first = grid.querySelector<HTMLElement>("[data-aia-option]")?.offsetHeight ?? 0;
  return Number.isFinite(first) && first > 0 ? first : 0;
}

/** Less remaining scroll than this counts as "at the bottom" — sub-pixel and rounding slack. */
const AT_BOTTOM_SLACK_PX = 4;
/** Breathing room above the grid's edge when it has no reserved band to seat the disc in. */
const ARROW_GAP_PX = 8;
/** The chevron, drawn in the house outline style (single-weight stroke, round caps); 18px, since nothing frames it. */
export function buildScrollArrowIcon(doc: Document = document): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = doc.createElementNS(NS, "path");
  path.setAttribute("d", "M4 6.5 8 10.5l4-4");
  svg.appendChild(path);
  return svg;
}

/** Vanilla's button. React and Angular render the same shape in their own markup. */
export function createScrollArrowButton(
  doc: Document = document,
  strings: UIStrings = uiStringsFor(),
): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.tabIndex = -1;
  button.className = SCROLL_ARROW_CLASS;
  button.setAttribute(SCROLL_ARROW_ATTR, "");
  button.setAttribute("aria-label", strings.scrollArrow);
  button.setAttribute("aria-hidden", "true");
  // Inert until it has fully faded in — see setVisible in attachScrollArrow.
  button.disabled = true;
  button.appendChild(buildScrollArrowIcon(doc));
  return button;
}

export interface ScrollArrowController {
  /** Re-measure and re-evaluate. Call after every render of the dropdown. */
  update(): void;
  destroy(): void;
}

export interface ScrollArrowArgs {
  /** The dropdown panel — the button's containing block. */
  dropdown: HTMLElement;
  /** The options grid (the scroll box). */
  grid: HTMLElement;
  /** The arrow button, already in the dropdown. */
  button: HTMLButtonElement;
}

function columnCount(grid: HTMLElement): number {
  return Math.max(1, countTracks(grid.style.gridTemplateColumns));
}

export function attachScrollArrow({
  dropdown,
  grid,
  button,
}: ScrollArrowArgs): ScrollArrowController {
  const view = grid.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  let destroyed = false;
  // Hidden to begin with, and inert until shown and faded in (see setVisible).
  // The React and Angular wrappers hand over a button from their own
  // templates, which starts life enabled.
  button.disabled = true;
  let lastGroup: string | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending "scrolling has stopped" judgement; non-null while the list is scrolling. */
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  /** Pending "the fade-in is over, the arrow may take a tap" (see setVisible). */
  let armTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * The arrow is a native button with a click listener, and it fades in from
   * opacity 0 exactly when a fresh group's last row lands. iOS cancels a tap
   * in flight when a clickable element goes from hidden to visible under it
   * (a phone with the keyboard up puts the arrow right under the thumb — see
   * delegatedEvents.ts and the lessons.md entry). So the button stays
   * `disabled` — not clickable, as far as iOS is concerned — for the length of
   * its fade, and is armed once fully shown; enabling an element that is
   * already visible is not an appearance. A tap on the arrow during its own
   * fade does nothing, which is a fair price for a hint affordance.
   */
  const setVisible = (visible: boolean) => {
    if (visible) {
      if (button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)) return;
      button.setAttribute(SCROLL_ARROW_VISIBLE_ATTR, "");
      button.setAttribute("aria-hidden", "false");
      if (armTimer !== null) clearTimeout(armTimer);
      if (motionDisabled(grid)) {
        // No fade to wait out: the arrow is fully shown at once.
        button.disabled = false;
        return;
      }
      armTimer = setTimeout(() => {
        armTimer = null;
        if (!destroyed && button.hasAttribute(SCROLL_ARROW_VISIBLE_ATTR)) button.disabled = false;
      }, SCROLL_ARROW_FADE_MS);
    } else {
      button.removeAttribute(SCROLL_ARROW_VISIBLE_ATTR);
      button.setAttribute("aria-hidden", "true");
      if (armTimer !== null) clearTimeout(armTimer);
      armTimer = null;
      button.disabled = true;
    }
  };

  /** An element's top edge within the dropdown's padding box, robust to wrappers. */
  const topWithinDropdown = (target: HTMLElement): number => {
    let top = 0;
    let el: HTMLElement | null = target;
    while (el && el !== dropdown) {
      top += el.offsetTop;
      el = el.offsetParent instanceof HTMLElement ? el.offsetParent : null;
    }
    return top;
  };

  /**
   * Seat the arrow for the current layout, as a distance from the dropdown's
   * bottom padding edge (SCROLL_ARROW_BOTTOM_VAR):
   *
   * - With a product strip below the grid, centre it on the strip's label row.
   *   The strip zeroes the grid's band, so the old "small gap above the grid's
   *   edge" seat put the chevron over the last visible option row; the label
   *   row is the seam between the two sections, where it covers nothing.
   * - Otherwise rest its bottom edge on the grid's lower border edge, so it
   *   straddles the reserved fade band the rows dissolve into — low against
   *   the panel's bottom, the way the reference's disc straddles its composer
   *   boundary. Layouts that zero the band without a strip
   *   (optionsPosition="above") get a small gap instead, so it never sits
   *   flush against the last row's text.
   *
   * Measured with layout metrics (offsetTop / offsetHeight / clientHeight),
   * NOT getBoundingClientRect: the chevron is placed in the dropdown's own
   * coordinate space, which layout metrics give directly without subtracting
   * the panel's viewport offset, and they stay correct if a consumer
   * transforms an ancestor (rects are post-transform; ResizeObserver ignores
   * transforms, so nothing would re-fire to fix a rect-based answer).
   */
  const position = () => {
    const label = queryLive<HTMLElement>(dropdown, PRODUCTS_LABEL_SELECTOR);
    let bottom: number;
    if (label) {
      const labelCentre = topWithinDropdown(label) + label.offsetHeight / 2;
      bottom = dropdown.clientHeight - labelCentre - button.offsetHeight / 2;
    } else {
      const gridTop = topWithinDropdown(grid);
      const band = view ? Number.parseFloat(view.getComputedStyle(grid).paddingBottom) || 0 : 0;
      bottom =
        dropdown.clientHeight - (gridTop + grid.offsetHeight) + (band > 0 ? 0 : ARROW_GAP_PX);
    }
    button.style.setProperty(SCROLL_ARROW_BOTTOM_VAR, `${Math.max(0, Math.round(bottom))}px`);
  };

  /** The grid's left edge within the dropdown's padding box. */
  const leftWithinDropdown = (target: HTMLElement): number => {
    let left = 0;
    let el: HTMLElement | null = target;
    while (el && el !== dropdown) {
      left += el.offsetLeft;
      el = el.offsetParent instanceof HTMLElement ? el.offsetParent : null;
    }
    return left;
  };

  /**
   * The scrollbar reading: the track runs half the grid's visible height,
   * centred on its right edge, and the thumb's length and offset follow the scroll position.
   * Runs on every render, resize and scroll event; the styles decide whether
   * the button is drawn as this bar or as the chevron.
   */
  /** The last track()'s geometry, so a scroll event only moves the thumb. */
  let thumbTravel: { overflow: number; travel: number } | null = null;
  const placeThumb = (overflow: number, travel: number) => {
    const ratio = Math.min(1, Math.max(0, grid.scrollTop / overflow));
    button.style.setProperty(SCROLL_THUMB_TOP_VAR, `${Math.round(travel * ratio)}px`);
  };
  const track = () => {
    const overflow = grid.scrollHeight - grid.clientHeight;
    const loading = grid.querySelector("[data-aia-option][data-aia-loading]") !== null;
    if (overflow <= AT_BOTTOM_SLACK_PX || loading) {
      thumbTravel = null;
      button.removeAttribute(SCROLL_ARROW_SCROLLABLE_ATTR);
      return;
    }
    const height = grid.clientHeight;
    // The track is half the list's visible height, centred on it.
    const trackHeight = Math.round(height * SCROLL_TRACK_LENGTH);
    const top = topWithinDropdown(grid) + (height - trackHeight) / 2;
    const right = dropdown.clientWidth - (leftWithinDropdown(grid) + grid.offsetWidth);
    const thumb = Math.min(
      trackHeight,
      Math.max(THUMB_MIN_PX, Math.round((trackHeight * height) / grid.scrollHeight)),
    );
    thumbTravel = { overflow, travel: trackHeight - thumb };
    button.style.setProperty(SCROLL_TRACK_TOP_VAR, `${Math.round(top)}px`);
    button.style.setProperty(SCROLL_TRACK_HEIGHT_VAR, `${trackHeight}px`);
    button.style.setProperty(SCROLL_TRACK_RIGHT_VAR, `${Math.max(0, Math.round(right))}px`);
    button.style.setProperty(SCROLL_THUMB_HEIGHT_VAR, `${thumb}px`);
    placeThumb(overflow, thumbTravel.travel);
    button.setAttribute(SCROLL_ARROW_SCROLLABLE_ATTR, "");
  };

  /**
   * Judge from the geometry — but only at rest. While a fresh group's rows are
   * still rising (settleTimer) or the list is mid-scroll (idleTimer) the
   * answer is deferred to whichever timer is pending.
   */
  const evaluate = () => {
    if (destroyed || settleTimer !== null || idleTimer !== null) return;
    // Skeleton rows are placeholders for options that haven't arrived — nothing to scroll to yet.
    const loading = grid.querySelector("[data-aia-option][data-aia-loading]") !== null;
    const remaining = grid.scrollHeight - grid.clientHeight - grid.scrollTop;
    setVisible(!loading && remaining > AT_BOTTOM_SLACK_PX);
  };

  const update = () => {
    if (destroyed) return;
    position();
    track();
    const group = grid.getAttribute("data-aia-group") ?? "";
    if (group !== lastGroup) {
      lastGroup = group;
      // New rows are rising into place: hide until they've settled, then judge.
      setVisible(false);
      if (settleTimer !== null) clearTimeout(settleTimer);
      const count = grid.querySelectorAll("[data-aia-option]").length;
      const wait = motionDisabled(grid) ? 0 : optionsEntranceDurationMs(count, columnCount(grid));
      settleTimer = setTimeout(() => {
        settleTimer = null;
        evaluate();
      }, wait);
      return;
    }
    evaluate();
  };

  /**
   * Scrolling: out at once, and stay out while the events keep coming. The
   * quiet period after the last one re-judges — back in if there is still
   * more below, otherwise it stays out. Mid-entrance a scroll changes nothing;
   * the settle timer judges when the rows have landed.
   */
  const onScroll = () => {
    if (destroyed) return;
    // Renders and resizes re-measure the track; a scroll only moves the thumb.
    if (thumbTravel) placeThumb(thumbTravel.overflow, thumbTravel.travel);
    if (settleTimer !== null) return;
    setVisible(false);
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = null;
      evaluate();
    }, SCROLL_ARROW_SCROLL_IDLE_MS);
  };
  grid.addEventListener("scroll", onScroll, { passive: true });

  const onMouseDown = (e: Event) => e.preventDefault(); // keep focus in the input
  const onClick = () => {
    const cs = view ? view.getComputedStyle(grid) : null;
    const pad = cs
      ? (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0)
      : 0;
    // The consumer's --aia-option-peek makes the box a fraction of a row
    // taller than the rows it shows whole. Leave that part out of the page,
    // so the peeked row lands at the top instead of being cut in two across
    // the pages. Zero (the default) changes nothing.
    const peek = optionPeek(cs?.getPropertyValue(OPTION_PEEK_VAR));
    const row = peek > 0 ? optionRowHeight(grid) : 0;
    const page = Math.max(1, grid.clientHeight - pad - peek * row);
    // A click is a scroll like any other: the disc steps aside while the page
    // travels and comes back once it has landed and gone quiet. Landing feeds
    // the same idle path as the grid's own scroll events rather than judging
    // at once — a browser fires those events asynchronously, so an immediate
    // "show" here would be undone a moment later by the event that follows
    // the final scrollTop write, and the disc would blink. In a hidden
    // document (no frames, no events) landing is the only signal, which is
    // why it is fed in explicitly.
    animateScrollBy(grid, page, view, onScroll);
  };
  button.addEventListener("mousedown", onMouseDown);
  button.addEventListener("click", onClick);

  let resizeObserver: ResizeObserver | null = null;
  if (view && typeof view.ResizeObserver === "function") {
    resizeObserver = new view.ResizeObserver(() => {
      position();
      track();
      evaluate();
    });
    resizeObserver.observe(grid);
    // The panel too: the scrollbar's right edge is measured against it, and
    // its width glides while the grid stays pinned to the glide's target, so
    // the grid alone never resizes and the bar would sit where the panel's
    // edge was mid-glide (inside the options) until the next render.
    resizeObserver.observe(dropdown);
  }

  update();

  return {
    update,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (settleTimer !== null) clearTimeout(settleTimer);
      settleTimer = null;
      if (idleTimer !== null) clearTimeout(idleTimer);
      idleTimer = null;
      if (armTimer !== null) clearTimeout(armTimer);
      armTimer = null;
      button.disabled = true;
      grid.removeEventListener("scroll", onScroll);
      button.removeEventListener("mousedown", onMouseDown);
      button.removeEventListener("click", onClick);
      resizeObserver?.disconnect();
      button.removeAttribute(SCROLL_ARROW_VISIBLE_ATTR);
      button.removeAttribute(SCROLL_ARROW_SCROLLABLE_ATTR);
      button.setAttribute("aria-hidden", "true");
    },
  };
}
