import { describe, expect, it, vi } from "vitest";
import { productInitial } from "../../src/utils/productInitial";

describe("productInitial", () => {
  it("keeps compound emoji together when grapheme segmentation is available", () => {
    expect(productInitial("👩🏽‍🔬 Science")).toBe("👩🏽‍🔬");
  });

  it("falls back to intact Unicode code points without Intl.Segmenter", async () => {
    vi.resetModules();
    vi.stubGlobal("Intl", {});
    try {
      const { productInitial: fallbackInitial } = await import("../../src/utils/productInitial");
      expect(fallbackInitial("🚀 Rocket")).toBe("🚀");
      expect(fallbackInitial("e\u0301clair")).toBe("É");
      expect(fallbackInitial("   ")).toBe("?");
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it.each([
    ["  slack", "S"],
    ["10x Science", "1"],
    ["", "?"],
    ["   ", "?"],
    ["éclair", "É"],
    ["e\u0301clair", "É"],
    ["科学", "科"],
    ["🚀 Rocket", "🚀"],
  ])("uses the first character of %s", (title, expected) => {
    expect(productInitial(title)).toBe(expected);
  });
});
