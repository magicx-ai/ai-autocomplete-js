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

/** Like settle(), but also lets the core's 300ms debounce fire. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

type RequestBody = { meta: Record<string, unknown> };

const API_CONFIG = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [language]="language"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = API_CONFIG;
  language: string | undefined;
}

describe("<ai-autocomplete> — language", () => {
  let fixture: ComponentFixture<HostComponent>;
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => fixture.destroy());

  it("sends the language input as meta.language", async () => {
    fixture.componentInstance.language = "es";
    fixture.detectChanges();
    await settle();

    expect((stub.requests[0].body as RequestBody).meta.language).toBe("es");
  });

  it("sends the browser language when the input is unset", async () => {
    fixture.detectChanges();
    await settle();

    expect((stub.requests[0].body as RequestBody).meta.language).toBe(navigator.language);
  });

  it("picks up an ngOnChanges swap of language on the next request", async () => {
    fixture.detectChanges();
    await settle();

    const component = fixture.debugElement.children[0].componentInstance as AIAutocompleteComponent;
    fixture.componentInstance.language = "es";
    fixture.detectChanges();
    component.controller?.handleTextChange("zapatos");
    await settleDebounce();

    expect((stub.requests.at(-1)?.body as RequestBody).meta.language).toBe("es");
  });
});

describe("AIAutocompleteController — language", () => {
  beforeEach(() => installFetchStub());

  it("sends the language option as meta.language", async () => {
    const stub = installFetchStub();
    const controller = new AIAutocompleteController({ apiConfig: API_CONFIG, language: "es" });
    await settle();

    expect((stub.requests[0].body as RequestBody).meta.language).toBe("es");
    controller.destroy();
  });
});
