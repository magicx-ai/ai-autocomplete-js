import type { DateMonthView } from "../date/dateGrid";
import { cellDay, cellIso, isoDate, monthLabel, WEEKDAY_LABELS } from "../date/dateGrid";
import {
  type DateSelection,
  dateCellMarks,
  isDimmedDay,
  visibleDateRange,
} from "../date/dateSelection";
import type { SuggestionOption } from "../shared-types";
import {
  type DelegatedHandlers,
  delegate,
  delegatedIndex,
  settleBeforeArming,
} from "./delegatedEvents";
import { reconcileList } from "./reconcileList";

export interface DateGridCallbacks {
  onSelect: (option: SuggestionOption) => void;
  /** As for the options grid — see renderSuggestionGrid's `onHighlight`. */
  onHighlight: (index: number, ifCurrently?: number) => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
}

interface PickerContext {
  options: SuggestionOption[];
  callbacks: DateGridCallbacks;
  /**
   * False for the ~170ms press window after an answer (`inSelectionAnimation`):
   * the answered date pill's calendar is still on screen for the press
   * animation, and a second tap on another day would answer it twice.
   */
  interactive: boolean;
}

/** The option a cell stands for, if it can be picked right now. */
function tappableCellOption(cell: HTMLElement, ctx: PickerContext): SuggestionOption | null {
  if (!ctx.interactive) return null;
  const option = ctx.options[delegatedIndex(cell)];
  return option?.is_tappable ? option : null;
}

/**
 * The picker answers for its cells and month buttons (see delegatedEvents.ts):
 * all of them are created when a date pill's response lands, and content that
 * appears mid-tap carrying its own listeners cancels the tap on iOS. The
 * dropdown root cancels the mousedown default for the whole panel, which is
 * what keeps the editor focused through a month change.
 */
const PICKER_HANDLERS: DelegatedHandlers<PickerContext> = {
  itemSelector: "[data-aia-date-cell], [data-aia-date-prev], [data-aia-date-next]",
  onClick: (el, ctx) => {
    if (el.hasAttribute("data-aia-date-prev")) {
      ctx.callbacks.onPreviousMonth();
      return;
    }
    if (el.hasAttribute("data-aia-date-next")) {
      ctx.callbacks.onNextMonth();
      return;
    }
    const option = tappableCellOption(el, ctx);
    if (!option) return;
    el.classList.add("magicx-aia-date-cell--pressed");
    ctx.callbacks.onSelect(option);
    setTimeout(() => el.classList.remove("magicx-aia-date-cell--pressed"), 170);
  },
  onEnter: (el, ctx) => {
    if (!el.hasAttribute("data-aia-date-cell")) return;
    if (tappableCellOption(el, ctx)) ctx.callbacks.onHighlight(delegatedIndex(el));
  },
  // As for option rows: the hover highlight ends when the pointer leaves the
  // cell it is on, never a cell the keyboard has since highlighted.
  onLeave: (el, ctx) => {
    if (el.hasAttribute("data-aia-date-cell")) ctx.callbacks.onHighlight(-1, delegatedIndex(el));
  },
};

/**
 * Renders the datepicker into `parent`, in place of the options grid.
 *
 * The cells ARE `filteredOptions` (see `buildDateOptions`), so they carry the
 * same `${listboxId}-option-${i}` ids, `role="option"` and `aria-selected` that
 * the option grid emits. That is load-bearing, not cosmetic: the keyboard
 * controller navigates by index into `filteredOptions` and commits by clicking
 * `#${listboxId}-option-${i}`, and `getEffectiveColumns` measures the live
 * `grid-template-columns` of option-0's parent — which is why the 7 columns are
 * set on the cell container itself rather than on an ancestor.
 *
 * Creates the picker on first use, reuses it after, and removes it when there
 * is nothing to show.
 */
export function renderDateGrid(
  parent: HTMLElement,
  options: SuggestionOption[],
  activeIndex: number,
  listboxId: string,
  view: DateMonthView | null,
  selection: DateSelection,
  callbacks: DateGridCallbacks,
  interactive = true,
): void {
  let picker = parent.querySelector<HTMLElement>(".magicx-aia-datepicker");
  if (!view || options.length === 0) {
    picker?.remove();
    return;
  }
  if (!picker) {
    picker = buildPicker();
    parent.appendChild(picker);
    // The month buttons were built disabled; arm them only once the picker
    // has resolved a style, or their appearance cancels a tap in flight on
    // iOS (settleBeforeArming).
    settleBeforeArming(picker);
    for (const nav of picker.querySelectorAll<HTMLButtonElement>(".magicx-aia-datepicker-nav")) {
      nav.disabled = false;
    }
  }
  // Rewritten every render so a reused picker never answers with a stale
  // closure — the handlers read this at tap time.
  delegate(picker, PICKER_HANDLERS, { options, callbacks, interactive });

  const label = picker.querySelector<HTMLElement>(".magicx-aia-datepicker-month");
  if (label) label.textContent = monthLabel(view);

  const grid = picker.querySelector<HTMLElement>(".magicx-aia-datepicker-grid");
  if (grid) renderCells(grid, options, activeIndex, listboxId, selection);
}

