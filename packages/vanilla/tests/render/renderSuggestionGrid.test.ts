import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPTION_ENTER_DELAY_VAR } from "../../src/derive/optionsEntrance";
import {
  computeOptionsGridLayout,
  OPTIONS_GRID_MOBILE_QUERY,
} from "../../src/derive/optionsGridLayout";
import { clearPanelMorphPressLook } from "../../src/render/panelMorph";
import { renderSuggestionGrid } from "../../src/render/renderSuggestionGrid";
import type { SuggestionOption } from "../../src/shared-types";

vi.mock("../../src/render/panelMorph", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/render/panelMorph")>();
  return { ...actual, clearPanelMorphPressLook: vi.fn(actual.clearPanelMorphPressLook) };
});

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "automation", is_tappable: true, kind: "automation" },
  { text: "insight", is_tappable: true, kind: "insight" },
];

function render(parent: HTMLElement, opts: SuggestionOption[], activeIndex = -1, loading = false) {
  renderSuggestionGrid(parent, opts, activeIndex, vi.fn(), vi.fn(), "lb", loading);
}

describe("renderSuggestionGrid press", () => {
  let parent: HTMLElement;
  const pressed = () =>
    Array.from(parent.querySelectorAll<HTMLElement>(".magicx-aia-option--pressed")).map(
      (el) => el.dataset.aiaOption ?? el.textContent,
    );
  const rows = () => parent.querySelectorAll<HTMLElement>("[data-aia-option]");
  const renderGroup = (group: string, opts = options, loading = false) =>
    renderSuggestionGrid(parent, opts, -1, vi.fn(), vi.fn(), "lb", loading, group);

  beforeEach(() => {
    parent = document.createElement("div");
    document.body.appendChild(parent);
  });
  afterEach(() => {
    parent.remove();
    vi.useRealTimers();
  });

  it("holds the pressed row until a new set of options arrives", () => {
    renderGroup("a");
    rows()[1].click();
    expect(pressed()).toHaveLength(1);
    renderGroup("a");
    expect(pressed()).toHaveLength(1);
    renderGroup("b");
    expect(pressed()).toHaveLength(0);
  });

  it("lets go of the press after two seconds if no new options come", () => {
    vi.useFakeTimers();
    renderGroup("a");
    rows()[0].click();
    expect(pressed()).toHaveLength(1);
    vi.advanceTimersByTime(1999);
    expect(pressed()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(pressed()).toHaveLength(0);
  });

  it("keeps the press in the stored panel copy when a new group releases it", () => {
    const dropdown = document.createElement("div");
    dropdown.setAttribute("data-aia-dropdown", "");
    dropdown.appendChild(parent);
    document.body.appendChild(dropdown);
    vi.mocked(clearPanelMorphPressLook).mockClear();
    renderGroup("a");
    rows()[1].click();
    renderGroup("b");
    expect(pressed()).toHaveLength(0);
    expect(clearPanelMorphPressLook).not.toHaveBeenCalled();
    dropdown.remove();
  });

  it("clears the press from the stored panel copy when the hold timer releases it", () => {
    vi.useFakeTimers();
    const dropdown = document.createElement("div");
    dropdown.setAttribute("data-aia-dropdown", "");
    dropdown.appendChild(parent);
    document.body.appendChild(dropdown);
    vi.mocked(clearPanelMorphPressLook).mockClear();
    renderGroup("a");
    rows()[0].click();
    vi.advanceTimersByTime(2000);
    expect(clearPanelMorphPressLook).toHaveBeenCalledWith(dropdown);
    dropdown.remove();
  });

  it("presses a row rebuilt under the same pick (the loading re-key)", () => {
    renderGroup("a");
    rows()[2].click();
    renderGroup("a", options, true);
    renderGroup("a");
    const again = rows()[2];
    expect(again.classList.contains("magicx-aia-option--pressed")).toBe(true);
  });
});

describe("renderSuggestionGrid", () => {
  let parent: HTMLElement;

  beforeEach(() => {
    parent = document.createElement("div");
  });

  it("creates a scrollable aia-grid with 250px min / 1fr max cells", () => {
    render(parent, options);
    const grid = parent.querySelector<HTMLElement>(".aia-grid");
    expect(grid).toBeTruthy();
    expect(grid?.classList.contains("magicx-aia-grid")).toBe(true);
    expect(grid?.hasAttribute("data-scroll")).toBe(true);
    expect(grid?.style.getPropertyValue("--aia-grid-min")).toBe("250px");
    expect(grid?.style.getPropertyValue("--aia-grid-max")).toBe("1fr");
  });

  it("renders one option element per option", () => {
    render(parent, options);
    expect(parent.querySelectorAll("[data-aia-option]").length).toBe(options.length);
  });

  it("marks the active option as highlighted and scopes its id", () => {
    render(parent, options, 1);
    const opts = parent.querySelectorAll<HTMLElement>("[data-aia-option]");
    expect(opts[1]?.getAttribute("aria-selected")).toBe("true");
    expect(opts[0]?.getAttribute("aria-selected")).toBe("false");
    expect(opts[1]?.id).toBe("lb-option-1");
  });

  it("lifts the live-matched row, and drops the lift while loading", () => {
    const live = options.map((o, i) => (i === 1 ? { ...o, liveMatch: true } : o));
    render(parent, live);
    const rows = parent.querySelectorAll<HTMLElement>("[data-aia-option]");
    expect(rows[1]?.classList.contains("magicx-aia-option--live-match")).toBe(true);
    expect(rows[0]?.classList.contains("magicx-aia-option--live-match")).toBe(false);
    render(parent, live, -1, true);
    expect(parent.querySelector("[data-aia-option].magicx-aia-option--live-match")).toBeNull();
  });

  describe("option icons", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

    it("draws a sanitized icon before the text and stamps the name on the row", () => {
      render(parent, [
        { text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null },
      ]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      const icon = row?.querySelector(".magicx-aia-option-icon");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(icon?.nextElementSibling?.className).toBe("magicx-aia-option-text");
      expect(row?.querySelector(".magicx-aia-option-text")?.textContent).toBe("apple");
      expect(row?.dataset.aiaIcon).toBe("apple");
    });

    it("renders no icon, and no name prefix, when the markup fails sanitizing", () => {
      render(parent, [
        {
          text: "apple",
          icon: "apple",
          icon_svg: "<div>nope</div>",
          is_tappable: true,
          kind: null,
        },
      ]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(row?.querySelector(".magicx-aia-option-icon")).toBeNull();
      expect(row?.querySelector(".magicx-aia-option-text")?.textContent).toBe("apple");
      expect(row?.dataset.aiaIcon).toBeUndefined();
    });

    it("shows the text alone, never the icon's name, when there is no markup", () => {
      render(parent, [{ text: "pizza", icon: "pizza", is_tappable: true, kind: null }]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(row?.querySelector(".magicx-aia-option-icon")).toBeNull();
      expect(row?.querySelector(".magicx-aia-option-text")?.textContent).toBe("pizza");
      expect(row?.dataset.aiaIcon).toBeUndefined();
    });

    it("draws no icon when icons are off, and rebuilds the row on toggle", () => {
      const iconed = [
        { text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null },
      ];
      renderSuggestionGrid(parent, iconed, -1, vi.fn(), vi.fn(), "lb", false, "", "below", false);
      const off = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(off?.querySelector(".magicx-aia-option-icon")).toBeNull();
      expect(off?.dataset.aiaIcon).toBeUndefined();
      expect(off?.querySelector(".magicx-aia-option-text")?.textContent).toBe("apple");

      renderSuggestionGrid(parent, iconed, -1, vi.fn(), vi.fn(), "lb", false, "", "below", true);
      const on = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(on).not.toBe(off);
      expect(on?.querySelector(".magicx-aia-option-icon svg")).not.toBeNull();
    });

    it("rebuilds a row whose nameless icon markup changed under the same text", () => {
      render(parent, [{ text: "apple", icon_svg: svg, is_tappable: true, kind: null }]);
      const before = parent.querySelector("[data-aia-option]");
      const other = svg.replace('d="M12 6.528V3a1 1 0 0 1 1-1h0"', 'd="M2 12h20"');
      render(parent, [{ text: "apple", icon_svg: other, is_tappable: true, kind: null }]);
      const after = parent.querySelector("[data-aia-option]");
      expect(after).not.toBe(before);
      expect(after?.querySelector("path")?.getAttribute("d")).toBe("M2 12h20");
    });

    it("rebuilds a row whose icon changed under the same text", () => {
      render(parent, [
        { text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null },
      ]);
      const before = parent.querySelector("[data-aia-option]");
      render(parent, [
        { text: "apple", icon: "fruit", icon_svg: svg, is_tappable: true, kind: null },
      ]);
      const after = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(after).not.toBe(before);
      expect(after?.dataset.aiaIcon).toBe("fruit");
    });
  });

  describe("option pictures and counts", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';
    const pictured = {
      text: "white",
      image_url: "https://cdn.example/white.jpg",
      item_count: 3,
      is_tappable: true,
      kind: null,
    };
    const flags = (showImages: boolean, showCounts: boolean) =>
      renderSuggestionGrid(
        parent,
        [pictured],
        -1,
        vi.fn(),
        vi.fn(),
        "lb",
        false,
        "",
        "below",
        true,
        showImages,
        showCounts,
      );

    it("draws an All row's pictures together in one tile", () => {
      render(parent, [
        {
          ...pictured,
          text: "All",
          image_url: "https://cdn.example/a.jpg",
          imageCollage: [
            "https://cdn.example/a.jpg",
            "https://cdn.example/b.jpg",
            "https://cdn.example/c.jpg",
          ],
        },
      ]);
      const tile = parent.querySelector<HTMLElement>("[data-aia-option] .magicx-aia-option-image");
      expect(tile?.getAttribute("data-aia-collage")).toBe("3");
      expect(
        Array.from(tile?.querySelectorAll("img") ?? [], (img) => img.getAttribute("src")),
      ).toEqual([
        "https://cdn.example/a.jpg",
        "https://cdn.example/b.jpg",
        "https://cdn.example/c.jpg",
      ]);
    });

    it("draws the picture as a decorative tile before the text and the count after it", () => {
      render(parent, [pictured]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      const tile = row?.querySelector<HTMLElement>(".magicx-aia-option-image");
      expect(tile?.getAttribute("aria-hidden")).toBe("true");
      const img = tile?.querySelector("img");
      expect(img?.getAttribute("src")).toBe("https://cdn.example/white.jpg");
      expect(img?.getAttribute("alt")).toBe("");
      expect(img?.getAttribute("loading")).toBe("lazy");
      expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(tile?.nextElementSibling?.className).toBe("magicx-aia-option-text");
      expect(row?.dataset.aiaImage).toBe("");
      const count = row?.querySelector(".magicx-aia-option-count");
      expect(count?.textContent).toBe("3");
      expect(count?.previousElementSibling?.className).toBe("magicx-aia-option-text");
      expect(row?.dataset.aiaItemCount).toBe("3");
      expect(row?.querySelector(".magicx-aia-option-text")?.textContent).toBe("white");
    });

    // The tile's fill is the placeholder until the picture paints; the CSS
    // drops it on this attribute.
    it("marks the tile once its picture loads", () => {
      render(parent, [pictured]);
      const tile = parent.querySelector(".magicx-aia-option-image");
      expect(tile?.hasAttribute("data-aia-image-loaded")).toBe(false);
      tile?.querySelector("img")?.dispatchEvent(new Event("load"));
      expect(tile?.hasAttribute("data-aia-image-loaded")).toBe(true);
    });

    it("keeps the tile but hides a picture that fails to load", () => {
      render(parent, [pictured]);
      const img = parent.querySelector<HTMLImageElement>(".magicx-aia-option-image img");
      img?.dispatchEvent(new Event("error"));
      expect(img?.hidden).toBe(true);
      expect(parent.querySelector(".magicx-aia-option-image")).not.toBeNull();
    });

    it("falls back from a Shopify thumbnail to the original before hiding the picture", () => {
      const original = "https://cdn.shopify.com/s/files/1/0618/files/white.png?v=7";
      render(parent, [{ ...pictured, image_url: original }]);
      const img = parent.querySelector<HTMLImageElement>(".magicx-aia-option-image img");
      expect(img?.getAttribute("src")).toBe(`${original}&width=120&format=pjpg`);
      img?.dispatchEvent(new Event("error"));
      expect(img?.getAttribute("src")).toBe(original);
      expect(img?.hidden).toBe(false);
      img?.dispatchEvent(new Event("error"));
      expect(img?.hidden).toBe(true);
      expect(img?.getAttribute("src")).toBe(original);
    });

    it("draws no picture for a URL that is not http(s)", () => {
      render(parent, [{ ...pictured, image_url: "javascript:alert(1)" }]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(row?.querySelector(".magicx-aia-option-image")).toBeNull();
      expect(row?.dataset.aiaImage).toBeUndefined();
      expect(row?.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");
    });

    it("lets the picture stand in for the icon, and falls back to the icon when images are off", () => {
      const both = { ...pictured, icon: "shirt", icon_svg: svg };
      renderSuggestionGrid(parent, [both], -1, vi.fn(), vi.fn(), "lb", false);
      const withImage = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(withImage?.querySelector(".magicx-aia-option-image")).not.toBeNull();
      expect(withImage?.querySelector(".magicx-aia-option-icon")).toBeNull();
      expect(withImage?.dataset.aiaIcon).toBeUndefined();

      renderSuggestionGrid(
        parent,
        [both],
        -1,
        vi.fn(),
        vi.fn(),
        "lb",
        false,
        "",
        "below",
        true,
        false,
      );
      const withIcon = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(withIcon?.querySelector(".magicx-aia-option-image")).toBeNull();
      expect(withIcon?.querySelector(".magicx-aia-option-icon svg")).not.toBeNull();
      expect(withIcon?.dataset.aiaIcon).toBe("shirt");
    });

    it("draws no picture when images are off, no count when counts are off, and rebuilds on toggle", () => {
      flags(false, false);
      const off = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(off?.querySelector(".magicx-aia-option-image")).toBeNull();
      expect(off?.querySelector(".magicx-aia-option-count")).toBeNull();
      expect(off?.dataset.aiaImage).toBeUndefined();
      expect(off?.dataset.aiaItemCount).toBeUndefined();
      expect(off?.querySelector(".magicx-aia-option-text")?.textContent).toBe("white");

      flags(true, false);
      const imagesOnly = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(imagesOnly).not.toBe(off);
      expect(imagesOnly?.querySelector(".magicx-aia-option-image img")).not.toBeNull();
      expect(imagesOnly?.querySelector(".magicx-aia-option-count")).toBeNull();

      flags(true, true);
      const both = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(both).not.toBe(imagesOnly);
      expect(both?.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");
    });

    it("shows no count for an option the server did not count", () => {
      render(parent, [{ ...pictured, item_count: undefined }]);
      const row = parent.querySelector<HTMLElement>("[data-aia-option]");
      expect(row?.querySelector(".magicx-aia-option-count")).toBeNull();
      expect(row?.dataset.aiaItemCount).toBeUndefined();
    });

    it("rebuilds a row whose picture or count changed under the same text", () => {
      render(parent, [pictured]);
      const before = parent.querySelector("[data-aia-option]");
      render(parent, [{ ...pictured, image_url: "https://cdn.example/other.jpg" }]);
      const after = parent.querySelector("[data-aia-option]");
      expect(after).not.toBe(before);
      expect(after?.querySelector("img")?.getAttribute("src")).toBe(
        "https://cdn.example/other.jpg",
      );

      render(parent, [{ ...pictured, image_url: "https://cdn.example/other.jpg", item_count: 4 }]);
      const recounted = parent.querySelector("[data-aia-option]");
      expect(recounted).not.toBe(after);
      expect(recounted?.querySelector(".magicx-aia-option-count")?.textContent).toBe("4");
    });

    it("keeps the tile and the count element on a skeleton row (the stylesheet hides them)", () => {
      renderSuggestionGrid(parent, [pictured], -1, vi.fn(), vi.fn(), "lb", true);
      const row = parent.querySelector<HTMLElement>("[data-aia-option][data-aia-loading]");
      expect(row?.querySelector(".magicx-aia-option-image img")).not.toBeNull();
      expect(row?.querySelector(".magicx-aia-option-count")).not.toBeNull();
    });
  });

  it("removes the grid when there are no options", () => {
    render(parent, options);
    expect(parent.querySelector(".aia-grid")).toBeTruthy();
    render(parent, []);
    expect(parent.querySelector(".aia-grid")).toBeNull();
  });

  it("calls onSelect when a tappable option is clicked", () => {
    const onSelect = vi.fn();
    renderSuggestionGrid(parent, options, -1, onSelect, vi.fn(), "lb", false);
    parent.querySelector<HTMLElement>("[data-aia-option]")?.click();
    expect(onSelect).toHaveBeenCalledWith(options[0]);
  });

  // Regression: after selecting an option the dropdown reuses the same grid
  // element for the next suggestion, which kept the previous list's scroll
  // offset — the new options opened part-way down instead of at the top.
  it("scrolls back to the top when the option group changes", () => {
    renderSuggestionGrid(parent, options, -1, vi.fn(), vi.fn(), "lb", false, "play_style");
    const grid = parent.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    grid.scrollTop = 42;

    renderSuggestionGrid(parent, options, -1, vi.fn(), vi.fn(), "lb", false, "sharing");
    expect(grid.scrollTop).toBe(0);
  });

  it("keeps the scroll position while the same group is re-rendered", () => {
    renderSuggestionGrid(parent, options, -1, vi.fn(), vi.fn(), "lb", false, "play_style");
    const grid = parent.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    grid.scrollTop = 42;

    // Same group, fewer options (the user typed and the list filtered down).
    renderSuggestionGrid(
      parent,
      options.slice(0, 2),
      0,
      vi.fn(),
      vi.fn(),
      "lb",
      false,
      "play_style",
    );
    expect(grid.scrollTop).toBe(42);
  });
});

/**
 * The policy itself (how many columns / visible rows for a given option count)
 * is asserted once in tests/derive/optionsGridLayout.test.ts. This checks the
 * renderer stamps exactly what the policy returns onto the grid — including
 * reading the live viewport, so a resize is picked up on the next render.
 */
describe("renderSuggestionGrid — icons and pictures are all-or-nothing", () => {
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
  const visuals = (parent: HTMLElement) =>
    parent.querySelectorAll(".magicx-aia-option-icon, .magicx-aia-option-image").length;

  it("draws every row's icon or picture when every option has one", () => {
    const parent = document.createElement("div");
    render(parent, [iconed, pictured]);
    expect(visuals(parent)).toBe(2);
  });

  it("draws none when one option has neither", () => {
    const parent = document.createElement("div");
    render(parent, [iconed, pictured, bare]);
    expect(visuals(parent)).toBe(0);
  });

  it("brings them back once filtering leaves only options that have one", () => {
    const parent = document.createElement("div");
    render(parent, [iconed, bare]);
    expect(visuals(parent)).toBe(0);
    render(parent, [iconed]);
    expect(visuals(parent)).toBe(1);
  });
});

describe("renderSuggestionGrid — applies the shared options-grid policy", () => {
  const makeOptions = (n: number): SuggestionOption[] =>
    Array.from({ length: n }, (_, i) => ({ text: `opt-${i}`, is_tappable: true, kind: null }));

  const originalMatchMedia = window.matchMedia;
  function setViewport(isMobile: boolean) {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: isMobile,
      media: OPTIONS_GRID_MOBILE_QUERY,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
  }
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  function rendered(count: number, isMobile: boolean) {
    setViewport(isMobile);
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, makeOptions(count), -1, vi.fn(), vi.fn(), "lb", false);
    const grid = parent.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    return {
      cols: grid.style.gridTemplateColumns.split(" ").filter(Boolean).length,
      maxHeight: grid.style.getPropertyValue("--aia-grid-max-height"),
    };
  }

  it.each([
    [3, false],
    [4, false],
    [5, false],
    [6, false],
    [7, false],
    [3, true],
    [6, true],
  ])("%i options, mobile=%s", (count, isMobile) => {
    const { cols, maxHeight } = computeOptionsGridLayout(count, isMobile);
    expect(rendered(count, isMobile)).toEqual({ cols, maxHeight });
  });
});

describe("renderSuggestionGrid — entrance choreography", () => {
  const many: SuggestionOption[] = ["a", "b", "c", "d"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  }));

  it("stamps each row's start delay from the input's side outward", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "g1", "below");
    const delays = [...parent.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue(OPTION_ENTER_DELAY_VAR),
    );
    expect(delays).toEqual(["0ms", "40ms", "80ms", "120ms"]);
  });

  it("reverses the order when the dropdown opens above the input", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "g1", "above");
    const delays = [...parent.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue(OPTION_ENTER_DELAY_VAR),
    );
    expect(delays).toEqual(["120ms", "80ms", "40ms", "0ms"]);
  });

  it("gives skeleton rows no stagger", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", true, "g1");
    const delays = [...parent.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue(OPTION_ENTER_DELAY_VAR),
    );
    expect(delays).toEqual(["", "", "", ""]);
  });

  it("marks the grid with the group it shows, before the rows render", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "task type");
    expect(parent.querySelector<HTMLElement>(".aia-grid")?.dataset.aiaGroup).toBe("task type");
  });

  it("rebuilds every row for a new group, even one that spells the same", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "g1");
    const before = parent.querySelector<HTMLElement>("[data-aia-option]");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "g2");
    const after = parent.querySelector<HTMLElement>("[data-aia-option]");
    expect(after).not.toBe(before);
    expect(after?.textContent).toBe("a");
  });

  it("keeps a row's element across re-renders of the same group (no restart mid-rise)", () => {
    const parent = document.createElement("div");
    renderSuggestionGrid(parent, many, -1, vi.fn(), vi.fn(), "lb", false, "g1");
    const before = parent.querySelector<HTMLElement>("[data-aia-option]");
    renderSuggestionGrid(parent, many, 1, vi.fn(), vi.fn(), "lb", false, "g1");
    expect(parent.querySelector<HTMLElement>("[data-aia-option]")).toBe(before);
  });
});

