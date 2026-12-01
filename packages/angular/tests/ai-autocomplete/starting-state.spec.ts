import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Past the core's fast (100ms) and slow (300ms) debounce windows. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 450));
  await settle();
}

const API_CONFIG = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

function startingStateUrls(stub: ReturnType<typeof installFetchStub>): string[] {
  return stub.fetchSpy.mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.includes("/api/starting-state/"));
}

function rawQueries(stub: ReturnType<typeof installFetchStub>): string[] {
  return stub.requests.map((r) => (r.body as { data: { raw_query: string } }).data.raw_query);
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [productId]="productId"
    [startingState]="startingState"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = API_CONFIG;
  productId: string | undefined;
  startingState: boolean | undefined;
}

describe("<ai-autocomplete> — startingState", () => {
  let fixture: ComponentFixture<HostComponent>;
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => fixture.destroy());

  it("requests nothing on mount when it is false", async () => {
    fixture.componentInstance.startingState = false;
    fixture.componentInstance.productId = PRODUCT_ID;
    fixture.detectChanges();
    await settleDebounce();

    expect(startingStateUrls(stub)).toEqual([]);
    expect(stub.requests).toHaveLength(0);
  });

  it("requests the starting state on mount when the input is unset", async () => {
    fixture.detectChanges();
    await settle();

    expect(rawQueries(stub)).toEqual([""]);
  });

  it("follows the input when it is bound after mount", async () => {
    fixture.componentInstance.startingState = false;
    fixture.detectChanges();
    await settle();
    expect(stub.requests).toHaveLength(0);

    fixture.componentInstance.startingState = true;
    fixture.detectChanges();
    await settle();

    expect(rawQueries(stub)).toEqual([""]);
  });
});

describe("AIAutocompleteController — startingState", () => {
  it("keeps the dropdown closed until text is typed, and closes it when the text is cleared", async () => {
    const stub = installFetchStub();
    const controller = new AIAutocompleteController({
      apiConfig: API_CONFIG,
      startingState: false,
    });
    controller.setFocused(true);
    await settleDebounce();

    expect(stub.requests).toHaveLength(0);
    expect(await firstValueFrom(controller.isDropdownOpen$)).toBe(false);
    expect(await firstValueFrom(controller.placeholderText$)).toBe("");

    controller.handleTextChange("em");
    await settleDebounce();
    expect(rawQueries(stub)).toEqual(["em"]);
    expect(await firstValueFrom(controller.isDropdownOpen$)).toBe(true);

    controller.handleTextChange("");
    expect(await firstValueFrom(controller.isDropdownOpen$)).toBe(false);
    await settleDebounce();
    expect(rawQueries(stub)).toEqual(["em"]);

    controller.update({ startingState: true });
    await settle();
    expect(rawQueries(stub)).toEqual(["em", ""]);
    controller.destroy();
  });
});
