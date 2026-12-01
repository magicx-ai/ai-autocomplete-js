import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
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

type RequestBody = { meta: Record<string, unknown> };

const API_CONFIG = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [currency]="currency"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = API_CONFIG;
  currency: { code: string; rate: number; country?: string } | undefined;
}

describe("<ai-autocomplete> currency contract", () => {
  it("passes the currency input through on mount, update and removal", async () => {
    const stub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    try {
      fixture.componentInstance.currency = { code: "USD", rate: 1, country: "US" };
      fixture.detectChanges();
      await settle();
      expect((stub.requests[0].body as RequestBody).meta).toMatchObject({
        currency: "USD",
        currency_rate: 1,
        country: "US",
      });

      const component = fixture.debugElement.children[0]
        .componentInstance as AIAutocompleteComponent;
      fixture.componentInstance.currency = { code: "CAD", rate: 1.35, country: "CA" };
      fixture.detectChanges();
      component.controller?.handleTextChange("zapatos");
      await settleDebounce();
      expect((stub.requests.at(-1)?.body as RequestBody).meta).toMatchObject({
        currency: "CAD",
        currency_rate: 1.35,
        country: "CA",
      });

      fixture.componentInstance.currency = undefined;
      fixture.detectChanges();
      component.controller?.handleTextChange("zapatos rojos");
      await settleDebounce();
      for (const key of ["currency", "currency_rate", "country"]) {
        expect((stub.requests.at(-1)?.body as RequestBody).meta).not.toHaveProperty(key);
      }
    } finally {
      fixture.destroy();
    }
  });
});
