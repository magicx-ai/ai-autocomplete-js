import { describe, expect, it, vi } from "vitest";
import { buildDateOptions } from "../../src/date/dateGrid";
import { createDropdown, destroyDropdown, renderDropdown } from "../../src/render/renderDropdown";
import type { Suggestion, SuggestionOption } from "../../src/shared-types";

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "automation", is_tappable: true, kind: "automation" },
];

const pills: Suggestion[] = [
  { parameter: "task", text: "type", required: true, options: [] },
  { parameter: "goal", text: "goal", required: true, options: [] },
];

function baseState(overrides: Record<string, unknown> = {}) {
  return {
    suggestions: [],
    filteredOptions: options,
    activeIndex: -1,
    isOpen: true,
    isLoading: false,
    listboxId: "lb",
    pills,
    showPills: true,
    showSkipButton: true,
    skipDisabled: false,
    products: [],
    onSelect: vi.fn(),
    onHighlight: vi.fn(),
    onPillClick: vi.fn(),
    onSkip: vi.fn(),
    onProductSelect: vi.fn(),
    onProductFocusChange: vi.fn(),
    ...overrides,
  };
}

describe("renderDropdown — layout primitives", () => {
  it("wraps the pill bar and options grid in an aia-stack", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const stack = dd.querySelector<HTMLElement>(".aia-stack");
    expect(stack).toBeTruthy();
    expect(stack?.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
    expect(stack?.querySelector(".aia-grid")).toBeTruthy();
  });

  it("renders the pill bar as a no-wrap cluster carrying the pillbar hook", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const bar = dd.querySelector<HTMLElement>(".magicx-aia-pill-bar");
    expect(bar?.classList.contains("aia-cluster")).toBe(true);
    expect(bar?.hasAttribute("data-nowrap")).toBe(true);
    expect(bar?.hasAttribute("data-aia-pillbar")).toBe(true);
  });

  it("renders options as a scrollable aia-grid with 250px min / 1fr max cells", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const grid = dd.querySelector<HTMLElement>(".aia-grid");
    expect(grid?.classList.contains("magicx-aia-grid")).toBe(true);
    expect(grid?.hasAttribute("data-scroll")).toBe(true);
    expect(grid?.style.getPropertyValue("--aia-grid-min")).toBe("250px");
    expect(grid?.style.getPropertyValue("--aia-grid-max")).toBe("1fr");
    expect(grid?.querySelectorAll("[data-aia-option]").length).toBe(2);
  });

  // Regression: the grid element is reused across suggestions, so a list the
  // user had scrolled kept its offset when the next parameter's options
  // arrived. The active suggestion's identity drives the reset.
  it("scrolls the grid back to the top when the active suggestion changes", () => {
    const dd = createDropdown("lb");
    const first: Suggestion = { parameter: "task", text: "type", required: true, options };
    const second: Suggestion = { parameter: "goal", text: "goal", required: true, options };

    renderDropdown(dd, baseState({ suggestions: [first] }));
    const grid = dd.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    grid.scrollTop = 37;

    renderDropdown(dd, baseState({ suggestions: [first] }));
    expect(grid.scrollTop).toBe(37);

    renderDropdown(dd, baseState({ suggestions: [second] }));
    expect(grid.scrollTop).toBe(0);
  });

  it("removes the grid but keeps the stack when there are no options", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ filteredOptions: [] }));
    expect(dd.querySelector(".aia-grid")).toBeNull();
    expect(dd.querySelector(".aia-stack")).toBeTruthy();
  });

  it("renders the footer (keyboard hint + branding) as the last stack child", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ isInputEmpty: true }));
    const stack = dd.querySelector<HTMLElement>(".aia-stack");
    const footer = stack?.querySelector<HTMLElement>(".magicx-aia-footer");
    expect(footer).toBeTruthy();
    expect(footer?.hasAttribute("data-aia-footer")).toBe(true);
    expect(stack?.lastElementChild).toBe(footer);
    expect(footer?.querySelector(".magicx-aia-footer-key")?.textContent).toBe("tab");
    expect(footer?.textContent).toContain("to select");
    expect(footer?.textContent).toContain("Powered by Intent-1");
  });

  it('footer reads "tab to select" when the input is empty', () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ isInputEmpty: true }));
    expect(dd.querySelector(".magicx-aia-footer-key")?.textContent?.trim()).toBe("tab");
    expect(dd.querySelector(".magicx-aia-footer-hint")?.textContent?.trim()).toBe("to select");
  });

  it('footer reads "→ to skip" once text is typed', () => {
    // "tab to select" only shows for an empty input — once text is typed the
    // hint reads "→ to skip".
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ isInputEmpty: false }));
    expect(dd.querySelector(".magicx-aia-footer-key")?.textContent?.trim()).toBe("→");
    expect(dd.querySelector(".magicx-aia-footer-hint")?.textContent?.trim()).toBe("to skip");
  });

  it("links the branding to the Intent-1 site in a new tab", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const link = dd.querySelector<HTMLAnchorElement>(".magicx-aia-footer-brand-link");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe(
      `https://magicx.ai/intent-1?utm_source=${window.location.hostname}`,
    );
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noopener");
  });

  it("preserves last content (no footer-only box) when the dropdown closes", () => {
    const dd = createDropdown("lb");
    // Open with pills + options.
    renderDropdown(dd, baseState());
    expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
    expect(dd.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
    expect(dd.querySelector(".aia-grid")).toBeTruthy();

    // Close: e.g. user skips the last pill with → (no pills, no options, idle).
    renderDropdown(dd, baseState({ pills: [], filteredOptions: [], isOpen: false }));
    // Hidden so it fades out…
    expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(false);
    // …but the pills/options the user last saw stay put for the fade instead of
    // collapsing to a footer-only box.
    expect(dd.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
    expect(dd.querySelector(".aia-grid")).toBeTruthy();
  });

  it("keeps the footer last after the grid is created on a later render", () => {
    const dd = createDropdown("lb");
    // First render with no options (loading) — footer present, no grid.
    renderDropdown(dd, baseState({ filteredOptions: [], isLoading: true }));
    // Second render with options — grid is created; footer must stay last.
    renderDropdown(dd, baseState());
    const stack = dd.querySelector<HTMLElement>(".aia-stack");
    expect(stack?.querySelector(".aia-grid")).toBeTruthy();
    expect(stack?.lastElementChild?.classList.contains("magicx-aia-footer")).toBe(true);
  });
});

