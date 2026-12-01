import { OPTION_ENTER_DELAY_VAR, optionEnterDelayMs } from "../derive/optionsEntrance";
import {
  isOptionsGridMobileViewport,
  measureOptionsGrid,
  needsOptionsGridMeasurement,
  planOptionsGrid,
  sameOptionRows,
} from "../derive/optionsGridLayout";
import type { SuggestionOption } from "../shared-types";
import { highlightParts } from "../utils/matchHighlight";
import { isMultiSelectToggleTap, type SelectOptionOptions } from "../utils/multiSelectTap";
import { type DelegatedHandlers, delegate, delegatedIndex } from "./delegatedEvents";
import { pointerMayHighlight, syncHighlightScroll } from "./highlightScroll";
import {
  formatOptionCount,
  optionImageSources,
  optionImageSrc,
  optionsShowLeadingVisuals,
} from "./optionDetails";
import { optionLabel, sanitizeOptionIconSvg } from "./optionIcon";
import { clearPanelMorphPressLook } from "./panelMorph";
import { reconcileList } from "./reconcileList";

/** The last non-loading plan per grid, with the rows it was measured from. */
const heldPlans = new WeakMap<
  HTMLElement,
  { options: SuggestionOption[]; plan: ReturnType<typeof planOptionsGrid> }
>();

/**
 * Applies the shared rows/columns policy inline on each render — the option
 * count drives it, so it can change between suggestion groups. Runs after the
 * rows exist so `planOptionsGrid` can measure them (the two-column upgrade
 * needs proof that every row fits on one line). Loading skeletons are never
 * measured — their widths say nothing about the real options — so a loading
 * grid keeps the one-column baseline and no scroll hint, unless it mirrors the
 * rows it last measured, which keep their plan. React and Angular apply the
 * same `planOptionsGrid` result to their own grids.
 */
function applyGridLayout(grid: HTMLElement, options: SuggestionOption[], loading: boolean): number {
  const count = options.length;
  const isMobile = isOptionsGridMobileViewport();
  const held = heldPlans.get(grid);
  // A skeleton mirroring the rows just measured keeps their plan — see
  // `sameOptionRows`.
  const keep = loading && held && sameOptionRows(held.options, options) ? held.plan : null;
  const measured =
    !keep && !loading && needsOptionsGridMeasurement(count, isMobile)
      ? measureOptionsGrid(grid)
      : null;
  const plan =
    keep ??
    planOptionsGrid(count, isMobile, measured?.rowWidths ?? null, measured?.gridWidth ?? null);
  if (!loading) heldPlans.set(grid, { options, plan });
  grid.style.gridTemplateColumns = plan.template;
  grid.style.setProperty("--aia-grid-max-height", plan.maxHeight);
  grid.querySelectorAll<HTMLElement>("[data-aia-option]").forEach((el, i) => {
    el.classList.toggle(
      "magicx-aia-option--scroll-hint",
      !loading && plan.scrollHintIndices.includes(i),
    );
  });
  // The entrance stagger runs outward from the input across the *rendered*
  // columns, so it needs the count the plan actually settled on — which the
  // two-column upgrade can only decide after measuring the rows.
  return plan.cols;
}

interface GridContext {
  options: SuggestionOption[];
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  /**
   * Highlight option `index` (-1 clears). With `ifCurrently`, only when that
   * option is still the one highlighted — how a pointer leaving an option
   * clears its hover without clobbering a highlight the keyboard has since
   * moved. Judged against live state, not the rendered DOM, which can lag the
   * pointer by a frame.
   */
  onHighlight: (index: number, ifCurrently?: number) => void;
  loading: boolean;
  /**
   * False for the ~170ms press window after an answer (`inSelectionAnimation`):
   * the answered pill's options are still on screen for the press animation,
   * and a second tap on one of them would answer the same pill twice.
   */
  interactive: boolean;
}

/** The option a row stands for, if it can be picked right now. */
function tappableOptionOf(row: HTMLElement, ctx: GridContext): SuggestionOption | null {
  if (ctx.loading || !ctx.interactive) return null;
  const option = ctx.options[delegatedIndex(row)];
  return option?.is_tappable ? option : null;
}

/** How long a press may outlive its answer when no new options replace it. */
const PRESS_HOLD_MS = 2000;

/** Each grid's pending safety release, so a new press replaces the old one. */
const pressTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/**
 * Press a row and keep it pressed (its siblings dimmed) until the options
 * leave. Releasing it after a fixed beat let the dimmed rows brighten while
 * the next question was still on its way, then dim again as the ghost of the
 * old list faded: the flicker that made a pick look jerky. The grid carries
 * the picked text so rows rebuilt meanwhile (the loading re-key) come back
 * pressed; a new group clears it, and so does PRESS_HOLD_MS when no new
 * options come (an answer that keeps the same list).
 */
