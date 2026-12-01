import { TestBed } from "@angular/core/testing";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { filter, firstValueFrom } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

// A completion with `completes_word: true` completes only the last typed word,
// so only that word is drawn in bold in its options.
it.each([
  [true, "인"],
  [undefined, "빨간 인"],
])("completes_word %s: the option draws %j in bold", async (completesWord, bold) => {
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
                  parameter: "type",
                  text: "type",
                  required: true,
                  options: [{ text: "toy", is_tappable: true, kind: null }],
                },
              ]
            : [
                {
                  parameter: "",
                  text: "",
                  required: false,
                  type: { kind: "traditional_autocomplete" },
                  options: [
                    { text: "빨간 인형", parameter: "product_type", is_tappable: true, kind: null },
                  ],
                  ...(completesWord !== undefined && { completes_word: completesWord }),
                },
              ],
      },
      meta: {
        request_id: "req",
        request_at: "2026-11-23T12:00:00Z",
        traditional_autocomplete: true,
      },
    };
    return response;
  });
  TestBed.configureTestingModule({ imports: [AIAutocompleteComponent] });
  const fixture = TestBed.createComponent(AIAutocompleteComponent);
  fixture.componentInstance.apiConfig = { apiKey: "test" };
  fixture.componentInstance.autoFocus = false;
  fixture.detectChanges();
  try {
    await firstValueFrom(
      fixture.componentInstance.controller.suggestions$.pipe(
        filter((suggestions) => suggestions.length > 0),
      ),
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const editor = host.querySelector<HTMLElement>("[data-aia-input]");
    if (!editor) throw new Error("The editor must exist");
    editor.focus();
    editor.textContent = "빨간 인";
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

    const option = host.querySelector("[data-aia-option]");
    expect(option?.textContent).toContain("빨간 인형");
    expect(option?.querySelector("strong")?.textContent).toBe(bold);
  } finally {
    fixture.destroy();
  }
});
