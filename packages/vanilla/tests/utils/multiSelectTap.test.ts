import { describe, expect, it } from "vitest";
import {
  isMultiSelectToggleTap,
  MULTI_SELECT_TOGGLE_MIN_PX,
  MULTI_SELECT_TOGGLE_SLOP_PX,
} from "../../src/utils/multiSelectTap";

function box(left: number, right: number): DOMRect {
  return { left, right, top: 0, bottom: 40, width: right - left, height: 40 } as DOMRect;
}
function rowWith(rowBox: DOMRect, checkboxBox: DOMRect, direction = "ltr") {
  const row = document.createElement("div");
  row.style.direction = direction;
  const checkbox = document.createElement("span");
  row.appendChild(checkbox);
  document.body.appendChild(row);
  row.getBoundingClientRect = () => rowBox;
  checkbox.getBoundingClientRect = () => checkboxBox;
  return { row, checkbox };
}

describe("isMultiSelectToggleTap", () => {
  // Row 100..500, checkbox 116..134: the zone ends at the wider of
  // "checkbox + slop" (144) and "row edge + minimum" (144).
  const { row, checkbox } = rowWith(box(100, 500), box(116, 134));
  const edge = Math.max(134 + MULTI_SELECT_TOGGLE_SLOP_PX, 100 + MULTI_SELECT_TOGGLE_MIN_PX);

  it.each([
    ["on the checkbox", 125, true],
    ["in the row padding before the checkbox", 102, true],
    ["just past the checkbox", edge, true],
    ["on the text", edge + 1, false],
    ["at the far end of the row", 499, false],
  ])("a tap %s toggles: %s", (_where, clientX, toggles) => {
    expect(isMultiSelectToggleTap(row, checkbox, { clientX, detail: 1 })).toBe(toggles);
  });

  it("keeps the zone at least the minimum width when the checkbox hugs the edge", () => {
    const tight = rowWith(box(0, 400), box(2, 20));
    expect(
      isMultiSelectToggleTap(tight.row, tight.checkbox, {
        clientX: MULTI_SELECT_TOGGLE_MIN_PX,
        detail: 1,
      }),
    ).toBe(true);
    expect(
      isMultiSelectToggleTap(tight.row, tight.checkbox, {
        clientX: MULTI_SELECT_TOGGLE_MIN_PX + 1,
        detail: 1,
      }),
    ).toBe(false);
  });

  it("mirrors the zone in a right-to-left row", () => {
    const rtl = rowWith(box(100, 500), box(466, 484), "rtl");
    expect(isMultiSelectToggleTap(rtl.row, rtl.checkbox, { clientX: 475, detail: 1 })).toBe(true);
    expect(isMultiSelectToggleTap(rtl.row, rtl.checkbox, { clientX: 498, detail: 1 })).toBe(true);
    expect(isMultiSelectToggleTap(rtl.row, rtl.checkbox, { clientX: 300, detail: 1 })).toBe(false);
  });

  it("toggles on a click with no pointer position (keyboard, assistive tech)", () => {
    expect(isMultiSelectToggleTap(row, checkbox, { clientX: 400, detail: 0 })).toBe(true);
  });

  it("toggles when the row has no checkbox", () => {
    expect(isMultiSelectToggleTap(row, null, { clientX: 400, detail: 1 })).toBe(true);
  });
});