describe("renderDropdown — product strip", () => {
  const product = {
    id: "p1",
    title: "Merino Runner",
    url: "https://shop.test/p1",
  };

  it("keeps the starting state at full width when See all results is on", () => {
    // Given a hugged panel and an integration with See all on, nothing typed yet
    const dd = createDropdown("lb");
    dd.setAttribute("data-aia-hug", "");
    dd.style.setProperty("--aia-panel-fit-width", "300px");
    // When plain options render without the button (the field is empty)
    renderDropdown(dd, baseState({ fullWidth: true }));
    // Then the panel is marked full width and does not hug
    expect(dd.hasAttribute("data-aia-full-width")).toBe(true);
    expect(dd.hasAttribute("data-aia-hug")).toBe(false);
    expect(dd.style.getPropertyValue("--aia-panel-fit-width")).toBe("");

    renderDropdown(dd, baseState({ fullWidth: false }));
    expect(dd.hasAttribute("data-aia-full-width")).toBe(false);
  });

  it("keeps the full panel width while See all results is shown", () => {
    // Given a panel hugged to its options, the step after a tap still loading
    const dd = createDropdown("lb");
    dd.setAttribute("data-aia-hug", "");
    dd.style.setProperty("--aia-panel-fit-width", "300px");
    // When the See all row is drawn with it
    renderDropdown(dd, baseState({ isLoading: true, onSeeAllResults: vi.fn() }));
    // Then the hug is released, so the button never shows at the hugged width
    expect(dd.hasAttribute("data-aia-hug")).toBe(false);
    expect(dd.style.getPropertyValue("--aia-panel-fit-width")).toBe("");
  });

  it("renders no strip and no layout hook when there are no products", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());

    expect(dd.querySelector(".magicx-aia-products")).toBeNull();
    expect(dd.hasAttribute("data-aia-has-products")).toBe(false);
  });

  it("places the strip below the options grid and above the footer", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ products: [product] }));

    const stack = dd.querySelector<HTMLElement>(".aia-stack");
    const order = Array.from(stack?.children ?? []).map((el) => el.className.split(" ")[0]);
    expect(order).toEqual([
      "magicx-aia-pill-bar",
      "aia-grid",
      "magicx-aia-products",
      "magicx-aia-footer",
    ]);
  });

  // The options grid pulls the next section up over its last row via a
  // negative bottom margin. The attribute is how appearance.css knows to zero
  // that band at its source instead of the strip cancelling it from outside.
  it("marks the dropdown so the footer's overlap band is zeroed", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.hasAttribute("data-aia-has-products")).toBe(true);

    renderDropdown(dd, baseState({ products: [] }));
    expect(dd.hasAttribute("data-aia-has-products")).toBe(false);
  });

  it("keeps the strip under the grid even when the grid is created later", () => {
    const dd = createDropdown("lb");
    // Products land first, with the options still loading (no grid yet).
    renderDropdown(dd, baseState({ filteredOptions: [], isLoading: true, products: [product] }));
    // Then the options arrive and the grid is created.
    renderDropdown(dd, baseState({ products: [product] }));

    const stack = dd.querySelector<HTMLElement>(".aia-stack");
    const order = Array.from(stack?.children ?? []).map((el) => el.className.split(" ")[0]);
    expect(order.indexOf("aia-grid")).toBeLessThan(order.indexOf("magicx-aia-products"));
    expect(stack?.lastElementChild?.classList.contains("magicx-aia-footer")).toBe(true);
  });

  describe("visibility table", () => {
    it("opens with both halves", () => {
      const dd = createDropdown("lb");
      renderDropdown(dd, baseState({ products: [product] }));
      expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
      expect(dd.querySelector(".aia-grid")).toBeTruthy();
      expect(dd.querySelector(".magicx-aia-products")).toBeTruthy();
    });

    it("opens on products alone — strip only, no options grid", () => {
      const dd = createDropdown("lb");
      renderDropdown(
        dd,
        baseState({ filteredOptions: [], pills: [], showPills: false, products: [product] }),
      );

      expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
      expect(dd.querySelector(".aia-grid")).toBeNull();
      expect(dd.querySelector(".magicx-aia-products")).toBeTruthy();
    });

    it("opens on suggestions alone — no strip", () => {
      const dd = createDropdown("lb");
      renderDropdown(dd, baseState({ products: [] }));

      expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
      expect(dd.querySelector(".magicx-aia-products")).toBeNull();
    });

    it("stays closed with neither", () => {
      const dd = createDropdown("lb");
      renderDropdown(
        dd,
        baseState({ filteredOptions: [], pills: [], showPills: false, products: [] }),
      );
      expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(false);
    });

    it("keeps the panel up when option filtering empties the grid but products remain", () => {
      const dd = createDropdown("lb");
      renderDropdown(dd, baseState({ products: [product] }));
      renderDropdown(dd, baseState({ filteredOptions: [], products: [product] }));

      expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
      expect(dd.querySelector(".magicx-aia-products")).toBeTruthy();
    });
  });

  // The closed dropdown keeps its last content so it can fade out — focusable
  // cards inside it would otherwise still answer Tab while invisible.
  // Regression: the attribute was toggled from LIVE state while the closing
  // path deliberately keeps the last-rendered strip on screen for the fade.
  // Removing it mid-fade re-arms the grid's negative margin underneath a strip
  // that is still there, dropping the footer onto it for the transition.
  it("keeps the layout hook while a closing panel still shows the strip", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.hasAttribute("data-aia-has-products")).toBe(true);

    renderDropdown(dd, baseState({ products: [], isOpen: false }));
    // Content is kept for the fade…
    expect(dd.querySelector(".magicx-aia-products")).toBeTruthy();
    // …so the attribute describing that content has to be kept too.
    expect(dd.hasAttribute("data-aia-has-products")).toBe(true);
  });

  it("takes the cards out of the tab order while the panel is closed", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);

    renderDropdown(dd, baseState({ products: [product], isOpen: false }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(-1);

    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);
  });

  it("takes the cards out of the tab order while the next step loads", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);

    renderDropdown(dd, baseState({ products: [product], isLoading: true }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(-1);

    renderDropdown(dd, baseState({ products: [product] }));
    expect(dd.querySelector<HTMLElement>("[data-aia-product]")?.tabIndex).toBe(0);
  });

  it("routes card activation to onProductSelect", () => {
    const dd = createDropdown("lb");
    const onProductSelect = vi.fn();
    renderDropdown(dd, baseState({ products: [product], onProductSelect }));

    dd.querySelector<HTMLElement>("[data-aia-product]")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(onProductSelect).toHaveBeenCalledWith(product);
  });
});

