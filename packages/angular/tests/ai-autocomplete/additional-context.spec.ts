import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Like settle(), but also lets the core's 300ms debounce fire. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [additionalContext]="additionalContext"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  additionalContext: Record<string, unknown> | undefined;
}

describe("<ai-autocomplete> — additionalContext", () => {
  let fixture: ComponentFixture<HostComponent>;
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => fixture.destroy());

  it("includes additional_context on the initial request when the input is set", async () => {
    fixture.componentInstance.additionalContext = { tier: "gold" };
    fixture.detectChanges();
    await settle();

    expect(stub.requests).toHaveLength(1);
    const body = stub.requests[0].body as { data: Record<string, unknown> };
    expect(body.data.additional_context).toEqual({ tier: "gold" });
  });

  it("omits additional_context when the input is unset", async () => {
    fixture.detectChanges();
    await settle();

    expect(stub.requests).toHaveLength(1);
    const body = stub.requests[0].body as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty("additional_context");
  });

  it("picks up an ngOnChanges swap of additionalContext on the next request", async () => {
    fixture.detectChanges();
    await settle();

    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    fixture.componentInstance.additionalContext = { tier: "gold" };
    fixture.detectChanges();
    component.controller?.handleTextChange("cheese");
    await settleDebounce();

    const lastBody = stub.requests.at(-1)?.body as { data: Record<string, unknown> };
    expect(lastBody.data.additional_context).toEqual({ tier: "gold" });
  });
});
