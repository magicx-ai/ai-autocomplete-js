import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { SuggestionOption } from "@magicx-eng/ai-autocomplete-vanilla";
import { SuggestionItemComponent } from "../../src/lib/internal/suggestion-item/suggestion-item.component";

const tappable: SuggestionOption = {
  text: "automation",
  is_tappable: true,
  kind: "automation",
};
const nonTappable: SuggestionOption = {
  text: "or type something else...",
  is_tappable: false,
  kind: null,
};

@Component({
  standalone: true,
  imports: [SuggestionItemComponent],
  template: `<aia-suggestion-item
    [option]="option"
    [isHighlighted]="isHighlighted"
    [id]="'opt-0'"
    [showIcon]="showIcon"
    [showImage]="showImage"
    [showCount]="showCount"
    (select)="onSelect($event)"
  ></aia-suggestion-item>`,
})
class HostComponent {
  option: SuggestionOption = tappable;
  isHighlighted = false;
  showIcon = true;
  showImage = true;
  showCount = true;
  selected: SuggestionOption | null = null;
  selectCount = 0;
  onSelect(option: SuggestionOption): void {
    this.selected = option;
    this.selectCount += 1;
  }
}

describe("SuggestionItemComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  it("lifts the row the typed phrase is spelling out", () => {
    fixture.componentInstance.option = { ...tappable, liveMatch: true };
    fixture.detectChanges();
    const row = host.querySelector("[role=option]") as HTMLElement;
    expect(row.classList.contains("aia-suggestion-item-live-match")).toBe(true);
    fixture.componentInstance.option = tappable;
    fixture.detectChanges();
    expect(row.classList.contains("aia-suggestion-item-live-match")).toBe(false);
  });

  it("draws the typed fragment's match in bold and keeps the plain text", () => {
    fixture.componentInstance.option = {
      text: "blueberry greek yogurt",
      is_tappable: true,
      kind: null,
      matchedText: "yo",
    };
    fixture.detectChanges();
    const row = host.querySelector("[role=option]") as HTMLElement;
    expect(row.querySelector("strong")?.textContent).toBe("yo");
    expect(row.querySelector("strong")?.classList.contains("aia-suggestion-match")).toBe(true);
    expect(row.textContent?.replace(/\s+/g, " ").trim()).toBe("blueberry greek yogurt");
  });

  it("marks a half-built syllable so it draws in a fainter highlight", () => {
    fixture.componentInstance.option = {
      text: "청년주택",
      is_tappable: true,
      kind: null,
      matchedText: "청녀",
    };
    fixture.detectChanges();
    const row = host.querySelector("[role=option]") as HTMLElement;
    const strongs = Array.from(row.querySelectorAll("strong"));
    expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
    expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
      false,
      true,
    ]);
    expect(strongs[1].classList.contains("aia-suggestion-match")).toBe(true);
    expect(row.textContent?.replace(/\s+/g, " ").trim()).toBe("청년주택");
  });

  it("draws the parameter's name under the text, and nothing without one", () => {
    fixture.componentInstance.option = {
      text: "Pizza",
      is_tappable: true,
      kind: null,
      parameterLabel: "Flavor",
    };
    fixture.detectChanges();
    const parameter = host.querySelector(".aia-suggestion-text .aia-suggestion-parameter");
    expect(parameter?.textContent).toBe("Flavor");

    fixture.componentInstance.option = { text: "Pizza", is_tappable: true, kind: null };
    fixture.detectChanges();
    expect(host.querySelector(".aia-suggestion-parameter")).toBeNull();
  });

  // Regression: a fresh parts array per check made ngFor rebuild the label on every hover.
  it("keeps the label's nodes when only the highlight changes", () => {
    fixture.componentInstance.option = {
      text: "blueberry greek yogurt",
      is_tappable: true,
      kind: null,
      matchedText: "yo",
    };
    fixture.detectChanges();
    const strong = host.querySelector("[role=option] strong");
    fixture.componentInstance.isHighlighted = true;
    fixture.detectChanges();
    expect(host.querySelector("[role=option]")?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("[role=option] strong")).toBe(strong);
  });

  afterEach(() => {
    fixture.destroy();
  });

  // Set the per-test inputs, then run the first change-detection pass. Inputs
  // must be assigned before detectChanges so the component renders with them.
  function setup(option: SuggestionOption, isHighlighted = false): void {
    fixture.componentInstance.option = option;
    fixture.componentInstance.isHighlighted = isHighlighted;
    fixture.detectChanges();
  }

  describe("option icons", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

    it("draws a sanitized icon before the text and stamps the name on the row", () => {
      setup({ text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null });
      const row = host.querySelector<HTMLElement>("[role='option']");
      const icon = row?.querySelector(".aia-suggestion-icon");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(icon?.nextElementSibling?.classList.contains("aia-suggestion-text")).toBe(true);
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("apple");
      expect(row?.getAttribute("data-aia-icon")).toBe("apple");
    });

    it("draws no icon when showIcon is false, and draws it once toggled on", () => {
      fixture.componentInstance.showIcon = false;
      setup({ text: "apple", icon: "apple", icon_svg: svg, is_tappable: true, kind: null });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-icon")).toBeNull();
      expect(row?.hasAttribute("data-aia-icon")).toBe(false);
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("apple");

      fixture.componentInstance.showIcon = true;
      fixture.detectChanges();
      expect(row?.querySelector(".aia-suggestion-icon svg")).not.toBeNull();
    });

    it("renders no icon, and no name prefix, when the markup fails sanitizing", () => {
      setup({
        text: "apple",
        icon: "apple",
        icon_svg: "<div>nope</div>",
        is_tappable: true,
        kind: null,
      });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-icon")).toBeNull();
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("apple");
      expect(row?.hasAttribute("data-aia-icon")).toBe(false);
    });

    it("shows the text alone, never the icon's name, when there is no markup", () => {
      setup({ text: "pizza", icon: "pizza", is_tappable: true, kind: null });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-icon")).toBeNull();
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("pizza");
      expect(row?.hasAttribute("data-aia-icon")).toBe(false);
    });
  });

  describe("option pictures and counts", () => {
    const pictured: SuggestionOption = {
      text: "white",
      image_url: "https://cdn.example/white.jpg",
      item_count: 3,
      is_tappable: true,
      kind: null,
    };
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

    it("draws the picture as a decorative tile before the text and the count after it", () => {
      setup(pictured);
      const row = host.querySelector<HTMLElement>("[role='option']");
      const tile = row?.querySelector<HTMLElement>(".aia-suggestion-image");
      expect(tile?.getAttribute("aria-hidden")).toBe("true");
      const img = tile?.querySelector("img");
      expect(img?.getAttribute("src")).toBe("https://cdn.example/white.jpg");
      expect(img?.getAttribute("alt")).toBe("");
      expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(tile?.nextElementSibling?.className).toBe("aia-suggestion-text");
      expect(row?.getAttribute("data-aia-image")).toBe("");
      const count = row?.querySelector(".aia-suggestion-count");
      expect(count?.textContent).toBe("3");
      expect(count?.previousElementSibling?.className).toBe("aia-suggestion-text");
      expect(row?.getAttribute("data-aia-item-count")).toBe("3");
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("white");
    });

    it("draws an All row's pictures together in one tile", () => {
      setup({
        ...pictured,
        text: "All",
        image_url: "https://cdn.example/a.jpg",
        imageCollage: ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"],
      });
      const tile = host.querySelector<HTMLElement>(".aia-suggestion-image");
      expect(tile?.getAttribute("data-aia-collage")).toBe("2");
      expect(
        Array.from(tile?.querySelectorAll("img") ?? [], (img) => img.getAttribute("src")),
      ).toEqual(["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"]);
    });

    // The tile's fill is the placeholder until the picture paints; the CSS
    // drops it on this attribute.
    it("marks the tile once its picture loads", () => {
      setup(pictured);
      const tile = host.querySelector(".aia-suggestion-image");
      expect(tile?.hasAttribute("data-aia-image-loaded")).toBe(false);
      tile?.querySelector("img")?.dispatchEvent(new Event("load"));
      fixture.detectChanges();
      expect(tile?.hasAttribute("data-aia-image-loaded")).toBe(true);
    });

    it("falls back from a Shopify thumbnail to the original before hiding the picture", () => {
      const original = "https://cdn.shopify.com/s/files/1/0618/files/white.png?v=7";
      setup({ ...pictured, image_url: original });
      const img = host.querySelector<HTMLImageElement>(".aia-suggestion-image img");
      expect(img?.getAttribute("src")).toBe(`${original}&width=120&format=pjpg`);
      img?.dispatchEvent(new Event("error"));
      fixture.detectChanges();
      expect(img?.getAttribute("src")).toBe(original);
      expect(img?.hidden).toBe(false);
      img?.dispatchEvent(new Event("error"));
      fixture.detectChanges();
      expect(img?.hidden).toBe(true);
      expect(host.querySelector(".aia-suggestion-image")).not.toBeNull();
    });

    it("keeps the tile but hides a picture that fails to load", () => {
      setup(pictured);
      const img = host.querySelector<HTMLImageElement>(".aia-suggestion-image img");
      img?.dispatchEvent(new Event("error"));
      fixture.detectChanges();
      expect(img?.hidden).toBe(true);
      expect(host.querySelector(".aia-suggestion-image")).not.toBeNull();
    });

    it("draws no picture for a URL that is not http(s)", () => {
      setup({ ...pictured, image_url: "javascript:alert(1)" });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-image")).toBeNull();
      expect(row?.hasAttribute("data-aia-image")).toBe(false);
      expect(row?.querySelector(".aia-suggestion-count")?.textContent).toBe("3");
    });

    it("lets the picture stand in for the icon, and falls back to the icon when images are off", () => {
      setup({ ...pictured, icon: "shirt", icon_svg: svg });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-image img")).not.toBeNull();
      expect(row?.querySelector(".aia-suggestion-icon")).toBeNull();
      expect(row?.hasAttribute("data-aia-icon")).toBe(false);

      fixture.componentInstance.showImage = false;
      fixture.detectChanges();
      expect(row?.querySelector(".aia-suggestion-image")).toBeNull();
      expect(row?.querySelector(".aia-suggestion-icon svg")).not.toBeNull();
      expect(row?.getAttribute("data-aia-icon")).toBe("shirt");
    });

    it("draws no picture when showImage is false and no count when showCount is false", () => {
      fixture.componentInstance.showImage = false;
      fixture.componentInstance.showCount = false;
      setup(pictured);
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-image")).toBeNull();
      expect(row?.querySelector(".aia-suggestion-count")).toBeNull();
      expect(row?.hasAttribute("data-aia-image")).toBe(false);
      expect(row?.hasAttribute("data-aia-item-count")).toBe(false);
      expect(row?.querySelector(".aia-suggestion-text")?.textContent).toBe("white");
    });

    it("shows no count for an option the server did not count", () => {
      setup({ ...pictured, item_count: undefined });
      const row = host.querySelector<HTMLElement>("[role='option']");
      expect(row?.querySelector(".aia-suggestion-count")).toBeNull();
      expect(row?.hasAttribute("data-aia-item-count")).toBe(false);
    });
  });

  it("renders option text", () => {
    setup(tappable);
    expect(host.textContent).toContain("automation");
  });

  it("has role=option and aria-selected", () => {
    setup(tappable, true);
    const el = host.querySelector("[data-aia-option]");
    expect(el?.getAttribute("role")).toBe("option");
    expect(el?.getAttribute("aria-selected")).toBe("true");
  });

  it("calls onSelect when tappable option is clicked", () => {
    setup(tappable);
    const el = host.querySelector<HTMLDivElement>("[data-aia-option]");
    el?.click();
    expect(fixture.componentInstance.selected).toEqual(tappable);
  });

  it("does not call onSelect when non-tappable option is clicked", () => {
    setup(nonTappable);
    const el = host.querySelector<HTMLDivElement>("[data-aia-option]");
    el?.click();
    expect(fixture.componentInstance.selected).toBeNull();
  });

  it("renders with data-aia-option attribute", () => {
    setup(tappable);
    expect(host.querySelector("[data-aia-option]")).not.toBeNull();
  });

  it("answers once for a double click, and again for a tap after the selection window", () => {
    const now = jest.spyOn(performance, "now").mockReturnValue(1000);
    setup(tappable);
    const row = host.querySelector("[data-aia-option]") as HTMLElement;
    row.click();
    now.mockReturnValue(1080);
    row.click();
    expect(fixture.componentInstance.selectCount).toBe(1);
    // Say the request failed and the same row is still on screen: tapping it works.
    now.mockReturnValue(1400);
    row.click();
    expect(fixture.componentInstance.selectCount).toBe(2);
    now.mockRestore();
  });
});