describe("renderDropdown — skip button", () => {
  it("renders the skip button after the pill list, named for the active pill", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const bar = dd.querySelector<HTMLElement>(".magicx-aia-pill-bar");
    const skip = bar?.querySelector<HTMLButtonElement>(".magicx-aia-skip");
    expect(skip).toBeTruthy();
    expect(skip?.hasAttribute("data-aia-skip")).toBe(true);
    expect(skip?.textContent).toBe("skip");
    expect(skip?.getAttribute("aria-label")).toBe("Skip type");
    // Sits after the pill list at the bar's trailing edge.
    expect(bar?.lastElementChild).toBe(skip);
  });

  it("keeps overflowing pills inside a masked scroll wrapper so they can't collide with it", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState());
    const bar = dd.querySelector<HTMLElement>(".magicx-aia-pill-bar");
    const scroll = bar?.querySelector<HTMLElement>(".magicx-aia-pill-scroll");
    // The pill list lives inside the scroller; the skip button is the bar's
    // separate trailing child, outside the masked region.
    expect(scroll?.querySelector(".magicx-aia-pill-list")).toBeTruthy();
    const skip = bar?.querySelector<HTMLElement>(".magicx-aia-skip");
    expect(skip?.parentElement).toBe(bar);
    expect(skip?.previousElementSibling).toBe(scroll);
  });

  it("routes clicks to onSkip", () => {
    const dd = createDropdown("lb");
    const onSkip = vi.fn();
    renderDropdown(dd, baseState({ onSkip }));
    dd.querySelector<HTMLButtonElement>(".magicx-aia-skip")?.click();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("hides it when showSkipButton is false, and removes it on toggle", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ showSkipButton: false }));
    expect(dd.querySelector(".magicx-aia-skip")).toBeNull();

    renderDropdown(dd, baseState({ showSkipButton: true }));
    expect(dd.querySelector(".magicx-aia-skip")).toBeTruthy();

    renderDropdown(dd, baseState({ showSkipButton: false }));
    expect(dd.querySelector(".magicx-aia-skip")).toBeNull();
  });

  it("threads showOptionIcons into the rows, on by default", () => {
    const dd = createDropdown("lb");
    const iconed = [
      {
        text: "email",
        icon: "mail",
        icon_svg:
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M2 12h20" /></svg>',
        is_tappable: true,
        kind: null,
      },
    ];
    renderDropdown(dd, baseState({ filteredOptions: iconed }));
    expect(dd.querySelector(".magicx-aia-option-icon svg")).not.toBeNull();

    renderDropdown(dd, baseState({ filteredOptions: iconed, showOptionIcons: false }));
    expect(dd.querySelector(".magicx-aia-option-icon")).toBeNull();
    expect(dd.querySelector(".magicx-aia-option-text")?.textContent).toBe("email");
  });

  it("threads showOptionImages and showOptionCounts into the rows, on by default", () => {
    const dd = createDropdown("lb");
    const pictured = [
      {
        text: "white",
        image_url: "https://cdn.example/white.jpg",
        item_count: 3,
        is_tappable: true,
        kind: null,
      },
    ];
    renderDropdown(dd, baseState({ filteredOptions: pictured }));
    expect(dd.querySelector(".magicx-aia-option-image img")?.getAttribute("src")).toBe(
      "https://cdn.example/white.jpg",
    );
    expect(dd.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");

    renderDropdown(dd, baseState({ filteredOptions: pictured, showOptionImages: false }));
    expect(dd.querySelector(".magicx-aia-option-image")).toBeNull();
    expect(dd.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");

    renderDropdown(dd, baseState({ filteredOptions: pictured, showOptionCounts: false }));
    expect(dd.querySelector(".magicx-aia-option-image img")).not.toBeNull();
    expect(dd.querySelector(".magicx-aia-option-count")).toBeNull();
    expect(dd.querySelector(".magicx-aia-option-text")?.textContent).toBe("white");
  });

  it("renders a skip-only row when pills display elsewhere (showPills false)", () => {
    const dd = createDropdown("lb");
    const onSkip = vi.fn();
    renderDropdown(dd, baseState({ showPills: false, onSkip }));
    const bar = dd.querySelector<HTMLElement>(".magicx-aia-pill-bar");
    expect(bar).toBeTruthy();
    // The bar holds only the trailing button — no pill content.
    expect(bar?.querySelectorAll("[data-aia-pill]").length).toBe(0);
    const skip = bar?.querySelector<HTMLButtonElement>(".magicx-aia-skip");
    expect(skip).toBeTruthy();
    skip?.click();
    expect(onSkip).toHaveBeenCalledTimes(1);

    // showSkipButton false removes the row entirely in this mode.
    renderDropdown(dd, baseState({ showPills: false, showSkipButton: false }));
    expect(dd.querySelector(".magicx-aia-pill-bar")).toBeNull();
  });

  it("draws no pill wrapper in a skip-only row", () => {
    // React and Angular mount the pill wrapper ([data-aia-pill-scroll]) only
    // with pills to show, and so must vanilla.
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ showPills: false }));
    expect(dd.querySelector(".magicx-aia-skip")).toBeTruthy();
    expect(dd.querySelector("[data-aia-pill-scroll]")).toBeNull();

    // Moving from shown pills to a skip-only row takes the wrapper down too.
    renderDropdown(dd, baseState({}));
    expect(dd.querySelector("[data-aia-pill-scroll] + .magicx-aia-skip")).toBeTruthy();
    renderDropdown(dd, baseState({ showPills: false }));
    expect(dd.querySelector("[data-aia-pill-scroll]")).toBeNull();
    expect(dd.querySelector(".magicx-aia-skip")).toBeTruthy();
  });

  it("hides it while the input is empty (the pristine starting state)", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ isInputEmpty: true }));
    expect(dd.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
    expect(dd.querySelector(".magicx-aia-skip")).toBeNull();

    renderDropdown(dd, baseState({ isInputEmpty: false }));
    expect(dd.querySelector(".magicx-aia-skip")).toBeTruthy();
  });

  it("omits it on the fallback skeleton bar (loading with no cached pills)", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, baseState({ pills: [], isLoading: true }));
    expect(dd.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
    expect(dd.querySelector(".magicx-aia-skip")).toBeNull();
  });

  it("renders disabled while skipDisabled (post-selection window) even though isLoading is suppressed", () => {
    const dd = createDropdown("lb");
    const onSkip = vi.fn();
    renderDropdown(dd, baseState({ skipDisabled: true, onSkip }));
    const skip = dd.querySelector<HTMLButtonElement>(".magicx-aia-skip");
    expect(skip?.disabled).toBe(true);
    skip?.click();
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("disables it while loading with cached pills, matching the pills beside it", () => {
    const dd = createDropdown("lb");
    const onSkip = vi.fn();
    renderDropdown(dd, baseState({ isLoading: true, onSkip }));
    const skip = dd.querySelector<HTMLButtonElement>(".magicx-aia-skip");
    expect(skip?.disabled).toBe(true);
    skip?.click();
    expect(onSkip).not.toHaveBeenCalled();
  });
});