describe("renderSuggestionGrid — parameter name", () => {
  const option = (parameterLabel?: string, matchedText?: string): SuggestionOption[] => [
    {
      text: "Pizza",
      parameter: "flavor",
      is_tappable: true,
      kind: null,
      parameterLabel,
      matchedText,
    },
  ];
  const row = (parent: HTMLElement) => parent.querySelector<HTMLElement>("[data-aia-option]");
  const parameter = (parent: HTMLElement) =>
    row(parent)?.querySelector(".magicx-aia-option-parameter");

  it("draws the parameter's name under the text, inside the text box", () => {
    const parent = document.createElement("div");
    render(parent, option("Flavor"));
    expect(parameter(parent)?.textContent).toBe("Flavor");
    expect(parameter(parent)?.parentElement?.className).toBe("magicx-aia-option-text");
  });

  it("draws nothing for an option without one", () => {
    const parent = document.createElement("div");
    render(parent, option());
    expect(parameter(parent)).toBeNull();
    expect(row(parent)?.textContent).toBe("Pizza");
  });

  // Regression guard: the bold is redrawn in place on every keystroke, and
  // that redraw must not take the parameter's name with it.
  it("keeps the name when the bold is redrawn in place", () => {
    const parent = document.createElement("div");
    render(parent, option("Flavor", "piz"));
    const before = row(parent);
    render(parent, option("Flavor", "pizz"));
    expect(row(parent)).toBe(before);
    expect(row(parent)?.querySelector("strong")?.textContent).toBe("Pizz");
    expect(parameter(parent)?.textContent).toBe("Flavor");
  });

  it("rebuilds the row when the name changes", () => {
    const parent = document.createElement("div");
    render(parent, option("Flavor"));
    const before = row(parent);
    render(parent, option("Type"));
    expect(row(parent)).not.toBe(before);
    expect(parameter(parent)?.textContent).toBe("Type");
  });
});

