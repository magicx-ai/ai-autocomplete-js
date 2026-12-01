import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AIAutocompleteComponent } from "../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "./mocks/fetch";

/**
 * The DOM markers the consumer-isolation reset in the appearance copies scopes
 * to: everything the component renders sits under `[data-aia-input-wrapper]`
 * or `[data-aia-dropdown]`, and a consumer's own submit template renders
 * inside a `[data-aia-submit-slot]` the reset steps around.
 */
@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete [apiConfig]="apiConfig" [autoFocus]="false"></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `
    <ng-template #btn><button class="my-button">Go</button></ng-template>
    <ai-autocomplete [apiConfig]="apiConfig" [autoFocus]="false" [submitButton]="btn"></ai-autocomplete>
  `,
})
class HostWithCustomSubmitComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("consumer isolation markers", () => {
  beforeEach(() => installFetchStub());
  afterEach(() => jest.clearAllMocks());

  it("renders everything under the two reset roots, with the built-in submit inside the wrapper", () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    const root = host.querySelector(".magicx-aia-container") as HTMLElement;
    const wrapper = root.querySelector("[data-aia-input-wrapper]");
    const dropdown = root.querySelector("[data-aia-dropdown]");
    expect(wrapper).not.toBeNull();
    expect(dropdown).not.toBeNull();
    // The dropdown's host element and the wrapper are the root's only children.
    expect(Array.from(root.children).map((c) => c.tagName.toLowerCase())).toEqual([
      "ai-autocomplete-dropdown",
      "div",
    ]);
    expect(wrapper?.contains(root.querySelector("[data-aia-input]"))).toBe(true);
    expect(wrapper?.contains(root.querySelector("[data-aia-submit]"))).toBe(true);
    expect(root.querySelector("[data-aia-submit-slot]")).toBeNull();
    fixture.destroy();
  });

  it("wraps a consumer-provided submit template in a slot the reset skips", () => {
    TestBed.configureTestingModule({ imports: [HostWithCustomSubmitComponent] });
    const fixture = TestBed.createComponent(HostWithCustomSubmitComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    const slot = host.querySelector("[data-aia-submit-slot]");
    expect(slot).not.toBeNull();
    expect(slot?.hasAttribute("data-aia-submit")).toBe(true);
    expect(slot?.querySelector("button.my-button")).not.toBeNull();
    expect(host.querySelector("[data-aia-input-wrapper]")?.contains(slot)).toBe(true);
    fixture.destroy();
  });

  it("gives the grid host a class-bound rule, so the reset cannot undo its layout transparency", async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const gridHost = (fixture.nativeElement as HTMLElement).querySelector("aia-grid");
    expect(gridHost).not.toBeNull();
    expect(gridHost?.classList.contains("aia-grid-host")).toBe(true);
    fixture.destroy();
  });
});
