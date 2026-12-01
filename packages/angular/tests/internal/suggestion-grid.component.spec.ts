import { Component, type SimpleChanges } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
  OPTIONS_GRID_MOBILE_QUERY,
  planOptionsGrid,
  type SuggestionOption,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { SuggestionGridComponent } from "../../src/lib/internal/suggestion-grid/suggestion-grid.component";

const options: SuggestionOption[] = [
  { text: "email", is_tappable: true, kind: "email" },
  { text: "automation", is_tappable: true, kind: "automation" },
  { text: "insight", is_tappable: true, kind: "insight" },
];

@Component({
  standalone: true,
  imports: [SuggestionGridComponent],
  template: `<aia-suggestion-grid
    [options]="options"
    [activeIndex]="activeIndex"
    [listboxId]="listboxId"
    [groupKey]="groupKey"
  ></aia-suggestion-grid>`,
})
class HostComponent {
  options = options;
  activeIndex = -1;
  listboxId = "test-listbox";
  groupKey = "group-a";
}

describe("SuggestionGridComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    fixture.destroy();
  });

  it("stretches its columns to the full width (250px min, 1fr max)", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    expect(grid?.style.getPropertyValue("--aia-grid-min")).toBe("250px");
    expect(grid?.style.getPropertyValue("--aia-grid-max")).toBe("1fr");
  });

  // Regression: the grid element is reused across suggestions, so a list the
  // user had scrolled kept its offset when the next parameter's options
  // arrived. groupKey has to reach the grid for the reset to fire.
  it("forwards groupKey to the grid's scroll reset", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    grid.scrollTop = 44;

    fixture.componentInstance.groupKey = "group-b";
    fixture.detectChanges();
    expect(grid.scrollTop).toBe(0);
  });

  it("renders all options", () => {
    expect(host.textContent).toContain("email");
    expect(host.textContent).toContain("automation");
    expect(host.textContent).toContain("insight");
  });

  it("renders one option element per option", () => {
    expect(host.querySelectorAll("[data-aia-option]").length).toBe(options.length);
  });

  it("marks the active option as selected", () => {
    fixture.componentInstance.activeIndex = 1;
    fixture.detectChanges();
    const opts = host.querySelectorAll<HTMLElement>("[data-aia-option]");
    expect(opts[1]?.getAttribute("aria-selected")).toBe("true");
    expect(opts[0]?.getAttribute("aria-selected")).toBe("false");
  });

  it("scopes each option id to the listboxId", () => {
    const first = host.querySelector<HTMLElement>("[data-aia-option]");
    expect(first?.id).toBe("test-listbox-option-0");
  });

  // Entrance choreography — the per-row delay comes from the core's
  // optionEnterDelayMs; this checks Angular stamps it and keys rows by group.
  const delays = () =>
    [...host.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue("--aia-option-enter-delay"),
    );

  it("stamps each row's entrance delay from the input's side outward", () => {
    expect(delays()).toEqual(["0ms", "40ms", "80ms"]);
  });

  it("marks the grid with the group it shows", () => {
    expect(host.querySelector<HTMLElement>(".aia-grid")?.dataset.aiaGroup).toBe("group-a");
  });

  it("keeps a row's delay across change detection, and rebuilds rows for a new group", () => {
    const first = host.querySelector<HTMLElement>("[data-aia-option]");
    fixture.componentInstance.activeIndex = 2;
    fixture.detectChanges();
    expect(host.querySelector<HTMLElement>("[data-aia-option]")).toBe(first);
    expect(delays()).toEqual(["0ms", "40ms", "80ms"]);

    fixture.componentInstance.groupKey = "group-b";
    fixture.detectChanges();
    expect(host.querySelector<HTMLElement>("[data-aia-option]")).not.toBe(first);
    expect(delays()).toEqual(["0ms", "40ms", "80ms"]);
  });

  it("keeps one row per option when options of different parameters share a text", () => {
    const shoes = (parameter: string): SuggestionOption => ({
      text: "Shoes",
      is_tappable: true,
      kind: null,
      parameter,
    });
    fixture.componentInstance.options = [
      shoes("Women type"),
      shoes("Men type"),
      { text: "Short", is_tappable: true, kind: null },
    ];
    fixture.detectChanges();

    fixture.componentInstance.options = [
      shoes("Women type"),
      shoes("Men type"),
      shoes("Kids type"),
    ];
    fixture.detectChanges();

    const rows = [...host.querySelectorAll<HTMLElement>("[data-aia-option]")];
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      expect.stringContaining("Shoes"),
      expect.stringContaining("Shoes"),
      expect.stringContaining("Shoes"),
    ]);
    expect(new Set(rows).size).toBe(3);
  });
});

