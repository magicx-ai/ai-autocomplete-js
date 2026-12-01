import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../src/shared-types";
import { server } from "./mocks/server";

const SUGGEST = "https://api.ai-autocomplete.com/api/suggest";
const TELEMETRY = "https://api.ai-autocomplete.com/api/telemetry/events";
const DEBOUNCE_WAIT_MS = 500;

function productType(options: string[]): Suggestion {
  return {
    parameter: "product_type",
    text: "product type",
    required: true,
    options: options.map((text) => ({ text, is_tappable: true, kind: null })),
  };
}

const SIZE = productType(["S", "M"]);

interface Serve {
  funnelTelemetry: boolean;
  /** The raw query whose response waits until `release` is called. */
  heldQuery?: string;
  held?: Suggestion[];
}

interface TelemetryCall {
  type: string;
  query_data: Record<string, unknown>;
}

/**
 * Serves "Camisas" and "Vestidos" for the empty query, holds one query's
 * response until `release`, and answers the rest with a size question. Every
 * response carries meta.phrase_exact_match. Records every telemetry event.
 */
function serve({ funnelTelemetry, heldQuery, held = [] }: Serve) {
  const telemetry: TelemetryCall[] = [];
  const rawQueries: string[] = [];
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const respond = (suggestions: Suggestion[]): AutocompleteResponse => ({
    data: { raw_query: "", input: [], suggestions },
    meta: {
      request_id: "req",
      request_at: "2026-10-19T12:00:00Z",
      phrase_exact_match: true,
      ...(funnelTelemetry && { funnel_telemetry: true }),
    },
  });
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const rawQuery = ((await request.json()) as { data: { raw_query: string } }).data.raw_query;
      rawQueries.push(rawQuery);
      if (rawQuery === "")
        return HttpResponse.json(respond([productType(["Camisas", "Vestidos"])]));
      if (rawQuery === heldQuery) {
        await released;
        return HttpResponse.json(respond(held));
      }
      return HttpResponse.json(respond([SIZE]));
    }),
    http.post(TELEMETRY, async ({ request }) => {
      telemetry.push((await request.json()) as TelemetryCall);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  const options = () => telemetry.filter((c) => c.type === "option").map((c) => c.query_data);
  return { options, rawQueries, release };
}

function create() {
  return new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
  });
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, DEBOUNCE_WAIT_MS));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function typeEach(instance: AIAutocomplete, text: string, from = 1) {
  for (let end = from; end <= text.length; end++) instance.handleTextChange(text.slice(0, end));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("chip_origin on the option event", () => {
  it("reads typed, with the full payload, when typing makes the chip", async () => {
    const served = serve({ funnelTelemetry: true });
    const instance = create();
    await ready(instance);

    typeEach(instance, "Vestidos");
    await settle(instance);

    expect(served.options()).toEqual([
      {
        raw_query: "Vestidos",
        selected_option: "Vestidos",
        other_options: ["Camisas"],
        key: "product_type",
        position: 2,
        chip_origin: "typed",
      },
    ]);
    instance.destroy();
  });

  it("reads typed when a response lands on text that already matches an option", async () => {
    const served = serve({
      funnelTelemetry: true,
      heldQuery: "Pantalones",
      held: [productType(["Pantalones de hombre", "Pantalones de mujer"])],
    });
    const instance = create();
    await ready(instance);
    typeEach(instance, "Pantalones");
    await vi.waitFor(() => expect(served.rawQueries).toContain("Pantalones"));
    typeEach(instance, "Pantalones de mujer", "Pantalones".length + 1);
    served.release();
    await settle(instance);

    expect(served.options()).toEqual([
      expect.objectContaining({ selected_option: "Pantalones de mujer", chip_origin: "typed" }),
    ]);
    instance.destroy();
  });

  it("reads tap when the shopper picks an option", async () => {
    const served = serve({ funnelTelemetry: true });
    const instance = create();
    await ready(instance);

    instance.selectOption(instance.getState().filteredOptions[0]);

    await vi.waitFor(() => expect(served.options()).toHaveLength(1));
    expect(served.options()[0]).toMatchObject({ selected_option: "Camisas", chip_origin: "tap" });
    instance.destroy();
  });

  it("is left out, and typing sends no option event, while funnel telemetry is off", async () => {
    const served = serve({ funnelTelemetry: false });
    const instance = create();
    await ready(instance);

    typeEach(instance, "Vestidos");
    await settle(instance);
    instance.reset();
    await ready(instance);
    instance.selectOption(instance.getState().filteredOptions[0]);

    await vi.waitFor(() => expect(served.options()).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(served.options()).toEqual([
      { raw_query: "", selected_option: "Camisas", other_options: ["Vestidos"] },
    ]);
    instance.destroy();
  });
});
