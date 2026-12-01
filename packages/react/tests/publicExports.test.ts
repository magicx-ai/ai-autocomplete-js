import { describe, expect, it } from "vitest";
import * as publicApi from "../src/index";

/**
 * Helpers the React docs tell consumers to import must come from this
 * package: the vanilla core is only a transitive dependency, so an import
 * from it does not resolve under pnpm or Yarn PnP.
 */
describe("public exports", () => {
  it("re-exports the focus-after-pick helpers REFERENCE.md points at", () => {
    expect(publicApi.focusesInputOnSelect).toEqual(expect.any(Function));
    expect(publicApi.isTouchPrimary).toEqual(expect.any(Function));
    expect(publicApi.focusesInputOnSelect("always")).toBe(true);
    expect(publicApi.focusesInputOnSelect("never")).toBe(false);
    const mode: publicApi.FocusInputOnSelect = "auto";
    expect(typeof publicApi.focusesInputOnSelect(mode)).toBe("boolean");
  });
});
