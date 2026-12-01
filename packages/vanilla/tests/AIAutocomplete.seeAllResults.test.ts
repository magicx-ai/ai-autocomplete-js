import fs from "node:fs";
import path from "node:path";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  CoreOptions,
  CustomFieldsReport,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const SHOE_SUGGESTION: Suggestion = {
  parameter: "colour",
  text: "colour",
  required: true,
  options: [
    { text: "black", is_tappable: true, kind: null },
    { text: "white", is_tappable: true, kind: null },
  ],
};

function suggestResponse(
  suggestions: Suggestion[] = [SHOE_SUGGESTION],
  customFields?: CustomFieldsReport,
): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions,
      ...(customFields ? { custom_fields: customFields } : {}),
    },
    meta: { request_id: "req", request_at: "2026-08-02T12:00:00Z" },
  };
}

/** The block a response carries once the catalog was read for "black sweater". */
const SWEATER_REPORT: CustomFieldsReport = {
  applied_filters: [{ parameter: "product_type", value: "Sweater", op: "eq" }],
  dropped_filters: [{ parameter: "Color", value: "Chartreuse", op: "eq" }],
  items: {
    total: 3,
    matched: [
      {
        source_id: "item-1",
        origin_id: "gid://shopify/Product/1",
        title: "Merino Crew",
        price: "100.00",
        vendor: "Northbound",
        handle: "merino-crew",
        image_url: "https://cdn.test/merino.jpg",
      },
      // A catalog without handles or images: the card has no link and shows
      // the placeholder tile.
      { source_id: "item-2", title: "House Blend" },
    ],
  },
};

/**
 * Serve the report only for a non-empty query, the way a real server does:
 * the mount request reads no catalog and carries no block.
 */
const SIZE_SUGGESTION: Suggestion = {
  parameter: "size",
  text: "size",
  required: true,
  options: [{ text: "M", is_tappable: true, kind: null }],
};

/**
 * Serve the report only for a non-empty query, the way a real server does:
 * the mount request reads no catalog and carries no block. The typed response
 * also suggests a different parameter, so a test can tell its write apart
 * from the mount response's.
 */
function serveReportForTypedQuery(report: CustomFieldsReport = SWEATER_REPORT) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const typed = body.data.raw_query.length > 0;
      return HttpResponse.json(
        typed ? suggestResponse([SIZE_SUGGESTION], report) : suggestResponse([SHOE_SUGGESTION]),
      );
    }),
  );
}

function build(opts: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
    ...opts,
  } as CoreOptions);
  return { el, instance };
}