describe("renderDropdown — scroll arrow", () => {
  it("mounts the arrow button on the dropdown itself, outside the section stack", () => {
    const dropdown = createDropdown("lb");
    renderDropdown(dropdown, baseState());
    const button = dropdown.querySelector<HTMLButtonElement>("[data-aia-scroll-arrow]");
    expect(button).not.toBeNull();
    expect(button?.parentElement).toBe(dropdown);
    expect(button?.closest(".aia-stack")).toBeNull();
    expect(button?.getAttribute("aria-label")).toMatch(/scroll/i);
    // Hidden until the controller has something to point at.
    expect(button?.hasAttribute("data-aia-visible")).toBe(false);
  });

  it("creates the button once and keeps it across renders and grid teardown", () => {
    const dropdown = createDropdown("lb");
    renderDropdown(dropdown, baseState());
    const first = dropdown.querySelector("[data-aia-scroll-arrow]");
    renderDropdown(dropdown, baseState({ activeIndex: 1 }));
    renderDropdown(dropdown, baseState({ filteredOptions: [], isLoading: true }));
    renderDropdown(dropdown, baseState());
    expect(dropdown.querySelectorAll("[data-aia-scroll-arrow]").length).toBe(1);
    expect(dropdown.querySelector("[data-aia-scroll-arrow]")).toBe(first);
  });

  it("destroyDropdown releases the controller without throwing, and is idempotent", () => {
    const dropdown = createDropdown("lb");
    renderDropdown(dropdown, baseState());
    expect(() => destroyDropdown(dropdown)).not.toThrow();
    expect(() => destroyDropdown(dropdown)).not.toThrow();
    // A dropdown that never rendered is fine too.
    expect(() => destroyDropdown(createDropdown("lb2"))).not.toThrow();
  });

  it("threads optionsPosition into the rows' entrance order", () => {
    const dropdown = createDropdown("lb");
    renderDropdown(dropdown, baseState({ optionsPosition: "above" }));
    const delays = [...dropdown.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue("--aia-option-enter-delay"),
    );
    expect(delays).toEqual(["40ms", "0ms"]);
  });
});

