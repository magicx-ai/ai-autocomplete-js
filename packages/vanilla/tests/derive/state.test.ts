import { describe, expect, it } from "vitest";
import { deriveAll } from "../../src/derive/state";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../../src/shared-types";
import type { CoreInputState, CoreOptions } from "../../src/types";

function opt(text: string, is_tappable = true): SuggestionOption {
  return { text, kind: null, is_tappable };
}

function suggestion(type: string, options: SuggestionOption[], text = type): Suggestion {
  return { parameter: type, text, required: true, options };
}

function param(text: string, id = crypto.randomUUID()): CompletedParamState {
  return {
    id,
    placeholder: "",
    parameter: "type",
    text,
    kind: null,
    suggestionParameter: "type",
    suggestionPlaceholder: "type",
    options: [],
  };
}

function inputs(overrides: Partial<CoreInputState> = {}): CoreInputState {
  return {
    text: "",
    completedParams: [],
    suggestions: [],
    products: [],
    activeDropdownIndex: -1,
    newParamId: null,
    isLoading: false,
    isReady: false,
    error: null,
    filterBase: 0,
    filterInProgress: false,
    pillTapped: false,
    skipNextFetch: false,
    lastRawQuery: "",
    isFocused: true,
    editingParam: null,
    editingAnchor: null,
    editingTail: null,
    caretOffset: null,
    inSelectionAnimation: false,
    ...overrides,
  };
}

const NO_OPTS: CoreOptions = {};

