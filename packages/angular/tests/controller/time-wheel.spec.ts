import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { TIME_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

const at = (h: number, m = 0) => h * 60 + m;

/** A time suggestion that ALSO carries options, as the server sends them. */
const TIME_SUGGESTION: Suggestion = {
  parameter: "pickup_time",
  text: "pickup time",
  required: true,
  type: { kind: "time" },
  options: [
    { text: "9 AM", is_tappable: true, kind: null },
    { text: "10 AM", is_tappable: true, kind: null },
    { text: "11 AM", is_tappable: true, kind: null },
  ],
};

function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "time-1", request_at: "2026-11-09T12:00:00Z" },
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("AIAutocompleteController — time wheel", () => {
  beforeEach(() => {
    installFetchStub().setFetchResponse(responseWith([TIME_SUGGESTION]));
  });

  afterEach(() => jest.clearAllMocks());

  function makeController() {
    return new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    });
  }

  it("flows the wheel through dropdown$ in place of the server's options", async () => {
    const controller = makeController();
    await settle();

    const dd = await firstValueFrom(controller.dropdown$);
    expect(dd.formatType).toBe("time");
    expect(dd.timeView).toEqual({ minutes: at(10), touched: false });
    expect(dd.suggestions[0]?.options ?? []).toEqual([]);

    controller.destroy();
  });

  it("turns the wheel and commits its time", async () => {
    const controller = makeController();
    await settle();

    controller.setTime(at(18, 47));
    expect((await firstValueFrom(controller.dropdown$)).timeView).toEqual({
      minutes: at(18, 45),
      touched: true,
    });

    controller.commitTime();
    const params = await firstValueFrom(controller.completedParams$);
    expect(params[0]?.text).toBe("6:45 PM");
    expect(params[0]?.metadata?.[TIME_META_KEY]).toBe("18:45");

    controller.destroy();
  });

  it("is inert once destroyed", async () => {
    const controller = makeController();
    await settle();
    controller.destroy();
    expect(() => {
      controller.setTime(at(9));
      controller.commitTime();
    }).not.toThrow();
  });
});
