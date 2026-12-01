import { describe, expect, it } from "vitest";
import {
  computeSelectionPatch,
  type SelectionInputs,
  skeletonMirror,
} from "../../src/selection/SelectionFlow";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../../src/shared-types";
import {
  completionNaming,
  editingSuggestion,
} from "../../src/utils/traditionalAutocompleteSuggestion";

function opt(text: string): SuggestionOption {
  return { text, kind: null, is_tappable: true };
}

function suggestion(type: string, options: SuggestionOption[], text = type): Suggestion {
  return { parameter: type, text, required: true, options };
}

function inputs(overrides: Partial<SelectionInputs> = {}): SelectionInputs {
  return {
    text: "",
    completedParams: [],
    filterBase: 0,
    filteredOptions: [],
    actionableSuggestions: [],
    placeholderText: "",
    ...overrides,
  };
}

describe("computeSelectionPatch", () => {
  it("returns null when there's no active suggestion", () => {
    expect(computeSelectionPatch(inputs(), opt("email"))).toBeNull();
  });

  it("appends a completed param and trailing space when the input was empty", () => {
    const active = suggestion("topic", [opt("email"), opt("call")]);
    const result = computeSelectionPatch(
      inputs({
        actionableSuggestions: [active],
        filteredOptions: [opt("email"), opt("call")],
      }),
      opt("email"),
    );
    expect(result).not.toBeNull();
    expect(result?.patch.text).toBe("Email ");
    expect(result?.patch.completedParams).toHaveLength(1);
    expect(result?.patch.completedParams?.[0].text).toBe("Email");
    expect(result?.patch.caretOffset).toBe(6);
    expect(result?.patch.inSelectionAnimation).toBe(true);
    expect(result?.remainingActionable).toBe(0);
    expect(result?.consumedSuggestion).toBe(active);
  });

  it("answers the parameter the picked option names, falling back to its suggestion's", () => {
    const named = { ...opt("Nike"), parameter: "brand" };
    const unnamed = opt("Running");
    const active = suggestion("", [named, unnamed], "Popular picks");

    const pickedNamed = computeSelectionPatch(
      inputs({ actionableSuggestions: [active], filteredOptions: [named, unnamed] }),
      named,
    );
    const pickedUnnamed = computeSelectionPatch(
      inputs({
        actionableSuggestions: [{ ...active, parameter: "category" }],
        filteredOptions: [unnamed],
      }),
      unnamed,
    );

    expect(pickedNamed?.patch.completedParams?.[0].parameter).toBe("brand");
    expect(pickedUnnamed?.patch.completedParams?.[0].parameter).toBe("category");
  });

  it("carries the picked option's icon onto the completed param", () => {
    const iconed: SuggestionOption = { ...opt("email"), icon: "mail", icon_svg: "<svg/>" };
    const active = suggestion("topic", [iconed, opt("call")]);
    const result = computeSelectionPatch(
      inputs({ actionableSuggestions: [active], filteredOptions: [iconed, opt("call")] }),
      iconed,
    );
    expect(result?.patch.completedParams?.[0]).toMatchObject({ icon: "mail", icon_svg: "<svg/>" });
    const plain = computeSelectionPatch(
      inputs({ actionableSuggestions: [active], filteredOptions: [iconed, opt("call")] }),
      opt("call"),
    );
    expect(plain?.patch.completedParams?.[0].icon).toBeUndefined();
    expect(plain?.patch.completedParams?.[0].icon_svg).toBeUndefined();
  });

  it("preserves the placeholder when the user has only typed a prefix of it", () => {
    const active = suggestion("topic", [opt("email")]);
    const result = computeSelectionPatch(
      inputs({
        text: "Cre",
        actionableSuggestions: [active],
        filteredOptions: [opt("email")],
        placeholderText: "Create a",
      }),
      opt("email"),
    );
    // The placeholder is preserved (not dropped); the option appends after it.
    expect(result?.patch.text).toBe("Create a email ");
  });

  it("uses findPrefixOverlap to avoid double-typing the prefix", () => {
    // prefix "Send em" + option "email" → overlap on "em" → final "Send email "
    const active = suggestion("topic", [opt("email")]);
    const result = computeSelectionPatch(
      inputs({
        text: "Send em",
        filterBase: 7,
        actionableSuggestions: [active],
        filteredOptions: [opt("email")],
      }),
      opt("email"),
    );
    expect(result?.patch.text).toBe("Send email ");
  });

  // Regression: the overlap used to reach into completed params. With a size
  // "m" chip at the end of the text, picking the material "mesh" treated the
  // chip's "m" as the start of "mesh" and deleted it — the "m" of "mesh" then
  // located as the size chip and "esh" rendered as plain text.
  it("never consumes a completed param's text as overlap with the picked option", () => {
    const size = {
      id: "size-1",
      placeholder: "",
      parameter: "size",
      text: "m",
      kind: null,
      suggestionParameter: "size",
      suggestionPlaceholder: "size",
      options: [opt("s"), opt("m")],
    };
    const active = suggestion("material", [opt("mesh"), opt("wool")]);
    const result = computeSelectionPatch(
      inputs({
        text: "Hiking shoes m ",
        filterBase: 15,
        completedParams: [size],
        actionableSuggestions: [active],
        filteredOptions: [opt("mesh"), opt("wool")],
      }),
      opt("mesh"),
    );
    expect(result?.patch.text).toBe("Hiking shoes m mesh ");
    expect(result?.patch.completedParams?.map((p) => p.text)).toEqual(["m", "mesh"]);
  });

  it("still overlaps typed text that follows a completed param", () => {
    const size = {
      id: "size-1",
      placeholder: "",
      parameter: "size",
      text: "m",
      kind: null,
      suggestionParameter: "size",
      suggestionPlaceholder: "size",
      options: [opt("m")],
    };
    const active = suggestion("material", [opt("mesh")]);
    const result = computeSelectionPatch(
      inputs({
        text: "Shoes m in me",
        filterBase: 13,
        completedParams: [size],
        actionableSuggestions: [active],
        filteredOptions: [opt("mesh")],
      }),
      opt("mesh"),
    );
    expect(result?.patch.text).toBe("Shoes m in mesh ");
  });

  // `selectOption` issues the post-selection request itself (undebounced), so
  // the patch always stands the debounced scheduler down — regardless of how
  // many cached pills are left. It used to skip only when pills remained,
  // which is what suppressed the request entirely until the cache ran dry.
  it("marks skipNextFetch=true when more actionable suggestions remain", () => {
    const active = suggestion("topic", [opt("email")]);
    const next = suggestion("recipient", [opt("alice")]);
    const result = computeSelectionPatch(
      inputs({
        actionableSuggestions: [active, next],
        filteredOptions: [opt("email")],
      }),
      opt("email"),
    );
    expect(result?.patch.skipNextFetch).toBe(true);
    expect(result?.remainingActionable).toBe(1);
  });

  it("marks skipNextFetch=true when no actionable suggestions remain", () => {
    const active = suggestion("topic", [opt("email")]);
    const result = computeSelectionPatch(
      inputs({
        actionableSuggestions: [active],
        filteredOptions: [opt("email")],
      }),
      opt("email"),
    );
    expect(result?.patch.skipNextFetch).toBe(true);
    expect(result?.remainingActionable).toBe(0);
  });

  it("collects other options in telemetry payload (minus the selected one)", () => {
    const active = suggestion("topic", [opt("email"), opt("call"), opt("text")]);
    const result = computeSelectionPatch(
      inputs({
        actionableSuggestions: [active],
        filteredOptions: [opt("email"), opt("call"), opt("text")],
      }),
      opt("call"),
    );
    expect(result?.telemetry.selectedOption).toBe("call");
    expect(result?.telemetry.otherOptions).toEqual(["email", "text"]);
  });

  describe("lead_in", () => {
    const dateType = { kind: "date" as const, date_format: "MMM D" };
    function picker(leadIn?: string): Suggestion {
      return {
        parameter: "Start Date",
        text: "Start Date",
        required: true,
        type: dateType,
        ...(leadIn === undefined ? {} : { lead_in: leadIn }),
      };
    }
    function pick(text: string, active: Suggestion, option = opt("Nov 17")) {
      return computeSelectionPatch(
        inputs({ text, filterBase: text.length, actionableSuggestions: [active] }),
        option,
      );
    }

    it("types the suggestion's lead-in before the picked value, outside the completed param", () => {
      const result = pick("Book a hotel in Tokyo ", picker("from"));

      expect(result?.patch.text).toBe("Book a hotel in Tokyo from Nov 17 ");
      expect(result?.patch.completedParams?.[0].text).toBe("Nov 17");
      expect(result?.patch.caretOffset).toBe("Book a hotel in Tokyo from Nov 17 ".length);
    });

    it("types nothing extra when the response carries no lead-in", () => {
      expect(pick("Book a hotel in Tokyo ", picker()).patch.text).toBe(
        "Book a hotel in Tokyo Nov 17 ",
      );
      expect(pick("Book a hotel in Tokyo ", picker("  ")).patch.text).toBe(
        "Book a hotel in Tokyo Nov 17 ",
      );
    });

    it("leaves out a lead-in the user already typed", () => {
      expect(pick("Book a hotel in Tokyo From ", picker("from")).patch.text).toBe(
        "Book a hotel in Tokyo From Nov 17 ",
      );
      expect(pick("Book a hotel in Tokyo starting from", picker("starting from")).patch.text).toBe(
        "Book a hotel in Tokyo starting from Nov 17 ",
      );
    });

    it("leaves out a lead-in the option already starts with", () => {
      const result = pick("Book a hotel ", picker("from"), opt("from Nov 17"));

      expect(result?.patch.text).toBe("Book a hotel from Nov 17 ");
      expect(result?.patch.completedParams?.[0].text).toBe("from Nov 17");
    });

    it("starts an empty input with the lead-in, capitalized", () => {
      const result = pick("", picker("from"));

      expect(result?.patch.text).toBe("From Nov 17 ");
      expect(result?.patch.completedParams?.[0].text).toBe("Nov 17");
    });

    it("types the lead-in before a tapped option too, outside the completed param", () => {
      const categories: Suggestion = { ...suggestion("Category", [opt("Pants")]), lead_in: "some" };

      const result = pick("I want to buy ", categories, opt("Pants"));

      expect(result?.patch.text).toBe("I want to buy some Pants ");
      expect(result?.patch.completedParams?.[0].text).toBe("Pants");
    });

    it("never types a lead-in before an option that completes the word being typed", () => {
      const statuses: Suggestion = {
        ...suggestion("Status", [opt("open")]),
        lead_in: "with status",
      };

      expect(pick("ring ope", statuses, opt("open")).patch.text).toBe("ring open ");
    });

    it("leaves out a lead-in a tapped option already carries in its text", () => {
      const sizes: Suggestion = { ...suggestion("Size", [opt("in size M")]), lead_in: "in size" };

      expect(pick("boots ", sizes, opt("in size M")).patch.text).toBe("boots in size M ");
    });

    it("never types a lead-in before an option that replaces the word being typed", () => {
      const written: Suggestion = {
        ...suggestion("Destination", [opt("Barcelona")]),
        lead_in: "to",
        completes_word: true,
      };

      expect(pick("flight to Barcel", written, opt("Barcelona")).patch.text).toBe(
        "flight to Barcelona ",
      );
    });

    it("never types a lead-in when completing a word", () => {
      const completion: Suggestion = {
        parameter: "",
        text: "",
        required: false,
        type: { kind: "traditional_autocomplete" },
        lead_in: "from",
      };
      const option = { ...opt("Boots"), parameter: "category" };

      const result = computeSelectionPatch(
        inputs({ text: "red bo", filterBase: 4, actionableSuggestions: [completion] }),
        option,
      );

      expect(result?.patch.text).toBe("red Boots ");
    });

    it("types the lead-in before a picked range", () => {
      const range = {
        ...picker("from"),
        type: { kind: "date_range" as const, date_format: "MMM D", separator: " to " },
      };

      expect(pick("Book a hotel ", range, opt("Nov 17 to Nov 30")).patch.text).toBe(
        "Book a hotel from Nov 17 to Nov 30 ",
      );
    });
  });
});

describe("skeletonMirror", () => {
  it("mirrors a re-edited Smart Suggestion pick under the question the dropdowns ask, so its rows keep their group", () => {
    // Given a Smart Suggestion pick being re-edited
    const options = [{ ...opt("Shoes"), parameter: "Women type" }];
    const editing: CompletedParamState = {
      id: "p1",
      placeholder: "{{WOMEN_TYPE_1}}",
      text: "Shoes",
      kind: null,
      options,
      ...completionNaming("Women type", "Smart Suggestion"),
    };

    // When a tap mirrors its rows
    const mirror = skeletonMirror({
      filteredOptions: options,
      activeFormatType: "options",
      actionableSuggestions: [],
      editingParam: editing,
    });

    // Then the mirrored question is the one on screen
    expect(mirror.skeletonSuggestion).toEqual(editingSuggestion(editing));
  });
});
