import { describe, expect, it } from "vitest";
import type { Suggestion, SuggestionOption } from "../../src/shared-types";
import { applyOptionOverrides, withQuestionIcon } from "../../src/utils/overrides";

function opt(text: string): SuggestionOption {
  return { text, is_tappable: true, kind: null };
}

function suggestion(type: string, options: SuggestionOption[]): Suggestion {
  return { parameter: type, text: `[${type}]`, required: true, options };
}

describe("applyOptionOverrides", () => {
  it("returns suggestions unchanged when no overrides are provided", () => {
    const suggestions = [suggestion("topic", [opt("email")])];
    expect(applyOptionOverrides(suggestions, undefined)).toBe(suggestions);
  });

  it("leaves suggestions without a matching override untouched", () => {
    const sug = suggestion("topic", [opt("email")]);
    const result = applyOptionOverrides([sug], { other: () => [opt("custom")] });
    expect(result[0]).toBe(sug);
  });

  it("strips the server's options from an overridden suggestion without calling the override", () => {
    // The consumer answers later, through the option source controller, once
    // the pill is active. Keeping the server's list in the meantime would put
    // it on screen and let exact-match promotion answer the pill with it.
    const sug = suggestion("topic", [opt("server-a"), opt("server-b")]);
    let calls = 0;
    const result = applyOptionOverrides([sug], {
      topic: () => {
        calls++;
        return [opt("custom-a")];
      },
    });
    expect(result[0].options).toEqual([]);
    expect(calls).toBe(0);
  });

  it("only touches matching suggestions in a mixed list", () => {
    const overridden = suggestion("topic", [opt("server-a")]);
    const untouched = suggestion("store", [opt("server-b")]);
    const result = applyOptionOverrides([overridden, untouched], {
      topic: () => [opt("custom")],
    });
    expect(result[0].options).toEqual([]);
    expect(result[1]).toBe(untouched);
  });
});

describe("withQuestionIcon", () => {
  const question = { icon: "map-pinned", icon_svg: "<svg/>" };

  it("gives the question's icon to an option with no visual of its own", () => {
    expect(withQuestionIcon([opt("Paris")], question)).toEqual([
      { ...opt("Paris"), icon: "map-pinned", icon_svg: "<svg/>" },
    ]);
  });

  it("keeps an option's own icon or picture", () => {
    const starred = { ...opt("Rome"), icon: "star", icon_svg: "<svg id='star'/>" };
    const pictured = { ...opt("Oslo"), image_url: "https://cdn.example.com/oslo.jpg" };
    const result = withQuestionIcon([starred, pictured, opt("Paris")], question);
    expect(result[0]).toBe(starred);
    expect(result[1]).toBe(pictured);
    expect(result[2].icon_svg).toBe("<svg/>");
  });

  it("returns the same list when the question has no icon markup", () => {
    const options = [opt("Paris")];
    expect(withQuestionIcon(options, {})).toBe(options);
    expect(withQuestionIcon(options, { icon: "map-pinned" })).toBe(options);
    expect(withQuestionIcon(options, { icon: "map-pinned", icon_svg: "" })).toBe(options);
  });

  it("returns the same list when every option has its own visual", () => {
    const options = [{ ...opt("Rome"), icon_svg: "<svg id='star'/>" }];
    expect(withQuestionIcon(options, question)).toBe(options);
  });
});
