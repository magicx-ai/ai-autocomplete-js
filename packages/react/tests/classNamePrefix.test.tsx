import { buildDateOptions, type Product } from "@magicx-eng/ai-autocomplete-vanilla";
import { render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";
import { server } from "./mocks/server";

/**
 * Every class on every element the React package renders is namespaced —
 * `aia-*` (CSS-module classes scoped through `cssModuleNaming.ts`, and the
 * layout primitives) or `magicx-aia` / `magicx-aia-*` (shared with vanilla) —
 * so a consumer's own `.container`, `.pill` or `.dropdown` rule never reaches
 * the widget. Vitest scopes the modules with the build's own pattern, so what
 * this walks is the shape a consumer's page receives.
 */
const NAMESPACED = /^(?:magicx-aia(?:-|$)|aia-)/;

const SUGGESTIONS = [
  {
    parameter: "task",
    text: "type",
    required: true,
    options: [
      { text: "email", is_tappable: true, kind: "email" as const },
      { text: "automation", is_tappable: true, kind: "automation" as const },
    ],
  },
];
const PRODUCT: Product = { id: "p1", title: "Merino Runner", url: "https://shop.test/p1" };
const VIEW = { year: new Date().getFullYear() + 1, month: 2 };

function classesUnder(root: Element): string[] {
  return [root, ...root.querySelectorAll("*")].flatMap((el) =>
    (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean),
  );
}

function expectNamespaced(root: Element, ...sentinels: RegExp[]) {
  const classes = classesUnder(root);
  expect(classes.filter((c) => !NAMESPACED.test(c))).toEqual([]);
  for (const s of sentinels)
    expect(
      classes.some((c) => s.test(c)),
      String(s),
    ).toBe(true);
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("every rendered class name is namespaced", () => {
  it("Tier 1 — container, editor, pills, options grid, footer", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          data: { raw_query: "", input: [], suggestions: SUGGESTIONS },
          meta: { request_id: "r", request_at: "2026-03-03T12:00:00Z" },
        }),
      ),
    );
    const { container } = render(<AIAutocomplete onSubmit={vi.fn()} pillPlacement="inline" />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());

    expectNamespaced(
      container,
      /^magicx-aia$/,
      /^aia-container-/,
      /^aia-input-/,
      /^aia-dropdown-/,
      /^aia-visible-/,
      /^aia-footer-/,
    );
  });

  it("Tier 2 dropdown — options, product strip, skeleton state", () => {
    const { container, rerender } = render(
      <AIAutocompleteDropdown
        suggestions={SUGGESTIONS}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dd"
        mode="dark"
        pills={SUGGESTIONS}
        onPillClick={vi.fn()}
        products={[PRODUCT]}
      />,
    );
    expectNamespaced(container, /^aia-card-/, /^aia-item-/, /^aia-pill-/);

    rerender(
      <AIAutocompleteDropdown
        suggestions={[]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dd"
        isLoading={true}
      />,
    );
    expectNamespaced(container, /^aia-skeletonBar-/);
  });

  it("Tier 2 dropdown — calendar", () => {
    const { container } = render(
      <AIAutocompleteDropdown
        suggestions={[
          {
            parameter: "end_date",
            text: "end date",
            required: true,
            options: buildDateOptions(VIEW),
          },
        ]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dd"
        formatType="date"
        dateView={VIEW}
      />,
    );
    expectNamespaced(container, /^aia-datepicker-/, /^aia-cell-/, /^aia-nav-/);
  });
});
