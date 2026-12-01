import { describe, expect, it } from "vitest";
import type { SuggestionOption } from "../../src/shared-types";
import {
  filterOptions,
  findPrefixOverlap,
  findTypedExactMatch,
  isTypingPlaceholderPrefix,
  markLiveMatch,
} from "../../src/utils/filtering";

describe("findPrefixOverlap", () => {
  it("detects multi-word overlap with trailing space", () => {
    expect(
      findPrefixOverlap("Create an email to onboard new users who didn't ", "who didn't sign in"),
    ).toBe(11);
  });

  it("detects multi-word overlap without trailing space", () => {
    expect(findPrefixOverlap("users who didn't", "who didn't sign in")).toBe(10);
  });

  it("detects single-word overlap with trailing space", () => {
    expect(findPrefixOverlap("Create a ", "a campaign")).toBe(2);
  });

  it("detects mid-word overlap (partial word, no trailing space)", () => {
    expect(findPrefixOverlap("Create a campa", "campaign")).toBe(5);
  });

  it("returns 0 when no overlap", () => {
    expect(findPrefixOverlap("Create a ", "email")).toBe(0);
  });

  it("returns 0 for empty prefix", () => {
    expect(findPrefixOverlap("", "anything")).toBe(0);
  });

  it("returns 0 for empty option text", () => {
    expect(findPrefixOverlap("some prefix", "")).toBe(0);
  });

  it("is case-insensitive", () => {
    expect(findPrefixOverlap("WHO DIDN'T ", "who didn't sign in")).toBe(11);
  });

  it("finds the longest match (greedy)", () => {
    // "a b c" matches, not just "c"
    expect(findPrefixOverlap("x a b c ", "a b c d")).toBe(6);
  });

  it("detects full word overlap", () => {
    expect(findPrefixOverlap("Create email ", "email campaign")).toBe(6);
  });
});

// Shared by `deriveAll` and `FetchController.scheduleFetch` so the dropdown
// filter and the fetch scheduler can't disagree about whether the user is
// filtering. It is the only thing keeping a typed placeholder lead-in from
// being treated as a filter query, so it is pinned directly.
describe("isTypingPlaceholderPrefix", () => {
  it("is true while the typed text is a prefix of the placeholder", () => {
    expect(isTypingPlaceholderPrefix("Cre", 0, "Create a")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isTypingPlaceholderPrefix("cre", 0, "Create a")).toBe(true);
  });

  it("is true for the whole placeholder", () => {
    expect(isTypingPlaceholderPrefix("Create a", 0, "Create a")).toBe(true);
  });

  it("is false once the text deviates from the placeholder", () => {
    expect(isTypingPlaceholderPrefix("Make", 0, "Create a")).toBe(false);
  });

  it("is false past the end of the placeholder", () => {
    expect(isTypingPlaceholderPrefix("Create a em", 0, "Create a")).toBe(false);
  });

  it("is false once a param has been completed", () => {
    expect(isTypingPlaceholderPrefix("Cre", 1, "Create a")).toBe(false);
  });

  it("is false with no placeholder, and for empty text", () => {
    expect(isTypingPlaceholderPrefix("Cre", 0, "")).toBe(false);
    expect(isTypingPlaceholderPrefix("", 0, "Create a")).toBe(false);
  });
});

describe("findTypedExactMatch", () => {
  const pants = ["Pantalones de hombre", "Pantalones de mujer"].map((text) => ({
    text,
    kind: null,
    is_tappable: true,
  }));

  it("matches the phrase from the start of the cut word when the phrase check is on", () => {
    // The request went out at "Pantalones", so the first word is cut from the filter query.
    expect(findTypedExactMatch(pants, "Pantalones de mujer", 10, false, true)?.text).toBe(
      "Pantalones de mujer",
    );
    expect(findTypedExactMatch(pants, "pantalones de mujer", 6, false, true)?.text).toBe(
      "Pantalones de mujer",
    );
  });

  it("starts the phrase at the cut word, not at an earlier word", () => {
    expect(findTypedExactMatch(pants, "rojo Pantalones de mujer", 15, false, true)?.text).toBe(
      "Pantalones de mujer",
    );
  });

  it("does not match the phrase when the phrase check is off", () => {
    expect(findTypedExactMatch(pants, "Pantalones de mujer", 10, false, false)).toBeNull();
  });

  it("does not match a lone first word", () => {
    const lone = [{ text: "Pantalones", kind: null, is_tappable: true }];
    expect(findTypedExactMatch(lone, "Pantalones", 6, false, true)).toBeNull();
    expect(findTypedExactMatch(lone, "Pantalones ", 10, false, true)).toBeNull();
    expect(findTypedExactMatch(lone, "Pantalones  ", 10, false, true)).toBeNull();
  });

  it("does not use the phrase when no word was cut", () => {
    expect(findTypedExactMatch(pants, "Pantalones de mujer", 11, false, true)).toBeNull();
    expect(findTypedExactMatch(pants, "Pantalones de mujer", 10, true, true)).toBeNull();
  });

  it("prefers the filter query match", () => {
    const options = [...pants, { text: "de mujer", kind: null, is_tappable: true }];
    expect(findTypedExactMatch(options, "Pantalones de mujer", 10, false, true)?.text).toBe(
      "de mujer",
    );
  });

  it("matches the filter query as before with the phrase check off", () => {
    const options = [{ text: "de mujer", kind: null, is_tappable: true }];
    expect(findTypedExactMatch(options, "Pantalones de mujer", 10, false, false)?.text).toBe(
      "de mujer",
    );
  });
});

