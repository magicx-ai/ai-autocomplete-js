import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { fitMultiSelectDone } from "@magicx-eng/ai-autocomplete-vanilla";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

vi.mock("@magicx-eng/ai-autocomplete-vanilla", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@magicx-eng/ai-autocomplete-vanilla")>()),
  fitMultiSelectDone: vi.fn(),
}));

const suggestion: Suggestion = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa"].map((text) => ({ text, is_tappable: true, kind: null })),
};

describe("AIAutocompleteDropdown multi_select Done width", () => {
  it("fits the Done button to the options it renders", () => {
    const { getByRole } = render(
      <AIAutocompleteDropdown
        suggestions={[suggestion]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="multi-list"
        multiSelectView={{ picked: [] }}
        onMultiSelectCommit={vi.fn()}
      />,
    );
    const done = getByRole("button", { name: "Done" });
    const fit = vi.mocked(fitMultiSelectDone);
    expect(fit).toHaveBeenCalled();
    const [root, button] = fit.mock.calls.at(-1) ?? [];
    expect(button).toBe(done);
    expect((root as Element).contains(done)).toBe(true);
  });
});