function pressRow(row: HTMLElement, text: string): void {
  row.classList.add("magicx-aia-option--pressed");
  const grid = row.closest<HTMLElement>(".aia-grid");
  if (!grid) return;
  const token = `${Date.now()}:${text}`;
  grid.dataset.aiaPress = text;
  grid.dataset.aiaPressToken = token;
  clearTimeout(pressTimers.get(grid));
  pressTimers.set(
    grid,
    setTimeout(() => {
      pressTimers.delete(grid);
      if (grid.dataset.aiaPressToken !== token) return;
      releasePress(grid, true);
    }, PRESS_HOLD_MS),
  );
}

// Only the hold timer clears the stored panel copy: when a new group arrives,
// that copy is the pressed list about to fade out and must keep the press.
function releasePress(grid: HTMLElement, clearStoredCopy = false): void {
  clearTimeout(pressTimers.get(grid));
  pressTimers.delete(grid);
  delete grid.dataset.aiaPress;
  delete grid.dataset.aiaPressToken;
  for (const row of grid.querySelectorAll(".magicx-aia-option--pressed")) {
    row.classList.remove("magicx-aia-option--pressed");
  }
  if (clearStoredCopy) clearPanelMorphPressLook(grid.closest<HTMLElement>("[data-aia-dropdown]"));
}

/**
 * The grid answers for its rows (see delegatedEvents.ts for why the rows
 * themselves must carry no listeners). One object for the grid's lifetime;
 * everything per-render travels in the context.
 */
const GRID_HANDLERS: DelegatedHandlers<GridContext> = {
  itemSelector: "[data-aia-option]",
  onClick: (row, ctx, event) => {
    const option = tappableOptionOf(row, ctx);
    if (!option) return;
    const checkbox = row.querySelector<HTMLElement>(".magicx-aia-checkbox");
    // A tap on the checkbox ticks it and waits for Done; a tap on the rest of
    // the row answers with it right away (see isMultiSelectToggleTap).
    const commit = checkbox !== null && !isMultiSelectToggleTap(row, checkbox, event);
    // A tick that waits for Done animates only its box: pressing the row and
    // dimming its siblings would flash the whole list for every tick.
    if (!checkbox || commit) pressRow(row, option.text);
    if (checkbox) {
      const checked = commit || row.getAttribute("aria-selected") !== "true";
      row.setAttribute("aria-selected", String(checked));
      checkbox.dataset.checked = String(checked);
    }
    if (commit) ctx.onSelect(option, { commit: true });
    else ctx.onSelect(option);
  },
  // Both hover handlers ask `pointerMayHighlight` first: it marks the
  // highlight as the pointer's (so the list does not scroll for it) and
  // refuses the events a list scrolled by a key sends a resting cursor.
  onEnter: (row, ctx, event) => {
    if (!tappableOptionOf(row, ctx)) return;
    const index = delegatedIndex(row);
    if (pointerMayHighlight(row.closest<HTMLElement>(".aia-grid"), index, event)) {
      ctx.onHighlight(index);
    }
  },
  // A hover highlight ends with the hover: left lingering, Enter would pick
  // an option the pointer is no longer on instead of submitting the search.
  // Only if this row is still the highlighted one, so a highlight the keyboard
  // has since moved elsewhere survives the pointer leaving a stale row.
  onLeave: (row, ctx, event) => {
    if (pointerMayHighlight(row.closest<HTMLElement>(".aia-grid"), -1, event)) {
      ctx.onHighlight(-1, delegatedIndex(row));
    }
  },
};

/**
 * Renders the dropdown's option grid into `parent`: a `.aia-grid` element (the
 * intrinsic Grid layout primitive — columns auto-fit at 250px minimum and
 * stretch to share out the full width, scrollable with a capped height) with
 * one option element per suggestion. Vanilla analogue of React's
 * `SuggestionGrid` component. The grid reserves a band at its bottom edge and
 * pulls the footer up over it (see `--aia-grid-scroll-bottom` /
 * `--aia-grid-overlap-bottom` in appearance.css), so the list scrolls under
 * the footer and dissolves into its gradient background. Creates the grid on
 * first use, reuses it on later renders, and removes it when there are no
 * options.
 */
