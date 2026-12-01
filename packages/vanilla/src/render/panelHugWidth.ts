/**
 * The options panel hugs its options instead of spanning the whole text box.
 *
 * The rule: the panel is as wide as its widest option (on one line) times the
 * number of columns, plus the panel's own padding and a fixed breathing room
 * past the end of that option's text — never narrower than the header row
 * (the whole parameter label and "skip") or the CSS minimum, and never wider
 * than the panel's full width today. CSS applies it (`[data-aia-hug]` in
 * appearance.css, desktop only); this file only measures.
 *
 * Only a panel of plain options hugs: a product strip, calendar, time wheel or
 * location field keeps the full width it is laid out for.
 *
 * The two-column decision measures the grid at its full width, so the hug is
 * released before the grid renders (`releasePanelHug`) and set again after
 * (`fitPanelToOptions`). Both run in one task, so nothing paints in between.
 */
import { isOptionsGridMobileViewport, measureOptionsGrid } from "../derive/optionsGridLayout";
import { queryLive } from "./ghost";
import { notePanelMorphResize } from "./panelMorph";

export const PANEL_HUG_ATTR = "data-aia-hug";
export const PANEL_FIT_VAR = "--aia-panel-fit-width";
/** Marks a panel that never hugs: its integration turned on `seeAllResults`. */
export const PANEL_FULL_WIDTH_ATTR = "data-aia-full-width";

/** Space past the end of the widest option's text in each column, on top of the row's own padding. */
export const PANEL_HUG_BREATHING_ROOM = 36;

/** Drops the hug so the grid measures and lays out at the panel's full width. */
export function releasePanelHug(dropdown: HTMLElement): void {
  dropdown.removeAttribute(PANEL_HUG_ATTR);
}

/**
 * Measures the finished panel and sets its hug width. `eligible` is false for
 * any panel that is not plain options (or that shows "See all results"). While loading, the skeleton rows say
 * nothing about the real options, so the last width is kept as it was.
 */
export function fitPanelToOptions(
  dropdown: HTMLElement,
  stack: HTMLElement,
  { eligible, loading }: { eligible: boolean; loading: boolean },
): void {
  const before = dropdown.style.getPropertyValue(PANEL_FIT_VAR);
  applyFit(dropdown, stack, eligible, loading);
  // The fit runs after the panel's glide has measured where it is going, so a
  // new width, or a height the grid's new columns give the content, is handed
  // to the glide rather than snapped to when it lands.
  notePanelMorphResize(dropdown, {
    widthChanged: dropdown.style.getPropertyValue(PANEL_FIT_VAR) !== before,
  });
}

function applyFit(
  dropdown: HTMLElement,
  stack: HTMLElement,
  eligible: boolean,
  loading: boolean,
): void {
  if (!eligible) {
    dropdown.style.removeProperty(PANEL_FIT_VAR);
    releasePanelHug(dropdown);
    return;
  }
  if (loading) {
    if (dropdown.style.getPropertyValue(PANEL_FIT_VAR)) dropdown.setAttribute(PANEL_HUG_ATTR, "");
    return;
  }
  const width = measurePanelFit(dropdown, stack);
  if (width == null) {
    dropdown.style.removeProperty(PANEL_FIT_VAR);
    return;
  }
  dropdown.style.setProperty(PANEL_FIT_VAR, `${width}px`);
  dropdown.setAttribute(PANEL_HUG_ATTR, "");
}

/**
 * The last fit per panel and what it was measured from. React and Angular sync
 * the hug after every render (a highlight move, a change-detection pass), so a
 * panel whose rows, columns and header read the same reuses its width instead
 * of cloning and laying out every row again.
 */
const lastFit = new WeakMap<HTMLElement, { key: string; width: number | null }>();

function measurePanelFit(dropdown: HTMLElement, stack: HTMLElement): number | null {
  // The hug is desktop only (appearance.css): on a phone, skip the clone-and-measure.
  if (isOptionsGridMobileViewport()) return null;
  const grid = queryLive<HTMLElement>(stack, ".aia-grid");
  if (!grid || dropdown.offsetWidth === 0) return null;
  const header = queryLive<HTMLElement>(stack, "[data-aia-pillbar]");
  const key = [
    grid.style.gridTemplateColumns,
    header?.textContent ?? "",
    ...Array.from(
      grid.querySelectorAll<HTMLElement>("[data-aia-option]"),
      (row) => row.textContent,
    ),
  ].join("\u0000");
  const cached = lastFit.get(dropdown);
  if (cached?.key === key) return cached.width;
  const width = measureFit(dropdown, stack, grid);
  lastFit.set(dropdown, { key, width });
  return width;
}

