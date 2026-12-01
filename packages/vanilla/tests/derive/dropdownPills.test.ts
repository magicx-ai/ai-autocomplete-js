import { describe, expect, it } from "vitest";
import { dropdownPillsFor } from "../../src/derive/dropdownPills";
import type { Suggestion } from "../../src/shared-types";

const pill = (parameter: string, text = parameter): Suggestion => ({
  parameter,
  text,
  required: true,
  options: [],
});

describe("dropdownPillsFor", () => {
  it("shows the pills still waiting when nothing is mirrored", () => {
    const waiting = [pill("colour"), pill("size")];
    expect(dropdownPillsFor(null, null, waiting)).toBe(waiting);
  });

  it("keeps the answered question in front while its rows are mirrored", () => {
    // Regression: the bar jumped to the next cached pill the moment loading
    // started, so its name showed over the answered question's fading rows.
    const answered = pill("category");
    expect(dropdownPillsFor(answered, null, [pill("space"), pill("size")])).toEqual([
      answered,
      pill("space"),
      pill("size"),
    ]);
  });

  it("shows a question once when it is both mirrored and still waiting", () => {
    const answered = pill("category");
    expect(dropdownPillsFor(answered, null, [pill("category"), pill("size")])).toEqual([
      answered,
      pill("size"),
    ]);
  });

  it("keeps a same-parameter pill with another label apart from the mirrored one", () => {
    const answered = pill("category", "Category");
    const next = pill("category", "Sub-category");
    expect(dropdownPillsFor(answered, null, [next])).toEqual([answered, next]);
  });

  it("shows only the re-edited pill during re-edit", () => {
    const editing = pill("colour");
    expect(dropdownPillsFor(pill("category"), editing, [pill("size")])).toEqual([editing]);
  });
});
