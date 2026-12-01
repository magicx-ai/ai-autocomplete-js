/** How far past the checkbox's inner edge a tap still counts as "on the checkbox". */
export const MULTI_SELECT_TOGGLE_SLOP_PX = 10;
/** The checkbox zone is never narrower than this, measured from the row's leading edge. */
export const MULTI_SELECT_TOGGLE_MIN_PX = 44;

/** Passed with an option pick to say how it was made. */
export interface SelectOptionOptions {
  /**
   * In a multi_select question: answer now with this option (plus any already
   * ticked) instead of only ticking it and waiting for Done. Ignored elsewhere.
   */
  commit?: boolean;
  /**
   * The pick comes from the keyboard, not from a tap. The field then keeps
   * focus on a touch device, where a tapped pick blurs it to put the keyboard
   * away (see `focusInputOnSelect`). A pick made while a key press or a
   * pointer-less click is being handled is read this way without the hint;
   * pass it for one made later (after a timer or a request).
   */
  fromKeyboard?: boolean;
}

/**
 * Whether a click on a multi_select row landed in its checkbox zone.
 *
 * A row has two halves. The leading strip, from the row's edge to just past
 * the checkbox, ticks or unticks the option and leaves the question open for
 * more ticks and Done. The rest of the row (icon, text, the space after it)
 * answers the question on the spot. A click with no pointer position (a key
 * press or assistive technology activating the row) always ticks: it has no
 * "where", and ticking is the choice that can be undone.
 */
export function isMultiSelectToggleTap(
  row: Element,
  checkbox: Element | null,
  event: { clientX: number; detail?: number },
): boolean {
  if (!checkbox || event.detail === 0) return true;
  const rowBox = row.getBoundingClientRect();
  const box = checkbox.getBoundingClientRect();
  const rtl = row.ownerDocument.defaultView?.getComputedStyle(row).direction === "rtl";
  if (rtl) {
    const edge = Math.min(
      box.left - MULTI_SELECT_TOGGLE_SLOP_PX,
      rowBox.right - MULTI_SELECT_TOGGLE_MIN_PX,
    );
    return event.clientX >= edge;
  }
  const edge = Math.max(
    box.right + MULTI_SELECT_TOGGLE_SLOP_PX,
    rowBox.left + MULTI_SELECT_TOGGLE_MIN_PX,
  );
  return event.clientX <= edge;
}
