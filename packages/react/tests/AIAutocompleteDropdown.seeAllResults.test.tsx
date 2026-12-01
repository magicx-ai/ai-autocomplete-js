import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const suggestion: Suggestion = {
  parameter: "colour",
  text: "colour",
  required: true,
  options: [
    { text: "black", is_tappable: true, kind: null },
    { text: "white", is_tappable: true, kind: null },
  ],
};

function dropdown(props: {
  onSeeAllResults?: () => void;
  isLoading?: boolean;
  language?: string;
  seeAllBusy?: boolean;
  busyProductId?: string | null;
}) {
  return (
    <AIAutocompleteDropdown
      suggestions={[suggestion]}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="see-all-list"
      products={[{ id: "p1", title: "Merino Crew" }]}
      onProductSelect={vi.fn()}
      {...props}
    />
  );
}

const seeAllRow = (root: HTMLElement) => root.querySelector<HTMLElement>("[data-aia-see-all]");

describe("AIAutocompleteDropdown — See all results", () => {
  it("draws no button without onSeeAllResults", () => {
    const { container } = render(dropdown({}));
    expect(seeAllRow(container)).toBeNull();
  });

  it("ends the panel in the button, between the products and the footer", () => {
    const { container, getByRole } = render(dropdown({ onSeeAllResults: vi.fn() }));
    const row = seeAllRow(container);
    expect(row).not.toBeNull();
    expect(getByRole("button", { name: "See all results" }).closest("[data-aia-see-all]")).toBe(
      row,
    );
    const products = container.querySelector("[data-aia-products]");
    const footer = container.querySelector("[data-aia-footer]");
    expect(products).not.toBeNull();
    expect(footer).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: asserted just above
    const order = (a: Element, b: Element) => a.compareDocumentPosition(b!);
    // biome-ignore lint/style/noNonNullAssertion: asserted just above
    expect(order(products!, row!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // biome-ignore lint/style/noNonNullAssertion: asserted just above
    expect(order(row!, footer!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("calls onSeeAllResults once armed and keeps the click from reaching the widget", async () => {
    const onSeeAllResults = vi.fn();
    const outer = vi.fn();
    const { getByRole } = render(
      // biome-ignore lint/a11y/useKeyWithClickEvents: test wrapper only observes bubbling
      // biome-ignore lint/a11y/noStaticElementInteractions: test wrapper only observes bubbling
      <div onClick={outer}>{dropdown({ onSeeAllResults })}</div>,
    );
    const button = getByRole("button", { name: "See all results" });
    await vi.waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    expect(onSeeAllResults).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it("stays mounted but inert while the next step loads", async () => {
    const onSeeAllResults = vi.fn();
    const { getByRole } = render(dropdown({ onSeeAllResults, isLoading: true }));
    const button = getByRole("button", { name: "See all results" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onSeeAllResults).not.toHaveBeenCalled();
  });

  it("speaks the UI language", () => {
    const { getByRole } = render(dropdown({ onSeeAllResults: vi.fn(), language: "es" }));
    expect(getByRole("button", { name: "Ver todos los resultados" })).toBeInTheDocument();
  });

  it("shows a spinner and ignores a press while a submit is in progress", async () => {
    const onSeeAllResults = vi.fn();
    const { getByRole, rerender } = render(dropdown({ onSeeAllResults, seeAllBusy: true }));
    const button = getByRole("button", { name: "See all results" });
    await vi.waitFor(() => expect(button).not.toBeDisabled());

    expect(button).toHaveAttribute("data-aia-see-all-state", "busy");
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onSeeAllResults).not.toHaveBeenCalled();

    // Over: the same button, at rest, takes the next press.
    rerender(dropdown({ onSeeAllResults, seeAllBusy: false }));
    expect(button).not.toHaveAttribute("data-aia-see-all-state");
    expect(button).not.toHaveAttribute("aria-busy");
    fireEvent.click(button);
    expect(onSeeAllResults).toHaveBeenCalledTimes(1);
  });

  it("marks the card whose selection is in progress busy", () => {
    const { container, rerender } = render(dropdown({ busyProductId: "p1" }));
    const card = container.querySelector("[data-aia-product]");
    expect(card).toHaveAttribute("data-aia-product-state", "busy");
    expect(card).toHaveAttribute("aria-busy", "true");

    rerender(dropdown({ busyProductId: null }));
    expect(card).not.toHaveAttribute("data-aia-product-state");
    expect(card).not.toHaveAttribute("aria-busy");
  });
});
