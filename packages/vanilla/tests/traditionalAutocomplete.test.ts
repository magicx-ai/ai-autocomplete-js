import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { resolveFormatType } from "../src/date/formatType";
import { deriveAll } from "../src/derive/state";
import { createDropdown, renderDropdown } from "../src/render/renderDropdown";
import { computeSelectionPatch } from "../src/selection/SelectionFlow";
import type { AutocompleteResponse, Suggestion, SuggestionOption } from "../src/shared-types";
import { buildRecentlySuggested } from "../src/utils/pendingSpan";
import {
  completionNaming,
  isTraditionalAutocompleteSuggestion,
  optionParameterLabel,
  parameterDisplayName,
} from "../src/utils/traditionalAutocompleteSuggestion";
import { server } from "./mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const TELEMETRY = "https://api.ai-autocomplete.com/api/telemetry/events";

const TYPE_PILL: Suggestion = {
  parameter: "type",
  text: "type",
  required: true,
  options: [{ text: "dairy", is_tappable: true, kind: null }],
};

const GREEK_YOGURT: SuggestionOption = {
  text: "greek yogurt",
  value: "greek yogurt",
  parameter: "product_type",
  is_tappable: true,
  kind: null,
  item_count: 12,
  image_url: "https://cdn.example.com/yogurt.png",
};
const GREEK_YOGHURT_DRINK: SuggestionOption = {
  text: "greek yoghurt drink",
  value: "greek yoghurt drink",
  parameter: "product_type",
  is_tappable: true,
  kind: null,
};

/** The suggestion the server serves natively while a word is being typed. */
function traditionalAutocompleteSuggestion(...options: SuggestionOption[]): Suggestion {
  return {
    parameter: "",
    text: "",
    required: false,
    type: { kind: "traditional_autocomplete" },
    options,
  };
}

interface Body {
  data: {
    raw_query: string;
    accepts_traditional_autocomplete?: boolean;
    recently_suggested?: { parameter: string; text: string }[];
  };
}

function answer(
  data: Partial<AutocompleteResponse["data"]>,
  funnelTelemetry = false,
): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions: [], ...data },
    meta: {
      request_id: "req",
      request_at: "2026-10-26T12:00:00Z",
      ...(funnelTelemetry && { funnel_telemetry: true }),
    },
  };
}

/** Serves the pill for "", and whatever `byQuery` returns for any other raw query. */
function serve(
  byQuery: (rawQuery: string) => Promise<AutocompleteResponse> | AutocompleteResponse,
  funnelTelemetry = false,
) {
  const bodies: Body[] = [];
  const telemetry: { type: string; query_data: Record<string, unknown> }[] = [];
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as Body;
      bodies.push(body);
      const rawQuery = body.data.raw_query;
      return HttpResponse.json(
        rawQuery === ""
          ? answer({ suggestions: [TYPE_PILL] }, funnelTelemetry)
          : await byQuery(rawQuery),
      );
    }),
    http.post(TELEMETRY, async ({ request }) => {
      telemetry.push((await request.json()) as (typeof telemetry)[number]);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return { bodies, rawQueries: () => bodies.map((body) => body.data.raw_query), telemetry };
}

function candidatesFor(...options: SuggestionOption[]) {
  return (): AutocompleteResponse =>
    answer({ suggestions: [traditionalAutocompleteSuggestion(...options)] });
}

function create() {
  return new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    closeDropdownOnBlur: false,
  });
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

async function showCandidates(instance: AIAutocomplete, typed = "greek yo") {
  instance.handleTextChange(typed);
  await vi.waitFor(() =>
    expect(instance.getState().suggestions.some(isTraditionalAutocompleteSuggestion)).toBe(true),
  );
}

async function pause(ms = 450) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("traditional autocomplete — request", () => {
  it("always sends accepts_traditional_autocomplete", async () => {
    const served = serve(candidatesFor(GREEK_YOGURT));
    const instance = create();
    await ready(instance);
    expect(served.bodies[0].data.accepts_traditional_autocomplete).toBe(true);
  });
});