describe("renderDropdown — datepicker while loading", () => {
  // March of next year: always in the future whatever day the suite runs on.
  const VIEW = { year: new Date().getFullYear() + 1, month: 2 };
  const CELLS = buildDateOptions(VIEW);
  const DATE_PILL: Suggestion = {
    parameter: "end_date",
    text: "end date",
    required: true,
    options: [],
  };
  const dateState = (overrides: Record<string, unknown> = {}) =>
    baseState({
      suggestions: [{ ...DATE_PILL, options: CELLS }],
      filteredOptions: CELLS,
      pills: [DATE_PILL],
      formatType: "date",
      dateView: VIEW,
      ...overrides,
    });

  it("draws the calendar once the request has settled", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, dateState());
    expect(dd.querySelector(".magicx-aia-datepicker")).not.toBeNull();
    expect(dd.querySelector("[data-aia-skeleton-bars]")).toBeNull();
  });

  // Regression: answering the pill before a date pill fires a request, and
  // the date pill becomes active while it is in flight. The pill bar showed
  // skeletons for that window but the body drew a live calendar — the
  // month's cells count as options, so the "loading with no options" fallback
  // never applied to them.
  it("holds the calendar back while loading and shows the fallback skeleton instead", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, dateState({ isLoading: true }));
    expect(dd.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
    expect(dd.querySelector(".magicx-aia-datepicker")).toBeNull();
    // Nor do the cells fall through to the options grid as skeleton rows.
    expect(dd.querySelector(".aia-grid")).toBeNull();
    expect(dd.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("swaps the skeleton for the calendar when the response lands", () => {
    const dd = createDropdown("lb");
    renderDropdown(dd, dateState({ isLoading: true }));
    renderDropdown(dd, dateState());
    expect(dd.querySelector("[data-aia-skeleton-bars]")).toBeNull();
    expect(dd.querySelector(".magicx-aia-datepicker")).not.toBeNull();
  });
});