describe("SuggestionGridComponent — entrance order follows optionsPosition", () => {
  @Component({
    standalone: true,
    imports: [SuggestionGridComponent],
    template: `<aia-suggestion-grid
      [options]="options"
      [activeIndex]="-1"
      listboxId="lb"
      groupKey="g"
      [optionsPosition]="position"
      [loading]="loading"
    ></aia-suggestion-grid>`,
  })
  class PositionHost {
    options = options;
    position: "above" | "below" = "above";
    loading = false;
  }

  it("reverses the order when the dropdown opens above the input", () => {
    TestBed.configureTestingModule({ imports: [PositionHost] });
    const fixture = TestBed.createComponent(PositionHost);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const delays = [...host.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue("--aia-option-enter-delay"),
    );
    expect(delays).toEqual(["80ms", "40ms", "0ms"]);
    fixture.destroy();
  });

  it("gives skeleton rows no stagger", () => {
    TestBed.configureTestingModule({ imports: [PositionHost] });
    const fixture = TestBed.createComponent(PositionHost);
    fixture.componentInstance.loading = true;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const delays = [...host.querySelectorAll<HTMLElement>("[data-aia-option]")].map((el) =>
      el.style.getPropertyValue("--aia-option-enter-delay"),
    );
    expect(delays).toEqual(["0ms", "0ms", "0ms"]);
    fixture.destroy();
  });
});

/**
 * The rows/columns policy lives in the core (`computeOptionsGridLayout`) and is
 * asserted there, so Angular can't drift onto its own. This checks the Angular
 * grid applies the core's answer for the option count and viewport it sees.
 */
describe("SuggestionGridComponent — applies the shared options-grid policy", () => {
  const makeOptions = (n: number): SuggestionOption[] =>
    Array.from({ length: n }, (_, i) => ({ text: `opt-${i}`, is_tappable: true, kind: null }));

  let fixture: ComponentFixture<SuggestionGridComponent>;
  const originalMatchMedia = window.matchMedia;
  function setViewport(isMobile: boolean) {
    window.matchMedia = jest.fn().mockReturnValue({
      matches: isMobile,
      media: OPTIONS_GRID_MOBILE_QUERY,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as unknown as typeof window.matchMedia;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SuggestionGridComponent] });
    fixture = TestBed.createComponent(SuggestionGridComponent);
  });
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    fixture.destroy();
  });

  // ngOnChanges recomputes the measurement-free baseline plan for the current
  // options + live matchMedia, so one fixture can be re-probed across
  // counts/viewports without reconfiguring the module. (jsdom can't measure
  // rows, so the measured two-column upgrade never fires here — the plan is
  // always the baseline `planOptionsGrid(count, isMobile, null, null)`, and
  // the upgrade's fit decision is asserted in the core's own suite.)
  function layout(count: number, isMobile: boolean): { template: string; maxHeight: string } {
    setViewport(isMobile);
    fixture.componentInstance.options = makeOptions(count);
    fixture.componentInstance.ngOnChanges({ options: {} } as unknown as SimpleChanges);
    return {
      template: fixture.componentInstance.plan.template,
      maxHeight: fixture.componentInstance.plan.maxHeight,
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
    const { template, maxHeight } = planOptionsGrid(count, isMobile, null, null);
    expect(layout(count, isMobile)).toEqual({ template, maxHeight });
  });

  // --aia-option-peek: the cap carries the consumer's peek only when the list
  // scrolls, so a list where every option fits is capped as before.
  it.each([
    [4, false, "calc(4 * var(--aia-option-row-height, 37px) + "],
    [
      7,
      false,
      "calc((4 + max(0, var(--aia-option-peek, 0))) * var(--aia-option-row-height, 37px) + ",
    ],
    [5, true, "calc(5 * var(--aia-option-row-height, 37px) + "],
    [
      6,
      true,
      "calc((5 + max(0, var(--aia-option-peek, 0))) * var(--aia-option-row-height, 37px) + ",
    ],
  ])("%i options, mobile=%s: the cap handed to the grid", (count, isMobile, start) => {
    expect(layout(count, isMobile).maxHeight).toBe(
      `${start}var(--aia-grid-scroll-top, 0px) + var(--aia-grid-scroll-bottom, 0px))`,
    );
  });

  it("renders the plan's template onto the grid element", () => {
    setViewport(false);
    fixture.componentInstance.options = makeOptions(6);
    fixture.componentInstance.ngOnChanges({ options: {} } as unknown as SimpleChanges);
    fixture.detectChanges();
    const grid = fixture.nativeElement.querySelector(".aia-grid") as HTMLElement;
    expect(grid.style.gridTemplateColumns).toBe(planOptionsGrid(6, false, null, null).template);
  });
});

describe("SuggestionGridComponent — icons and pictures are all-or-nothing", () => {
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

  function visualsFor(opts: SuggestionOption[]): number {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.options = opts;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const count = el.querySelectorAll(".aia-suggestion-icon, .aia-suggestion-image").length;
    fixture.destroy();
    return count;
  }

  it("draws every row's icon or picture when every option has one", () => {
    expect(visualsFor([iconed, pictured])).toBe(2);
  });

  it("draws none when one option has neither", () => {
    expect(visualsFor([iconed, pictured, bare])).toBe(0);
  });
});
