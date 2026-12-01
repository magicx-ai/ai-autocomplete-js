import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { PillListComponent } from "../../src/lib/internal/pill-list/pill-list.component";

const pills: Suggestion[] = [
  {
    parameter: "task",
    text: "type",
    required: true,
    options: [{ text: "email", is_tappable: true, kind: "email" }],
  },
  {
    parameter: "goal",
    text: "goal",
    required: false,
    options: [{ text: "onboard", is_tappable: true, kind: null }],
  },
];

@Component({
  standalone: true,
  imports: [PillListComponent],
  template: `<aia-pill-list
    [pills]="pills"
    [activePillIndex]="0"
    [activeSelected]="activeSelected"
    (selectPill)="onSelectPill($event)"
  ></aia-pill-list>`,
})
class HostComponent {
  pills: Suggestion[] = pills;
  activeSelected = false;
  selectedIndex: number | null = null;
  onSelectPill(index: number): void {
    this.selectedIndex = index;
  }
}

describe("PillListComponent", () => {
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

  it("renders all pill labels", () => {
    expect(host.textContent).toContain("type");
    expect(host.textContent).toContain("goal");
  });

  it("calls onSelectPill with correct index when clicked", () => {
    const buttons = host.querySelectorAll<HTMLButtonElement>("[data-aia-pill]");
    buttons[1]?.click();
    expect(fixture.componentInstance.selectedIndex).toBe(1);
  });

  it("renders the active pill selected (full opacity) when activeSelected is set", () => {
    fixture.componentInstance.activeSelected = true;
    fixture.detectChanges();
    const first = host.querySelector<HTMLButtonElement>("[data-aia-pill]");
    expect(first?.style.getPropertyValue("--aia-pill-opacity")).toBe("1");
  });

  it("renders the active pill in the first state (0.7) when not selected", () => {
    // Until the active pill is selected (an option is highlighted in auto mode,
    // or the pill is tapped in manual mode) it sits at the positional `first`
    // tier rather than `selected`.
    const first = host.querySelector<HTMLButtonElement>("[data-aia-pill]");
    expect(first?.style.getPropertyValue("--aia-pill-opacity")).toBe("0.7");
  });

  it("renders subsequent (non-active) pills with lower opacity", () => {
    const buttons = host.querySelectorAll<HTMLButtonElement>("[data-aia-pill]");
    const opacity = Number(buttons[1]?.style.getPropertyValue("--aia-pill-opacity"));
    expect(opacity).toBeLessThan(1);
  });

  it("renders empty when no pills", () => {
    fixture.componentInstance.pills = [];
    fixture.detectChanges();
    expect(host.querySelectorAll("[data-aia-pill]").length).toBe(0);
  });

  it("renders pills with data-aia-pill attribute", () => {
    expect(host.querySelectorAll("[data-aia-pill]").length).toBe(pills.length);
  });
});
