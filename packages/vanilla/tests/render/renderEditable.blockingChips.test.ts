import { describe, expect, it } from "vitest";
import { renderEditableContent } from "../../src/render/renderEditable";
import type { Segment } from "../../src/shared-types";

const segments: Segment[] = [
  { type: "text", value: "shoes " },
  {
    type: "identified",
    value: "under $50",
    param: { id: "price", parameter: "price", text: "under $50" },
  },
];

function renderer(showChipRemove = false) {
  const input = document.createElement("div");
  const render = (blockingParamIds: string[]) =>
    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      showChipRemove,
      blockingParamIds,
    });
  return { input, render };
}

describe("a chip that empties the search", () => {
  it("is greyed out and draws a remove mark, both dropped in place when the report changes", () => {
    // Given chips drawn without the remove option, and a report naming the price chip
    const { input, render } = renderer();
    render(["price"]);
    const chip = input.querySelector<HTMLElement>('strong[data-param-id="price"]');

    // Then the chip is greyed out and carries a remove mark for itself
    expect(chip?.classList.contains("magicx-aia-segment--blocking")).toBe(true);
    expect(
      chip?.querySelector("[data-aia-chip-remove]")?.getAttribute("data-aia-chip-remove"),
    ).toBe("price");

    // When the next report names no chip
    render([]);

    // Then the same chip loses both, without a rebuild
    expect(input.querySelector('strong[data-param-id="price"]')).toBe(chip);
    expect(chip?.classList.contains("magicx-aia-segment--blocking")).toBe(false);
    expect(chip?.querySelector("[data-aia-chip-remove]")).toBeNull();
  });

  it("keeps the one remove mark it already draws with the remove option on", () => {
    const { input, render } = renderer(true);
    render(["price"]);
    render([]);
    const chip = input.querySelector<HTMLElement>('strong[data-param-id="price"]');
    expect(chip?.querySelectorAll("[data-aia-chip-remove]")).toHaveLength(1);

    render(["price"]);
    expect(chip?.querySelectorAll("[data-aia-chip-remove]")).toHaveLength(1);
  });

  it("keeps one remove mark per chip across renders inside a shadow root", () => {
    // Given the editor mounted in a shadow root
    const host = document.createElement("div");
    document.body.appendChild(host);
    const input = document.createElement("div");
    host.attachShadow({ mode: "open" }).appendChild(input);
    const render = (blockingParamIds: string[]) =>
      renderEditableContent({
        input,
        segments,
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        blockingParamIds,
      });

    // When the same report renders twice, then clears
    render(["price"]);
    render(["price"]);
    const chip = input.querySelector<HTMLElement>('strong[data-param-id="price"]');

    // Then the chip carries exactly one remove mark, and none once the report clears
    expect(chip?.querySelectorAll("[data-aia-chip-remove]")).toHaveLength(1);
    render([]);
    expect(chip?.querySelectorAll("[data-aia-chip-remove]")).toHaveLength(0);
    host.remove();
  });
});
