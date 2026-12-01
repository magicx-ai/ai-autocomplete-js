import { describe, expect, it } from "vitest";
import {
  formatOptionCount,
  optionCountLabel,
  optionHasImage,
  optionImageSrc,
  optionsShowLeadingVisuals,
} from "../../src/render/optionDetails";
import type { SuggestionOption } from "../../src/shared-types";

describe("optionImageSrc", () => {
  it("accepts an absolute http(s) URL as-is", () => {
    expect(optionImageSrc("https://cdn.example/air_max_90.jpg")).toBe(
      "https://cdn.example/air_max_90.jpg",
    );
    expect(optionImageSrc("http://cdn.example/a.png")).toBe("http://cdn.example/a.png");
  });

  it("resolves a root-relative path against the page", () => {
    expect(optionImageSrc("/images/a.webp")).toBe(new URL("/images/a.webp", document.baseURI).href);
  });

  it("refuses anything that is not http(s), so a served URL can never script or inline", () => {
    expect(optionImageSrc("javascript:alert(1)")).toBeNull();
    expect(optionImageSrc("data:image/png;base64,AAAA")).toBeNull();
    expect(optionImageSrc("blob:https://example.com/uuid")).toBeNull();
    expect(optionImageSrc("ftp://cdn.example/a.png")).toBeNull();
  });

  it("returns null for an absent or blank URL", () => {
    expect(optionImageSrc(undefined)).toBeNull();
    expect(optionImageSrc("")).toBeNull();
    expect(optionImageSrc("   ")).toBeNull();
  });
});

describe("formatOptionCount", () => {
  it("prints the number alone, grouped by the page's locale", () => {
    expect(formatOptionCount(1)).toBe("1");
    expect(formatOptionCount(0)).toBe("0");
    expect(formatOptionCount(1200)).toBe((1200).toLocaleString());
  });

  it("returns null for an absent, negative or fractional count", () => {
    expect(formatOptionCount(undefined)).toBeNull();
    expect(formatOptionCount(-1)).toBeNull();
    expect(formatOptionCount(1.5)).toBeNull();
    expect(formatOptionCount(Number.NaN)).toBeNull();
  });
});

describe("optionCountLabel", () => {
  it("pluralises the default unit and groups the number", () => {
    expect(optionCountLabel(1)).toBe("1 item");
    expect(optionCountLabel(0)).toBe("0 items");
    expect(optionCountLabel(12)).toBe("12 items");
    expect(optionCountLabel(1200)).toBe(`${(1200).toLocaleString()} items`);
  });

  it("takes one word for every count, a singular/plural pair, or no unit at all", () => {
    expect(optionCountLabel(1, "sneakers")).toBe("1 sneakers");
    expect(optionCountLabel(3, "sneakers")).toBe("3 sneakers");
    expect(optionCountLabel(1, { one: "towel", other: "towels" })).toBe("1 towel");
    expect(optionCountLabel(2, { one: "towel", other: "towels" })).toBe("2 towels");
    expect(optionCountLabel(7, "")).toBe("7");
  });

  it("returns null for an absent count whatever the unit", () => {
    expect(optionCountLabel(undefined)).toBeNull();
    expect(optionCountLabel(undefined, "sneakers")).toBeNull();
    expect(optionCountLabel(-1)).toBeNull();
  });
});

describe("optionHasImage", () => {
  it("is true only when the option's image_url would load", () => {
    expect(
      optionHasImage({ text: "a", image_url: "https://x/a.png", is_tappable: true, kind: null }),
    ).toBe(true);
    expect(optionHasImage({ text: "a", is_tappable: true, kind: null })).toBe(false);
    expect(
      optionHasImage({ text: "a", image_url: "javascript:1", is_tappable: true, kind: null }),
    ).toBe(false);
  });
});

describe("optionsShowLeadingVisuals", () => {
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

  it("is true when every option leads with an icon or a picture", () => {
    expect(optionsShowLeadingVisuals([iconed, pictured], true, true)).toBe(true);
  });

  it("is false when a single option would lead with neither", () => {
    expect(optionsShowLeadingVisuals([iconed, pictured, bare], true, true)).toBe(false);
  });

  it("counts an icon the sanitizer rejects as missing", () => {
    const broken = { ...iconed, text: "d", icon_svg: "<div>nope</div>" };
    expect(optionsShowLeadingVisuals([iconed, broken], true, true)).toBe(false);
  });

  it("counts a picture with a refused URL as missing", () => {
    const refused = { ...pictured, image_url: "javascript:alert(1)" };
    expect(optionsShowLeadingVisuals([iconed, refused], true, true)).toBe(false);
  });

  it("only counts the visuals that are switched on", () => {
    expect(optionsShowLeadingVisuals([iconed, pictured], true, false)).toBe(false);
    expect(optionsShowLeadingVisuals([iconed, pictured], false, true)).toBe(false);
    expect(optionsShowLeadingVisuals([iconed], false, false)).toBe(false);
  });

  it("ignores non-tappable options", () => {
    expect(optionsShowLeadingVisuals([iconed, { ...bare, is_tappable: false }], true, true)).toBe(
      true,
    );
  });
});
