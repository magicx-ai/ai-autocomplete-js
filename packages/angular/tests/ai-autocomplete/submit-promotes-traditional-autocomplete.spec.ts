import { TestBed } from "@angular/core/testing";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { filter, firstValueFrom } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

it("the built-in submit button submits an exact completion as its completed param", async () => {
  const stub = installFetchStub();
  stub.setFetchHandler((request) => {
    const body = request as AutocompleteRequest;
    const response: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions:
          body.data.raw_query === ""
            ? [
                {
                  parameter: "Color",
                  text: "Color",
                  required: true,
                  options: [{ text: "Pink", is_tappable: true, kind: null }],
                },
              ]
            : [
                {
                  parameter: "",
                  text: "",
                  required: false,
                  type: { kind: "traditional_autocomplete" },
                  options: ["Blue", "Blueberry Latte", "Blue Haven", "Ocean Blue"].map((text) => ({
                    text,
                    parameter: "Color",
                    is_tappable: true,
                    kind: null,
                  })),
                },
              ],
      },
      meta: {
        request_id: "req",
        request_at: "2026-11-11T12:00:00Z",
        traditional_autocomplete: true,
      },
    };
    return response;
  });
  TestBed.configureTestingModule({ imports: [AIAutocompleteComponent] });
  const fixture = TestBed.createComponent(AIAutocompleteComponent);
  fixture.componentInstance.apiConfig = { apiKey: "test" };
  fixture.componentInstance.autoFocus = false;
  const onSubmit = jest.fn();
  fixture.componentInstance.submitted.subscribe(onSubmit);
  fixture.detectChanges();
  await firstValueFrom(
    fixture.componentInstance.controller.suggestions$.pipe(
      filter((suggestions) => suggestions.length > 0),
    ),
  );
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  expect(fixture.componentInstance.controller.getState().suggestions[0].parameter).toBe("Color");
  const editor = host.querySelector<HTMLElement>("[data-aia-input]");
  if (!editor) throw new Error("The editor must exist");
  editor.focus();
  editor.textContent = "blue";
  setCursorOffset(editor, 4);
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  await firstValueFrom(
    fixture.componentInstance.controller.suggestions$.pipe(
      filter((suggestions) =>
        suggestions.some((suggestion) => suggestion.type?.kind === "traditional_autocomplete"),
      ),
    ),
  );
  fixture.detectChanges();
  expect(fixture.componentInstance.controller.getState().isLoading).toBe(false);
  expect(host.textContent).toContain("Blueberry Latte");
  const button = host.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
  if (!button) throw new Error("The submit button must exist");

  button.click();

  try {
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].completed_params).toEqual([
      expect.objectContaining({ parameter: "Color", text: "Blue" }),
    ]);
  } finally {
    fixture.destroy();
  }
});
