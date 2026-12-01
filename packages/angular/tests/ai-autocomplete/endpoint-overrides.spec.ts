import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { APIConfig } from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OWN: APIConfig = {
  apiKey: "k",
  endpoint: "https://search.example.com/v2/complete",
  telemetryEndpoint: "https://search.example.com/v2/events",
  startingStateEndpoint: "https://search.example.com/v2/start",
  locationEndpoint: "https://search.example.com/v2/places",
};

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [productId]="productId"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = OWN;
  productId = PRODUCT_ID;
}

describe("<ai-autocomplete> — endpoint overrides", () => {
  let fixture: ComponentFixture<HostComponent>;
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => fixture.destroy());

  it("passes apiConfig's endpoint overrides through to the requests it makes", async () => {
    fixture.detectChanges();
    await settle();

    const urls = stub.fetchSpy.mock.calls.map(([url]) => String(url));
    // jsdom's language is en-US, so the starting state is read in English.
    expect(urls).toContain(`https://search.example.com/v2/start/${PRODUCT_ID}/en`);
    expect(urls.every((url) => new URL(url).host === "search.example.com")).toBe(true);
  });
});
