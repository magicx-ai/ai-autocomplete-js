import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SuggestionItem } from "../../src/components/SuggestionItem";

describe("SuggestionItem", () => {
  const tappableOption = { text: "automation", is_tappable: true, kind: "automation" as const };
  const nonTappableOption = { text: "or type something else...", is_tappable: false, kind: null };

  it("renders option text", () => {
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    expect(screen.getByText("automation")).toBeInTheDocument();
  });

  it("lifts the row the typed phrase is spelling out, but not while loading", () => {
    const live = { ...tappableOption, liveMatch: true };
    const { rerender } = render(
      <SuggestionItem
        option={live}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const row = screen.getByRole("option");
    expect(row.className).toMatch(/aia-liveMatch-/);
    rerender(
      <SuggestionItem
        option={live}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
        loading
      />,
    );
    expect(screen.getByRole("option").className).not.toMatch(/aia-liveMatch-/);
  });

  it("draws the typed fragment's match in bold and keeps the plain text", () => {
    render(
      <SuggestionItem
        option={{
          text: "blueberry greek yogurt",
          is_tappable: true,
          kind: null,
          matchedText: "yo",
        }}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const row = screen.getByRole("option");
    expect(row.querySelector("strong")?.textContent).toBe("yo");
    expect(row.querySelector("strong")?.classList.contains("magicx-aia-option-match")).toBe(true);
    expect(row.textContent).toBe("blueberry greek yogurt");
  });

  it("marks a half-built syllable so it draws in a fainter highlight", () => {
    render(
      <SuggestionItem
        option={{ text: "청년주택", is_tappable: true, kind: null, matchedText: "청녀" }}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const strongs = [...screen.getByRole("option").querySelectorAll("strong")];
    expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
    expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
      false,
      true,
    ]);
    expect(strongs[1].classList.contains("magicx-aia-option-match")).toBe(true);
    expect(screen.getByRole("option").textContent).toBe("청년주택");
  });

  it("draws the parameter's name under the text, and nothing without one", () => {
    const props = { isHighlighted: false, onSelect: vi.fn(), onHighlight: vi.fn(), id: "opt-0" };
    const { rerender } = render(
      <SuggestionItem
        option={{ text: "Pizza", is_tappable: true, kind: null, parameterLabel: "Flavor" }}
        {...props}
      />,
    );
    expect(screen.getByText("Flavor").className).toContain("magicx-aia-option-parameter");
    expect(screen.getByRole("option").textContent).toBe("Pizza Flavor");

    rerender(
      <SuggestionItem option={{ text: "Pizza", is_tappable: true, kind: null }} {...props} />,
    );
    expect(screen.queryByText("Flavor")).toBeNull();
  });

  describe("option icons", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

    it("draws a sanitized icon before the text and stamps the name on the row", () => {
      render(
        <SuggestionItem
          option={{ text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      const icon = row.querySelector("[aria-hidden='true']");
      expect(icon?.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(icon?.nextElementSibling?.textContent).toBe("apple");
      expect(row.textContent).toBe("apple");
      expect(row).toHaveAttribute("data-aia-icon", "apple");
    });

    it("draws no icon when showIcon is false", () => {
      render(
        <SuggestionItem
          option={{ text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
          showIcon={false}
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("svg")).toBeNull();
      expect(row).not.toHaveAttribute("data-aia-icon");
      expect(row.textContent).toBe("apple");
    });

    it("carries the stable global class alongside the module class", () => {
      render(
        <SuggestionItem
          option={{ text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      expect(
        screen.getByRole("option").querySelector(".magicx-aia-option-icon svg"),
      ).not.toBeNull();
    });

    it("renders no icon, and no name prefix, when the markup fails sanitizing", () => {
      render(
        <SuggestionItem
          option={{
            text: "apple",
            icon: "apple",
            icon_svg: "<div>nope</div>",
            is_tappable: true,
            kind: null,
          }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("svg")).toBeNull();
      expect(row.textContent).toBe("apple");
      expect(row).not.toHaveAttribute("data-aia-icon");
    });

    it("shows the text alone, never the icon's name, when there is no markup", () => {
      render(
        <SuggestionItem
          option={{ text: "pizza", icon: "pizza", is_tappable: true, kind: null }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("svg")).toBeNull();
      expect(row.textContent).toBe("pizza");
      expect(row).not.toHaveAttribute("data-aia-icon");
    });
  });

  describe("option pictures and counts", () => {
    const pictured = {
      text: "white",
      image_url: "https://cdn.example/white.jpg",
      item_count: 3,
      is_tappable: true,
      kind: null,
    };
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

    it("draws an All row's pictures together in one tile", () => {
      render(
        <SuggestionItem
          option={{
            ...pictured,
            text: "All",
            image_url: "https://cdn.example/a.jpg",
            imageCollage: [
              "https://cdn.example/a.jpg",
              "https://cdn.example/b.jpg",
              "https://cdn.example/c.jpg",
              "https://cdn.example/d.jpg",
            ],
          }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const tile = screen.getByRole("option").querySelector(".magicx-aia-option-image");
      expect(tile?.getAttribute("data-aia-collage")).toBe("4");
      expect(
        Array.from(tile?.querySelectorAll("img") ?? [], (img) => img.getAttribute("src")),
      ).toEqual([
        "https://cdn.example/a.jpg",
        "https://cdn.example/b.jpg",
        "https://cdn.example/c.jpg",
        "https://cdn.example/d.jpg",
      ]);
    });

    it("draws the picture as a decorative tile before the text and the count after it", () => {
      render(
        <SuggestionItem
          option={pictured}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      const tile = row.querySelector(".magicx-aia-option-image");
      expect(tile?.getAttribute("aria-hidden")).toBe("true");
      const img = tile?.querySelector("img");
      expect(img?.getAttribute("src")).toBe("https://cdn.example/white.jpg");
      expect(img?.getAttribute("alt")).toBe("");
      expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(tile?.nextElementSibling?.textContent).toBe("white");
      expect(row).toHaveAttribute("data-aia-image", "");
      const count = row.querySelector(".magicx-aia-option-count");
      expect(count?.textContent).toBe("3");
      expect(count?.previousElementSibling?.textContent).toBe("white");
      expect(row).toHaveAttribute("data-aia-item-count", "3");
      expect(row.textContent).toBe("white3");
    });

    it("keeps the tile but hides a picture that fails to load", () => {
      render(
        <SuggestionItem
          option={pictured}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const img = screen.getByRole("option").querySelector("img");
      if (!img) throw new Error("no picture");
      fireEvent.error(img);
      expect(img).toHaveAttribute("hidden");
      expect(screen.getByRole("option").querySelector(".magicx-aia-option-image")).not.toBeNull();
    });

    // The tile's fill is the placeholder until the picture paints; the CSS
    // drops it on this attribute.
    it("marks the tile once its picture loads", () => {
      render(
        <SuggestionItem
          option={pictured}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const tile = screen.getByRole("option").querySelector(".magicx-aia-option-image");
      const img = tile?.querySelector("img");
      if (!tile || !img) throw new Error("no picture");
      expect(tile).not.toHaveAttribute("data-aia-image-loaded");
      fireEvent.load(img);
      expect(tile).toHaveAttribute("data-aia-image-loaded");
    });

    it("falls back from a Shopify thumbnail to the original before hiding the picture", () => {
      const original = "https://cdn.shopify.com/s/files/1/0618/files/white.png?v=7";
      render(
        <SuggestionItem
          option={{ ...pictured, image_url: original }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const img = screen.getByRole("option").querySelector("img");
      if (!img) throw new Error("no picture");
      expect(img).toHaveAttribute("src", `${original}&width=120&format=pjpg`);
      fireEvent.error(img);
      expect(img).toHaveAttribute("src", original);
      expect(img).not.toHaveAttribute("hidden");
      fireEvent.error(img);
      expect(img).toHaveAttribute("hidden");
      expect(screen.getByRole("option").querySelector(".magicx-aia-option-image")).not.toBeNull();
    });

    it("draws no picture for a URL that is not http(s)", () => {
      render(
        <SuggestionItem
          option={{ ...pictured, image_url: "javascript:alert(1)" }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("img")).toBeNull();
      expect(row).not.toHaveAttribute("data-aia-image");
      expect(row.querySelector(".magicx-aia-option-count")?.textContent).toBe("3");
    });

    it("lets the picture stand in for the icon, and falls back to the icon when images are off", () => {
      const both = { ...pictured, icon: "shirt", icon_svg: svg };
      const { rerender } = render(
        <SuggestionItem
          option={both}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("img")).not.toBeNull();
      expect(row.querySelector("svg")).toBeNull();
      expect(row).not.toHaveAttribute("data-aia-icon");

      rerender(
        <SuggestionItem
          option={both}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
          showImage={false}
        />,
      );
      expect(row.querySelector("img")).toBeNull();
      expect(row.querySelector(".magicx-aia-option-icon svg")).not.toBeNull();
      expect(row).toHaveAttribute("data-aia-icon", "shirt");
    });

    it("draws no picture when showImage is false and no count when showCount is false", () => {
      render(
        <SuggestionItem
          option={pictured}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
          showImage={false}
          showCount={false}
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector("img")).toBeNull();
      expect(row.querySelector(".magicx-aia-option-count")).toBeNull();
      expect(row).not.toHaveAttribute("data-aia-image");
      expect(row).not.toHaveAttribute("data-aia-item-count");
      expect(row.textContent).toBe("white");
    });

    it("shows no count for an option the server did not count", () => {
      render(
        <SuggestionItem
          option={{ ...pictured, item_count: undefined }}
          isHighlighted={false}
          onSelect={vi.fn()}
          onHighlight={vi.fn()}
          id="opt-0"
        />,
      );
      const row = screen.getByRole("option");
      expect(row.querySelector(".magicx-aia-option-count")).toBeNull();
      expect(row).not.toHaveAttribute("data-aia-item-count");
    });
  });

  it("has role=option and aria-selected", () => {
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={true}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const el = screen.getByRole("option");
    expect(el).toHaveAttribute("aria-selected", "true");
  });

  it("calls onSelect when tappable option is clicked", () => {
    const onSelect = vi.fn();
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={false}
        onSelect={onSelect}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    fireEvent.click(screen.getByText("automation"));
    expect(onSelect).toHaveBeenCalledWith(tappableOption);
  });

  it("does not call onSelect when non-tappable option is clicked", () => {
    const onSelect = vi.fn();
    render(
      <SuggestionItem
        option={nonTappableOption}
        isHighlighted={false}
        onSelect={onSelect}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    fireEvent.click(screen.getByText("or type something else..."));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("renders with data-aia-option attribute", () => {
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={false}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    expect(screen.getByRole("option")).toHaveAttribute("data-aia-option", "");
  });

  it("answers once for a double click, and again for a tap after the selection window", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const onSelect = vi.fn();
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={false}
        onSelect={onSelect}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const row = screen.getByRole("option");
    fireEvent.click(row);
    now.mockReturnValue(1080);
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
    // Say the request failed and the same row is still on screen: tapping it works.
    now.mockReturnValue(1400);
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it("lets a multi-select row be ticked and unticked quickly", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const onSelect = vi.fn();
    render(
      <SuggestionItem
        option={tappableOption}
        isHighlighted={false}
        checked={false}
        onSelect={onSelect}
        onHighlight={vi.fn()}
        id="opt-0"
      />,
    );
    const box = screen.getByRole("option").querySelector("[data-aia-checkbox]") as HTMLElement;
    fireEvent.click(box);
    now.mockReturnValue(1050);
    fireEvent.click(box);
    expect(onSelect).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });
});
