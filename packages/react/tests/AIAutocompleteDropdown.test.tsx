import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const suggestions = [
  {
    parameter: "task",
    text: "type",
    required: true,
    options: [
      { text: "email", is_tappable: true, kind: "email" as const },
      { text: "automation", is_tappable: true, kind: "automation" as const },
    ],
  },
];

const pills = [
  { parameter: "task", text: "type", required: true, options: [] },
  { parameter: "goal", text: "goal", required: true, options: [] },
];

describe("AIAutocompleteDropdown", () => {
  // Regression: a dropdown with nothing to scroll let the wheel scroll the
  // page behind it. jsdom has no layout, so nothing in it is scrollable.
  it("keeps a wheel over the dropdown from scrolling the page", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 40 });
    screen.getByText("email").dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it("heads traditional autocomplete options with 'Keep typing' and offers no skip", () => {
    const traditionalAutocomplete = {
      parameter: "",
      text: "",
      required: false,
      type: { kind: "traditional_autocomplete" as const },
      options: [{ text: "chocolate", parameter: "flavor", is_tappable: true, kind: null }],
    };
    const { container } = render(
      <AIAutocompleteDropdown
        suggestions={[traditionalAutocomplete]}
        pills={[traditionalAutocomplete]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        onSkip={vi.fn()}
        isInputEmpty={false}
        isOpen={true}
        id="dropdown"
      />,
    );
    const header = screen.getByText("Keep typing").closest("[data-aia-pill]");
    expect(header?.getAttribute("data-aia-smart-suggestion")).toBe("header");
    expect(header?.querySelector(".magicx-aia-smart-suggestion-sparkle svg")).not.toBeNull();
    // A selector, not a role query: naming every button walks the header's new
    // spans through jsdom's computed style, which cannot parse the reset's `revert`.
    expect(container.querySelector("[data-aia-skip]")).toBeNull();
  });

  it("draws a question the server marks with the Smart Suggestion look, still skippable", () => {
    const curated = {
      parameter: "starting_state",
      text: "Smart Suggestion",
      required: true,
      smart_suggestion: true,
      options: [{ text: "Chips", parameter: "subcategory", is_tappable: true, kind: null }],
    };
    const { container } = render(
      <AIAutocompleteDropdown
        suggestions={[curated]}
        pills={[curated]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        onSkip={vi.fn()}
        isInputEmpty={false}
        isOpen={true}
        id="dropdown"
      />,
    );
    const pill = container.querySelector("[data-aia-pill]");
    expect(pill?.getAttribute("data-aia-smart-suggestion")).toBe("");
    expect(pill?.querySelector(".magicx-aia-smart-suggestion-text")?.textContent).toBe(
      "Smart Suggestion",
    );
    expect(pill?.querySelector(".magicx-aia-smart-suggestion-sparkle svg")).not.toBeNull();
    expect(container.querySelector("[data-aia-skip]")).not.toBeNull();
  });

  it("does not show visible class when isOpen is false", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={false}
        id="dropdown"
      />,
    );
    // Closed, the panel is visibility: hidden (no invisible hit box), which
    // takes it out of the accessibility tree too.
    const listbox = screen.getByRole("listbox", { hidden: true });
    expect(listbox.className).not.toContain("visible");
  });

  it("hides options when suggestions is empty", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    expect(screen.queryByText("email")).toBeNull();
  });

  it("renders listbox with options when open", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getByText("email")).toBeInTheDocument();
    expect(screen.getByText("automation")).toBeInTheDocument();
  });

  it("drives the footer hint from activeIndex and isInputEmpty", () => {
    const { rerender } = render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        isInputEmpty
      />,
    );
    // Empty input, nothing highlighted → "tab to select".
    expect(screen.getByText("tab")).toBeInTheDocument();
    expect(screen.getByText("to select")).toBeInTheDocument();

    // An option is highlighted → "enter to proceed" (takes priority).
    rerender(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={0}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    expect(screen.getByText("enter")).toBeInTheDocument();
    expect(screen.getByText("to proceed")).toBeInTheDocument();

    // Text typed, nothing currently highlighted → "→ to skip".
    rerender(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        isInputEmpty={false}
      />,
    );
    expect(screen.getByText("→")).toBeInTheDocument();
    expect(screen.getByText("to skip")).toBeInTheDocument();
  });

  it("has correct id attribute", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="my-dropdown"
      />,
    );
    expect(screen.getByRole("listbox")).toHaveAttribute("id", "my-dropdown");
  });

  it("renders pills when showPills is true and pills are provided", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        showPills={true}
      />,
    );
    expect(screen.getByText("type")).toBeInTheDocument();
    expect(screen.getByText("goal")).toBeInTheDocument();
  });

  it("does not render pills when showPills is false", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        showPills={false}
      />,
    );
    expect(screen.queryByText("type")).toBeNull();
    expect(screen.queryByText("goal")).toBeNull();
  });

  it("calls onPillClick when a pill is clicked", () => {
    const onPillClick = vi.fn();
    render(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={onPillClick}
        isOpen={true}
        id="dropdown"
        pills={pills}
        showPills={true}
      />,
    );
    fireEvent.click(screen.getByText("goal"));
    expect(onPillClick).toHaveBeenCalledWith(1);
  });

  it("becomes visible with only pills and no options", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        showPills={true}
      />,
    );
    const listbox = screen.getByRole("listbox");
    expect(listbox.className).toContain("visible");
  });

  it("keeps the last content (no footer-only box) while closing", () => {
    const { rerender } = render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
      />,
    );
    expect(screen.getByText("email")).toBeInTheDocument();

    // Close: state empties (e.g. skipping the last pill with →).
    rerender(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={false}
        id="dropdown"
        pills={[]}
      />,
    );
    const listbox = screen.getByRole("listbox", { hidden: true });
    // Hidden so it fades out, but the options the user last saw stay put for the
    // fade instead of collapsing to a footer-only box.
    expect(listbox.className).not.toContain("visible");
    expect(screen.getByText("email")).toBeInTheDocument();
    expect(screen.getByText("automation")).toBeInTheDocument();
  });

  it("renders pills by default when pills and onPillClick are provided (showPills defaults to true)", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onPillClick={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
      />,
    );
    expect(screen.getByText("type")).toBeInTheDocument();
  });

  it("does not self-scope when mode is unset (inherits from an ancestor)", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    const listbox = screen.getByRole("listbox");
    expect(listbox.className).not.toContain("magicx-aia");
    expect(listbox).not.toHaveAttribute("data-mode");
  });

  it("self-scopes (magicx-aia + data-mode) when mode is set", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        mode="dark"
      />,
    );
    const listbox = screen.getByRole("listbox");
    expect(listbox.className).toContain("magicx-aia");
    expect(listbox).toHaveAttribute("data-mode", "dark");
  });
});

