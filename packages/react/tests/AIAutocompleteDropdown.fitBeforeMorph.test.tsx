import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The panel morph measures the panel's height to glide from; the viewport fit
// may cap that height. So within one commit the fit must settle first, or the
// glide starts from a stale, uncapped height. Record both calls in order.
const calls = vi.hoisted(() => [] as string[]);

vi.mock("@magicx-eng/ai-autocomplete-vanilla", async (importOriginal) => {
  const real = await importOriginal<typeof import("@magicx-eng/ai-autocomplete-vanilla")>();
  return {
    ...real,
    attachViewportFit: (opts: Parameters<typeof real.attachViewportFit>[0]) => {
      const controller = real.attachViewportFit(opts);
      return {
        ...controller,
        update: () => {
          calls.push("fit");
          controller.update();
        },
      };
    },
    settlePanelMorph: (...args: Parameters<typeof real.settlePanelMorph>) => {
      calls.push("morph");
      return real.settlePanelMorph(...args);
    },
  };
});

import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

function suggestionsFor(label: string) {
  return [
    {
      parameter: label,
      text: label,
      required: true,
      options: [{ text: `${label} one`, is_tappable: true }],
    },
  ];
}

function dropdown(label: string) {
  return (
    <AIAutocompleteDropdown
      suggestions={suggestionsFor(label)}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="dropdown"
    />
  );
}

describe("AIAutocompleteDropdown — viewport fit and panel morph", () => {
  it("fits the panel before the morph settles in the same commit", () => {
    const { rerender } = render(dropdown("color"));
    calls.length = 0;

    rerender(dropdown("size"));

    expect(calls).toContain("fit");
    expect(calls).toContain("morph");
    expect(calls.indexOf("fit")).toBeLessThan(calls.indexOf("morph"));
  });
});
