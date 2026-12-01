import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * Runtime half of the class-namespace guarantee (the source half is
 * `tests/packaging/classNamePrefix.test.ts`): every class on every element
 * vanilla renders is `magicx-aia`, `magicx-aia-*` or `aia-*`, so a consumer's
 * own `.pill` / `.dropdown` / `.container` rule can never land on the widget.
 */
const NAMESPACED = /^(?:magicx-aia(?:-|$)|aia-)/;

const TASK: Suggestion = {
  parameter: "task",
  text: "type",
  required: true,
  options: [
    { text: "email", is_tappable: true, kind: "email" },
    { text: "automation", is_tappable: true, kind: "automation" },
  ],
};
const END_DATE: Suggestion = {
  parameter: "end_date",
  text: "end date",
  required: true,
  type: { kind: "date", date_format: "YYYY-MM-DD" },
  options: [],
};

function response(suggestions: Suggestion[], withProducts = false): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions,
      ...(withProducts
        ? {
            custom_fields: {
              applied_filters: [],
              dropped_filters: [],
              items: {
                total: 2,
                matched: [
                  { source_id: "i1", title: "Merino Crew", handle: "merino", price: "100.00" },
                  { source_id: "i2", title: "House Blend" },
                ],
              },
            },
          }
        : {}),
    },
    meta: { request_id: "req", request_at: "2026-03-03T12:00:00Z" },
  };
}

function serve(res: AutocompleteResponse) {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(res)),
  );
}

/** Every class token on the root and everything under it, SVG included. */
function classesUnder(root: Element): string[] {
  return [root, ...root.querySelectorAll("*")].flatMap((el) =>
    (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean),
  );
}

function expectNamespaced(root: Element, ...sentinels: string[]) {
  const classes = classesUnder(root);
  expect(classes.filter((c) => !NAMESPACED.test(c))).toEqual([]);
  // The walk must have seen a real render, not an empty container.
  for (const s of sentinels) expect(classes).toContain(s);
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

function mount(opts: ConstructorParameters<typeof AIAutocomplete>[1] = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, ...opts });
  return { el, instance };
}

describe("every rendered class name is namespaced", () => {
  it("Tier 1 — input, inline pills, options grid, product strip, footer", async () => {
    serve(response([TASK, END_DATE], true));
    const { el, instance } = mount({ pillPlacement: "inline" });
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(2));
    instance.setFocused(true);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-products]")).not.toBeNull());

    expectNamespaced(el, "magicx-aia", "magicx-aia-input", "magicx-aia-option", "aia-stack");
    instance.destroy();
  });

  it("Tier 1 — dropdown pills, a completed chip, the skip button and the calendar", async () => {
    // Answering `task` refetches; the server then suggests only the date.
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        return HttpResponse.json(
          response(body.data.raw_query.length > 0 ? [END_DATE] : [TASK, END_DATE]),
        );
      }),
    );
    const { el, instance } = mount({ pillPlacement: "dropdown" });
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(2));
    instance.setFocused(true);
    instance.selectOption(TASK.options[0]);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-datepicker]")).not.toBeNull());
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    expectNamespaced(
      el,
      "magicx-aia-segment--completed",
      "magicx-aia-datepicker",
      "magicx-aia-date-cell",
      "magicx-aia-skip",
    );
    instance.destroy();
  });

  it("Tier 2 — dropdown only, on a consumer-owned input", async () => {
    serve(response([TASK]));
    const { el, instance } = mount({ renderMode: "dropdown" });
    await vi.waitFor(() => expect(instance.getState().actionableSuggestions.length).toBe(1));
    instance.setFocused(true);
    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-option]").length).toBe(2));

    expectNamespaced(el, "magicx-aia-dropdown", "magicx-aia-option");
    instance.destroy();
  });
});
