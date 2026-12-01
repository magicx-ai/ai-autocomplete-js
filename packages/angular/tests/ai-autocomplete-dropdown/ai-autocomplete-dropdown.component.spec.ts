import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";
import { installFetchStub } from "../mocks/fetch";

/**
 * Tests below that need an exact dropdown$ state (empty suggestions, no
 * options, etc.) use a fake controller. The dropdown only reads four things
 * off the controller — `listboxId`, `dropdown$`, and three actions — so a
 * minimal stand-in is enough and removes the flakiness of trying to coax the
 * real core into a specific state.
 */
function makeFakeController(initial: AIAutocompleteDropdownState): {
  controller: AIAutocompleteController;
  dropdown$: BehaviorSubject<AIAutocompleteDropdownState>;
  setActivePill: jest.Mock;
  skipActivePill: jest.Mock;
  selectOption: jest.Mock;
  setActiveDropdownIndex: jest.Mock;
  selectProduct: jest.Mock;
  setFocused: jest.Mock;
} {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(initial);
  const setActivePill = jest.fn();
  const skipActivePill = jest.fn();
  const selectOption = jest.fn();
  const setActiveDropdownIndex = jest.fn();
  const selectProduct = jest.fn();
  const setFocused = jest.fn();
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill,
    skipActivePill,
    selectOption,
    setActiveDropdownIndex,
    selectProduct,
    setFocused,
  } as unknown as AIAutocompleteController;
  return {
    controller,
    dropdown$,
    setActivePill,
    skipActivePill,
    selectOption,
    setActiveDropdownIndex,
    selectProduct,
    setFocused,
  };
}

const TASK_SUGGESTION: Suggestion = {
  parameter: "task",
  text: "type",
  required: true,
  options: [
    { text: "email", is_tappable: true, kind: "email" },
    { text: "automation", is_tappable: true, kind: "automation" },
  ],
};
const GOAL_PILL: Suggestion = {
  parameter: "goal",
  text: "goal",
  required: true,
  options: [],
};

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown
    [controller]="controller"
    [showPills]="showPills"
    [showSkipButton]="showSkipButton"
    [showOptionIcons]="showOptionIcons"
    [showOptionImages]="showOptionImages"
    [showOptionCounts]="showOptionCounts"
    [className]="className"
    [mode]="mode"
  ></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
  showPills = true;
  showSkipButton = true;
  showOptionIcons = true;
  showOptionImages = true;
  showOptionCounts = true;
  className?: string;
  mode?: "light" | "dark" | "auto";
}

