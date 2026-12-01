import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

const API_CONFIG = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
// The browser language (jsdom's en-US) is the URL's language segment.
const STARTING_STATE_URL = `https://cdn.ai-autocomplete.com/api/starting-state/${PRODUCT_ID}/en`;

function startingStateUrls(stub: ReturnType<typeof installFetchStub>): string[] {
  return stub.fetchSpy.mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.includes("/api/starting-state/"));
}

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
  apiConfig = API_CONFIG;
  productId: string | undefined;
}

describe("<ai-autocomplete> — productId", () => {
  let fixture: ComponentFixture<HostComponent>;
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => fixture.destroy());

  it("reads the starting state from the product's URL instead of a suggestion request", async () => {
    fixture.componentInstance.productId = PRODUCT_ID;
    fixture.detectChanges();
    await settle();

    expect(startingStateUrls(stub)).toEqual([STARTING_STATE_URL]);
    expect(stub.requests).toHaveLength(0);
  });

  it("sends a suggestion request when the input is unset", async () => {
    fixture.detectChanges();
    await settle();

    expect(startingStateUrls(stub)).toEqual([]);
    expect(stub.requests).toHaveLength(1);
  });

  it("uses a productId bound after mount on the next empty request", async () => {
    fixture.detectChanges();
    await settle();

    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    fixture.componentInstance.productId = PRODUCT_ID;
    fixture.detectChanges();
    component.reset();
    await settle();

    expect(startingStateUrls(stub)).toEqual([STARTING_STATE_URL]);
  });
});

describe("AIAutocompleteController — productId", () => {
  it("reads the starting state from the product's URL", async () => {
    const stub = installFetchStub();
    const controller = new AIAutocompleteController({
      apiConfig: API_CONFIG,
      productId: PRODUCT_ID,
    });
    await settle();

    expect(startingStateUrls(stub)).toEqual([STARTING_STATE_URL]);
    expect(stub.requests).toHaveLength(0);
    controller.destroy();
  });
});
