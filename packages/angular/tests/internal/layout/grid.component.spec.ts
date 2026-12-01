import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { GridComponent } from "../../../src/lib/internal/layout/grid.component";

@Component({
  standalone: true,
  imports: [GridComponent],
  template: `<aia-grid
    [min]="min"
    [max]="max"
    [scroll]="scroll"
    [maxHeight]="maxHeight"
    [scrollResetKey]="scrollResetKey"
  >
    <div data-aia-option="" id="opt-0">email</div>
    <div data-aia-option="" id="opt-1">automation</div>
  </aia-grid>`,
})
class HostComponent {
  min = "250px";
  max = "250px";
  scroll = true;
  maxHeight?: string;
  scrollResetKey = "group-a";
}

describe("GridComponent (layout primitive)", () => {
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

  it("projects its children into the grid", () => {
    expect(host.textContent).toContain("email");
    expect(host.textContent).toContain("automation");
    expect(host.querySelectorAll("[data-aia-option]").length).toBe(2);
  });

  it("applies the aia-grid class and the scroll variant", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    expect(grid).toBeTruthy();
    expect(grid?.hasAttribute("data-scroll")).toBe(true);
  });

  it("forwards min/max as --aia-grid-* custom properties", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    expect(grid?.style.getPropertyValue("--aia-grid-min")).toBe("250px");
    expect(grid?.style.getPropertyValue("--aia-grid-max")).toBe("250px");
  });

  // Regression: the dropdown reuses one grid across suggestions, so a list the
  // user had scrolled kept its offset when the next parameter's options
  // arrived. A changed scrollResetKey sends it back to the top.
  it("scrolls the grid back to the top when scrollResetKey changes", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    if (!grid) throw new Error("grid not rendered");
    grid.scrollTop = 44;

    // An unchanged key doesn't reach ngOnChanges at all, so re-rendering the
    // same group leaves the offset alone. Re-render via a different input to
    // prove the reset isn't firing on every change-detection pass.
    fixture.componentInstance.maxHeight = "200px";
    fixture.detectChanges();
    expect(grid.scrollTop).toBe(44);

    fixture.componentInstance.scrollResetKey = "group-b";
    fixture.detectChanges();
    expect(grid.scrollTop).toBe(0);
  });

  it("renders the grid as a single element with no wrapper", () => {
    const grid = host.querySelector<HTMLElement>(".aia-grid");
    expect(grid).toBeTruthy();
    expect(grid?.parentElement?.tagName.toLowerCase()).toBe("aia-grid");
  });
});