function renderCells(
  grid: HTMLElement,
  options: SuggestionOption[],
  activeIndex: number,
  listboxId: string,
  selection: DateSelection,
): void {
  const today = isoDate(new Date());
  // While a start is pending, the span runs to whatever cell is highlighted —
  // the hover/arrow preview that tells the user the first tap registered.
  const range = visibleDateRange({
    pendingStart: selection.rangeStart,
    highlightedIso: cellIso(options[activeIndex]),
    selected: selection.selectedRange,
    floor: selection.floor,
  });

  reconcileList(grid, options, {
    // Padding cells have no date of their own, so they key off position. A
    // month change re-keys every real cell anyway, which is what makes the
    // whole grid swap over in one pass.
    keyOf: (option, i) => cellIso(option) ?? `pad-${i}`,
    create: (option) => buildCell(option),
    update: (el, option, i) => {
      const iso = cellIso(option);
      const marks = dateCellMarks(iso, {
        selectedIso: selection.selectedIso,
        range,
        references: selection.references,
      });
      const isHighlighted = i === activeIndex && option.is_tappable;
      el.id = `${listboxId}-option-${i}`;
      el.dataset.aiaIndex = String(i);
      el.setAttribute("aria-selected", String(isHighlighted));
      // A day already gone by is de-emphasized, not disabled: it renders
      // dimmed but stays every bit as pickable as the rest of the month. A day
      // before the start of the range whose end is being asked is dimmed too,
      // and that one the core does not take.
      el.classList.toggle("magicx-aia-date-cell--past", isDimmedDay(iso, today, selection.floor));
      el.classList.toggle("magicx-aia-date-cell--highlighted", isHighlighted);
      el.classList.toggle("magicx-aia-date-cell--today", iso != null && iso === today);
      el.classList.toggle("magicx-aia-date-cell--selected", marks.selected);
      // Between the two ends of a span — banded rather than filled, so the ends
      // stay the two cells that read as picked.
      el.classList.toggle("magicx-aia-date-cell--in-range", marks.inRange);
      // A day another answer already holds: boxed for reference, still pickable.
      el.classList.toggle("magicx-aia-date-cell--reference", marks.reference);
      // No listeners on the cell — the picker handles its taps (PICKER_HANDLERS).
    },
  });
}

function buildCell(option: SuggestionOption): HTMLElement {
  const cell = document.createElement("div");
  cell.setAttribute("role", "option");
  cell.setAttribute("data-aia-option", "");
  cell.setAttribute("data-aia-date-cell", "");

  const day = cellDay(option);
  if (day == null) {
    // Padding for the days before the 1st / after the last. Non-tappable, so
    // arrow navigation skips it; hidden from AT so the month reads as its own
    // days and nothing else.
    cell.className = "magicx-aia-date-cell magicx-aia-date-cell--blank";
    cell.setAttribute("aria-hidden", "true");
    cell.tabIndex = -1;
    return cell;
  }

  cell.className = "magicx-aia-date-cell magicx-aia-date-cell--day";
  cell.tabIndex = 0;
  // The cell paints the day number; `option.text` is the full committed value
  // ("March 23 2026") and is what AT should announce, since that is what
  // selecting it puts in the input.
  cell.setAttribute("aria-label", option.text);
  const num = document.createElement("span");
  num.className = "magicx-aia-date-cell-number";
  num.textContent = String(day);
  cell.appendChild(num);
  return cell;
}

function buildPicker(): HTMLElement {
  const picker = document.createElement("div");
  picker.className = "magicx-aia-datepicker";
  picker.setAttribute("data-aia-datepicker", "");

  const header = document.createElement("div");
  header.className = "magicx-aia-datepicker-header";

  const month = document.createElement("span");
  month.className = "magicx-aia-datepicker-month";
  month.setAttribute("data-aia-date-month", "");
  month.setAttribute("aria-live", "polite");

  header.append(
    buildNavButton("prev", "Previous month", "‹"),
    month,
    buildNavButton("next", "Next month", "›"),
  );

  const weekdays = document.createElement("div");
  weekdays.className = "magicx-aia-datepicker-weekdays";
  // Decorative: the cells already announce their full date, so repeating the
  // column letters to AT adds noise. Duplicate "T"/"S" letters would be
  // meaningless read aloud anyway.
  weekdays.setAttribute("aria-hidden", "true");
  for (const label of WEEKDAY_LABELS) {
    const cell = document.createElement("span");
    cell.className = "magicx-aia-datepicker-weekday";
    cell.textContent = label;
    weekdays.appendChild(cell);
  }

  const grid = document.createElement("div");
  grid.className = "magicx-aia-datepicker-grid";
  grid.setAttribute("data-aia-date-grid", "");

  picker.append(header, weekdays, grid);
  return picker;
}

function buildNavButton(
  direction: "prev" | "next",
  label: string,
  glyph: string,
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  // Out of the tab order for the same reason the skip button is: Tab is
  // already bound to walking the dropdown's options.
  btn.tabIndex = -1;
  btn.className = "magicx-aia-datepicker-nav";
  btn.setAttribute(`data-aia-date-${direction}`, "");
  btn.setAttribute("aria-label", label);
  btn.textContent = glyph;
  // No listeners of its own — the picker answers for it (PICKER_HANDLERS), and
  // the dropdown root cancels the mousedown default that would blur the editor.
  // Disabled until the picker is in the document and styled (see renderDateGrid).
  btn.disabled = true;
  return btn;
}
