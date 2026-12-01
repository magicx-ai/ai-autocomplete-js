import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

const suggestion: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};
let instance: AIAutocomplete | undefined;
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  instance?.destroy();
  instance = undefined;
  document.body.innerHTML = "";
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

async function mount(served: Suggestion = suggestion) {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as { data: { completed_params?: unknown[] } };
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions: body.data.completed_params?.length ? [] : [served],
        },
        meta: { request_id: "multi-render", request_at: "2026-11-12T00:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
  );
  const host = document.createElement("div");
  document.body.appendChild(host);
  const core = new AIAutocomplete(host, { apiConfig: { apiKey: "test" }, renderMode: "full" });
  instance = core;
  const count = served.options?.length ?? 0;
  await vi.waitFor(() => expect(core.getState().filteredOptions).toHaveLength(count));
  core.setFocused(true);
  core.handleCaretMove(0);
  await vi.waitFor(() => expect(host.querySelectorAll("[data-aia-option]")).toHaveLength(count));
  return { host, core };
}

describe("multi_select in the Tier 1 dropdown", () => {
  it("shows checkbox rows, toggles selection, and completes only with Done", async () => {
    const { host, core } = await mount();
    const list = host.querySelector('[role="listbox"]');
    expect(list).toHaveAttribute("aria-multiselectable", "true");
    const rows = Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toHaveAttribute("aria-selected", "false");
      const checkbox = row.querySelector(
        '[role="checkbox"], input[type="checkbox"], [class*="checkbox"]',
      );
      expect(checkbox).not.toBeNull();
      expect(checkbox).toBeVisible();
    }
    rows[0].click();
    await vi.waitFor(() => expect(rows[0]).toHaveAttribute("aria-selected", "true"));
    for (const row of rows.slice(1)) expect(row).toHaveAttribute("aria-selected", "false");
    expect(core.getState().completedParams).toEqual([]);
    rows[0].click();
    expect(rows[0]).toHaveAttribute("aria-selected", "false");
    expect(core.getState().completedParams).toEqual([]);
    rows[0].click();
    const done = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Done",
    );
    expect(done).toBeDefined();
    await vi.waitFor(() => expect(done).not.toBeDisabled());
    done?.click();
    expect(core.getState().completedParams).toHaveLength(1);
    expect(core.getState().completedParams[0].text).toBe("Pool");
  });

  it("draws no checkbox on a row that cannot be picked", async () => {
    const { host } = await mount({
      ...suggestion,
      options: [
        ...suggestion.options,
        { text: "or type something else...", is_tappable: false, kind: null },
      ],
    });
    const rows = Array.from(host.querySelectorAll<HTMLElement>("[data-aia-option]"));
    expect(rows).toHaveLength(5);
    for (const row of rows.slice(0, 4)) {
      expect(row.querySelector(".magicx-aia-checkbox")).not.toBeNull();
    }
    expect(rows[4].textContent).toContain("or type something else");
    expect(rows[4].querySelector(".magicx-aia-checkbox")).toBeNull();
    expect(rows[4]).toHaveAttribute("aria-selected", "false");
  });

  // jsdom lays nothing out, so give the row and its checkbox real boxes.
  function layOut(row: HTMLElement) {
    const rect = (left: number, right: number) =>
      ({ left, right, top: 0, bottom: 40, width: right - left, height: 40 }) as DOMRect;
    row.getBoundingClientRect = () => rect(0, 400);
    const checkbox = row.querySelector<HTMLElement>(".magicx-aia-checkbox");
    if (checkbox) checkbox.getBoundingClientRect = () => rect(16, 34);
  }
  function tap(row: HTMLElement, clientX: number) {
    row.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX, detail: 1 }));
  }

  it("a tap on the checkbox ticks the row and waits for Done", async () => {
    const { host, core } = await mount();
    const rows = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]'));
    rows.forEach(layOut);
    tap(rows[1], 25);
    await vi.waitFor(() => expect(rows[1]).toHaveAttribute("aria-selected", "true"));
    expect(core.getState().multiSelectView).toEqual({ picked: ["Spa"] });
    expect(core.getState().completedParams).toEqual([]);
    // A tick animates only its box: no row is pressed, no sibling dimmed.
    expect(host.querySelector(".magicx-aia-option--pressed")).toBeNull();
  });

  it("a tap on the row's text answers right away, with anything already ticked", async () => {
    const { host, core } = await mount();
    const rows = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]'));
    rows.forEach(layOut);
    tap(rows[0], 25);
    expect(core.getState().completedParams).toEqual([]);
    tap(rows[1], 200);
    expect(core.getState().completedParams.map(({ text }) => text)).toEqual(["Pool", "Spa"]);
  });

  it("a tap on the row's text types the question's lead-in, as Done does", async () => {
    const { host, core } = await mount({ ...suggestion, lead_in: "with" });
    const rows = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]'));
    rows.forEach(layOut);

    tap(rows[1], 200);

    expect(core.getState().text).toBe("With Spa ");
    expect(core.getState().completedParams.map(({ text }) => text)).toEqual(["Spa"]);
  });
});