export function renderSuggestionGrid(
  parent: HTMLElement,
  options: SuggestionOption[],
  activeIndex: number,
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void,
  onHighlight: (index: number, ifCurrently?: number) => void,
  listboxId: string,
  loading: boolean,
  groupKey = "",
  optionsPosition: "above" | "below" = "below",
  showIcons = true,
  showImages = true,
  showCounts = true,
  interactive = true,
  picked?: string[],
): void {
  let grid = parent.querySelector<HTMLElement>(".aia-grid");
  if (options.length === 0) {
    grid?.remove();
    return;
  }
  if (!grid) {
    grid = document.createElement("div");
    grid.className = "aia-grid magicx-aia-grid";
    grid.setAttribute("data-scroll", "");
    grid.style.setProperty("--aia-grid-min", "250px");
    // 1fr (not a fixed 250px) so the columns share out the full width: a lone
    // column spans the whole options box instead of stopping at 250px.
    grid.style.setProperty("--aia-grid-max", "1fr");
    grid.style.setProperty("--aia-grid-gap", "0");
    parent.appendChild(grid);
  }
  delegate(grid, GRID_HANDLERS, { options, onSelect, onHighlight, loading, interactive });
  // `data-aia-group` identifies the suggestion whose options are on screen.
  // Stamped BEFORE the rows render: the scroll arrow reads it to tell "a new
  // set of options is rising in" from "the same set re-rendered".
  const isNewGroup = grid.dataset.aiaGroup !== groupKey;
  grid.dataset.aiaGroup = groupKey;
  // New options are never dimmed by the last pick's press.
  if (isNewGroup) releasePress(grid);
  // Icons and pictures are all-or-nothing across the list (see
  // `optionsShowLeadingVisuals`); the flags key the rows, so a list flipping
  // between the two rebuilds them.
  const leadingVisuals = optionsShowLeadingVisuals(options, showIcons, showImages);
  renderOptions(grid, options, activeIndex, listboxId, loading, {
    showIcons: showIcons && leadingVisuals,
    showImages: showImages && leadingVisuals,
    showCounts,
    picked,
  });
  // Measuring needs the rows in the DOM, so the layout lands after the render
  // and the entrance delays after the layout.
  const cols = applyGridLayout(grid, options, loading);
  applyEntranceDelays(grid, options.length, cols, loading, optionsPosition);
  // Send the scroll position back to the top whenever the grid starts showing
  // a different suggestion's options (i.e. after a selection), so the next set
  // is read from its first option rather than from wherever the previous list
  // was scrolled to. Filtering within the same suggestion keeps its position.
  if (isNewGroup) grid.scrollTop = 0;
  // After the reset, so a highlight that opens a list on its last row (the
  // panel above the input) ends at the bottom. Skeleton rows show none.
  syncHighlightScroll(grid, loading ? -1 : activeIndex);
}

