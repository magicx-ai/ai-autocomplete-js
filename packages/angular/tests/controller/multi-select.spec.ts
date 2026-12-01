import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { filter, firstValueFrom, timeout } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

const suggestion: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};
function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "multi-angular", request_at: "2026-11-12T00:00:00Z" },
  };
}

describe("AIAutocompleteController multi_select", () => {
  let controller: AIAutocompleteController;
  afterEach(() => {
    controller?.destroy();
    jest.clearAllMocks();
  });

  it("exposes multiSelectView through dropdown$ and both actions", async () => {
    installFetchStub().setFetchHandler((body) => {
      const request = body as { data: { completed_params?: unknown[] } };
      return responseWith(request.data.completed_params?.length ? [] : [suggestion]);
    });
    controller = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    });
    const initial = await firstValueFrom(
      controller.dropdown$.pipe(
        filter(
          (dropdown) => dropdown.suggestions[0]?.parameter === "amenity" && !dropdown.isLoading,
        ),
        timeout(2000),
      ),
    );
    expect(initial.multiSelectView).toEqual({ picked: [] });
    expect(initial.suggestions[0].options).toEqual(suggestion.options);
    controller.toggleMultiSelectOption(suggestion.options[0]);
    expect((await firstValueFrom(controller.dropdown$)).multiSelectView).toEqual({
      picked: ["Pool"],
    });
    expect(await firstValueFrom(controller.completedParams$)).toEqual([]);
    controller.toggleMultiSelectOption(suggestion.options[0]);
    expect((await firstValueFrom(controller.dropdown$)).multiSelectView).toEqual({ picked: [] });
    controller.toggleMultiSelectOption(suggestion.options[1]);
    controller.toggleMultiSelectOption(suggestion.options[0]);
    controller.commitMultiSelect();
    const params = await firstValueFrom(controller.completedParams$);
    expect(params.map((param) => param.text)).toEqual(["Spa", "Pool"]);
    expect(params.every((param) => param.parameter === "amenity")).toBe(true);
    const finished = await firstValueFrom(
      controller.dropdown$.pipe(
        filter((dropdown) => !dropdown.isLoading && dropdown.suggestions.length === 0),
        timeout(2000),
      ),
    );
    expect(finished.multiSelectView).toBeNull();
  });
});
