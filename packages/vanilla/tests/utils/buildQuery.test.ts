import { describe, expect, it } from "vitest";
import type { CompletedParamState } from "../../src/shared-types";
import { buildQuery } from "../../src/utils/buildQuery";

const makeParam = (overrides: Partial<CompletedParamState> = {}): CompletedParamState => ({
  id: "param-1",
  placeholder: "",
  parameter: "task",
  text: "automation",
  kind: "automation",
  suggestionParameter: "task",
  suggestionPlaceholder: "type",
  options: [],
  ...overrides,
});

describe("buildQuery", () => {
  it("returns empty string for empty text and no params", () => {
    const { rawQuery } = buildQuery("", []);
    expect(rawQuery).toBe("");
  });

  it("returns text as-is when no completed params", () => {
    const { rawQuery } = buildQuery("Create an automation", []);
    expect(rawQuery).toBe("Create an automation");
  });

  it("replaces first occurrence of param text with placeholder", () => {
    const params = [makeParam({ parameter: "task", text: "automation" })];
    const { rawQuery } = buildQuery("Create an automation", params);
    expect(rawQuery).toBe("Create an {{TASK_1}}");
  });

  it("fills in placeholder on returned completed params", () => {
    const params = [makeParam({ parameter: "task", text: "automation" })];
    const { completedParams } = buildQuery("Create an automation", params);
    expect(completedParams[0].placeholder).toBe("{{TASK_1}}");
  });

  it("replaces multiple params of different types", () => {
    const params = [
      makeParam({ parameter: "task", text: "automation" }),
      makeParam({ parameter: "goal", text: "new users", kind: null }),
    ];
    const { rawQuery } = buildQuery("Create an automation for new users", params);
    expect(rawQuery).toBe("Create an {{TASK_1}} for {{GOAL_1}}");
  });

  it("increments counter for repeated types", () => {
    const params = [
      makeParam({ parameter: "goal", text: "new users", kind: null }),
      makeParam({ parameter: "goal", text: "joined after 12/31/2025", kind: null }),
    ];
    const { rawQuery } = buildQuery(
      "Create an automation for new users who have joined after 12/31/2025",
      params,
    );
    expect(rawQuery).toBe("Create an automation for {{GOAL_1}} who have {{GOAL_2}}");
  });

  it("handles a full multi-param example", () => {
    const params = [
      makeParam({ parameter: "task", text: "automation" }),
      makeParam({ parameter: "users_who", text: "new users", kind: null }),
      makeParam({ parameter: "users_who", text: "joined after 12/31/2025", kind: null }),
    ];
    const { rawQuery, completedParams } = buildQuery(
      "Create an automation for new users who have joined after 12/31/2025",
      params,
    );
    expect(rawQuery).toBe("Create an {{TASK_1}} for {{USERS_WHO_1}} who have {{USERS_WHO_2}}");
    expect(completedParams[0].placeholder).toBe("{{TASK_1}}");
    expect(completedParams[1].placeholder).toBe("{{USERS_WHO_1}}");
    expect(completedParams[2].placeholder).toBe("{{USERS_WHO_2}}");
  });

  it("only replaces the first occurrence of param text", () => {
    const params = [makeParam({ parameter: "task", text: "email" })];
    const { rawQuery } = buildQuery("Send email about email updates", params);
    expect(rawQuery).toBe("Send {{TASK_1}} about email updates");
  });

  it("leaves text unchanged when param text is not found", () => {
    const params = [makeParam({ parameter: "task", text: "missing" })];
    const { rawQuery } = buildQuery("Create an automation", params);
    expect(rawQuery).toBe("Create an automation");
  });

  describe("placeholder-collision safety (position cursor)", () => {
    it("handles the live repro: short quantity value never splices into an earlier placeholder", () => {
      // Real traffic: quantity "1" used to match the "1" INSIDE the already-
      // inserted "{{SIZE_1}}", producing "{{SIZE_{{QUANTITY_1}}}}" and leaving
      // the real "1" unreplaced.
      const params = [
        makeParam({ parameter: "size", text: "medium 14", kind: null }),
        makeParam({ parameter: "pizza_type", text: "a la totos no 2", kind: null }),
        makeParam({ parameter: "crust", text: "regular", kind: null }),
        makeParam({ parameter: "quantity", text: "1", kind: null }),
        makeParam({ parameter: "order_type", text: "delivery", kind: null }),
      ];
      const { rawQuery } = buildQuery(
        "Order a pizza medium 14 a la totos no 2 regular 1 delivery 1290 howard ave mushrooms ",
        params,
      );
      expect(rawQuery).toBe(
        "Order a pizza {{SIZE_1}} {{PIZZA_TYPE_1}} {{CRUST_1}} {{QUANTITY_1}} {{ORDER_TYPE_1}} 1290 howard ave mushrooms ",
      );
    });

    it("replaces a short value colliding with an earlier placeholder's digits", () => {
      const params = [
        makeParam({ parameter: "size", text: "large", kind: null }),
        makeParam({ parameter: "quantity", text: "1", kind: null }),
      ];
      const { rawQuery } = buildQuery("large 1", params);
      expect(rawQuery).toBe("{{SIZE_1}} {{QUANTITY_1}}");
    });

    it("keeps the cursor moving so a repeated value never re-matches an earlier insertion", () => {
      const params = [
        makeParam({ parameter: "pizza_qty", text: "1", kind: null }),
        makeParam({ parameter: "soda_qty", text: "1", kind: null }),
      ];
      const { rawQuery } = buildQuery("1 pizza and 1 soda", params);
      expect(rawQuery).toBe("{{PIZZA_QTY_1}} pizza and {{SODA_QTY_1}} soda");
    });

    it("resolves out-of-order params via the from-zero fallback without corrupting placeholders", () => {
      // Params listed in reverse text order: "cheese" replaces first (cursor
      // moves past it), then "large" only locates before the cursor.
      const params = [
        makeParam({ parameter: "topping", text: "cheese", kind: null }),
        makeParam({ parameter: "size", text: "large", kind: null }),
      ];
      const { rawQuery } = buildQuery("large pizza with cheese", params);
      expect(rawQuery).toBe("{{SIZE_1}} pizza with {{TOPPING_1}}");
    });

    it("rejects fallback matches inside an inserted placeholder and leaves the param unreplaced", () => {
      // After the first replacement, "1" occurs only inside "{{TOPPING_1}}" —
      // the fallback must not splice into the placeholder; the param stays
      // unreplaced (same as the text-not-found path).
      const params = [
        makeParam({ parameter: "topping", text: "cheese", kind: null }),
        makeParam({ parameter: "quantity", text: "1", kind: null }),
      ];
      const { rawQuery } = buildQuery("cheese pizza", params);
      expect(rawQuery).toBe("{{TOPPING_1}} pizza");
    });
  });

  it("never placeholder-substitutes identified text — only completed params are substituted", () => {
    // Identified params live only in `identifiedParams` state, never in
    // `completedParams`, and buildQuery takes only completed params. This test
    // pins that identified text ("none") stays inline in raw_query so old
    // servers see plain text.
    const params = [makeParam({ parameter: "topping", text: "cheese", kind: null })];
    const { rawQuery } = buildQuery("Pizza with cheese none", params);
    expect(rawQuery).toBe("Pizza with {{TOPPING_1}} none");
  });
});
