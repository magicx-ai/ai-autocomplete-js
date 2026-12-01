import { TestBed } from "@angular/core/testing";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { filter, firstValueFrom } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

function respond(rawQuery: string): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions:
        rawQuery === "청녀"
          ? [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                options: [{ text: "청년주택", parameter: "brand", is_tappable: true, kind: null }],
              },
            ]
          : [
              {
                parameter: "type",
                text: "type",
                required: true,
                options: [{ text: "toy", is_tappable: true, kind: null }],
              },
            ],
    },
    meta: {
      request_id: "req",
      request_at: "2026-11-23T12:00:00Z",
      traditional_autocomplete: true,
    },
  };
}

// While an IME composes 녀 after 청, the option row bolds "청" and the half-built "년",
// which carries the partial marker so it draws fainter.
it("bolds the option text that the composing text matches", async () => {
  const stub = installFetchStub();
  stub.setFetchHandler((request) => respond((request as AutocompleteRequest).data.raw_query));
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
    editor.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    editor.textContent = "청녀";
    setCursorOffset(editor, 2);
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
    expect(option?.textContent).toContain("청년주택");
    const strongs = Array.from(option?.querySelectorAll("strong") ?? []);
    expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
    expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
      false,
      true,
    ]);
  } finally {
    fixture.destroy();
  }
});
