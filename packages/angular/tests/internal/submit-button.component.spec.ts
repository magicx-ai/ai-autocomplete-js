import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { SubmitButtonComponent } from "../../src/lib/internal/submit-button/submit-button.component";

describe("SubmitButtonComponent", () => {
  let fixture: ComponentFixture<SubmitButtonComponent>;
  let button: () => HTMLButtonElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SubmitButtonComponent] });
    fixture = TestBed.createComponent(SubmitButtonComponent);
    button = () =>
      (fixture.nativeElement as HTMLElement).querySelector("button") as HTMLButtonElement;
  });

  it("marks itself ready only when told the request is complete", () => {
    fixture.detectChanges();
    expect(button().hasAttribute("data-aia-ready")).toBe(false);
    fixture.componentRef.setInput("ready", true);
    fixture.detectChanges();
    expect(button().getAttribute("data-aia-ready")).toBe("");
    fixture.componentRef.setInput("ready", false);
    fixture.detectChanges();
    expect(button().hasAttribute("data-aia-ready")).toBe(false);
  });
});
