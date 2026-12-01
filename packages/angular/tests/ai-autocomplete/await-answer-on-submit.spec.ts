import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { filter, firstValueFrom } from "rxjs";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { type FetchStub, installFetchStub } from "../mocks/fetch";

// A submit hands `submitted` the `custom_fields` that answer the submitted
// query. Over completions of the word being typed the stored block answers
// only that word, so with `awaitAnswerOnSubmit` the submit waits for the full
// answer first.

const META = { request_id: "req", request_at: "2026-11-27T12:00:00Z" };

/** Completions for an open word; the full answer for anything else. */
function answer(request: unknown): AutocompleteResponse {
  const body = request as AutocompleteRequest;
  const raw = body.data.raw_query;
  if (raw === "") {
    return {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          {
            parameter: "Color",
            text: "Color",
            required: true,
            options: [{ text: "Pink", is_tappable: true, kind: null }],
          },
        ],
      },
      meta: META,
    };
  }
  if (!raw.endsWith("}}") && body.data.accepts_traditional_autocomplete) {
    return {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          {
            parameter: "",
            text: "",
            required: false,
            type: { kind: "traditional_autocomplete" },
            options: ["Men", "Mens Shoes"].map((text) => ({
              text,
              parameter: "category",
              is_tappable: true,
              kind: null,
            })),
          },
        ],
        custom_fields: {
          applied_filters: [],
          dropped_filters: [],
          items: { total: 0, matched: [] },
          search_query: raw,
        },
      },
      meta: { ...META, traditional_autocomplete: true },
    };
  }
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions: [],
      custom_fields: {
        applied_filters: body.data.completed_params.map((param) => ({
          parameter: param.parameter,
          value: param.text ?? "",
          op: "eq" as const,
        })),
        dropped_filters: [],
        items: { total: 0, matched: [] },
      },
    },
    meta: META,
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("<ai-autocomplete> — awaitAnswerOnSubmit", () => {
  let fixture: ComponentFixture<AIAutocompleteComponent>;
  let host: HTMLElement;
  let onSubmit: jest.Mock;
  let stub: FetchStub;

  /** The widget holding "men", its panel open on the completions of that word. */
  async function typeMen(awaitAnswerOnSubmit: boolean, timeoutMs?: number): Promise<void> {
    stub = installFetchStub();
    stub.setFetchHandler(answer);
    TestBed.configureTestingModule({ imports: [AIAutocompleteComponent] });
    fixture = TestBed.createComponent(AIAutocompleteComponent);
    fixture.componentInstance.apiConfig = { apiKey: "test" };
    fixture.componentInstance.autoFocus = false;
    fixture.componentInstance.resetOnSubmit = false;
    fixture.componentInstance.awaitAnswerOnSubmit = awaitAnswerOnSubmit;
    fixture.componentInstance.submitAnswerTimeoutMs = timeoutMs;
    onSubmit = jest.fn();
    fixture.componentInstance.submitted.subscribe(onSubmit);
    fixture.detectChanges();
    const { controller } = fixture.componentInstance;
    await firstValueFrom(controller.suggestions$.pipe(filter((s) => s.length > 0)));
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    const editor = host.querySelector<HTMLElement>("[data-aia-input]");
    if (!editor) throw new Error("The editor must exist");
    editor.focus();
    editor.textContent = "men";
    setCursorOffset(editor, 3);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    await firstValueFrom(
      controller.suggestions$.pipe(
        filter((s) => s.some((suggestion) => suggestion.type?.kind === "traditional_autocomplete")),
      ),
    );
    fixture.detectChanges();
    expect(controller.getState().isLoading).toBe(false);
  }

  const button = () => host.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
  const pressEnter = () =>
    host
      .querySelector<HTMLElement>("[data-aia-input]")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );

  afterEach(() => fixture.destroy());

  it("the submit button waits for the answer to the submitted query", async () => {
    await typeMen(true);

    button()?.click();

    expect(onSubmit).not.toHaveBeenCalled();
    expect(fixture.componentInstance.controller.getState().isSubmitting).toBe(true);
    // A second click is the same submit again.
    button()?.click();
    await settle();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    expect(result.custom_fields.applied_filters).toEqual([
      { parameter: "category", value: "Men", op: "eq" },
    ]);
    expect("custom_fields_stale" in result).toBe(false);
  });

  it("Enter waits for the answer too", async () => {
    await typeMen(true);

    pressEnter();

    expect(onSubmit).not.toHaveBeenCalled();
    await settle();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields.applied_filters).toEqual([
      { parameter: "category", value: "Men", op: "eq" },
    ]);
  });

  it.each([
    ["the submit button", () => button()?.click()],
    ["Enter", () => pressEnter()],
  ])("%s submits once without custom_fields when the answer outlasts the timeout", async (_name, submit) => {
    await typeMen(true, 40);
    // From here on every answer takes 200ms, five times the wait.
    stub.fetchSpy.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                ok: true,
                status: 200,
                json: async () => answer(JSON.parse(String(init?.body))),
              }),
            200,
          ),
        ),
    );

    submit();

    expect(onSubmit).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 100));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    // Not the completions' block, which is still the one in state.
    expect("custom_fields" in result).toBe(false);
    // The late answer submits nothing more.
    await new Promise((r) => setTimeout(r, 250));
    await settle();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("without the option, the button submits at once and marks the block stale", async () => {
    await typeMen(false);

    button()?.click();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.custom_fields.applied_filters).toEqual([]);
    expect(result.custom_fields_stale).toBe(true);
  });
});
