import {
  formatTime,
  TIME_WHEEL_COLUMNS,
  TIME_WHEEL_ROW_HEIGHT,
  type TimeView,
  type TimeWheelColumn,
  timeWheelIndex,
  timeWheelIndexFromScroll,
  timeWheelRows,
  withTimeWheelIndex,
} from "../time/time";
import type { UIStrings } from "../utils/uiStrings";
import { type DelegatedHandlers, delegate, settleBeforeArming } from "./delegatedEvents";

export interface TimeWheelCallbacks {
  /** The user turned a wheel; `minutes` is the whole new time. Commits nothing. */
  onTimeChange: (minutes: number) => void;
  /** Done — answer the pill with the time on the wheels. */
  onTimeCommit: () => void;
}

interface WheelContext {
  view: TimeView;
  callbacks: TimeWheelCallbacks;
  /**
   * False for the press window after an answer (`inSelectionAnimation`), as for
   * the options grid and the calendar: the answered pill's wheel is still on
   * screen, and must not take a second answer.
   */
  interactive: boolean;
}

/** How long a column's scroll must be still before the row it rests on counts. */
const SCROLL_SETTLE_MS = 120;

/**
 * Taps on rows and on Done are handled by the wheel itself, never by listeners
 * on its children — the wheel appears when a response lands, and content that
 * appears mid-tap carrying its own listeners cancels the tap on iOS (see
 * delegatedEvents.ts). Tapping a row turns its wheel to it; only Done answers.
 */
const WHEEL_HANDLERS: DelegatedHandlers<WheelContext> = {
  itemSelector: "[data-aia-time-row], [data-aia-time-done]",
  onClick: (el, ctx) => {
    if (!ctx.interactive) return;
    if (el.hasAttribute("data-aia-time-done")) {
      ctx.callbacks.onTimeCommit();
      return;
    }
    const column = el.dataset.aiaTimeColumn as TimeWheelColumn | undefined;
    if (!column) return;
    ctx.callbacks.onTimeChange(
      withTimeWheelIndex(column, ctx.view.minutes, Number(el.dataset.aiaIndex)),
    );
  },
};

const contexts = new WeakMap<HTMLElement, WheelContext>();

/**
 * Per-column scroll bookkeeping. `syncedTop` is the offset this renderer last
 * scrolled the column to itself, so the scroll event that echoes it is not
 * mistaken for the user turning the wheel; `settle` is the pending read of a
 * scroll the user is still making.
 */
interface ColumnScroll {
  syncedTop: number | null;
  settle: ReturnType<typeof setTimeout> | null;
}
const columnScroll = new WeakMap<HTMLElement, ColumnScroll>();

/**
 * Renders the time wheel into `parent`, in place of the options grid: three
 * wheels — hour, minutes in fives, AM/PM — whose top rows read as the time,
 * and a Done button that answers with it.
 *
 * The wheels hold no time of their own. `view.minutes` (the core's `timeView`)
 * is the time; turning a wheel reports the new time through `onTimeChange` and
 * the next render scrolls every wheel to match. That is what lets the keyboard
 * (ArrowUp/ArrowDown in the input, see KeyboardController) and the pointer move
 * the same time.
 *
 * Creates the wheel on first use, reuses it after, and removes it when there is
 * nothing to show.
 */
export function renderTimeWheel(
  parent: HTMLElement,
  view: TimeView | null,
  strings: UIStrings,
  callbacks: TimeWheelCallbacks,
  interactive = true,
): void {
  let wheel = parent.querySelector<HTMLElement>(".magicx-aia-time-wheel");
  if (!view) {
    wheel?.remove();
    return;
  }
  if (!wheel) {
    wheel = buildWheel();
    parent.appendChild(wheel);
    // Built disabled; armed only once styled, or its appearance cancels a tap
    // in flight on iOS (settleBeforeArming) — as for the calendar's buttons.
    settleBeforeArming(wheel);
    const done = wheel.querySelector<HTMLButtonElement>("[data-aia-time-done]");
    if (done) done.disabled = false;
  }
  const ctx: WheelContext = { view, callbacks, interactive };
  contexts.set(wheel, ctx);
  delegate(wheel, WHEEL_HANDLERS, ctx);

  wheel.setAttribute("aria-label", strings.timeLabel);
  const done = wheel.querySelector<HTMLButtonElement>("[data-aia-time-done]");
  if (done) done.textContent = strings.done;
  const value = wheel.querySelector<HTMLElement>("[data-aia-time-value]");
  if (value) value.textContent = formatTime(view.minutes);

  for (const column of TIME_WHEEL_COLUMNS) {
    const el = wheel.querySelector<HTMLElement>(`[data-aia-time-column="${column}"]`);
    if (el) syncColumn(el, column, view.minutes);
  }
}