describe("renderSuggestionGrid — typed match in bold", () => {
  const completion = (matchedText?: string): SuggestionOption[] => [
    { text: "Greek Yogurt", parameter: "product_type", is_tappable: true, kind: null, matchedText },
  ];
  const row = (parent: HTMLElement) => parent.querySelector<HTMLElement>("[data-aia-option]");

  it("draws the typed match in bold and keeps the plain text", () => {
    const parent = document.createElement("div");
    render(parent, completion("greek yo"));
    expect(row(parent)?.querySelector("strong")?.textContent).toBe("Greek Yo");
    expect(
      row(parent)?.querySelector("strong")?.classList.contains("magicx-aia-option-match"),
    ).toBe(true);
    expect(row(parent)?.textContent).toBe("Greek Yogurt");
  });

  it("marks a half-built syllable so it draws in a fainter highlight", () => {
    const parent = document.createElement("div");
    render(parent, [
      { text: "청년주택", parameter: "brand", is_tappable: true, kind: null, matchedText: "청녀" },
    ]);
    const strongs = [...(row(parent)?.querySelectorAll("strong") ?? [])];
    expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
    expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
      false,
      true,
    ]);
    expect(strongs[1].classList.contains("magicx-aia-option-match")).toBe(true);
    expect(row(parent)?.textContent).toBe("청년주택");
  });

  // Regression: the match was part of the row key, so every keystroke rebuilt
  // the rows and replayed their entrance; React and Angular update in place.
  it("updates the bold in place as the typed word grows", () => {
    const parent = document.createElement("div");
    render(parent, completion("greek y"));
    const before = row(parent);
    render(parent, completion("greek yog"));
    expect(row(parent)).toBe(before);
    expect(row(parent)?.querySelector("strong")?.textContent).toBe("Greek Yog");
    expect(row(parent)?.textContent).toBe("Greek Yogurt");
  });

  it("drops the bold when the option no longer carries a match", () => {
    const parent = document.createElement("div");
    render(parent, completion("greek yo"));
    render(parent, completion());
    expect(row(parent)?.querySelector("strong")).toBeNull();
    expect(row(parent)?.textContent).toBe("Greek Yogurt");
  });
});
