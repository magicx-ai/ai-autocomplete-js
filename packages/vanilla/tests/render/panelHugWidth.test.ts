import { afterEach, describe, expect, it, vi } from "vitest";
import { PANEL_GHOST_CLASS } from "../../src/render/ghost";
import {
  fitPanelToOptions,
  PANEL_FIT_VAR,
  PANEL_HUG_ATTR,
  syncPanelHug,
} from "../../src/render/panelHugWidth";

function hugged(): HTMLElement {
  const dropdown = document.createElement("div");
  dropdown.setAttribute("data-aia-dropdown", "");
  dropdown.setAttribute(PANEL_HUG_ATTR, "");
  dropdown.style.setProperty(PANEL_FIT_VAR, "300px");
  return dropdown;
}

describe("syncPanelHug", () => {
  it("keeps the hug when only the crossfade ghost holds a full-width section", () => {
    // Given live loading options and a ghost of a datepicker question
    const dropdown = hugged();
    dropdown.innerHTML = `<div class="aia-grid"><div data-aia-option data-aia-loading></div></div><div class="${PANEL_GHOST_CLASS}"><div data-aia-datepicker></div></div>`;
    // When the hug is synced
    syncPanelHug(dropdown);
    // Then the live options still decide it, and the last width is kept
    expect(dropdown.hasAttribute(PANEL_HUG_ATTR)).toBe(true);
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("300px");
  });

  it("releases the hug when the live panel holds a full-width section", () => {
    const dropdown = hugged();
    dropdown.innerHTML = `<div class="aia-grid"><div data-aia-option></div></div><div data-aia-datepicker></div>`;
    syncPanelHug(dropdown);
    expect(dropdown.hasAttribute(PANEL_HUG_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("");
  });
});

describe("syncPanelHug with See all results", () => {
  it("never hugs a panel marked full width, even with plain options", () => {
    // Given plain options in a panel whose integration turned on See all
    const dropdown = hugged();
    dropdown.setAttribute("data-aia-full-width", "");
    dropdown.innerHTML = `<div class="aia-grid"><div data-aia-option></div></div>`;
    // When the hug is synced
    syncPanelHug(dropdown);
    // Then it keeps the full width, so tapping into the next step changes no width
    expect(dropdown.hasAttribute(PANEL_HUG_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("");
  });

  it("releases the hug while the full-width See all row is live, loading included", () => {
    // Given hugged loading options (the step after a tap) and the See all row
    const dropdown = hugged();
    dropdown.innerHTML = `<div class="aia-grid"><div data-aia-option data-aia-loading></div></div><div data-aia-see-all><button data-aia-see-all-button></button></div>`;
    // When the hug is synced
    syncPanelHug(dropdown);
    // Then the panel takes its full width, so the button is never drawn narrow
    expect(dropdown.hasAttribute(PANEL_HUG_ATTR)).toBe(false);
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("");
  });
});

describe("fitPanelToOptions", () => {
  // jsdom has no layout: each element reports the width in its data-w.
  const widthOf = (el: HTMLElement) => Number(el.dataset.w ?? 0);
  const panel = () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return widthOf(this);
    });
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return widthOf(this);
    });
    const dropdown = document.createElement("div");
    dropdown.setAttribute("data-aia-dropdown", "");
    dropdown.dataset.w = "600";
    dropdown.innerHTML = `<div data-aia-pillbar><div data-aia-pill-scroll data-w="300"></div><button data-aia-skip data-w="30"></button></div><div class="aia-grid"><div data-aia-option data-w="40"></div><div data-aia-option data-w="40"></div></div>`;
    document.body.appendChild(dropdown);
    return dropdown;
  };
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("is never narrower than the header's label and skip", () => {
    // Given short options under a long question
    const dropdown = panel();
    // When the panel is fitted
    fitPanelToOptions(dropdown, dropdown, { eligible: true, loading: false });
    // Then it is as wide as the whole header row, not the options (40 + 36)
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("330px");
    expect(dropdown.hasAttribute(PANEL_HUG_ATTR)).toBe(true);
  });

  it("reuses the last fit while the rows, columns and header are unchanged", () => {
    const dropdown = panel();
    fitPanelToOptions(dropdown, dropdown, { eligible: true, loading: false });
    const clone = vi.spyOn(HTMLElement.prototype, "cloneNode");
    // A re-render with the same content (a highlight move) does not clone
    fitPanelToOptions(dropdown, dropdown, { eligible: true, loading: false });
    expect(clone).not.toHaveBeenCalled();
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("330px");
    // New options do
    dropdown.querySelector("[data-aia-option]")!.textContent = "a much longer option";
    fitPanelToOptions(dropdown, dropdown, { eligible: true, loading: false });
    expect(clone).toHaveBeenCalled();
  });

  it("does not measure on a phone, where the hug never applies", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const dropdown = panel();
    dropdown.style.setProperty(PANEL_FIT_VAR, "300px");
    const clone = vi.spyOn(HTMLElement.prototype, "cloneNode");
    fitPanelToOptions(dropdown, dropdown, { eligible: true, loading: false });
    expect(clone).not.toHaveBeenCalled();
    expect(dropdown.style.getPropertyValue(PANEL_FIT_VAR)).toBe("");
  });
});
