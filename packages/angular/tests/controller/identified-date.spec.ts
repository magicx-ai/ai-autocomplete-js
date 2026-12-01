import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

const TEXT = "Fly to vegas on september 5th";

/**
 * The server marks a span of the user's own words as a date and echoes back the
 * literal text they typed — no normalized value, and no `suggestions` entry to
 * carry a readable label for it.
 */
const IDENTIFIED_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: TEXT,
    input: [
      { parameter: "text", text: "Fly to vegas on ", state: "completed" },
      {
        parameter: "travel_date",
        text: "september 5th",
        state: "completed",
        source: "identified",
        type: { kind: "date", date_format: "YYYY-MM-DD" },
      },
    ],
    suggestions: [],
  },
  meta: { request_id: "ident-ng", request_at: "2026-03-03T12:00:00Z" },
};

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("AIAutocompleteController — a date the user wrote themselves", () => {
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    stub.setFetchResponse(IDENTIFIED_RESPONSE);
  });

  afterEach(() => jest.clearAllMocks());

  function makeController() {
    return new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    });
  }

  it("labels the pill over the calendar with words, not the raw wire type", async () => {
    // There is no suggestion behind an identified span, so the pill has only
    // the wire `type` to name the parameter with. Shown raw it read
    // `travel_date`; the core's `identifiedParamLabel` reads it back into words.
    const controller = makeController();
    controller.setFocused(true);
    controller.handleTextChange(TEXT);
    await settle();

    const span = (await firstValueFrom(controller.segments$)).find((s) => s.type === "identified");
    if (span?.type !== "identified") throw new Error("no identified span");

    // What a tap on the chip calls — the core routes it to the calendar.
    controller.startEditingParam(span.param.id);
    await settle();

    const dd = await firstValueFrom(controller.dropdown$);
    expect(dd.pills.map((p) => p.text)).toEqual(["travel date"]);
    // The calendar really is what's open, so this is the label over a calendar
    // rather than over an ordinary options list.
    expect(dd.formatType).toBe("date");

    controller.destroy();
  });
});
