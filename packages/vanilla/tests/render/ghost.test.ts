import { describe, expect, it } from "vitest";
import { inPanelGhost, PANEL_GHOST_CLASS, queryLive } from "../../src/render/ghost";

describe("queryLive", () => {
  it("skips matches inside the crossfade ghost", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div class="${PANEL_GHOST_CLASS}"><span data-aia-pill-active id="old"></span></div><span data-aia-pill-active id="live"></span>`;
    expect(queryLive(root, "[data-aia-pill-active]")?.id).toBe("live");
    expect(inPanelGhost(root.querySelector("#old") as Element)).toBe(true);
  });

  it("returns null when only the ghost has a match", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div class="${PANEL_GHOST_CLASS}"><span data-aia-pill-active></span></div><div class="skeleton"></div>`;
    expect(queryLive(root, "[data-aia-pill-active]")).toBeNull();
  });
});