function syncColumn(el: HTMLElement, column: TimeWheelColumn, minutes: number): void {
  const index = timeWheelIndex(column, minutes);
  for (const row of el.querySelectorAll<HTMLElement>("[data-aia-time-row]")) {
    const selected = Number(row.dataset.aiaIndex) === index;
    row.classList.toggle("magicx-aia-time-wheel-row--selected", selected);
    row.setAttribute("aria-selected", String(selected));
  }
  // Never yank a wheel the user is still turning: their scroll settles into a
  // time of its own, and that render brings the column here anyway.
  const scroll = scrollStateOf(el);
  if (scroll.settle) return;
  const top = index * TIME_WHEEL_ROW_HEIGHT;
  if (Math.abs(el.scrollTop - top) < 1) return;
  scroll.syncedTop = top;
  el.scrollTop = top;
}

function scrollStateOf(el: HTMLElement): ColumnScroll {
  let state = columnScroll.get(el);
  if (!state) {
    state = { syncedTop: null, settle: null };
    columnScroll.set(el, state);
  }
  return state;
}

/** The user scrolled `el`: once it rests, report the row it rests on. */
function onColumnScroll(wheel: HTMLElement, el: HTMLElement, column: TimeWheelColumn): void {
  const scroll = scrollStateOf(el);
  if (scroll.syncedTop != null && Math.abs(el.scrollTop - scroll.syncedTop) < 1) {
    scroll.syncedTop = null;
    return;
  }
  scroll.syncedTop = null;
  if (scroll.settle) clearTimeout(scroll.settle);
  scroll.settle = setTimeout(() => settleColumn(wheel, el, column), SCROLL_SETTLE_MS);
}

function settleColumn(wheel: HTMLElement, el: HTMLElement, column: TimeWheelColumn): void {
  const scroll = scrollStateOf(el);
  if (scroll.settle) clearTimeout(scroll.settle);
  scroll.settle = null;
  const ctx = contexts.get(wheel);
  if (!ctx || !ctx.interactive) return;
  const index = timeWheelIndexFromScroll(column, el.scrollTop);
  if (index === timeWheelIndex(column, ctx.view.minutes)) return;
  ctx.callbacks.onTimeChange(withTimeWheelIndex(column, ctx.view.minutes, index));
}

function buildWheel(): HTMLElement {
  const wheel = document.createElement("div");
  wheel.className = "magicx-aia-time-wheel";
  wheel.setAttribute("data-aia-time-wheel", "");
  wheel.setAttribute("role", "group");

  // The wheels are a pointer surface; keyboard users move the time from the
  // input (ArrowUp / ArrowDown) without leaving it. So the columns are hidden
  // from AT and the time is announced from here instead.
  const value = document.createElement("span");
  value.className = "magicx-aia-time-wheel-value";
  value.setAttribute("data-aia-time-value", "");
  value.setAttribute("aria-live", "polite");

  const columns = document.createElement("div");
  columns.className = "magicx-aia-time-wheel-columns";
  columns.setAttribute("aria-hidden", "true");

  const band = document.createElement("div");
  band.className = "magicx-aia-time-wheel-band";
  columns.appendChild(band);

  for (const column of TIME_WHEEL_COLUMNS) {
    if (column === "minute") {
      const sep = document.createElement("span");
      sep.className = "magicx-aia-time-wheel-separator";
      sep.textContent = ":";
      columns.appendChild(sep);
    }
    columns.appendChild(buildColumn(wheel, column));
  }

  const done = document.createElement("button");
  done.type = "button";
  // Out of the tab order, as the calendar's buttons are: Tab is bound to the
  // dropdown, and Enter in the input already commits a moved wheel.
  done.tabIndex = -1;
  done.className = "magicx-aia-time-wheel-done";
  done.setAttribute("data-aia-time-done", "");
  done.disabled = true;

  wheel.append(value, columns, done);
  return wheel;
}

function buildColumn(wheel: HTMLElement, column: TimeWheelColumn): HTMLElement {
  const el = document.createElement("div");
  el.className = "magicx-aia-time-wheel-column";
  el.setAttribute("data-aia-time-column", column);
  timeWheelRows(column).forEach((row, i) => {
    const r = document.createElement("div");
    r.className = "magicx-aia-time-wheel-row";
    r.setAttribute("data-aia-time-row", "");
    r.dataset.aiaTimeColumn = column;
    r.dataset.aiaIndex = String(i);
    r.textContent = row.label;
    el.appendChild(r);
  });
  // Scroll is not a tap, so a listener here can't cancel one on iOS (the
  // concern delegatedEvents.ts exists for); it can only be heard on the column
  // itself, since scroll events don't bubble.
  el.addEventListener("scroll", () => onColumnScroll(wheel, el, column), { passive: true });
  el.addEventListener("scrollend", () => {
    if (scrollStateOf(el).settle) settleColumn(wheel, el, column);
  });
  return el;
}