describe("traditional autocomplete — response", () => {
  it("keeps the native traditional autocomplete suggestion with its options as sent", async () => {
    serve(candidatesFor(GREEK_YOGURT, GREEK_YOGHURT_DRINK));
    const instance = create();
    await ready(instance);
    await showCandidates(instance);

    const { suggestions } = instance.getState();
    expect(suggestions).toHaveLength(1);
    expect(isTraditionalAutocompleteSuggestion(suggestions[0])).toBe(true);
    expect(suggestions[0].options).toEqual([GREEK_YOGURT, GREEK_YOGHURT_DRINK]);
  });

  it("opens the dropdown although input and suggestions are empty", async () => {
    serve(candidatesFor(GREEK_YOGURT));
    const instance = create();
    await ready(instance);
    await showCandidates(instance);

    const state = instance.getState();
    expect(state.filteredOptions.map((option) => option.text)).toEqual(["greek yogurt"]);
    expect(state.isDropdownOpen).toBe(true);
  });

  it("keeps candidates visible whatever the typed tail is", () => {
    const base = create().getState();
    const derived = deriveAll(
      {
        ...base,
        text: "greek yox",
        filterBase: 8,
        filterInProgress: true,
        isFocused: true,
        suggestions: [traditionalAutocompleteSuggestion(GREEK_YOGURT)],
      },
      {},
    );
    expect(derived.filteredOptions).toHaveLength(1);
  });

  it("names the parameter each candidate is a value of, and only for candidates", () => {
    const base = create().getState();
    const inputs = { ...base, text: "gre", isFocused: true };
    const candidates = deriveAll(
      { ...inputs, suggestions: [traditionalAutocompleteSuggestion(GREEK_YOGURT)] },
      {},
    );
    expect(candidates.filteredOptions.map((option) => option.parameterLabel)).toEqual([
      "Product type",
    ]);

    const pill = deriveAll(
      {
        ...inputs,
        suggestions: [{ ...TYPE_PILL, options: [{ ...GREEK_YOGURT, parameter: "type" }] }],
      },
      {},
    );
    expect(pill.filteredOptions.map((option) => option.parameterLabel)).toEqual([undefined]);
  });

  it("captions each candidate with the server's parameter_label when it sends one", () => {
    const base = create().getState();
    const derived = deriveAll(
      {
        ...base,
        text: "gre",
        isFocused: true,
        suggestions: [
          {
            ...traditionalAutocompleteSuggestion(GREEK_YOGURT),
            options: [
              { ...GREEK_YOGURT, parameter: "vendor", parameter_label: "Brand" },
              { ...GREEK_YOGURT, text: "greek salad", parameter: "vendor", parameter_label: "" },
              { ...GREEK_YOGURT, text: "green tea", parameter: "vendor" },
            ],
          },
        ],
      },
      {},
    );
    expect(derived.filteredOptions.map((option) => option.parameterLabel)).toEqual([
      "Brand",
      "Vendor",
      "Vendor",
    ]);
    expect(derived.filteredOptions.map((option) => option.parameter)).toEqual([
      "vendor",
      "vendor",
      "vendor",
    ]);
  });

  it("lets the traditional autocomplete suggestion win over other suggestions and input", async () => {
    serve(() =>
      answer({
        input: [{ parameter: "type", text: "greek", state: "in_progress" }],
        suggestions: [TYPE_PILL, traditionalAutocompleteSuggestion(GREEK_YOGURT)],
      }),
    );
    const instance = create();
    await ready(instance);
    await showCandidates(instance);

    const state = instance.getState();
    expect(state.suggestions).toHaveLength(1);
    expect(isTraditionalAutocompleteSuggestion(state.suggestions[0])).toBe(true);
    expect(state.filterInProgress).toBe(false);
  });

  it("leaves an ordinary response untouched", async () => {
    serve(() => answer({ suggestions: [TYPE_PILL] }));
    const instance = create();
    await ready(instance);
    instance.handleTextChange("greek yo");
    await pause();

    const state = instance.getState();
    expect(state.suggestions.map((suggestion) => suggestion.parameter)).toEqual(["type"]);
  });

  it("discards a stale candidate response in favour of the newer one", async () => {
    let releaseFirst!: () => void;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    serve(async (rawQuery) => {
      if (rawQuery === "greek yo") {
        await firstHeld;
        return answer({ suggestions: [traditionalAutocompleteSuggestion(GREEK_YOGHURT_DRINK)] });
      }
      return answer({ suggestions: [traditionalAutocompleteSuggestion(GREEK_YOGURT)] });
    });
    const instance = create();
    await ready(instance);

    instance.handleTextChange("greek yo");
    await pause(50);
    instance.handleTextChange("greek yogu");
    await vi.waitFor(() =>
      expect(instance.getState().suggestions[0]?.options?.[0]?.text).toBe("greek yogurt"),
    );
    releaseFirst();
    await pause(100);

    expect(instance.getState().suggestions[0].options?.map((option) => option.text)).toEqual([
      "greek yogurt",
    ]);
  });
});

