import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { cellDay, cellIso } from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

/**
 * A date suggestion that ALSO carries options. A fixture without options would
 * pass without proving they get ignored.
 */
const DATE_SUGGESTION: Suggestion = {
  parameter: "end_date",
  text: "end date",
  required: true,
  type: { kind: "date", date_format: "YYYY-MM-DD" },
  options: [
    { text: "today", is_tappable: true, kind: null },
    { text: "tomorrow", is_tappable: true, kind: null },
  ],
};

function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "date-1", request_at: "2026-03-03T12:00:00Z" },
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("AIAutocompleteController — datepicker", () => {
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
    stub.setFetchResponse(responseWith([DATE_SUGGESTION]));
  });

  afterEach(() => jest.clearAllMocks());

  function makeController() {
    return new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    });
  }

  it("flows the calendar through dropdown$ in place of the server's options", async () => {
    const controller = makeController();
    await settle();

    const dd = await firstValueFrom(controller.dropdown$);
    expect(dd.formatType).toBe("date");
    expect(dd.dateView).not.toBeNull();

    const cells = dd.suggestions[0]?.options ?? [];
    // The server's own options are nowhere in what the dropdown renders.
    expect(cells.some((o) => o.text === "today")).toBe(false);
    expect(cells.length % 7).toBe(0);
    expect(cells.filter((c) => cellDay(c) !== null).length).toBeGreaterThanOrEqual(28);

    controller.destroy();
  });

  it("pages the visible month without committing anything", async () => {
    const controller = makeController();
    await settle();

    const start = (await firstValueFrom(controller.dropdown$)).dateView;
    if (!start) throw new Error("no view");

    controller.showNextMonth();
    await settle();
    const next = (await firstValueFrom(controller.dropdown$)).dateView;
    expect(next).toEqual(
      start.month === 11
        ? { year: start.year + 1, month: 0 }
        : { year: start.year, month: start.month + 1 },
    );

    controller.showPreviousMonth();
    await settle();
    expect((await firstValueFrom(controller.dropdown$)).dateView).toEqual(start);
    expect((await firstValueFrom(controller.completedParams$)).length).toBe(0);

    controller.destroy();
  });

  it("commits a picked day in its written form through the ordinary selection path", async () => {
    const controller = makeController();
    await settle();

    // Next month's 23rd: always more than a week out, so the committed text
    // is month-day — never a weekday name, and with the year only when the
    // page-turn crossed into January.
    controller.showNextMonth();
    await settle();
    const dd = await firstValueFrom(controller.dropdown$);
    const cell = (dd.suggestions[0]?.options ?? []).find((o) => cellDay(o) === 23);
    if (!cell) throw new Error("no 23rd in the visible month");

    controller.selectOption(cell);
    await settle();

    const params = await firstValueFrom(controller.completedParams$);
    expect(params).toHaveLength(1);
    expect(params[0].text).toBe(cell.text);
    expect(params[0].parameter).toBe("end_date");
    expect(/^[A-Z][a-z]+ 23( \d{4})?$/.test(params[0].text)).toBe(true);
    expect(await firstValueFrom(controller.text$)).toContain(cell.text);

    controller.destroy();
  });

  it("leaves an ordinary suggestion's options untouched", async () => {
    stub.setFetchResponse(
      responseWith([
        {
          parameter: "task",
          text: "type",
          required: true,
          options: [{ text: "email", is_tappable: true, kind: "email" }],
        },
      ]),
    );
    const controller = makeController();
    await settle();

    const dd = await firstValueFrom(controller.dropdown$);
    expect(dd.formatType).toBe("options");
    expect(dd.dateView).toBeNull();
    expect((dd.suggestions[0]?.options ?? []).map((o) => o.text)).toEqual(["email"]);

    controller.destroy();
  });

  it("marks the answer a re-edited date param already holds", async () => {
    const controller = makeController();
    await settle();

    const dd = await firstValueFrom(controller.dropdown$);
    const cell = (dd.suggestions[0]?.options ?? []).find((o) => cellDay(o) === 12);
    if (!cell) throw new Error("no 12th in the visible month");
    controller.selectOption(cell);
    await settle();

    const params = await firstValueFrom(controller.completedParams$);
    controller.startEditingParam(params[0].id);
    await settle();

    const editing = await firstValueFrom(controller.dropdown$);
    expect(editing.formatType).toBe("date");
    expect(editing.selectedDateIso).toBe(cellIso(cell));

    controller.destroy();
  });
});