/** Wait past the fast (100ms) and slow (300ms) debounce windows. */
async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.use(http.post(ENDPOINT, () => HttpResponse.json(suggestResponse())));
  consoleWarn.mockClear();
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — seeAllResults", () => {
  it("draws no button by default", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ onSubmit: () => {} });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);

    await vi.waitFor(() => expect(el.querySelectorAll("[data-aia-product]")).toHaveLength(2));
    expect(el.querySelector(".magicx-aia-see-all")).toBeNull();
    instance.destroy();
  });

  it("ends the panel in the button, between the products and the footer, once text is typed", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ seeAllResults: true, onSubmit: () => {} });
    await settle(instance);
    instance.setFocused(true);
    // An empty field has no results page to see.
    expect(el.querySelector(".magicx-aia-see-all")).toBeNull();

    instance.handleTextChange("black sweater");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-see-all")).toBeTruthy());

    const button = el.querySelector<HTMLButtonElement>(".magicx-aia-see-all");
    expect(button?.textContent).toBe("See all results");
    expect(button?.disabled).toBe(false);
    const row = button?.parentElement as HTMLElement;
    expect(row.previousElementSibling?.matches(".magicx-aia-products")).toBe(true);
    expect(row.nextElementSibling?.matches(".magicx-aia-footer")).toBe(true);
    instance.destroy();
  });

  it("submits the query like Enter when clicked", async () => {
    serveReportForTypedQuery();
    const onSubmit = vi.fn();
    const { el, instance } = build({ seeAllResults: true, onSubmit, resetOnSubmit: false });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-see-all")).toBeTruthy());

    el.querySelector<HTMLButtonElement>(".magicx-aia-see-all")?.click();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].query).toBe("black sweater");
    instance.destroy();
  });

  it("goes away again once the typed text is cleared", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ seeAllResults: true, onSubmit: () => {} });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-see-all")).toBeTruthy());

    instance.handleTextChange("");
    await vi.waitFor(() => expect(el.querySelector("[data-aia-see-all]")).toBeNull());
    instance.destroy();
  });

  // Regression: the fill was a literal #111111 fallback with no dark value,
  // so the pill vanished against the dark theme's #000000 surface.
  it("has its own fill in dark mode, not the light theme's black", () => {
    const css = fs
      .readFileSync(path.resolve(__dirname, "../src/appearance.css"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const block = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      expect(start).toBeGreaterThan(-1);
      return css.slice(start, css.indexOf("}", start));
    };
    const light = block(':where(.magicx-aia[data-mode="light"])');
    const dark = block(':where(.magicx-aia[data-mode="dark"])');
    expect(light).toContain("--aia-see-all-bg: #2b2b2b;");
    expect(light).toContain("--aia-see-all-color: #ffffff;");
    expect(dark).toContain("--aia-see-all-bg: var(--aia-confirm-bg);");
    expect(dark).toContain("--aia-see-all-bg-hover: var(--aia-confirm-bg-hover);");
    expect(dark).toContain("--aia-see-all-color: var(--aia-confirm-color);");
  });

  describe("stylesheet", () => {
    const styles = fs
      .readFileSync(path.resolve(__dirname, "../src/styles.css"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string) => {
      const start = styles.indexOf(`${selector} {`);
      expect(start).toBeGreaterThan(-1);
      return styles.slice(start, styles.indexOf("}", start));
    };

    it("is a full-width box with the Done button's modest corners", () => {
      const button = rule(".magicx-aia-see-all");
      expect(button).toContain("width: 100%;");
      expect(button).toContain("border-radius: var(--aia-see-all-radius, 12px);");
      expect(rule(".magicx-aia-see-all-row")).toContain("padding: 4px 0 0;");
    });

    it("fades out and back with the options, along with the products and Done", () => {
      const parts = [".magicx-aia-products", "[data-aia-see-all]", "[data-aia-multi-actions]"];
      const out = rule(
        parts.map((p) => `.magicx-aia-dropdown[data-aia-loading] > .aia-stack > ${p}`).join(",\n"),
      );
      expect(out).toContain("animation: magicx-aia-loading-out 160ms ease-in forwards;");
      const back = rule(
        parts
          .map((p) => `.magicx-aia-dropdown:not([data-aia-loading]) > .aia-stack > ${p}`)
          .join(",\n"),
      );
      expect(back).toContain("animation: magicx-aia-fadeIn 160ms ease-out;");
    });

    it("leaves the Done button without a fill while it sits above See all results", () => {
      const done = rule(
        ".magicx-aia-dropdown:has(> .aia-stack > [data-aia-see-all]) .magicx-aia-multi-done:not(:hover)",
      );
      expect(done).toContain("background: var(--aia-multi-done-bg-beside-see-all, transparent);");
      // The Done colour is picked against the Done fill (black in the dark
      // theme); on the bare panel the label takes the panel's strong text colour.
      expect(done).toContain(
        "color: var(--aia-multi-done-color-beside-see-all, var(--aia-option-color-selected, #2a3150));",
      );
    });
  });

  it("follows update() and the UI language", async () => {
    serveReportForTypedQuery();
    const { el, instance } = build({ onSubmit: () => {}, language: "es" });
    await settle(instance);
    instance.setFocused(true);
    instance.handleTextChange("black sweater");
    await settle(instance);
    expect(el.querySelector(".magicx-aia-see-all")).toBeNull();

    instance.update({ seeAllResults: true });
    await vi.waitFor(() =>
      expect(el.querySelector(".magicx-aia-see-all")?.textContent).toBe("Ver todos los resultados"),
    );
    instance.update({ seeAllResults: false });
    await vi.waitFor(() => expect(el.querySelector(".magicx-aia-see-all")).toBeNull());
    instance.destroy();
  });
});