describe("AIAutocompleteDropdown — skip button", () => {
  it("renders the skip button in the pill bar, named for the active pill, and routes clicks to onSkip", () => {
    const onSkip = vi.fn();
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={onSkip}
      />,
    );
    const skip = screen.getByRole("button", { name: "Skip type" });
    expect(skip).toHaveAttribute("data-aia-skip");
    fireEvent.click(skip);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("hides option icons when showOptionIcons is false", () => {
    const iconed = [
      {
        ...suggestions[0],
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
    ];
    const { rerender } = render(
      <AIAutocompleteDropdown
        suggestions={iconed}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    expect(screen.getByRole("option").querySelector("svg")).not.toBeNull();
    rerender(
      <AIAutocompleteDropdown
        suggestions={iconed}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        showOptionIcons={false}
      />,
    );
    expect(screen.getByRole("option").querySelector("svg")).toBeNull();
  });

  it("hides option pictures and counts when showOptionImages / showOptionCounts are false", () => {
    const pictured = [
      {
        ...suggestions[0],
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
    ];
    const { rerender } = render(
      <AIAutocompleteDropdown
        suggestions={pictured}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    const row = screen.getByRole("option");
    expect(row.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/white.jpg");
    expect(row.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");
    rerender(
      <AIAutocompleteDropdown
        suggestions={pictured}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        showOptionImages={false}
        showOptionCounts={false}
      />,
    );
    expect(screen.getByRole("option").querySelector("img")).toBeNull();
    expect(screen.getByRole("option").querySelector(".magicx-aia-option-count")).toBeNull();
    expect(screen.getByRole("option").textContent).toBe("white");
  });

  it("hides the skip button when showSkipButton is false", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={vi.fn()}
        showSkipButton={false}
      />,
    );
    expect(screen.queryByText("skip")).toBeNull();
  });

  it("omits the skip button when onSkip is not wired (Tier 2 without skip support)", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
      />,
    );
    expect(screen.queryByText("skip")).toBeNull();
  });

  it("renders a skip-only row when showPills is false (pills displayed elsewhere)", () => {
    const onSkip = vi.fn();
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={onSkip}
        showPills={false}
      />,
    );
    // No pill content, just the trailing button.
    expect(screen.queryByText("type")).toBeNull();
    const skip = screen.getByRole("button", { name: "Skip type" });
    fireEvent.click(skip);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("hides the skip button while the input is empty (the pristine starting state)", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={vi.fn()}
        isInputEmpty
      />,
    );
    expect(screen.queryByText("skip")).toBeNull();
  });

  it("omits the skip button on the fallback skeleton bar (loading with no cached pills)", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={[]}
        onPillClick={vi.fn()}
        onSkip={vi.fn()}
        isLoading
      />,
    );
    expect(screen.queryByText("skip")).toBeNull();
  });

  it("renders the skip button disabled while skipDisabled (post-selection window)", () => {
    const onSkip = vi.fn();
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={onSkip}
        skipDisabled
      />,
    );
    const skip = screen.getByRole("button", { name: "Skip type" });
    expect(skip).toBeDisabled();
    fireEvent.click(skip);
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("disables the skip button while loading with cached pills", () => {
    const onSkip = vi.fn();
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
        pills={pills}
        onPillClick={vi.fn()}
        onSkip={onSkip}
        isLoading
      />,
    );
    const skip = screen.getByRole("button", { name: "Skip type" });
    expect(skip).toBeDisabled();
    fireEvent.click(skip);
    expect(onSkip).not.toHaveBeenCalled();
  });
});