describe("traditional autocomplete — guards", () => {
  it("is not mistaken for a calendar", () => {
    expect(resolveFormatType(traditionalAutocompleteSuggestion(GREEK_YOGURT))).toBe("options");
  });

  it("heads the options with a header, not a skippable pill", () => {
    const dropdown = createDropdown("lb");
    const synthetic = traditionalAutocompleteSuggestion(GREEK_YOGURT);
    renderDropdown(dropdown, {
      suggestions: [synthetic],
      filteredOptions: synthetic.options ?? [],
      activeIndex: -1,
      isOpen: true,
      isLoading: false,
      listboxId: "lb",
      pills: [synthetic],
      showPills: true,
      showSkipButton: true,
      skipDisabled: false,
      products: [],
      onSelect: vi.fn(),
      onHighlight: vi.fn(),
      onPillClick: vi.fn(),
      onSkip: vi.fn(),
      onProductSelect: vi.fn(),
      onProductFocusChange: vi.fn(),
    });
    expect(dropdown.querySelector("[data-aia-pill]")?.textContent).toBe("Keep typing");
    expect(
      dropdown.querySelector("[data-aia-pill]")?.getAttribute("data-aia-smart-suggestion"),
    ).toBe("header");
    expect(
      dropdown.querySelector("[data-aia-pill] .magicx-aia-smart-suggestion-sparkle svg"),
    ).not.toBeNull();
    expect(dropdown.querySelector("[data-aia-skip]")).toBeNull();
    expect(dropdown.querySelectorAll(".aia-grid [role=option]").length).toBeGreaterThan(0);
  });

  // Regression: a header tap was reported as a pill tap with an empty pill name.
  it("ignores a tap on the header", async () => {
    const served = serve(candidatesFor(GREEK_YOGURT));
    const pillEvents = () => served.telemetry.filter((call) => call.type === "pill");
    const instance = create();
    await ready(instance);
    instance.setActivePill(0);
    await vi.waitFor(() => expect(pillEvents()).toHaveLength(1));
    await showCandidates(instance);
    const before = instance.getState();

    instance.setActivePill(0);
    await pause(100);

    expect(pillEvents()).toHaveLength(1);
    expect(instance.getState().activeDropdownIndex).toBe(before.activeDropdownIndex);
    expect(instance.getState().pillTapped).toBe(before.pillTapped);
  });

  it("does not record the synthetic suggestion as skipped", async () => {
    serve(candidatesFor(GREEK_YOGURT));
    const instance = create();
    await ready(instance);
    await showCandidates(instance);

    instance.skipActivePill();

    const state = instance.getState();
    expect(state.skippedParams).toEqual([]);
    expect(state.suggestions.some(isTraditionalAutocompleteSuggestion)).toBe(true);
  });

  it("leaves the synthetic suggestion out of recently_suggested", () => {
    const synthetic = traditionalAutocompleteSuggestion(GREEK_YOGURT);
    expect(buildRecentlySuggested([synthetic], [synthetic, TYPE_PILL])).toEqual([
      { parameter: "type", text: "type", options: ["dairy"] },
    ]);
  });

  it("never sends the traditional autocomplete suggestion back in a request body", async () => {
    const served = serve(candidatesFor(GREEK_YOGURT));
    const instance = create();
    await ready(instance);
    await showCandidates(instance);
    instance.handleTextChange("greek yogur");
    await vi.waitFor(() => expect(served.rawQueries()).toContain("greek yogur"));

    for (const body of served.bodies) {
      expect(JSON.stringify(body)).not.toContain("product_type");
    }
  });

  it("does not promote typed text that equals a candidate", async () => {
    serve(
      candidatesFor({
        text: "yogurt",
        value: "yogurt",
        parameter: "product_type",
        is_tappable: true,
        kind: null,
      }),
    );
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "greek");
    instance.handleTextChange("greek yogurt");
    await pause();

    expect(instance.getState().completedParams).toEqual([]);
  });

  it("keeps fetching while the typed word still matches a candidate", async () => {
    const served = serve(candidatesFor(GREEK_YOGURT));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "greek");

    instance.handleTextChange("greek yo");
    await vi.waitFor(() => expect(served.rawQueries()).toContain("greek yo"));
  });

  it("leaves the traditional autocomplete suggestion out of the impression", async () => {
    const served = serve(candidatesFor(GREEK_YOGURT), true);
    const instance = create();
    await ready(instance);
    await showCandidates(instance);
    await pause(100);

    const impressions = served.telemetry.filter((call) => call.type === "impression");
    expect(JSON.stringify(impressions)).not.toContain("product_type");
    expect(impressions.every((call) => !JSON.stringify(call).includes('"key":""'))).toBe(true);
  });
});

