import {
  computeOptionsGridLayout,
  optionsGridTemplateColumns,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SuggestionGrid } from "../../src/components/SuggestionGrid";
import type { SuggestionOption } from "../../src/types";

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "automation", is_tappable: true, kind: "automation" },
  { text: "insight", is_tappable: true, kind: "insight" },
];

function renderGrid(activeIndex = -1, listboxId = "test-listbox") {
  return render(
    <SuggestionGrid
      options={options}
      activeIndex={activeIndex}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      listboxId={listboxId}
    />,
  );
}

describe("SuggestionGrid", () => {
  it("renders all options", () => {
    renderGrid();
    expect(screen.getByText("email")).toBeInTheDocument();
    expect(screen.getByText("automation")).toBeInTheDocument();
    expect(screen.getByText("insight")).toBeInTheDocument();
  });

  it("renders one option element per option", () => {
    renderGrid();
    expect(screen.getAllByRole("option")).toHaveLength(options.length);
  });

  it("marks the active option as selected", () => {
    renderGrid(1);
    const opts = screen.getAllByRole("option");
    expect(opts[1]).toHaveAttribute("aria-selected", "true");
    expect(opts[0]).toHaveAttribute("aria-selected", "false");
  });

  it("scopes each option id to the listboxId", () => {
    renderGrid(-1, "lb");
    expect(screen.getByText("email").closest("[data-aia-option]")?.id).toBe("lb-option-0");
  });

  it("passes groupKey through to the grid's scroll reset", () => {
    const { container, rerender } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="play_style"
      />,
    );
    const grid = container.querySelector(".aia-grid") as HTMLElement;
    grid.scrollTop = 44;

    rerender(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="sharing"
      />,
    );
    expect(grid.scrollTop).toBe(0);
  });
});

/**
 * The rows/columns policy lives in the core (`computeOptionsGridLayout`) and is
 * asserted there, so React can't drift onto its own. This checks the React grid
 * applies the core's answer for the option count it was given.
 */
describe("SuggestionGrid — applies the shared options-grid policy", () => {
  const makeOptions = (n: number): SuggestionOption[] =>
    Array.from({ length: n }, (_, i) => ({ text: `opt-${i}`, is_tappable: true, kind: null }));

  it.each([1, 4, 5, 6, 7])("%i options", (count) => {
    const { container } = render(
      <SuggestionGrid
        options={makeOptions(count)}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
      />,
    );
    const grid = container.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    // jsdom's matchMedia stub reports no match, i.e. the web viewport.
    const { cols, maxHeight } = computeOptionsGridLayout(count, false);
    expect(grid.style.gridTemplateColumns).toBe(optionsGridTemplateColumns(cols));
    expect(grid.style.getPropertyValue("--aia-grid-max-height")).toBe(maxHeight);
  });

  // --aia-option-peek: the grid's cap carries the consumer's peek only when
  // the list scrolls, so a list where every option fits is capped as before.
  it.each([
    [4, "calc(4 * var(--aia-option-row-height, 37px) + "],
    [7, "calc((4 + max(0, var(--aia-option-peek, 0))) * var(--aia-option-row-height, 37px) + "],
  ])("%i options: the cap on the grid element", (count, start) => {
    const { container } = render(
      <SuggestionGrid
        options={makeOptions(count)}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
      />,
    );
    const cap = container
      .querySelector<HTMLElement>(".aia-grid")
      ?.style.getPropertyValue("--aia-grid-max-height");
    expect(cap).toBe(
      `${start}var(--aia-grid-scroll-top, 0px) + var(--aia-grid-scroll-bottom, 0px))`,
    );
  });
});

describe("SuggestionGrid — entrance choreography", () => {
  const delaysOf = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue("--aia-option-enter-delay"),
    );

  it("stamps each row's start delay from the input's side outward", () => {
    const { container } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="g1"
      />,
    );
    expect(delaysOf(container)).toEqual(["0ms", "40ms", "80ms"]);
  });

  it("reverses the order when the dropdown opens above the input", () => {
    const { container } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="g1"
        optionsPosition="above"
      />,
    );
    expect(delaysOf(container)).toEqual(["80ms", "40ms", "0ms"]);
  });

  it("gives skeleton rows no stagger", () => {
    const { container } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        loading
      />,
    );
    expect(delaysOf(container)).toEqual(["0ms", "0ms", "0ms"]);
  });

  it("marks the grid with the group it shows", () => {
    const { container } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="task type"
      />,
    );
    expect(container.querySelector<HTMLElement>(".aia-grid")?.dataset.aiaGroup).toBe("task type");
  });

  it("remounts the rows for a new group, and keeps them across re-renders of the same group", () => {
    const { container, rerender } = render(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="g1"
      />,
    );
    const first = container.querySelector("[data-aia-option]");
    rerender(
      <SuggestionGrid
        options={options}
        activeIndex={1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="g1"
      />,
    );
    expect(container.querySelector("[data-aia-option]")).toBe(first);
    rerender(
      <SuggestionGrid
        options={options}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="g2"
      />,
    );
    expect(container.querySelector("[data-aia-option]")).not.toBe(first);
  });
});

describe("SuggestionGrid — icons and pictures are all-or-nothing", () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h2" /></svg>';
  const iconed: SuggestionOption = { text: "a", icon_svg: svg, is_tappable: true, kind: null };
  const pictured: SuggestionOption = {
    text: "b",
    image_url: "https://cdn.example/b.jpg",
    is_tappable: true,
    kind: null,
  };
  const bare: SuggestionOption = { text: "c", is_tappable: true, kind: null };
  const grid = (opts: SuggestionOption[]) => (
    <SuggestionGrid
      options={opts}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      listboxId="lb"
    />
  );
  const visuals = (container: HTMLElement) =>
    container.querySelectorAll(".magicx-aia-option-icon, .magicx-aia-option-image").length;

  it("draws every row's icon or picture when every option has one", () => {
    const { container } = render(grid([iconed, pictured]));
    expect(visuals(container)).toBe(2);
  });

  it("draws none when one option has neither", () => {
    const { container } = render(grid([iconed, pictured, bare]));
    expect(visuals(container)).toBe(0);
  });

  it("brings them back once filtering leaves only options that have one", () => {
    const { container, rerender } = render(grid([iconed, bare]));
    expect(visuals(container)).toBe(0);
    rerender(grid([iconed]));
    expect(visuals(container)).toBe(1);
  });

  it("keeps one row per option when options of different parameters share a text", () => {
    const grid = (rows: SuggestionOption[]) => (
      <SuggestionGrid
        options={rows}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        listboxId="lb"
        groupKey="smart"
      />
    );
    const shoes = (parameter: string): SuggestionOption => ({
      text: "Shoes",
      is_tappable: true,
      kind: null,
      parameter,
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(
      grid([
        shoes("Women type"),
        shoes("Men type"),
        { text: "Short", is_tappable: true, kind: null },
      ]),
    );

    rerender(grid([shoes("Women type"), shoes("Men type"), shoes("Kids type")]));

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      expect.stringContaining("Shoes"),
      expect.stringContaining("Shoes"),
      expect.stringContaining("Shoes"),
    ]);
    expect(screen.queryByText("Short")).not.toBeInTheDocument();
    expect(errors.mock.calls.flat().join(" ")).not.toContain("same key");
    errors.mockRestore();
  });
});