describe("deriveAll", () => {
  describe("segments", () => {
    it("returns plain-text segments when there are no completed params", () => {
      const result = deriveAll(inputs({ text: "hello world" }), NO_OPTS);
      expect(result.segments).toEqual([{ type: "text", value: "hello world" }]);
    });

    it("splits text into completed + plain segments by indexOf", () => {
      const p = param("hello");
      const result = deriveAll(inputs({ text: "hello world", completedParams: [p] }), NO_OPTS);
      const types = result.segments.map((s) => s.type);
      expect(types).toContain("completed");
      expect(types).toContain("text");
    });
  });

  describe("actionableSuggestions / placeholderText", () => {
    it("partitions suggestions by placeholder type", () => {
      const placeholder = suggestion("placeholder", [], "Create a");
      const actionable = suggestion("topic", [opt("email")]);
      const result = deriveAll(inputs({ suggestions: [placeholder, actionable] }), NO_OPTS);
      expect(result.actionableSuggestions).toEqual([actionable]);
      expect(result.placeholderText).toBe("Create a");
    });

    it("joins multiple placeholders with a space", () => {
      const a = suggestion("placeholder", [], "Create");
      const b = suggestion("placeholder", [], "a");
      const result = deriveAll(inputs({ suggestions: [a, b] }), NO_OPTS);
      expect(result.placeholderText).toBe("Create a");
    });
  });

  describe("prependPlaceholder", () => {
    const placeholder = suggestion("placeholder", [], "Create a");
    const topic = suggestion("topic", [opt("Credit note"), opt("email")]);

    it("uses the placeholder as the lead-in by default", () => {
      const result = deriveAll(inputs({ suggestions: [placeholder, topic] }), NO_OPTS);
      expect(result.placeholderText).toBe("Create a");
      expect(result.leadInText).toBe("Create a");
    });

    it("keeps the placeholder as a hint with no lead-in when false", () => {
      const result = deriveAll(inputs({ suggestions: [placeholder, topic] }), {
        prependPlaceholder: false,
      });
      expect(result.placeholderText).toBe("Create a");
      expect(result.leadInText).toBe("");
    });

    it("filters by text that starts the placeholder when false", () => {
      const typing = inputs({ text: "Cre", suggestions: [placeholder, topic] });
      // Default: "Cre" is the user retyping the lead-in, so nothing is filtered.
      expect(deriveAll(typing, NO_OPTS).filteredOptions.map((o) => o.text)).toEqual([
        "Credit note",
        "email",
      ]);
      expect(
        deriveAll(typing, { prependPlaceholder: false }).filteredOptions.map((o) => o.text),
      ).toEqual(["Credit note"]);
    });
  });

  describe("filteredOptions", () => {
    it("returns the active suggestion's options unfiltered when nothing is typed", () => {
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      const result = deriveAll(inputs({ suggestions: [sug] }), NO_OPTS);
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email", "call"]);
    });

    // Regression: the mount fetch sends an empty raw query, so `lastRawQuery`
    // is still "" once its response lands. Keying "server context" off that
    // left filtering switched off — every option stayed on screen while the
    // user typed a prefix of one. Suggestions on screen ARE the server context.
    it("filters typed text against the mount response even at filterBase 0", () => {
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      const result = deriveAll(
        inputs({
          text: "ema",
          filterBase: 0,
          lastRawQuery: "",
          suggestions: [sug],
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email"]);
    });

    // The one thing standing between free-form typing and an emptied dropdown
    // at filterBase 0: retyping the server's own lead-in isn't filtering. Same
    // predicate the fetch scheduler uses before it suppresses a request.
    it("does not filter while the typed text is a prefix of the placeholder", () => {
      const placeholder = suggestion("placeholder", [], "Create a");
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      const result = deriveAll(
        inputs({ text: "Cre", filterBase: 0, suggestions: [placeholder, sug] }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email", "call"]);
    });

    it("resumes filtering once the text deviates from the placeholder", () => {
      const placeholder = suggestion("placeholder", [], "Create a");
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      const result = deriveAll(
        inputs({ text: "ema", filterBase: 0, suggestions: [placeholder, sug] }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email"]);
    });

    it("filters by extracted query once server context lands", () => {
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      // lastRawQuery non-empty marks "we've had a server response" — derive then
      // honors filterBase + typed text for filtering.
      const result = deriveAll(
        inputs({
          text: "Create a em",
          filterBase: 9, // "Create a " has length 9
          lastRawQuery: "{{TOPIC_0}}",
          suggestions: [sug],
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email"]);
    });

    it("in re-edit mode, filters the edited param's cached options by the edit-region query", () => {
      const editing = param("email");
      editing.options = [opt("email"), opt("call"), opt("text")];
      const result = deriveAll(
        inputs({
          text: "ca",
          completedParams: [],
          editingParam: editing,
          editingAnchor: 0,
          editingTail: 2,
          caretOffset: 2,
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["call"]);
    });

    it("in re-edit mode of a Smart Suggestion pick, labels each row with its parameter and lights the typed text", () => {
      const editing = param("Shoes");
      editing.suggestionValueType = { kind: "traditional_autocomplete" };
      editing.options = [
        { text: "Shoes", kind: null, is_tappable: true, parameter: "Women type" },
        { text: "Shoes", kind: null, is_tappable: true, parameter: "Men type" },
      ];
      const result = deriveAll(
        inputs({
          text: "Sho",
          completedParams: [],
          editingParam: editing,
          editingAnchor: 0,
          editingTail: 3,
          caretOffset: 3,
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => [o.parameterLabel, o.matchedText])).toEqual([
        ["Women type", "Sho"],
        ["Men type", "Sho"],
      ]);
    });

    it("in re-edit mode while the bold is still rendered, shows the FULL cached list", () => {
      const editing = param("email");
      editing.options = [opt("email"), opt("call"), opt("text")];
      const result = deriveAll(
        inputs({
          text: "email",
          // editing param is still in completedParams — full list, not filtered to itself
          completedParams: [editing],
          editingParam: editing,
          editingAnchor: 0,
          editingTail: 5,
          caretOffset: 5,
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["email", "call", "text"]);
    });
  });

  describe("the All option", () => {
    const ALL_ON: CoreOptions = { allOption: true };
    const pictured = (text: string, image_url?: string): SuggestionOption => ({
      text,
      kind: null,
      is_tappable: true,
      ...(image_url ? { image_url } : {}),
    });
    const shoeCategory = () =>
      suggestion("Shoes type", [
        pictured("Flats", "https://cdn/flats.jpg"),
        pictured("Boots", "https://cdn/boots.jpg"),
        { text: "or type something else...", kind: null, is_tappable: false },
      ]);

    // A question the shopper reached: Shoes picked, Shoe Category asked.
    const shoes = (): CompletedParamState => ({ ...param("Shoes"), placeholder: "{{SHOES_1}}" });
    // The questions of an answer that carries all_option are marked to lead with All.
    const marked = (sug: Suggestion): Suggestion => ({ ...sug, leadsWithAll: true });
    const asked = (overrides: Partial<CoreInputState> = {}) =>
      inputs({
        text: "{{SHOES_1}} ",
        completedParams: [shoes()],
        filterBase: 12,
        ...overrides,
        suggestions: (overrides.suggestions ?? [shoeCategory()]).map(marked),
      });

    it("leads a question with All, pictured with its options' pictures, while the server asks for it", () => {
      const result = deriveAll(asked(), ALL_ON);

      expect(result.filteredOptions[0]).toEqual({
        text: "All",
        kind: null,
        is_tappable: true,
        selectsAll: true,
        image_url: "https://cdn/flats.jpg",
        imageCollage: ["https://cdn/flats.jpg", "https://cdn/boots.jpg"],
      });
      expect(result.filteredOptions.slice(1).map((o) => o.text)).toEqual([
        "Flats",
        "Boots",
        "or type something else...",
      ]);
    });

    it("pictures All with the first four options' pictures", () => {
      const sug = suggestion("Women type", [
        pictured("Tops", "https://cdn/tops.jpg"),
        pictured("Jewelry"),
        pictured("Sweaters", "https://cdn/sweaters.jpg"),
        pictured("Dresses", "https://cdn/dresses.jpg"),
        pictured("Accessories", "https://cdn/accessories.jpg"),
        pictured("Pants", "https://cdn/pants.jpg"),
      ]);
      const result = deriveAll(asked({ suggestions: [sug] }), ALL_ON);
      expect(result.filteredOptions[0].imageCollage).toEqual([
        "https://cdn/tops.jpg",
        "https://cdn/sweaters.jpg",
        "https://cdn/dresses.jpg",
        "https://cdn/accessories.jpg",
      ]);
      expect(result.filteredOptions[0].image_url).toBe("https://cdn/tops.jpg");
    });

    it("shows a picture two options share only once in All's tile", () => {
      const sug = suggestion("Women type", [
        pictured("Tops", "https://cdn/shared.jpg"),
        pictured("Blouses", "https://cdn/shared.jpg"),
        pictured("Jewelry", "https://cdn/jewelry.jpg"),
      ]);
      const result = deriveAll(asked({ suggestions: [sug] }), ALL_ON);
      expect(result.filteredOptions[0].imageCollage).toEqual([
        "https://cdn/shared.jpg",
        "https://cdn/jewelry.jpg",
      ]);
    });

    it("gives All a single picture, and no collage, when only one option has one", () => {
      const sug = suggestion("Women type", [
        pictured("Tops", "https://cdn/tops.jpg"),
        pictured("Jewelry"),
      ]);
      const result = deriveAll(asked({ suggestions: [sug] }), ALL_ON);
      expect(result.filteredOptions[0].image_url).toBe("https://cdn/tops.jpg");
      expect(result.filteredOptions[0].imageCollage).toBeUndefined();
    });

    it("adds no All to the price question, which declines the bound with its own any price", () => {
      for (const parameter of ["price", "Prices", "price_range", "max_price"]) {
        const price = suggestion(parameter, [
          { text: "under $200", kind: null, is_tappable: true },
          { text: "under $400", kind: null, is_tappable: true },
          { text: "any price", kind: null, is_tappable: true },
        ]);
        const result = deriveAll(asked({ suggestions: [price] }), ALL_ON);
        expect(result.filteredOptions.map((o) => o.text)).toEqual([
          "under $200",
          "under $400",
          "any price",
        ]);
      }
    });

    it("names All in the UI language", () => {
      const result = deriveAll(asked(), { language: "es", allOption: true });
      expect(result.filteredOptions[0].text).toBe("Todo");
    });

    it("carries the last option's icon when it has no picture", () => {
      const sug = suggestion("color", [
        { text: "Red", kind: null, is_tappable: true, icon: "red", icon_svg: "<svg>r</svg>" },
        { text: "Blue", kind: null, is_tappable: true, icon: "blue", icon_svg: "<svg>b</svg>" },
      ]);
      const result = deriveAll(asked({ suggestions: [sug] }), ALL_ON);
      expect(result.filteredOptions[0]).toMatchObject({ icon: "blue", icon_svg: "<svg>b</svg>" });
    });

    it("adds no All to a question its answer did not mark, even past the starting state", () => {
      // The starting state's question, still on screen while a typed word matches one of its options
      const result = deriveAll(
        inputs({
          text: "{{SHOES_1}} ",
          completedParams: [shoes()],
          filterBase: 12,
          suggestions: [shoeCategory()],
        }),
        ALL_ON,
      );
      expect(result.filteredOptions.some((o) => o.selectsAll)).toBe(false);
    });

    it("keeps All on a question showing it through a pick, while its next question loads", () => {
      // Kids tapped from a Women's Category that showed All, which stays on screen until the next answer
      const kids: CompletedParamState = {
        ...param("Kids"),
        placeholder: "{{WOMEN_TYPE_1}}",
        parameter: "Women type",
        suggestionParameter: "Women type",
      };
      const womenType = suggestion("Women type", [
        pictured("Tops", "https://cdn/tops.jpg"),
        pictured("Jewelry", "https://cdn/jewelry.jpg"),
      ]);
      const result = deriveAll(
        inputs({
          text: "{{SHOES_1}} {{WOMEN_TYPE_1}} ",
          completedParams: [shoes(), kids],
          filterBase: 28,
          suggestions: [marked(womenType)],
        }),
        ALL_ON,
      );
      expect(result.filteredOptions[0].selectsAll).toBe(true);
    });

    it("adds no All once the input is back at the starting state, whatever the last response said", () => {
      for (const text of ["", "Find", "Find "]) {
        const lead: Suggestion = {
          parameter: "placeholder",
          text: "Find",
          required: false,
          options: [],
        };
        const result = deriveAll(
          inputs({ text, suggestions: [lead, marked(shoeCategory())] }),
          ALL_ON,
        );
        expect(result.filteredOptions.some((o) => o.selectsAll)).toBe(false);
      }
    });

    it("adds no All to the Smart Suggestion, a picker, a multi-select or a single option", () => {
      const lists: Suggestion[] = [
        { ...shoeCategory(), type: { kind: "traditional_autocomplete" } },
        { ...shoeCategory(), smart_suggestion: true },
        { ...shoeCategory(), type: { kind: "multi_select" } },
        { ...shoeCategory(), type: { kind: "date", date_format: "DD/MM/YYYY" } },
        suggestion("Shoes type", [pictured("Flats")]),
      ];
      for (const sug of lists) {
        const result = deriveAll(asked({ suggestions: [sug], identifiedParams: [] }), ALL_ON);
        expect(result.filteredOptions.some((o) => o.selectsAll)).toBe(false);
      }
    });

    it("adds All to a list whose value type still answers from its options", () => {
      const lists: Suggestion[] = [
        { ...shoeCategory(), type: { kind: "string" } },
        { ...shoeCategory(), type: { kind: "location" } },
      ];
      for (const sug of lists) {
        const result = deriveAll(asked({ suggestions: [sug], identifiedParams: [] }), ALL_ON);
        expect(result.filteredOptions[0].selectsAll).toBe(true);
      }
    });

    it("adds no All once allOption is turned off, whatever the question's mark", () => {
      const result = deriveAll(asked(), NO_OPTS);
      expect(result.filteredOptions.some((o) => o.selectsAll)).toBe(false);
    });

    it("adds no All while the shopper types to filter the options", () => {
      const result = deriveAll(asked({ text: "{{SHOES_1}} fl" }), ALL_ON);
      expect(result.filteredOptions.some((o) => o.selectsAll)).toBe(false);
    });
  });

  describe("isDropdownOpen", () => {
    it("opens when actionable options exist and the caret is at the end", () => {
      const sug = suggestion("topic", [opt("email")]);
      const result = deriveAll(
        inputs({ suggestions: [sug], isFocused: true, caretOffset: null }),
        NO_OPTS,
      );
      expect(result.isDropdownOpen).toBe(true);
    });
  });

  describe("startingState: false", () => {
    const OFF: CoreOptions = { startingState: false };
    const question = suggestion("department", [opt("Women"), opt("Kids")]);
    const leadInQuestion = suggestion("placeholder", [], "Find");

    it("keeps the panel closed at the starting state whatever is in the store", () => {
      const stale = inputs({
        suggestions: [leadInQuestion, question],
        products: [{ id: "1", title: "Kiko Jacket" }],
        isLoading: true,
        dropdownHeld: true,
      });
      for (const text of ["", "  "]) {
        const result = deriveAll({ ...stale, text }, OFF);
        expect(result.isDropdownOpen).toBe(false);
        expect(result.dropdownLoading).toBe(false);
        expect(result.isActivePillSelected).toBe(false);
      }
      expect(deriveAll(stale, { ...OFF, closeDropdownOnBlur: false }).isDropdownOpen).toBe(false);
      expect(deriveAll(stale, NO_OPTS).isDropdownOpen).toBe(true);
    });

    it("shows no lead-in, so its first letters are ordinary typing", () => {
      const result = deriveAll(
        inputs({ text: "Fi", suggestions: [leadInQuestion, question] }),
        OFF,
      );
      expect(result.placeholderText).toBe("");
      expect(result.leadInText).toBe("");
      expect(result.optionQuery).toBe("Fi");
    });

    it("opens for typed text and for a syllable an IME is still composing", () => {
      const typed = deriveAll(inputs({ text: "Ki", suggestions: [question] }), OFF);
      expect(typed.isDropdownOpen).toBe(true);
      expect(typed.filteredOptions.map((o) => o.text)).toEqual(["Kids"]);

      const composing = deriveAll(
        inputs({ text: "", composing: { text: "ㅋ", over: "" }, suggestions: [question] }),
        OFF,
      );
      expect(composing.isDropdownOpen).toBe(true);
    });

    it("opens once something is picked, though no text is typed after it", () => {
      const result = deriveAll(
        inputs({
          text: "Kids ",
          filterBase: 5,
          completedParams: [param("Kids")],
          suggestions: [question],
        }),
        OFF,
      );
      expect(result.isDropdownOpen).toBe(true);
    });
  });

  describe("isActivePillSelected", () => {
    const sug = suggestion("topic", [opt("email")]);

    it("auto: open with no option highlighted → not selected (first tier)", () => {
      const result = deriveAll(inputs({ suggestions: [sug], activeDropdownIndex: -1 }), {
        dropdownTrigger: "auto",
      });
      expect(result.isDropdownOpen).toBe(true);
      expect(result.isActivePillSelected).toBe(false);
    });

    it("auto: open with a tappable option highlighted → selected", () => {
      const result = deriveAll(inputs({ suggestions: [sug], activeDropdownIndex: 0 }), {
        dropdownTrigger: "auto",
      });
      expect(result.isActivePillSelected).toBe(true);
    });

    it("auto: highlighted option that is not tappable → not selected", () => {
      const nonTappable = suggestion("topic", [opt("heading", false)]);
      const result = deriveAll(inputs({ suggestions: [nonTappable], activeDropdownIndex: 0 }), {
        dropdownTrigger: "auto",
      });
      expect(result.isActivePillSelected).toBe(false);
    });

    it("manual: dropdown closed (pill not tapped) → not selected", () => {
      const result = deriveAll(inputs({ suggestions: [sug], pillTapped: false }), {
        dropdownTrigger: "manual",
      });
      expect(result.isDropdownOpen).toBe(false);
      expect(result.isActivePillSelected).toBe(false);
    });

    it("manual: dropdown open with the first option highlighted → selected", () => {
      // Tapping a pill in manual mode opens the dropdown AND highlights its
      // first option (see PillsController.setActivePill), so the pill is
      // selected.
      const result = deriveAll(
        inputs({ suggestions: [sug], pillTapped: true, activeDropdownIndex: 0 }),
        { dropdownTrigger: "manual" },
      );
      expect(result.isDropdownOpen).toBe(true);
      expect(result.isActivePillSelected).toBe(true);
    });

    it("manual: dropdown open but nothing highlighted → not selected", () => {
      const result = deriveAll(
        inputs({ suggestions: [sug], pillTapped: true, activeDropdownIndex: -1 }),
        { dropdownTrigger: "manual" },
      );
      expect(result.isDropdownOpen).toBe(true);
      expect(result.isActivePillSelected).toBe(false);
    });

    it("hidden: never selected, even with an option highlighted", () => {
      const result = deriveAll(inputs({ suggestions: [sug], activeDropdownIndex: 0 }), {
        dropdownTrigger: "hidden",
      });
      expect(result.isActivePillSelected).toBe(false);
    });
  });

  describe("optionQuery / optionSearch", () => {
    it("exposes the trimmed phrase the active pill's options are filtered by", () => {
      const sug = suggestion("topic", [opt("email")]);
      const result = deriveAll(
        inputs({ text: "Create a foo ", filterBase: 9, lastRawQuery: "x", suggestions: [sug] }),
        NO_OPTS,
      );
      expect(result.optionQuery).toBe("foo");
    });

    it("never calls the override itself — options come from state", () => {
      // No consumer code runs in the derive layer any more: an override's
      // answer is written into the suggestion's own `options` by the option
      // source controller, and this is what the dropdown reads.
      const sug = suggestion("topic", [opt("from-state")]);
      let calls = 0;
      const result = deriveAll(inputs({ suggestions: [sug] }), {
        optionOverrides: {
          topic: () => {
            calls++;
            return [opt("from-override")];
          },
        },
      });
      expect(calls).toBe(0);
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["from-state"]);
    });

    it("shows an answer for exactly the current phrase unfiltered", () => {
      // The answer was produced FOR the phrase; substring-filtering it again
      // would drop a fuzzy match ("kilda" for "st").
      const sug = suggestion("topic", [opt("kilda"), opt("st albans")]);
      const result = deriveAll(
        inputs({
          text: "Create a st",
          filterBase: 9,
          lastRawQuery: "x",
          suggestions: [sug],
          optionSearch: { parameter: "topic", query: "st", status: "done" },
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["kilda", "st albans"]);
      expect(result.isSearchingOptions).toBe(false);
    });

    it("filters the last answer locally once the user has typed past it", () => {
      const sug = suggestion("topic", [opt("kilda"), opt("st albans")]);
      const result = deriveAll(
        inputs({
          text: "Create a st a",
          filterBase: 9,
          lastRawQuery: "x",
          suggestions: [sug],
          optionSearch: { parameter: "topic", query: "st", status: "done" },
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["st albans"]);
    });

    it("reports isSearchingOptions only for the pill on screen, and keeps the dropdown open for it", () => {
      const sug = suggestion("topic", []);
      const searching = deriveAll(
        inputs({
          suggestions: [sug],
          isFocused: true,
          caretOffset: null,
          optionSearch: { parameter: "topic", query: "", status: "loading" },
        }),
        NO_OPTS,
      );
      expect(searching.isSearchingOptions).toBe(true);
      expect(searching.isDropdownOpen).toBe(true);

      const other = deriveAll(
        inputs({
          suggestions: [sug],
          optionSearch: { parameter: "elsewhere", query: "", status: "loading" },
        }),
        NO_OPTS,
      );
      expect(other.isSearchingOptions).toBe(false);
    });

    it("re-opens a param the server typed as a date as a calendar, whatever its name and options say", () => {
      const editing = {
        id: "p1",
        placeholder: "",
        parameter: "when",
        text: "soon",
        kind: null,
        suggestionParameter: "when",
        suggestionPlaceholder: "[when]",
        suggestionValueType: { kind: "date" as const, date_format: "DD/MM/YYYY" },
        options: [opt("soon"), opt("later")],
      };
      const result = deriveAll(
        inputs({
          text: "Book soon ",
          editingParam: editing,
          editingAnchor: 5,
          editingTail: 9,
          caretOffset: 9,
        }),
        NO_OPTS,
      );
      expect(result.activeFormatType).toBe("date");
    });

    it("during a re-edit the phrase is the replacement typed so far, matched against the param's type", () => {
      const editing = {
        id: "p1",
        placeholder: "",
        parameter: "topic",
        text: "email",
        kind: null,
        suggestionParameter: "topic",
        suggestionPlaceholder: "[topic]",
        options: [opt("kilda")],
      };
      const result = deriveAll(
        inputs({
          text: "Create a st",
          completedParams: [],
          editingParam: editing,
          editingAnchor: 9,
          editingTail: 11,
          caretOffset: 11,
          optionSearch: { parameter: "topic", query: "st", status: "done" },
        }),
        NO_OPTS,
      );
      expect(result.optionQuery).toBe("st");
      expect(result.filteredOptions.map((o) => o.text)).toEqual(["kilda"]);
    });
  });

  describe("isDropdownOpen with empty option sets", () => {
    it("stays open when the active suggestion has no options at all", () => {
      const sug = suggestion("topic", []);
      const result = deriveAll(
        inputs({ suggestions: [sug], isFocused: true, caretOffset: null }),
        NO_OPTS,
      );
      expect(result.filteredOptions).toEqual([]);
      expect(result.isDropdownOpen).toBe(true);
    });

    it("closes when options exist but the typed query filters them all away", () => {
      const sug = suggestion("topic", [opt("email"), opt("call")]);
      const result = deriveAll(
        inputs({
          text: "Create a zzz",
          filterBase: 9,
          lastRawQuery: "{{TOPIC_0}}",
          suggestions: [sug],
        }),
        NO_OPTS,
      );
      expect(result.filteredOptions).toEqual([]);
      expect(result.isDropdownOpen).toBe(false);
    });

    it("stays open when an override has answered empty for the typed phrase", () => {
      // The consumer said there is nothing for "zz", so the pill's option set
      // IS empty now — and the chip staying up is what tells the user which
      // parameter the text they keep typing is going to. (The server is asked
      // for it by the fetch scheduler, not by closing the panel.)
      const sug = suggestion("topic", []);
      const result = deriveAll(
        inputs({
          text: "Create a zz",
          filterBase: 9,
          lastRawQuery: "x",
          suggestions: [sug],
          isFocused: true,
          caretOffset: null,
          optionSearch: { parameter: "topic", query: "zz", status: "done" },
        }),
        { optionOverrides: { topic: () => [] } },
      );
      expect(result.filteredOptions).toEqual([]);
      expect(result.isDropdownOpen).toBe(true);
    });

    it("stays open when all options are non-tappable and showNonTappableOptions is false", () => {
      // Regression: the server can return a suggestion whose only option is a
      // non-tappable hint (e.g. "type anything"). With showNonTappableOptions
      // false the dropdown hides it, leaving nothing to render — but the pill
      // chip must still show, so the dropdown stays open.
      const sug = suggestion("store", [opt("type anything", false)]);
      const result = deriveAll(inputs({ suggestions: [sug], isFocused: true, caretOffset: null }), {
        showNonTappableOptions: false,
      });
      expect(result.filteredOptions).toEqual([]);
      expect(result.isDropdownOpen).toBe(true);
    });

    it("keeps the non-tappable hint and stays open when showNonTappableOptions is true", () => {
      const sug = suggestion("store", [opt("type anything", false)]);
      const result = deriveAll(
        inputs({ suggestions: [sug], isFocused: true, caretOffset: null }),
        NO_OPTS,
      );
      expect(result.filteredOptions).toEqual([opt("type anything", false)]);
      expect(result.isDropdownOpen).toBe(true);
    });

    it("stays open in re-edit mode when cached options are all non-tappable and showNonTappableOptions is false", () => {
      const editing = param("store");
      editing.options = [opt("type anything", false)];
      const result = deriveAll(
        inputs({
          text: "store",
          completedParams: [editing],
          editingParam: editing,
          editingAnchor: 0,
          editingTail: 5,
          caretOffset: 5,
        }),
        { showNonTappableOptions: false },
      );
      expect(result.filteredOptions).toEqual([]);
      expect(result.isDropdownOpen).toBe(true);
    });
  });

  describe("live match", () => {
    const options = [opt("Paris"), opt("Panama")];

    it("lights the row the typed phrase spells out in an ordinary list", () => {
      const result = deriveAll(
        inputs({ text: "Pan", suggestions: [suggestion("city", options)] }),
        NO_OPTS,
      );
      expect(result.filteredOptions.filter((o) => o.liveMatch).map((o) => o.text)).toEqual([
        "Panama",
      ]);
      expect(result.multiSelectView).toBeNull();
    });

    // The Done tap fades the ticked list out: the mirror keeps drawing the
    // checkboxes, ticked as they were, while the next answer loads.
    it("keeps the ticked checkbox list drawn while its mirror fades", () => {
      const multi: Suggestion = { ...suggestion("city", options), type: { kind: "multi_select" } };
      const result = deriveAll(
        inputs({
          isLoading: true,
          skeletonOptions: options,
          skeletonSuggestion: multi,
          skeletonPicked: ["Paris"],
        }),
        NO_OPTS,
      );
      expect(result.multiSelectView).toBeNull();
      expect(result.dropdownMultiSelect).toEqual({ picked: ["Paris"] });
    });

    it("draws no checkboxes for a mirror of an ordinary list", () => {
      const result = deriveAll(
        inputs({
          isLoading: true,
          skeletonOptions: options,
          skeletonSuggestion: suggestion("city", options),
        }),
        NO_OPTS,
      );
      expect(result.dropdownMultiSelect).toBeNull();
    });

    it("leaves a multi_select checkbox list unlit", () => {
      const multi: Suggestion = { ...suggestion("city", options), type: { kind: "multi_select" } };
      const result = deriveAll(inputs({ text: "Pan", suggestions: [multi] }), NO_OPTS);
      expect(result.multiSelectView).not.toBeNull();
      expect(result.filteredOptions.some((o) => o.liveMatch)).toBe(false);
    });

    // Regression: under the Smart Suggestion header every row starts with the
    // typed word, so the first was lit and the other five were dimmed.
    it("leaves the traditional autocomplete list unlit", () => {
      const completions: Suggestion = {
        ...suggestion("", [opt("Cat Art Prints"), opt("Cat Canvas Prints")]),
        type: { kind: "traditional_autocomplete" },
      };
      const result = deriveAll(inputs({ text: "Cat", suggestions: [completions] }), NO_OPTS);
      expect(result.filteredOptions.map((o) => o.text)).toEqual([
        "Cat Art Prints",
        "Cat Canvas Prints",
      ]);
      expect(result.filteredOptions.some((o) => o.liveMatch)).toBe(false);
    });

    it("leaves the re-edit of a chip picked from the traditional autocomplete list unlit", () => {
      const editing: CompletedParamState = {
        ...param("Cat Art Prints"),
        suggestionValueType: { kind: "traditional_autocomplete" },
        options: [opt("Cat Art Prints"), opt("Cat Canvas Prints")],
      };
      const result = deriveAll(
        inputs({ text: "Cat", editingParam: editing, editingAnchor: 0, caretOffset: 3 }),
        NO_OPTS,
      );
      expect(result.filteredOptions).toHaveLength(2);
      expect(result.filteredOptions.some((o) => o.liveMatch)).toBe(false);
    });
  });
});

describe("dateReferences", () => {
  it("takes a committed date's own ISO from its metadata, not its text", () => {
    // "Friday" would re-resolve against today; the calendar stored the day it committed.
    const pickup: CompletedParamState = {
      ...param("Friday"),
      parameter: "Pick-up date",
      suggestionValueType: { kind: "date", date_format: "YYYY-MM-DD" },
      metadata: { aiaDate: "2026-12-04" },
    };
    const returnQuestion: Suggestion = {
      parameter: "Return date",
      text: "Return",
      required: false,
      options: [],
      type: { kind: "date", date_format: "YYYY-MM-DD" },
    };
    const result = deriveAll(
      inputs({
        text: "Friday ",
        completedParams: [pickup],
        identifiedParams: [],
        suggestions: [returnQuestion],
      }),
      NO_OPTS,
    );
    expect(result.activeFormatType).toBe("date");
    expect(result.dateReferences).toEqual(["2026-12-04"]);
  });

  it("re-editing a date opens on its own month, not another answer's", () => {
    const dateType = { kind: "date", date_format: "YYYY-MM-DD" } as const;
    const pickup: CompletedParamState = {
      ...param("December 4"),
      parameter: "Pick-up date",
      suggestionValueType: dateType,
      metadata: { aiaDate: "2026-12-04" },
    };
    const dropoff: CompletedParamState = {
      ...param("February 10 2027"),
      parameter: "Return date",
      suggestionValueType: dateType,
      metadata: { aiaDate: "2027-02-10" },
    };
    const result = deriveAll(
      inputs({
        text: "December 4 February 10 2027",
        completedParams: [pickup, dropoff],
        identifiedParams: [],
        editingParam: pickup,
        editingAnchor: 0,
        editingTail: 10,
        caretOffset: 10,
      }),
      NO_OPTS,
    );
    expect(result.activeFormatType).toBe("date");
    expect(result.dateReferences).toContain("2027-02-10");
    expect(result.dateView).toEqual({ year: 2026, month: 11 });
  });
});