function optionOf(text: string, parameter: string, value = text): SuggestionOption {
  return { text, value, parameter, is_tappable: true, kind: null };
}

describe("traditional autocomplete — selection", () => {
  // typed text, option text, option parameter, text left in the input
  const cases: [string, string, string, string, string][] = [
    ["a short fragment", "choc", "chocolate", "flavor", "Chocolate "],
    ["head words are absorbed", "greek yo", "greek yogurt", "product_type", "Greek yogurt "],
    ["case differences are absorbed", "Greek Yo", "greek yogurt", "product_type", "Greek yogurt "],
    [
      "typed text equal to the option",
      "greek yogurt",
      "greek yogurt",
      "product_type",
      "Greek yogurt ",
    ],
    [
      "no overlap keeps earlier words",
      "chobani yo",
      "greek yogurt",
      "product_type",
      "chobani greek yogurt ",
    ],
    [
      "no overlap with a longer option",
      "chobani yo",
      "blueberry greek yogurt",
      "product_type",
      "chobani blueberry greek yogurt ",
    ],
    ["a lone unrelated word is replaced", "xyz", "chocolate", "flavor", "Chocolate "],
    [
      "the typed phrase sits at a later word boundary",
      "chocolate chip",
      "Peanut Butter Chocolate Chip",
      "flavor",
      "Peanut Butter Chocolate Chip ",
    ],
    [
      "a longer phrase with a partial last word",
      "peanut butter chocolate ch",
      "Peanut Butter Chocolate Chip",
      "flavor",
      "Peanut Butter Chocolate Chip ",
    ],
    [
      "only the matching word of a longer typing",
      "Find chocol",
      "Chocolate",
      "flavor",
      "Find Chocolate ",
    ],
    [
      "head words kept in front of a phrase",
      "Find chocolate chip",
      "Chocolate Chip",
      "flavor",
      "Find Chocolate Chip ",
    ],
    ["accents and case", "cafe mo", "Café Mocha", "flavor", "Café Mocha "],
    [
      "a phrase present twice",
      "ch",
      "Chocolate Chip Chocolate",
      "flavor",
      "Chocolate Chip Chocolate ",
    ],
  ];

  it.each(cases)("%s", async (_name, typed, optionText, parameter, expectedText) => {
    const option = optionOf(optionText, parameter);
    serve(candidatesFor(option));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, typed);

    instance.selectOption(instance.getState().suggestions[0].options?.[0] ?? option);

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    // The pill's text is what the input shows, so it is found again after the input capitalizes the start.
    const shown = expectedText.trimEnd().slice(-optionText.length);
    expect(state.completedParams[0]).toMatchObject({ parameter, text: shown, value: optionText });
    // Whatever stays in front of the pill is the earlier, unabsorbed typing.
    expect(state.text).toBe(expectedText);
    expect(state.text.endsWith(`${shown} `)).toBe(true);
    expect(state.activeDropdownIndex).toBe(-1);
    expect(state.pendingSpan).toBeNull();
  });

  it("keeps a lowercase pick that starts the input once the next keystroke capitalizes it", async () => {
    const option = optionOf("olive", "color");
    serve(candidatesFor(option));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "Oli");

    instance.selectOption(instance.getState().suggestions[0].options?.[0] ?? option);

    // The input capitalizes the first letter of whatever is typed next.
    const next = `${instance.getState().text}pi`;
    instance.handleTextChange(next[0].toUpperCase() + next.slice(1));

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0]).toMatchObject({ parameter: "color", text: "Olive" });
    expect(state.text).toBe("Olive pi");
  });

  it("only considers the text after the last completed param", () => {
    const answered = { text: "milk" } as CompletedParamState;
    const option = optionOf("Milk Chocolate", "flavor");
    const result = computeSelectionPatch(
      {
        text: "milk milk choc",
        completedParams: [answered],
        filterBase: 0,
        filteredOptions: [option],
        actionableSuggestions: [traditionalAutocompleteSuggestion(option)],
        placeholderText: "",
      },
      option,
    );
    expect(result?.patch.text).toBe("milk Milk Chocolate ");
  });

  it("takes the parameter from the option, never from the empty suggestion parameter", async () => {
    const option = optionOf("chocolate", "flavor");
    serve(candidatesFor(option));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "choc");

    instance.selectOption(option);

    const [completed] = instance.getState().completedParams;
    expect(completed.parameter).toBe("flavor");
    expect(completed.suggestionParameter).toBe("flavor");
    expect(completed.parameter).not.toBe("");
  });

  // Regression: re-editing the pick labelled the dropdown pill with the raw wire name.
  it("labels a re-edited pick with its parameter read as words", async () => {
    const option = optionOf("Navy Blue", "shirt_color");
    serve(candidatesFor(option));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "navy");

    instance.selectOption(option);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    const [completed] = instance.getState().completedParams;
    instance.startEditingParam(completed.id);

    const editing = instance.getState().editingParam;
    expect(editing?.id).toBe(completed.id);
    expect(editing?.suggestionPlaceholder).toBe("shirt color");
  });

  // Regression: a re-edit swap kept the first pick's label and telemetry key.
  it("relabels a re-edited pick swapped for another parameter's option", async () => {
    const navy = optionOf("Navy Blue", "shirt_color");
    const sleeve = optionOf("Short Sleeve", "sleeve_length");
    const served = serve(
      () => answer({ suggestions: [traditionalAutocompleteSuggestion(navy, sleeve)] }, true),
      true,
    );
    const optionEvents = () => served.telemetry.filter((call) => call.type === "option");
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "navy");
    instance.selectOption(navy);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.startEditingParam(instance.getState().completedParams[0].id);
    instance.selectOption(sleeve);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    const [swapped] = instance.getState().completedParams;
    instance.startEditingParam(swapped.id);

    expect(swapped).toMatchObject({
      parameter: "sleeve_length",
      suggestionParameter: "sleeve_length",
    });
    expect(instance.getState().editingParam?.suggestionPlaceholder).toBe("sleeve length");
    await vi.waitFor(() => expect(optionEvents()).toHaveLength(2));
    expect(optionEvents()[1].query_data).toMatchObject({
      key: "sleeve_length",
      selected_option: "Short Sleeve",
    });
  });

  it("relabels a re-edited pick promoted by typing another parameter's option", async () => {
    const navy = optionOf("Navy Blue", "shirt_color");
    const sleeve = optionOf("Short Sleeve", "sleeve_length");
    serve(candidatesFor(navy, sleeve));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "navy");
    instance.selectOption(navy);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.startEditingParam(instance.getState().completedParams[0].id);
    instance.replaceEditingRange("Short Sleeve");

    const promoted = instance.getState().completedParams.find((p) => p.text === "Short Sleeve");
    expect(promoted).toMatchObject({
      parameter: "sleeve_length",
      suggestionParameter: "sleeve_length",
      suggestionPlaceholder: "sleeve length",
    });
  });

  it("names a pick and its re-edit pill with the server's parameter_label, sending only the parameter", async () => {
    const option: SuggestionOption = {
      ...optionOf("Rachel Comey", "vendor"),
      parameter_label: "Brand",
    };
    const served = serve(
      (rawQuery) =>
        rawQuery === "rach"
          ? answer({ suggestions: [traditionalAutocompleteSuggestion(option)] }, true)
          : answer({ suggestions: [TYPE_PILL] }, true),
      true,
    );
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "rach");
    await pause(100);

    instance.selectOption(option);
    await vi.waitFor(() => expect(served.rawQueries()).toContain("{{VENDOR_1}} "));
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    const [completed] = instance.getState().completedParams;
    expect(completed).toMatchObject({
      parameter: "vendor",
      suggestionParameter: "vendor",
      suggestionPlaceholder: "Brand",
    });
    instance.startEditingParam(completed.id);
    expect(instance.getState().editingParam?.suggestionPlaceholder).toBe("Brand");

    const body = served.bodies.find((candidate) => candidate.data.raw_query === "{{VENDOR_1}} ");
    expect(body?.data).toMatchObject({
      completed_params: [
        { placeholder: "{{VENDOR_1}}", parameter: "vendor", text: "Rachel Comey" },
      ],
    });
    for (const sent of served.bodies) expect(JSON.stringify(sent)).not.toContain("Brand");
    await vi.waitFor(() =>
      expect(served.telemetry.some((call) => call.type === "option")).toBe(true),
    );
    const [event] = served.telemetry.filter((call) => call.type === "option");
    expect(event.query_data).toMatchObject({ key: "vendor", selected_option: "Rachel Comey" });
    for (const call of served.telemetry) expect(JSON.stringify(call)).not.toContain("Brand");
  });

  it("relabels a re-edited pick with the label of the option it is swapped for", async () => {
    const navy = optionOf("Navy Blue", "shirt_color");
    const sleeve: SuggestionOption = {
      ...optionOf("Short Sleeve", "sleeve_length"),
      parameter_label: "Sleeve",
    };
    serve(candidatesFor(navy, sleeve));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "navy");
    instance.selectOption(navy);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.startEditingParam(instance.getState().completedParams[0].id);
    instance.selectOption(sleeve);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    expect(instance.getState().completedParams[0]).toMatchObject({
      parameter: "sleeve_length",
      suggestionPlaceholder: "Sleeve",
    });
  });

  it("relabels a re-edited pick promoted by typing an option that carries a label", async () => {
    const navy = optionOf("Navy Blue", "shirt_color");
    const sleeve: SuggestionOption = {
      ...optionOf("Short Sleeve", "sleeve_length"),
      parameter_label: "Sleeve",
    };
    serve(candidatesFor(navy, sleeve));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "navy");
    instance.selectOption(navy);
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.startEditingParam(instance.getState().completedParams[0].id);
    instance.replaceEditingRange("Short Sleeve");

    const promoted = instance.getState().completedParams.find((p) => p.text === "Short Sleeve");
    expect(promoted).toMatchObject({
      parameter: "sleeve_length",
      suggestionPlaceholder: "Sleeve",
    });
  });

  it("reports an ordinary pick under its pill when the option names another parameter", () => {
    const option = optionOf("dairy", "category");
    const result = computeSelectionPatch(
      {
        text: "",
        completedParams: [],
        filterBase: 0,
        filteredOptions: [option],
        actionableSuggestions: [{ ...TYPE_PILL, options: [option] }],
        placeholderText: "",
      },
      option,
    );
    expect(result?.patch.completedParams?.[0]).toMatchObject({
      parameter: "category",
      suggestionParameter: "type",
    });
    expect(result?.telemetry.key).toBe("type");
  });

  it("ignores an option that names no parameter", async () => {
    const nameless: SuggestionOption = { text: "chocolate", is_tappable: true, kind: null };
    serve(candidatesFor(nameless));
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "choc");

    instance.selectOption(nameless);

    expect(instance.getState().completedParams).toEqual([]);
    expect(instance.getState().text).toBe("choc");
  });

  it("sends the pick as a completed param token and keeps it in later requests", async () => {
    const option = optionOf("chocolate", "flavor");
    const served = serve((rawQuery) =>
      rawQuery === "choc"
        ? answer({ suggestions: [traditionalAutocompleteSuggestion(option)] })
        : answer({ suggestions: [TYPE_PILL] }),
    );
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "choc");

    instance.selectOption(option);
    await vi.waitFor(() => expect(served.rawQueries()).toContain("{{FLAVOR_1}} "));
    await pause(450);

    const body = served.bodies.find((candidate) => candidate.data.raw_query === "{{FLAVOR_1}} ");
    expect(body?.data).toMatchObject({
      completed_params: [{ placeholder: "{{FLAVOR_1}}", parameter: "flavor", text: "chocolate" }],
    });
    expect(served.rawQueries().filter((rawQuery) => rawQuery === "{{FLAVOR_1}} ")).toHaveLength(1);

    instance.handleTextChange(`${instance.getState().text}milk`);
    await vi.waitFor(() => expect(served.rawQueries()).toContain("{{FLAVOR_1}} milk"));
    const later = served.bodies.find(
      (candidate) => candidate.data.raw_query === "{{FLAVOR_1}} milk",
    );
    expect(later?.data).toMatchObject({
      completed_params: [{ parameter: "flavor", text: "chocolate" }],
    });
  });

  it("reports the pick under the option's parameter", async () => {
    const option = optionOf("chocolate", "flavor");
    const served = serve(
      () => answer({ suggestions: [traditionalAutocompleteSuggestion(option)] }, true),
      true,
    );
    const instance = create();
    await ready(instance);
    await showCandidates(instance, "choc");
    await pause(100);

    instance.selectOption(option);
    await vi.waitFor(() =>
      expect(served.telemetry.some((call) => call.type === "option")).toBe(true),
    );

    const [event] = served.telemetry.filter((call) => call.type === "option");
    expect(event.query_data).toMatchObject({ key: "flavor", selected_option: "chocolate" });
  });
});