describe("AIAutocompleteDropdown — scroll arrow", () => {
  it("renders the arrow as an overlay on the panel, hidden until there is more to scroll to", () => {
    render(
      <AIAutocompleteDropdown
        suggestions={suggestions}
        activeIndex={-1}
        onSelect={vi.fn()}
        isOpen={true}
        id="dropdown"
      />,
    );
    const listbox = screen.getByRole("listbox");
    const button = listbox.querySelector<HTMLButtonElement>("[data-aia-scroll-arrow]");
    expect(button).not.toBeNull();
    expect(button?.parentElement).toBe(listbox);
    expect(button?.closest(".aia-stack")).toBeNull();
    expect(button?.tabIndex).toBe(-1);
    expect(button?.getAttribute("aria-label")).toMatch(/scroll/i);
    expect(button?.hasAttribute("data-aia-visible")).toBe(false);
  });

  it("shows the arrow once the list overflows and the rows have settled", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <AIAutocompleteDropdown
          suggestions={suggestions}
          activeIndex={-1}
          onSelect={vi.fn()}
          isOpen={true}
          id="dropdown"
        />,
      );
      const grid = container.querySelector<HTMLElement>(".aia-grid[data-scroll]");
      if (!grid) throw new Error("grid not rendered");
      Object.defineProperty(grid, "scrollHeight", { configurable: true, get: () => 364 });
      Object.defineProperty(grid, "clientHeight", { configurable: true, get: () => 179 });
      const button = container.querySelector<HTMLButtonElement>("[data-aia-scroll-arrow]");
      expect(button?.hasAttribute("data-aia-visible")).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(button?.hasAttribute("data-aia-visible")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AIAutocompleteDropdown — fit to the visible viewport", () => {
  // jsdom lays nothing out: the panel's height and the viewport are stubbed.
  // The layout data-aia-fit switches on is pinned in the core's
  // viewportFitStyles test and was checked in Chromium.
  const realInnerHeight = window.innerHeight;
  let panelHeight = 600;

  beforeEach(() => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 300 });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-aia-dropdown") ? panelHeight : 0;
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: realInnerHeight });
    Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
    panelHeight = 600;
  });

  const dropdown = (isOpen: boolean) => (
    <AIAutocompleteDropdown
      suggestions={suggestions}
      activeIndex={-1}
      onSelect={vi.fn()}
      isOpen={isOpen}
      id="dropdown"
    />
  );

  it("caps a panel that would run past the viewport, and decides afresh on the next opening", () => {
    const { rerender } = render(dropdown(true));
    const listbox = screen.getByRole("listbox");
    expect(listbox.hasAttribute("data-aia-fit")).toBe(true);
    expect(listbox.style.getPropertyValue("--aia-dropdown-fit-height")).toBe("292px");

    rerender(dropdown(false));
    panelHeight = 200;
    rerender(dropdown(true));
    expect(listbox.hasAttribute("data-aia-fit")).toBe(false);
  });
});
