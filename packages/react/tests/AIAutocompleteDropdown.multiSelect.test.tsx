import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const suggestion: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};

describe("AIAutocompleteDropdown multi_select", () => {
  it("shows picked checkboxes and calls commitMultiSelect only with Done", async () => {
    const toggleMultiSelectOption = vi.fn();
    const commitMultiSelect = vi.fn();
    const dropdown = (picked: string[]) => (
      <AIAutocompleteDropdown
        suggestions={[suggestion]}
        activeIndex={-1}
        onSelect={toggleMultiSelectOption}
        onHighlight={vi.fn()}
        isOpen={true}
        id="multi-list"
        multiSelectView={{ picked }}
        onMultiSelectCommit={commitMultiSelect}
      />
    );
    const { getByRole, getAllByRole, rerender } = render(dropdown(["Pool"]));
    expect(getByRole("listbox")).toHaveAttribute("aria-multiselectable", "true");
    const rows = getAllByRole("option");
    expect(rows).toHaveLength(4);
    rows.forEach((row, index) => {
      expect(row).toHaveAttribute("aria-selected", index === 0 ? "true" : "false");
      const checkbox = row.querySelector(
        '[role="checkbox"], input[type="checkbox"], [class*="checkbox"]',
      );
      expect(checkbox).not.toBeNull();
      expect(checkbox).toBeVisible();
    });
    fireEvent.click(rows[0]);
    expect(toggleMultiSelectOption).toHaveBeenCalledWith(suggestion.options[0]);
    expect(commitMultiSelect).not.toHaveBeenCalled();
    rerender(dropdown([]));
    expect(getAllByRole("option")[0]).toHaveAttribute("aria-selected", "false");
    const done = getByRole("button", { name: "Done" });
    await vi.waitFor(() => expect(done).not.toBeDisabled());
    fireEvent.click(done);
    expect(commitMultiSelect).toHaveBeenCalledTimes(1);
  });

  it("keeps Done mounted and disabled while the next step loads", async () => {
    const commitMultiSelect = vi.fn();
    const dropdown = (isLoading: boolean) => (
      <AIAutocompleteDropdown
        suggestions={[suggestion]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        isLoading={isLoading}
        id="multi-list"
        multiSelectView={{ picked: ["Pool"] }}
        onMultiSelectCommit={commitMultiSelect}
      />
    );
    const { getByRole, rerender } = render(dropdown(false));
    const done = getByRole("button", { name: "Done" });
    await vi.waitFor(() => expect(done).not.toBeDisabled());

    rerender(dropdown(true));
    const loading = getByRole("button", { name: "Done", hidden: true });
    expect(loading).toBe(done);
    expect(loading).toBeDisabled();
    fireEvent.click(loading);
    expect(commitMultiSelect).not.toHaveBeenCalled();

    rerender(dropdown(false));
    await vi.waitFor(() => expect(done).not.toBeDisabled());
  });

  it("draws no checkbox on a row that cannot be picked", () => {
    const withHint = {
      ...suggestion,
      options: [
        ...suggestion.options,
        { text: "or type something else...", is_tappable: false, kind: null },
      ],
    };
    const { container } = render(
      <AIAutocompleteDropdown
        suggestions={[withHint]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="multi-list"
        multiSelectView={{ picked: [] }}
        onMultiSelectCommit={vi.fn()}
      />,
    );
    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-aia-option]"));
    expect(rows).toHaveLength(5);
    for (const row of rows.slice(0, 4)) {
      expect(row.querySelector('[class*="checkbox"]')).not.toBeNull();
    }
    expect(rows[4]).toHaveTextContent("or type something else");
    expect(rows[4].querySelector('[class*="checkbox"]')).toBeNull();
    expect(rows[4]).toHaveAttribute("aria-selected", "false");
  });

  it("tells a tap on the checkbox from a tap on the rest of the row", () => {
    const onSelect = vi.fn();
    const { getAllByRole } = render(
      <AIAutocompleteDropdown
        suggestions={[suggestion]}
        activeIndex={-1}
        onSelect={onSelect}
        onHighlight={vi.fn()}
        isOpen={true}
        id="multi-list"
        multiSelectView={{ picked: [] }}
        onMultiSelectCommit={vi.fn()}
      />,
    );
    // jsdom lays nothing out, so give the row and its checkbox real boxes.
    const rect = (left: number, right: number) =>
      ({ left, right, top: 0, bottom: 40, width: right - left, height: 40 }) as DOMRect;
    const row = getAllByRole("option")[1];
    row.getBoundingClientRect = () => rect(0, 400);
    const checkbox = row.querySelector<HTMLElement>("[data-aia-checkbox]");
    expect(checkbox).not.toBeNull();
    if (checkbox) checkbox.getBoundingClientRect = () => rect(16, 34);

    fireEvent.click(row, { clientX: 25, detail: 1 });
    expect(onSelect).toHaveBeenLastCalledWith(suggestion.options[1]);
    fireEvent.click(row, { clientX: 200, detail: 1 });
    expect(onSelect).toHaveBeenLastCalledWith(suggestion.options[1], { commit: true });
    // A key press has no position: it ticks.
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith(suggestion.options[1]);
  });
});