describe("AIAutocompleteDropdownComponent", () => {
  let controller: AIAutocompleteController;
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    installFetchStub();
    controller = new AIAutocompleteController({
      apiConfig: {
        apiKey: "test_key",
        endpoint: "https://api.ai-autocomplete.com/api/suggest",
      },
    });
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = controller;
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    await settle();
    fixture.detectChanges();
  });

  afterEach(() => {
    controller.destroy();
    jest.clearAllMocks();
  });

  describe("scroll arrow", () => {
    it("renders the arrow as an overlay on the panel, hidden until there is more to scroll to", () => {
      const listbox = host.querySelector<HTMLElement>("[data-aia-dropdown]");
      const button = listbox?.querySelector<HTMLButtonElement>("[data-aia-scroll-arrow]");
      expect(button).not.toBeNull();
      expect(button?.parentElement).toBe(listbox);
      expect(button?.closest("aia-stack")).toBeNull();
      expect(button?.tabIndex).toBe(-1);
      expect(button?.getAttribute("aria-label")).toMatch(/scroll/i);
      expect(button?.hasAttribute("data-aia-visible")).toBe(false);
    });
  });

  describe("listbox host", () => {
    it("renders a single role=listbox element with data-aia-dropdown", () => {
      const listbox = host.querySelector("[data-aia-dropdown]");
      expect(listbox).not.toBeNull();
      expect(listbox?.getAttribute("role")).toBe("listbox");
    });

    it("uses the controller's listboxId as the host element's id", () => {
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.id).toBe(controller.listboxId);
    });

    // Regression: a dropdown with nothing to scroll let the wheel scroll the
    // page behind it. jsdom has no layout, so nothing in it is scrollable.
    it("keeps a wheel over the dropdown from scrolling the page", () => {
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40 });
      listbox?.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true);
    });

    it("applies the optional className alongside the base class", () => {
      fixture.componentInstance.className = "custom-class";
      fixture.detectChanges();
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia-dropdown")).toBe(true);
      expect(listbox?.classList.contains("custom-class")).toBe(true);
    });
  });

  describe("mode (standalone theming)", () => {
    it("does not self-scope when mode is unset", () => {
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia")).toBe(false);
      expect(listbox?.hasAttribute("data-mode")).toBe(false);
    });

    it("self-scopes (magicx-aia + data-mode) when mode is set", () => {
      fixture.componentInstance.mode = "dark";
      fixture.detectChanges();
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia")).toBe(true);
      expect(listbox?.getAttribute("data-mode")).toBe("dark");
    });
  });

  describe("pillbar rendering", () => {
    it("renders a pillbar when showPills is true and pills are available", () => {
      const pillbar = host.querySelector("[data-aia-pillbar]");
      // After initial load there's at least one actionable pill in the mock.
      expect(pillbar).not.toBeNull();
    });

    it("collapses to a skip-only row when showPills is false, and disappears once skip is off too", async () => {
      fixture.componentInstance.showPills = false;
      // The skip button hides while the input is empty, so type first.
      controller.handleTextChange("x");
      await settle();
      fixture.detectChanges();
      // Pills render elsewhere, but the bar survives as a skip-only row.
      const pillbar = host.querySelector("[data-aia-pillbar]");
      expect(pillbar).not.toBeNull();
      expect(pillbar?.querySelector("aia-pill-list")).toBeNull();
      expect(pillbar?.querySelector(".magicx-aia-skip")).not.toBeNull();

      fixture.componentInstance.showSkipButton = false;
      fixture.detectChanges();
      expect(host.querySelector("[data-aia-pillbar]")).toBeNull();
    });
  });

  describe("option grid rendering", () => {
    it("renders option cells when the active pill has options", () => {
      const options = host.querySelectorAll("[data-aia-option]");
      // Initial mock has 3 options on the `task` pill.
      expect(options.length).toBeGreaterThan(0);
    });

    it("each option's id matches the listboxId-option-INDEX pattern", () => {
      const first = host.querySelector<HTMLDivElement>("[data-aia-option]");
      expect(first?.id).toBe(`${controller.listboxId}-option-0`);
    });
  });

  describe("footer", () => {
    it("renders the keyboard hint and the Intent-1 branding", () => {
      const footer = host.querySelector<HTMLElement>("[data-aia-footer]");
      expect(footer).not.toBeNull();
      expect(footer?.querySelector(".magicx-aia-footer-key")?.textContent?.trim()).toBe("tab");
      // The real controller starts with an empty input → "tab to select".
      expect(footer?.textContent).toContain("to select");
      expect(footer?.textContent).toContain("Powered by Intent-1");
    });

    it("links the branding to the Intent-1 site in a new tab", () => {
      const link = host.querySelector<HTMLAnchorElement>(".magicx-aia-footer-brand-link");
      expect(link?.getAttribute("href")).toBe(
        `https://magicx.ai/intent-1?utm_source=${window.location.hostname}`,
      );
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.getAttribute("rel")).toContain("noopener");
    });
  });

  describe("action forwarding", () => {
    it("clicking a tappable option calls controller.selectOption", () => {
      const selectOption = jest.spyOn(controller, "selectOption");
      const first = host.querySelector<HTMLDivElement>("[data-aia-option]");
      first?.click();
      expect(selectOption).toHaveBeenCalledTimes(1);
    });

    it("hovering an option calls controller.setActiveDropdownIndex", () => {
      const setActive = jest.spyOn(controller, "setActiveDropdownIndex");
      const first = host.querySelector<HTMLDivElement>("[data-aia-option]");
      first?.dispatchEvent(new MouseEvent("mouseenter"));
      expect(setActive).toHaveBeenCalledWith(0);
    });

    // A hover highlight ends with the hover: left lingering, Enter picked an
    // option the pointer was no longer on instead of submitting the search.
    it("leaving an option calls controller.clearHighlight with its index", () => {
      const clear = jest.spyOn(controller, "clearHighlight");
      const second = host.querySelectorAll<HTMLDivElement>("[data-aia-option]")[1];
      second?.dispatchEvent(new MouseEvent("mouseleave"));
      expect(clear).toHaveBeenCalledWith(1);
    });

    it("hovering then leaving an option clears the highlight; leaving another does not", () => {
      const rows = host.querySelectorAll<HTMLDivElement>("[data-aia-option]");
      let active = -2;
      const sub = controller.activeIndex$.subscribe((i) => {
        active = i;
      });
      rows[0]?.dispatchEvent(new MouseEvent("mouseenter"));
      expect(active).toBe(0);
      rows[1]?.dispatchEvent(new MouseEvent("mouseleave"));
      expect(active).toBe(0);
      rows[0]?.dispatchEvent(new MouseEvent("mouseleave"));
      expect(active).toBe(-1);
      sub.unsubscribe();
    });

    it("clicking a pill calls controller.setActivePill", () => {
      const setActivePill = jest.spyOn(controller, "setActivePill");
      const pill = host.querySelector<HTMLButtonElement>("[data-aia-pill]");
      pill?.click();
      expect(setActivePill).toHaveBeenCalledTimes(1);
    });
  });

  describe("visibility", () => {
    it("toggles the visible class when the controller reports isDropdownOpen", async () => {
      // Force isDropdownOpen by toggling focus on (matches the core's gating).
      controller.setFocused(true);
      await settle();
      fixture.detectChanges();
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia-dropdown-visible")).toBe(true);
    });
  });

  describe("with fake controller (exact state combos)", () => {
    function renderWith(
      state: Omit<
        AIAutocompleteDropdownState,
        "isInputEmpty" | "isActivePillSelected" | "optionsPosition" | "products" | "isEditing"
      > &
        Partial<
          Pick<
            AIAutocompleteDropdownState,
            "isInputEmpty" | "isActivePillSelected" | "optionsPosition" | "products" | "isEditing"
          >
        >,
      opts: {
        showPills?: boolean;
        showSkipButton?: boolean;
        showOptionIcons?: boolean;
        showOptionImages?: boolean;
        showOptionCounts?: boolean;
      } = {},
    ): { fakeHost: HTMLElement; fake: ReturnType<typeof makeFakeController> } {
      // Tear down the real-controller fixture from beforeEach so we have a
      // clean module configuration.
      fixture.destroy();
      const fake = makeFakeController({
        isInputEmpty: false,
        isActivePillSelected: false,
        optionsPosition: "below",
        products: [],
        isEditing: false,
        ...state,
      });
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [HostComponent] });
      const fix = TestBed.createComponent(HostComponent);
      fix.componentInstance.controller = fake.controller;
      if (opts.showPills !== undefined) fix.componentInstance.showPills = opts.showPills;
      if (opts.showSkipButton !== undefined) {
        fix.componentInstance.showSkipButton = opts.showSkipButton;
      }
      if (opts.showOptionIcons !== undefined) {
        fix.componentInstance.showOptionIcons = opts.showOptionIcons;
      }
      if (opts.showOptionImages !== undefined) {
        fix.componentInstance.showOptionImages = opts.showOptionImages;
      }
      if (opts.showOptionCounts !== undefined) {
        fix.componentInstance.showOptionCounts = opts.showOptionCounts;
      }
      fix.detectChanges();
      return { fakeHost: fix.nativeElement as HTMLElement, fake };
    }

    describe("option icons", () => {
      const ICON_STATE = {
        suggestions: [
          {
            ...TASK_SUGGESTION,
            options: [
              {
                text: "email",
                icon: "mail",
                icon_svg:
                  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M2 12h20" /></svg>',
                is_tappable: true,
                kind: null,
              },
            ],
          },
        ],
        activeIndex: -1,
        isOpen: true,
        pills: [TASK_SUGGESTION],
        isLoading: false,
      };

      it("draws them by default and hides them when showOptionIcons is false", () => {
        const on = renderWith(ICON_STATE);
        expect(on.fakeHost.querySelector(".aia-suggestion-icon svg")).not.toBeNull();
        const off = renderWith(ICON_STATE, { showOptionIcons: false });
        expect(off.fakeHost.querySelector(".aia-suggestion-icon")).toBeNull();
        expect(off.fakeHost.querySelector(".aia-suggestion-text")?.textContent).toBe("email");
      });
    });

    describe("option pictures and counts", () => {
      const PICTURED_STATE = {
        suggestions: [
          {
            ...TASK_SUGGESTION,
            options: [
              {
                text: "white",
                image_url: "https://cdn.example/white.jpg",
                item_count: 3,
                is_tappable: true,
                kind: null,
              },
            ],
          },
        ],
        activeIndex: -1,
        isOpen: true,
        pills: [TASK_SUGGESTION],
        isLoading: false,
      };

      it("draws them by default and hides each when its input is false", () => {
        const on = renderWith(PICTURED_STATE);
        expect(on.fakeHost.querySelector(".aia-suggestion-image img")?.getAttribute("src")).toBe(
          "https://cdn.example/white.jpg",
        );
        expect(on.fakeHost.querySelector(".aia-suggestion-count")?.textContent).toBe("3");

        const off = renderWith(PICTURED_STATE, {
          showOptionImages: false,
          showOptionCounts: false,
        });
        expect(off.fakeHost.querySelector(".aia-suggestion-image")).toBeNull();
        expect(off.fakeHost.querySelector(".aia-suggestion-count")).toBeNull();
        expect(off.fakeHost.querySelector(".aia-suggestion-text")?.textContent).toBe("white");
      });
    });

    describe("skip button", () => {
      const PILL_STATE = {
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [TASK_SUGGESTION, GOAL_PILL],
        isLoading: false,
      };

      it("renders it in the pillbar, named for the active pill, and routes clicks to the controller", () => {
        const { fakeHost, fake } = renderWith(PILL_STATE);
        const skip = fakeHost.querySelector<HTMLButtonElement>(".magicx-aia-skip");
        expect(skip).not.toBeNull();
        expect(skip?.getAttribute("data-aia-skip")).toBe("");
        expect(skip?.getAttribute("aria-label")).toBe("Skip type");
        skip?.click();
        expect(fake.skipActivePill).toHaveBeenCalledTimes(1);
      });

      it("hides it when showSkipButton is false", () => {
        const { fakeHost } = renderWith(PILL_STATE, { showSkipButton: false });
        expect(fakeHost.querySelector("[data-aia-pillbar]")).not.toBeNull();
        expect(fakeHost.querySelector(".magicx-aia-skip")).toBeNull();
      });

      it("hides it during re-edit (the bar shows an already answered param)", () => {
        const { fakeHost } = renderWith({ ...PILL_STATE, isEditing: true });
        expect(fakeHost.querySelector("[data-aia-pillbar]")).not.toBeNull();
        expect(fakeHost.querySelector(".magicx-aia-skip")).toBeNull();
      });

      it("renders a skip-only row when showPills is false (pills displayed elsewhere)", () => {
        const { fakeHost, fake } = renderWith(PILL_STATE, { showPills: false });
        const bar = fakeHost.querySelector("[data-aia-pillbar]");
        expect(bar).not.toBeNull();
        // No pill content, just the trailing button.
        expect(bar?.querySelector("aia-pill-list")).toBeNull();
        const skip = fakeHost.querySelector<HTMLButtonElement>(".magicx-aia-skip");
        expect(skip).not.toBeNull();
        skip?.click();
        expect(fake.skipActivePill).toHaveBeenCalledTimes(1);
      });

      it("hides it while the input is empty (the pristine starting state)", () => {
        const { fakeHost } = renderWith({ ...PILL_STATE, isInputEmpty: true });
        expect(fakeHost.querySelector("[data-aia-pillbar]")).not.toBeNull();
        expect(fakeHost.querySelector(".magicx-aia-skip")).toBeNull();
      });

      it("omits it on the fallback skeleton bar (loading with no cached pills)", () => {
        const { fakeHost } = renderWith({ ...PILL_STATE, pills: [], isLoading: true });
        expect(fakeHost.querySelector("[data-aia-pillbar]")).not.toBeNull();
        expect(fakeHost.querySelector(".magicx-aia-skip")).toBeNull();
      });

      it("renders disabled during the post-selection window (inSelectionAnimation)", () => {
        const { fakeHost, fake } = renderWith({ ...PILL_STATE, inSelectionAnimation: true });
        const skip = fakeHost.querySelector<HTMLButtonElement>(".magicx-aia-skip");
        expect(skip?.disabled).toBe(true);
        skip?.click();
        expect(fake.skipActivePill).not.toHaveBeenCalled();
      });

      it("disables it while loading with cached pills", () => {
        const { fakeHost, fake } = renderWith({ ...PILL_STATE, isLoading: true });
        const skip = fakeHost.querySelector<HTMLButtonElement>(".magicx-aia-skip");
        expect(skip?.disabled).toBe(true);
        skip?.click();
        expect(fake.skipActivePill).not.toHaveBeenCalled();
      });
    });

    it("does not show visible class when isOpen is false", () => {
      const { fakeHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: false,
        pills: [],
        isLoading: false,
      });
      const listbox = fakeHost.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia-dropdown-visible")).toBe(false);
    });

    it("hides options when suggestions is empty", () => {
      const { fakeHost } = renderWith({
        suggestions: [],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
      });
      expect(fakeHost.textContent).not.toContain("email");
      expect(fakeHost.querySelectorAll("[data-aia-option]").length).toBe(0);
    });

    it("renders listbox with options when open", () => {
      const { fakeHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
      });
      expect(fakeHost.querySelector("[data-aia-dropdown]")?.getAttribute("role")).toBe("listbox");
      expect(fakeHost.textContent).toContain("email");
      expect(fakeHost.textContent).toContain("automation");
    });

    it("reflects the controller's optionsPosition onto the dropdown root", () => {
      const { fakeHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
        optionsPosition: "above",
      });
      const listbox = fakeHost.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.getAttribute("data-options-position")).toBe("above");
    });

    it("footer hint reflects the tab/enter/skip state", () => {
      const key = (h: HTMLElement) =>
        h.querySelector(".magicx-aia-footer-key")?.textContent?.trim();
      const hint = (h: HTMLElement) =>
        h.querySelector(".magicx-aia-footer-hint")?.textContent?.trim();

      // Text typed, nothing highlighted, not tabbed → "→ to skip". "tab to
      // select" no longer shows once the input has any text.
      const { fakeHost: defaultHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
        isInputEmpty: false,
      });
      expect(key(defaultHost)).toBe("→");
      expect(hint(defaultHost)).toBe("to skip");

      // An option is highlighted → "enter to proceed" (takes priority).
      const { fakeHost: highlightedHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: 0,
        isOpen: true,
        pills: [],
        isLoading: false,
      });
      expect(key(highlightedHost)).toBe("enter");
      expect(hint(highlightedHost)).toBe("to proceed");

      // Text typed, nothing currently highlighted → "→ to skip".
      const { fakeHost: skipHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
        isInputEmpty: false,
      });
      expect(key(skipHost)).toBe("→");
      expect(hint(skipHost)).toBe("to skip");

      // Empty input → "tab to select".
      const { fakeHost: emptyHost } = renderWith({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
        isInputEmpty: true,
      });
      expect(key(emptyHost)).toBe("tab");
      expect(hint(emptyHost)).toBe("to select");
    });

    it("becomes visible with only pills and no options", () => {
      const { fakeHost } = renderWith({
        suggestions: [],
        activeIndex: -1,
        isOpen: true,
        pills: [TASK_SUGGESTION, GOAL_PILL],
        isLoading: false,
      });
      const listbox = fakeHost.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      expect(listbox?.classList.contains("magicx-aia-dropdown-visible")).toBe(true);
    });

    it("keeps the last content (no footer-only box) while closing", () => {
      fixture.destroy();
      const fake = makeFakeController({
        suggestions: [TASK_SUGGESTION],
        activeIndex: -1,
        isOpen: true,
        pills: [],
        isLoading: false,
        isInputEmpty: false,
        isActivePillSelected: false,
        optionsPosition: "below",
        products: [],
        isEditing: false,
      });
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [HostComponent] });
      const fix = TestBed.createComponent(HostComponent);
      fix.componentInstance.controller = fake.controller;
      fix.detectChanges();
      const host = fix.nativeElement as HTMLElement;
      expect(host.textContent).toContain("email");

      // Close: state empties (e.g. skipping the last pill with →).
      fake.dropdown$.next({
        suggestions: [],
        activeIndex: -1,
        isOpen: false,
        pills: [],
        isLoading: false,
        isInputEmpty: false,
        isActivePillSelected: false,
        optionsPosition: "below",
        products: [],
        isEditing: false,
      });
      fix.detectChanges();
      const listbox = host.querySelector<HTMLDivElement>("[data-aia-dropdown]");
      // Hidden so it fades out, but the options the user last saw stay put for
      // the fade instead of collapsing to a footer-only box.
      expect(listbox?.classList.contains("magicx-aia-dropdown-visible")).toBe(false);
      expect(host.textContent).toContain("email");
      expect(host.textContent).toContain("automation");
    });

    it("renders pills by default (showPills defaults to true)", () => {
      const { fakeHost } = renderWith({
        suggestions: [],
        activeIndex: -1,
        isOpen: true,
        pills: [TASK_SUGGESTION, GOAL_PILL],
        isLoading: false,
      });
      // Default `showPills = true` on the host component reflects the
      // component's own default — pills should render.
      expect(fakeHost.querySelector("[data-aia-pillbar]")).not.toBeNull();
      expect(fakeHost.textContent).toContain("type");
      expect(fakeHost.textContent).toContain("goal");
    });

    describe("fit to the visible viewport", () => {
      // jsdom lays nothing out: the panel's height and the viewport are
      // stubbed. The layout data-aia-fit switches on is pinned in the core's
      // viewportFitStyles test and was checked in Chromium.
      const realInnerHeight = window.innerHeight;

      beforeEach(() => {
        Object.defineProperty(window, "innerHeight", { configurable: true, value: 300 });
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
          configurable: true,
          get(this: HTMLElement) {
            return this.hasAttribute("data-aia-dropdown") ? 600 : 0;
          },
        });
      });

      afterEach(() => {
        Object.defineProperty(window, "innerHeight", {
          configurable: true,
          value: realInnerHeight,
        });
        Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
      });

      it("caps an open panel that would run past the viewport", () => {
        const { fakeHost } = renderWith({
          suggestions: [TASK_SUGGESTION],
          activeIndex: -1,
          isOpen: true,
          pills: [TASK_SUGGESTION],
          isLoading: false,
        });
        const listbox = fakeHost.querySelector<HTMLElement>("[data-aia-dropdown]");
        expect(listbox?.hasAttribute("data-aia-fit")).toBe(true);
        expect(listbox?.style.getPropertyValue("--aia-dropdown-fit-height")).toBe("292px");
      });

      it("leaves a closed panel alone", () => {
        const { fakeHost } = renderWith({
          suggestions: [TASK_SUGGESTION],
          activeIndex: -1,
          isOpen: false,
          pills: [TASK_SUGGESTION],
          isLoading: false,
        });
        const listbox = fakeHost.querySelector<HTMLElement>("[data-aia-dropdown]");
        expect(listbox?.hasAttribute("data-aia-fit")).toBe(false);
      });
    });
  });
});
