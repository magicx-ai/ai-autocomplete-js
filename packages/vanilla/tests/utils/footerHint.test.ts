import { describe, expect, it } from "vitest";
import { getFooterHint } from "../../src/utils/footerHint";

describe("getFooterHint", () => {
  it('reads "enter to proceed" when an option is highlighted (highest priority)', () => {
    // Highlight wins even over an empty input.
    expect(getFooterHint(true, false)).toEqual({ key: "enter", hint: "to proceed" });
    expect(getFooterHint(true, true)).toEqual({ key: "enter", hint: "to proceed" });
  });

  it('reads "tab to select" only when the input is empty and nothing is highlighted', () => {
    // The empty input is the sole state that surfaces "tab to select".
    expect(getFooterHint(false, true)).toEqual({ key: "tab", hint: "to select" });
  });

  it('reads "→ to skip" once text is typed and nothing is highlighted', () => {
    // "tab to select" no longer shows for a non-empty input.
    expect(getFooterHint(false, false)).toEqual({ key: "→", hint: "to skip" });
  });
});