describe("parameterDisplayName", () => {
  it.each([
    ["flavor", "Flavor"],
    ["product_type", "Product type"],
    ["target-users", "Target users"],
    ["  Brand  ", "Brand"],
    ["Who it's for", "Who it's for"],
    ["__", undefined],
    ["", undefined],
    [undefined, undefined],
  ])("reads %j as %j", (parameter, expected) => {
    expect(parameterDisplayName(parameter)).toBe(expected);
  });
});

describe("optionParameterLabel", () => {
  it.each<[string, Pick<SuggestionOption, "parameter" | "parameter_label">, string | undefined]>([
    ["the server's label", { parameter: "vendor", parameter_label: "Brand" }, "Brand"],
    ["the label trimmed", { parameter: "vendor", parameter_label: "  Brand  " }, "Brand"],
    ["the parameter without a label", { parameter: "vendor" }, "Vendor"],
    ["the parameter for an empty label", { parameter: "vendor", parameter_label: "" }, "Vendor"],
    [
      "the parameter for a blank label",
      { parameter: "product_type", parameter_label: "  " },
      "Product type",
    ],
    ["nothing without either", {}, undefined],
  ])("reads %s", (_, option, expected) => {
    expect(optionParameterLabel(option)).toBe(expected);
  });
});

describe("completionNaming", () => {
  it.each<[string, string | undefined, string]>([
    ["the server's label", "Brand", "Brand"],
    ["the label trimmed", "  Brand ", "Brand"],
    ["the parameter without a label", undefined, "vendor"],
    ["the parameter for an empty label", "", "vendor"],
    ["the parameter for a blank label", "  ", "vendor"],
  ])("labels the pill with %s", (_, label, expected) => {
    const naming = completionNaming("vendor", "Smart Suggestion", label);
    expect(naming).toMatchObject({
      parameter: "vendor",
      suggestionParameter: "vendor",
      suggestionPlaceholder: expected,
    });
  });
});
