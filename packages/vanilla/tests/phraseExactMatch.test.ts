import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import type { AutocompleteResponse, InputItem, Suggestion } from "../src/shared-types";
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

const SIZE: Suggestion = {
  parameter: "Talla",
  text: "Talla",
  required: true,
  options: ["S", "M", "L"].map((text) => ({ text, is_tappable: true, kind: null })),
};

const PANTS = productType(["Pantalones de hombre", "Pantalones de mujer"]);

function respond(
  suggestions: Suggestion[],
  input: InputItem[],
  phraseExactMatch: boolean,
): AutocompleteResponse {
  return {
    data: { raw_query: "", input, suggestions },
    meta: {
      request_id: "req",
      request_at: "2026-10-19T12:00:00Z",
      ...(phraseExactMatch && { phrase_exact_match: true }),
    },
  };
}

interface Serve {
  /** The raw query whose response waits until `release` is called. */
  heldQuery: string;
  /** Suggestions for the held query. */
  held: Suggestion[];
  heldInput?: InputItem[];
  /** Whether every response carries the server's phrase_exact_match switch. */
  phraseExactMatch: boolean;
}

/**
 * Serves the empty query with an unrelated pill, holds one query's response
 * until the test releases it, and answers every later query with the next
 * question. Records every raw query.
 */
function serve({ heldQuery, held, heldInput = [], phraseExactMatch }: Serve) {
  const rawQueries: string[] = [];
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post(SUGGEST, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      const rawQuery = body.data.raw_query;
      rawQueries.push(rawQuery);
      if (rawQuery === "") {
        return HttpResponse.json(
          respond([productType(["Camisas", "Vestidos"])], [], phraseExactMatch),
        );
      }
      if (rawQuery === heldQuery) {
        await released;
        return HttpResponse.json(respond(held, heldInput, phraseExactMatch));
      }
      return HttpResponse.json(respond([SIZE], [], phraseExactMatch));
    }),
    http.post(TELEMETRY, () => new HttpResponse(null, { status: 202 })),
  );
  return { rawQueries, release };
}

function create(extra: Partial<AIAutocompleteOptions> = {}) {
  return new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    ...extra,
  });
}

async function ready(instance: AIAutocomplete) {
  await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
}

async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, DEBOUNCE_WAIT_MS));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

function typeEach(instance: AIAutocomplete, text: string, from: number) {
  for (let end = from; end <= text.length; end++) instance.handleTextChange(text.slice(0, end));
}

const chips = (instance: AIAutocomplete) => instance.getState().completedParams.map((p) => p.text);

const IDENTIFIED_PANTS: InputItem = {
  parameter: "product_type",
  text: "Pantalones",
  state: "completed",
  source: "identified",
};

/**
 * The stuck sequence: "Pantalones" goes to the server, the shopper types
 * " de mujer" before the answer lands, and the answer's options start with
 * the word already typed.
 */
async function typeWhileResponseIsOnTheWire(
  phraseExactMatch: boolean,
  extra: Partial<AIAutocompleteOptions> = {},
) {
  const served = serve({
    heldQuery: "Pantalones",
    held: [PANTS],
    heldInput: [IDENTIFIED_PANTS],
    phraseExactMatch,
  });
  const instance = create(extra);
  await ready(instance);
  typeEach(instance, "Pantalones", 1);
  await vi.waitFor(() => expect(served.rawQueries).toContain("Pantalones"));
  typeEach(instance, "Pantalones de mujer", "Pantalones".length + 1);
  served.release();
  await settle(instance);
  return { instance, ...served };
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("phrase exact match (server meta phrase_exact_match)", () => {
  describe("a response with options lands while the shopper types", () => {
    it("on: makes the chip for the whole phrase and sends the next request", async () => {
      const { instance, rawQueries } = await typeWhileResponseIsOnTheWire(true);

      expect(chips(instance)).toEqual(["Pantalones de mujer"]);
      expect(rawQueries.length).toBeGreaterThan(2);
      expect(rawQueries.slice(0, 2)).toEqual(["", "Pantalones"]);
      instance.destroy();
    });

    it("off (switch absent): stays as today, with no chip and no request after the first word", async () => {
      const { instance, rawQueries } = await typeWhileResponseIsOnTheWire(false);

      expect(chips(instance)).toEqual([]);
      expect(rawQueries).toEqual(["", "Pantalones"]);
      instance.destroy();
    });

    // The Shopify embed runs commitOnWordEnd. The chip and the request then
    // wait for the word to end, as for any exact match.
    it("on, with commitOnWordEnd: makes the chip when the word ends", async () => {
      const { instance, rawQueries } = await typeWhileResponseIsOnTheWire(true, {
        commitOnWordEnd: true,
      });
      // The last word is still open, so nothing is a chip yet.
      expect(chips(instance)).toEqual([]);
      expect(rawQueries).toEqual(["", "Pantalones"]);

      instance.handleTextChange("Pantalones de mujer ");
      await settle(instance);

      expect(chips(instance)).toEqual(["Pantalones de mujer"]);
      expect(rawQueries.length).toBeGreaterThan(2);
      instance.destroy();
    });

    it("on: makes the chip when the rest of the phrase is typed after the response", async () => {
      const served = serve({ heldQuery: "Pantalones", held: [PANTS], phraseExactMatch: true });
      const instance = create();
      await ready(instance);
      typeEach(instance, "Pantalones", 1);
      await vi.waitFor(() => expect(served.rawQueries).toContain("Pantalones"));
      typeEach(instance, "Pantalones de", "Pantalones".length + 1);
      served.release();
      await vi.waitFor(() =>
        expect(instance.getState().suggestions[0]?.options?.[0]?.text).toBe("Pantalones de hombre"),
      );

      typeEach(instance, "Pantalones de mujer", "Pantalones de".length + 1);
      await settle(instance);

      expect(chips(instance)).toEqual(["Pantalones de mujer"]);
      expect(served.rawQueries.length).toBeGreaterThan(2);
      instance.destroy();
    });
  });

  describe("a lone first word", () => {
    async function loneWord(phraseExactMatch: boolean) {
      const served = serve({
        heldQuery: "Pantal",
        held: [productType(["Pantalones", "Pantalones de mujer"])],
        phraseExactMatch,
      });
      const instance = create();
      await ready(instance);
      typeEach(instance, "Pantal", 1);
      await vi.waitFor(() => expect(served.rawQueries).toContain("Pantal"));
      typeEach(instance, "Pantalones", "Pantal".length + 1);
      served.release();
      await settle(instance);
      const outcome = { chips: chips(instance), rawQueries: served.rawQueries };
      instance.destroy();
      return outcome;
    }

    it("never becomes a chip because of the switch, and behaves as with it off", async () => {
      const off = await loneWord(false);
      const on = await loneWord(true);

      expect(on.chips).toEqual([]);
      expect(on).toEqual(off);
    });
  });
});