function renderOptions(
  grid: HTMLElement,
  options: SuggestionOption[],
  activeIndex: number,
  listboxId: string,
  loading: boolean,
  details: OptionDetailsFlags,
) {
  // Loading flips re-key every option so any cached non-loading element
  // is replaced rather than reused with stale loading attrs. The group is in
  // the key too: a new suggestion's options are new rows and get the entrance
  // animation even when one of them spells the same as a row already on screen.
  // So is the icon: it is built once, on create, so a row whose icon changed
  // under the same text must be a new row. The name stands in for the markup
  // when there is one — the server's icon set maps each name to one SVG —
  // and the markup itself keys an option that carries only `icon_svg`.
  const loadingFlag = loading ? "1" : "0";
  const groupKey = grid.dataset.aiaGroup ?? "";
  // The icon only exists in the row when icons are on, so a toggle re-keys.
  // The thumbnail and the count are built on create too, so they key the row
  // the same way: a toggle, or a picture or count that changed under the
  // same text, is a new row. Keyed on what the row draws, not the raw field,
  // so a value that never renders (a rejected URL, a fractional count)
  // changing under the same text doesn't rebuild an unchanged row.
  const { showIcons, showImages, showCounts } = details;
  const iconKey = showIcons ? (opt: SuggestionOption) => opt.icon ?? opt.icon_svg ?? "" : () => "";
  const imageKey = showImages
    ? (opt: SuggestionOption) =>
        `${optionImageSrc(opt.image_url) ?? ""}${(opt.imageCollage ?? []).join("\u0001")}`
    : () => "";
  const countKey = showCounts
    ? (opt: SuggestionOption) => formatOptionCount(opt.item_count) ?? ""
    : () => "";

  reconcileList(grid, options, {
    keyOf: (opt) =>
      `${opt.text}\0${opt.parameter ?? ""}\0${opt.parameterLabel ?? ""}\0${iconKey(opt)}\0${imageKey(opt)}\0${countKey(opt)}\0${loadingFlag}\0${groupKey}`,
    create: (option, _i) => {
      const el = buildOptionElement(option, loading, details);
      // A row rebuilt while its pick is still pressed (the loading re-key)
      // stays pressed, so its siblings stay dim instead of flashing back.
      if (grid.dataset.aiaPress === option.text) el.classList.add("magicx-aia-option--pressed");
      // Marked, not delayed, here: the stagger runs across the rendered
      // columns, and how many there are is only known once the rows have been
      // measured. `applyEntranceDelays` writes the delay a moment later, onto
      // exactly the rows this pass created — so a re-render of the same rows
      // never restarts their animation.
      if (!loading) el.dataset.aiaEntering = "";
      return el;
    },
    update: (el, option, i) => {
      // The match changes with every keystroke, so it is redrawn in place rather than keyed.
      // The redraw rewrites the parameter line from the option too, which is why the label sits in the key above.
      if (drawnMatch.get(el) !== (option.matchedText ?? "")) {
        const text = el.querySelector<HTMLElement>(".magicx-aia-option-text");
        if (text) writeOptionText(text, option);
        drawnMatch.set(el, option.matchedText ?? "");
      }
      const isHighlighted = i === activeIndex && !loading;
      el.id = `${listboxId}-option-${i}`;
      el.dataset.aiaIndex = String(i);
      el.setAttribute(
        "aria-selected",
        String(details.picked ? details.picked.includes(option.text) : isHighlighted),
      );
      let checkbox = el.querySelector<HTMLElement>(".magicx-aia-checkbox");
      // Only a row that can be picked gets a box: a hint row ("or type
      // something else…") is not an answer to tick.
      if (details.picked && option.is_tappable) {
        if (!checkbox) {
          checkbox = document.createElement("span");
          checkbox.className = "magicx-aia-checkbox";
          checkbox.setAttribute("aria-hidden", "true");
          el.querySelector(".magicx-aia-option-content")?.prepend(checkbox);
        }
        checkbox.dataset.checked = String(details.picked.includes(option.text));
      } else checkbox?.remove();
      el.classList.toggle("magicx-aia-option--highlighted", isHighlighted);
      el.classList.toggle("magicx-aia-option--live-match", Boolean(option.liveMatch) && !loading);
      // No listeners on the row: the grid handles its taps (GRID_HANDLERS),
      // which is what keeps a response landing mid-tap from cancelling the
      // tap on iOS. Whether the row can be picked is judged at event time,
      // from the context the render above just wrote.
    },
  });
}

/**
 * Give each row created this pass its entrance delay, now that the column
 * count is settled. Rows start a beat after the one before them, from the
 * input's side outward. Skeleton rows are skipped — they fade in together,
 * being placeholders rather than content arriving.
 */
function applyEntranceDelays(
  grid: HTMLElement,
  count: number,
  cols: number,
  loading: boolean,
  optionsPosition: "above" | "below",
): void {
  for (const el of grid.querySelectorAll<HTMLElement>("[data-aia-entering]")) {
    if (!loading) {
      const i = Number.parseInt(el.dataset.aiaIndex ?? "-1", 10);
      if (i >= 0) {
        el.style.setProperty(
          OPTION_ENTER_DELAY_VAR,
          `${optionEnterDelayMs(i, cols, count, optionsPosition)}ms`,
        );
      }
    }
    delete el.dataset.aiaEntering;
  }
}

/** Which of an option's extras the rows draw. */
interface OptionDetailsFlags {
  picked?: string[];
  showIcons: boolean;
  showImages: boolean;
  showCounts: boolean;
}

/** The match each row's text was last drawn with. */
const drawnMatch = new WeakMap<HTMLElement, string>();

/** Writes the option's label, with the part the typed text matches in bold, and the parameter's name under it. */
function writeOptionText(text: HTMLElement, option: SuggestionOption): void {
  text.replaceChildren();
  if (option.matchedText) {
    for (const part of highlightParts(optionLabel(option), option.matchedText)) {
      if (part.bold) {
        const strong = document.createElement("strong");
        strong.className = "magicx-aia-option-match";
        if (part.partial) strong.setAttribute("data-aia-match-partial", "");
        strong.textContent = part.text;
        text.appendChild(strong);
      } else {
        text.appendChild(document.createTextNode(part.text));
      }
    }
  } else {
    text.appendChild(document.createTextNode(optionLabel(option)));
  }
  if (option.parameterLabel) {
    // The space keeps the accessible name "Pizza Flavor" whatever the line's display is.
    text.appendChild(document.createTextNode(" "));
    const parameter = document.createElement("span");
    parameter.className = "magicx-aia-option-parameter";
    parameter.textContent = option.parameterLabel;
    text.appendChild(parameter);
  }
}