describe("filterOptions", () => {
  const option = (text: string, is_tappable = true): SuggestionOption => ({
    text,
    is_tappable,
    kind: null,
  });
  const texts = (options: SuggestionOption[]) => options.map((o) => o.text);
  const SPICE = [option("Mild"), option("Medium Heat"), option("Hot")];

  it("matches a substring by default", () => {
    expect(texts(filterOptions(SPICE, "a"))).toEqual(["Medium Heat"]);
  });

  describe("by word start", () => {
    it("drops an option the typed fragment only reaches mid-word", () => {
      expect(texts(filterOptions(SPICE, "a", true))).toEqual([]);
    });

    it("keeps an option with a word that starts with the typed fragment", () => {
      expect(texts(filterOptions(SPICE, "h", true))).toEqual(["Medium Heat", "Hot"]);
      expect(texts(filterOptions(SPICE, "heat", true))).toEqual(["Medium Heat"]);
      expect(texts(filterOptions(SPICE, "med", true))).toEqual(["Medium Heat"]);
    });

    it("matches a phrase across words from a word start", () => {
      expect(texts(filterOptions(SPICE, "medium h", true))).toEqual(["Medium Heat"]);
      expect(texts(filterOptions(SPICE, "um heat", true))).toEqual([]);
    });

    it("folds case, accents and separators the way the server does", () => {
      const drinks = [option("Café Mocha"), option("Coca-Cola"), option("Dr_Pepper")];
      expect(texts(filterOptions(drinks, "CAFE", true))).toEqual(["Café Mocha"]);
      expect(texts(filterOptions(drinks, "cola", true))).toEqual(["Coca-Cola"]);
      expect(texts(filterOptions(drinks, "pepper", true))).toEqual(["Dr_Pepper"]);
    });

    it("keeps a trailing space, so a finished word must end a word of the option", () => {
      const names = [option("Joe's"), option("Medium Heat")];
      expect(texts(filterOptions(names, "joe ", true))).toEqual([]);
      expect(texts(filterOptions(names, "medium ", true))).toEqual(["Medium Heat"]);
      expect(texts(filterOptions(names, "medium-", true))).toEqual(["Medium Heat"]);
    });

    it("filters by substring when the query is separators alone", () => {
      const drinks = [option("Coca-Cola"), option("Mild")];
      expect(texts(filterOptions(drinks, "-", true))).toEqual(["Coca-Cola"]);
      expect(texts(filterOptions(drinks, " _ ", true))).toEqual(
        texts(filterOptions(drinks, " _ ")),
      );
    });

    it("returns every option for an empty query and keeps non-tappable ones", () => {
      expect(filterOptions(SPICE, "  ", true)).toBe(SPICE);
      const withHeader = [option("Spicy", false), ...SPICE];
      expect(texts(filterOptions(withHeader, "zz", true))).toEqual(["Spicy"]);
    });
  });
});

describe("markLiveMatch", () => {
  const opts: SuggestionOption[] = [
    { text: "Paris", is_tappable: true, kind: null },
    { text: "Panama", is_tappable: true, kind: null },
    { text: "Pa header", is_tappable: false, kind: null },
  ];

  it("marks the first tappable option the phrase spells out, case-insensitively", () => {
    const out = markLiveMatch(opts, "pAn");
    expect(out.map((o) => Boolean(o.liveMatch))).toEqual([false, true, false]);
  });

  it("marks only one option when several start with the phrase", () => {
    const out = markLiveMatch(opts, "pa");
    expect(out.filter((o) => o.liveMatch)).toHaveLength(1);
    expect(out[0]?.liveMatch).toBe(true);
  });

  it("returns the same array when nothing is typed or nothing matches", () => {
    expect(markLiveMatch(opts, "  ")).toBe(opts);
    expect(markLiveMatch(opts, "rome")).toBe(opts);
  });

  it("finds the option behind lead-in words of the shopper's own", () => {
    const out = markLiveMatch(opts, "a trip to pan");
    expect(out.map((o) => Boolean(o.liveMatch))).toEqual([false, true, false]);
  });

  it("ignores a single trailing letter", () => {
    expect(markLiveMatch(opts, "to p")).toBe(opts);
  });

  it("never marks a non-tappable row", () => {
    const out = markLiveMatch(opts, "pa h");
    expect(out.some((o) => o.liveMatch)).toBe(false);
  });
});

describe("markLiveMatch and the All row", () => {
  it("never lights the All row, which skips rather than answers", () => {
    const options = [
      { text: "All", kind: null, is_tappable: true, selectsAll: true },
      { text: "Alpaca", kind: null, is_tappable: true },
    ];
    const marked = markLiveMatch(options, "al");
    expect(marked.map((o) => o.liveMatch === true)).toEqual([false, true]);
  });
});