describe("renderDropdown — fit to the visible viewport", () => {
  // jsdom lays nothing out, so the panel's height and the viewport are
  // stubbed; the controller itself is covered by viewportFit.test.ts.
  it("caps a panel that would run past the viewport, re-deciding on each opening", () => {
    const realInnerHeight = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 300 });
    const dd = createDropdown("lb");
    let height = 600;
    Object.defineProperty(dd, "offsetHeight", { configurable: true, get: () => height });
    try {
      renderDropdown(dd, baseState());
      expect(dd.hasAttribute("data-aia-fit")).toBe(true);
      expect(dd.style.getPropertyValue("--aia-dropdown-fit-height")).toBe("292px");

      renderDropdown(dd, baseState({ isOpen: false }));
      height = 200;
      renderDropdown(dd, baseState());
      expect(dd.hasAttribute("data-aia-fit")).toBe(false);
    } finally {
      destroyDropdown(dd);
      Object.defineProperty(window, "innerHeight", { configurable: true, value: realInnerHeight });
    }
  });
});

describe("multi-select section order", () => {
  it("keeps Done mounted and disabled while the next step loads", () => {
    const dropdown = createDropdown("multi-loading");
    const onMultiSelectCommit = vi.fn();
    const view = { multiSelectView: { picked: ["email"] }, onMultiSelectCommit };
    renderDropdown(dropdown, baseState(view));
    renderDropdown(dropdown, baseState({ ...view, isLoading: true }));
    const done = dropdown.querySelector<HTMLButtonElement>("[data-aia-multi-done]");
    expect(done).toBeTruthy();
    expect(done?.disabled).toBe(true);
    done?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onMultiSelectCommit).not.toHaveBeenCalled();

    renderDropdown(dropdown, baseState(view));
    expect(dropdown.querySelector("[data-aia-multi-done]")).toBe(done);
    destroyDropdown(dropdown);
  });

  it("keeps Done after the options and before the footer across question changes", () => {
    const dropdown = createDropdown("multi-order");
    renderDropdown(dropdown, baseState());
    for (const picked of [[], ["email"]]) {
      renderDropdown(dropdown, baseState({ multiSelectView: { picked } }));
      const grid = dropdown.querySelector(".aia-grid");
      const actions = dropdown.querySelector("[data-aia-multi-actions]");
      expect(grid?.nextElementSibling).toBe(actions);
      expect(actions?.nextElementSibling?.hasAttribute("data-aia-footer")).toBe(true);
    }
    destroyDropdown(dropdown);
  });
});