function measureFit(dropdown: HTMLElement, stack: HTMLElement, grid: HTMLElement): number | null {
  const measured = measureOptionsGrid(grid);
  if (!measured || measured.rowWidths.some((w) => w <= 0)) return null;
  const widest = Math.ceil(Math.max(...measured.rowWidths));
  const cols = Math.max(1, countTracks(grid.style.gridTemplateColumns));
  const options =
    horizontalChrome(grid, dropdown, cols - 1) + cols * (widest + PANEL_HUG_BREATHING_ROOM);
  return Math.ceil(Math.max(options, headerWidth(stack, dropdown)));
}

/**
 * The header row's natural width: the whole parameter label (its scroll box's
 * content, however narrow the panel is now), "skip" beside it, and the
 * padding out to the panel's edge. A long question over short options widens
 * the panel instead of clipping the label.
 */
function headerWidth(stack: HTMLElement, dropdown: HTMLElement): number {
  const bar = queryLive<HTMLElement>(stack, "[data-aia-pillbar]");
  if (!bar) return 0;
  const label = bar.querySelector<HTMLElement>("[data-aia-pill-scroll]")?.scrollWidth ?? 0;
  const skip = bar.querySelector<HTMLElement>("[data-aia-skip]")?.offsetWidth ?? 0;
  if (label + skip === 0) return 0;
  return horizontalChrome(bar, dropdown, label > 0 && skip > 0 ? 1 : 0) + label + skip;
}

/**
 * Tracks in a `grid-template-columns` value. Spaces inside parentheses don't
 * separate tracks: the browser reads `minmax(0,1fr)` back as `minmax(0px, 1fr)`.
 */
export function countTracks(template: string): number {
  let depth = 0;
  let count = 0;
  let inTrack = false;
  for (const ch of template) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (depth === 0 && /\s/.test(ch)) {
      inTrack = false;
    } else if (!inTrack) {
      inTrack = true;
      count++;
    }
  }
  return count;
}

/**
 * The padding and borders from an element's content box out to the panel's
 * edge, plus `gaps` of the element's own column gap: the element's, every
 * wrapper's in between, and the panel's. Summed from
 * computed styles rather than read as "panel width minus grid width", because
 * the panel may still be animating its width when this runs.
 */
function horizontalChrome(from: HTMLElement, dropdown: HTMLElement, gaps: number): number {
  let total = 0;
  for (let el: HTMLElement | null = from; el; el = el.parentElement) {
    const cs = getComputedStyle(el);
    total +=
      (Number.parseFloat(cs.paddingLeft) || 0) +
      (Number.parseFloat(cs.paddingRight) || 0) +
      (Number.parseFloat(cs.borderLeftWidth) || 0) +
      (Number.parseFloat(cs.borderRightWidth) || 0);
    if (el === from) total += gaps * (Number.parseFloat(cs.columnGap) || 0);
    if (el === dropdown) break;
  }
  return total;
}

/**
 * Sections laid out for the full width: a panel showing any of them never
 * hugs. "See all results" is the panel's full width by design; drawn in a
 * hugged panel it showed narrow until the products widened it.
 */
const FULL_WIDTH_SECTIONS =
  "[data-aia-products], [data-aia-datepicker], [data-aia-date-grid], [data-aia-time-wheel], [data-aia-location], [data-aia-see-all]";

/**
 * The React and Angular entry: reads from the rendered panel what vanilla's
 * renderDropdown passes from its state. Call it after every render; their
 * grids call `releasePanelHug` before they measure.
 */
export function syncPanelHug(dropdown: HTMLElement): void {
  const eligible =
    !dropdown.hasAttribute("data-aia-has-products") &&
    !dropdown.hasAttribute(PANEL_FULL_WIDTH_ATTR) &&
    queryLive(dropdown, ".aia-grid [data-aia-option]") !== null &&
    queryLive(dropdown, FULL_WIDTH_SECTIONS) === null;
  const loading = queryLive(dropdown, ".aia-grid [data-aia-option][data-aia-loading]") !== null;
  if (!eligible) releasePanelHug(dropdown);
  fitPanelToOptions(dropdown, dropdown, { eligible, loading });
}