function buildOptionElement(
  option: SuggestionOption,
  loading: boolean,
  { showIcons, showImages, showCounts }: OptionDetailsFlags,
): HTMLElement {
  const item = document.createElement("div");
  item.setAttribute("role", "option");
  item.setAttribute("data-aia-option", "");
  if (loading) item.setAttribute("data-aia-loading", "");
  item.tabIndex = loading || !option.is_tappable ? -1 : 0;

  const classes = ["magicx-aia-option"];
  if (option.is_tappable) {
    classes.push("magicx-aia-option--tappable");
  } else {
    classes.push("magicx-aia-option--non-tappable");
  }
  item.className = classes.join(" ");

  const content = document.createElement("span");
  content.className = "magicx-aia-option-content";

  // Server-provided picture, drawn as a square thumbnail before the text. It
  // stands in for the icon: a row never leads with two visuals. The tile
  // keeps a placeholder fill until the picture loads, so a slow or failed
  // load leaves a neutral square rather than a gap, and the rows stay
  // aligned; once it loads the fill steps aside (`data-aia-image-loaded`).
  const imageSources = showImages ? optionImageSources(option.image_url) : [];
  const imageSrc = imageSources[0];
  if (imageSrc) {
    const image = document.createElement("span");
    image.className = "magicx-aia-option-image";
    image.setAttribute("aria-hidden", "true");
    // The All row's tile shows the first options' pictures together
    // (appearance.css lays out `data-aia-collage`); any other row shows one.
    const collage = (option.imageCollage ?? [])
      .map((url) => optionImageSources(url))
      .filter((sources) => sources.length > 0);
    if (collage.length > 1) image.setAttribute("data-aia-collage", String(collage.length));
    for (const sources of collage.length > 1 ? collage : [imageSources]) {
      const img = document.createElement("img");
      img.setAttribute("alt", "");
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      img.setAttribute("referrerpolicy", "no-referrer");
      img.setAttribute("draggable", "false");
      // A thumbnail that fails to load falls back to the original; when that
      // fails too, the picture hides itself and the tile's fill stays.
      let attempt = 0;
      img.onload = () => image.setAttribute("data-aia-image-loaded", "");
      img.onerror = () => {
        const next = sources[++attempt];
        if (next) img.src = next;
        else img.hidden = true;
      };
      img.src = sources[0];
      image.appendChild(img);
    }
    content.appendChild(image);
    item.dataset.aiaImage = "";
  }

  // Server-provided icon, allowlisted before it touches the DOM. The name
  // goes on the row for consumer CSS and tests; the glyph itself is
  // decorative — the text is the option's accessible name.
  const iconHtml =
    !imageSrc && showIcons && option.icon_svg ? sanitizeOptionIconSvg(option.icon_svg) : null;
  if (iconHtml) {
    const icon = document.createElement("span");
    icon.className = "magicx-aia-option-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = iconHtml;
    content.appendChild(icon);
    if (option.icon) item.dataset.aiaIcon = option.icon;
  }

  // Inner inline span so multi-line options render the skeleton as one bar
  // per line. Painting the background on .content directly would collapse
  // all lines into one tall rectangle (flex blockifies it).
  const text = document.createElement("span");
  text.className = "magicx-aia-option-text";
  writeOptionText(text, option);
  drawnMatch.set(item, option.matchedText ?? "");
  content.appendChild(text);

  if (option.tag) {
    const tag = document.createElement("span");
    tag.className = "magicx-aia-option-tag";
    tag.textContent = option.tag;
    content.appendChild(tag);
  }

  // How many catalog items offer the option, at the row's trailing edge. The
  // element holds the number alone; the unit word after it is the
  // stylesheet's (`--aia-option-count-unit`), so consumers name what they
  // count without a render option. The number goes on the row too, for
  // consumer CSS and tests — and for the singular unit rule.
  const countLabel = showCounts ? formatOptionCount(option.item_count) : null;
  if (countLabel !== null) {
    const count = document.createElement("span");
    count.className = "magicx-aia-option-count";
    count.textContent = countLabel;
    content.appendChild(count);
    item.dataset.aiaItemCount = String(option.item_count);
  }

  item.appendChild(content);

  return item;
}
