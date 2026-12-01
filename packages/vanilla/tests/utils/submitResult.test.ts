import { describe, expect, it } from "vitest";
import type {
  CompletedParamState,
  IdentifiedParamState,
  SkippedParamState,
} from "../../src/shared-types";
import { buildSubmitResult } from "../../src/utils/submitResult";

function completed(type: string, text: string): CompletedParamState {
  return {
    id: `id-${type}`,
    placeholder: "",
    parameter: type,
    text,
    kind: null,
    suggestionParameter: type,
    suggestionPlaceholder: type,
    options: [],
  };
}

function skipped(type: string): SkippedParamState {
  return { id: `skip-${type}`, parameter: type, suggestionPlaceholder: type };
}

function identified(type: string, text: string): IdentifiedParamState {
  return { id: `ident-${type}`, parameter: type, text };
}

describe("buildSubmitResult", () => {
  it("tokenizes the raw query and trims the display query", () => {
    const result = buildSubmitResult("Create a report  ", [completed("task", "report")], []);
    expect(result.query).toBe("Create a report");
    expect(result.raw_query).toBe("Create a {{TASK_1}}  ");
    expect(result.completed_params).toEqual([
      { ...completed("task", "report"), placeholder: "{{TASK_1}}" },
    ]);
  });

  it("appends skipped suggestions after the filled params", () => {
    const result = buildSubmitResult(
      "Create a report",
      [completed("task", "report")],
      [skipped("goal")],
    );
    expect(result.completed_params).toEqual([
      { ...completed("task", "report"), placeholder: "{{TASK_1}}" },
      { placeholder: "", parameter: "goal", text: "skipped", kind: null },
    ]);
    // A skipped param has no placeholder, so raw_query is untouched by it.
    expect(result.raw_query).toBe("Create a {{TASK_1}}");
  });

  it("drops a skip whose type ended up filled anyway", () => {
    const result = buildSubmitResult(
      "Create a report",
      [completed("task", "report")],
      [skipped("task")],
    );
    expect(result.completed_params).toEqual([
      { ...completed("task", "report"), placeholder: "{{TASK_1}}" },
    ]);
  });

  it("defaults skippedParams to empty when omitted", () => {
    const result = buildSubmitResult("Create a report", [completed("task", "report")]);
    expect(result.completed_params).toEqual([
      { ...completed("task", "report"), placeholder: "{{TASK_1}}" },
    ]);
  });

  it("defaults identified_params to empty and is_ready to false", () => {
    const result = buildSubmitResult("Create a report", [completed("task", "report")]);
    expect(result.identified_params).toEqual([]);
    expect(result.is_ready).toBe(false);
  });

  it("maps identified params to their wire shape and leaves raw_query untokenized for them", () => {
    const result = buildSubmitResult(
      "Create a report by Friday",
      [completed("task", "report")],
      [],
      { identifiedParams: [identified("due_date", "Friday")], isReady: true },
    );
    expect(result.identified_params).toEqual([{ parameter: "due_date", text: "Friday" }]);
    expect(result.raw_query).toBe("Create a {{TASK_1}} by Friday");
    expect(result.is_ready).toBe(true);
  });

  it("handles a query with skips but no filled params", () => {
    const result = buildSubmitResult("Send it", [], [skipped("goal"), skipped("timing")]);
    expect(result.raw_query).toBe("Send it");
    expect(result.completed_params).toEqual([
      { placeholder: "", parameter: "goal", text: "skipped", kind: null },
      { placeholder: "", parameter: "timing", text: "skipped", kind: null },
    ]);
  });

  it("carries the catalog report only when one was given", () => {
    const report = {
      applied_filters: [{ parameter: "product_type", value: "Sweater", op: "eq" as const }],
      dropped_filters: [],
      items: { total: 1, matched: [{ source_id: "a", title: "Merino Crew" }] },
    };
    expect(buildSubmitResult("x", [], [], { customFields: report }).custom_fields).toEqual(report);
    // Absent and null both mean "no catalog was read": no key at all,
    // mirroring the wire where the block is omitted rather than null.
    expect("custom_fields" in buildSubmitResult("x", [], [], {})).toBe(false);
    expect("custom_fields" in buildSubmitResult("x", [], [], { customFields: null })).toBe(false);
  });
});
