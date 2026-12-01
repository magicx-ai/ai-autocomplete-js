import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteRequest } from "../src/shared-types";
import type { CoreOptions } from "../src/types";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function captureBodies(): AutocompleteRequest[] {
  const bodies: AutocompleteRequest[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      bodies.push((await request.json()) as AutocompleteRequest);
      return HttpResponse.json(MOCK_INITIAL_RESPONSE);
    }),
  );
  return bodies;
}

interface CurrencyInput {
  code?: string;
  rate?: number | string | null;
  country?: string;
}

const instances: AIAutocomplete[] = [];
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  document.body.replaceChildren();
});

function mount(currency?: CurrencyInput): AIAutocomplete {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const options = { apiConfig: { apiKey: "test" }, currency: currency as CoreOptions["currency"] };
  const instance = new AIAutocomplete(container, options);
  instances.push(instance);
  return instance;
}

function expectNoCurrency(meta: AutocompleteRequest["meta"]) {
  for (const key of ["currency", "currency_rate", "country"]) {
    expect(meta).not.toHaveProperty(key);
  }
}

describe("currency request contract", () => {
  it("sends the presentment currency, conversion rate and country", async () => {
    const bodies = captureBodies();
    mount({ code: "CAD", rate: 1.35, country: "CA" });
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].meta).toMatchObject({ currency: "CAD", currency_rate: 1.35, country: "CA" });
  });

  it("sends currency and rate without an optional country", async () => {
    const bodies = captureBodies();
    mount({ code: "USD", rate: 1 });
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].meta).toMatchObject({ currency: "USD", currency_rate: 1 });
    expect(bodies[0].meta).not.toHaveProperty("country");
  });

  it.each([
    { code: "CAD", country: "CA" },
    { code: "CAD", rate: "1.35", country: "CA" },
    { code: "CAD", rate: null, country: "CA" },
    { code: "CAD", rate: 0, country: "CA" },
    { code: "CAD", rate: -1, country: "CA" },
    { code: "CAD", rate: Number.NaN, country: "CA" },
    { code: "CAD", rate: Number.POSITIVE_INFINITY, country: "CA" },
    { code: "CAD", rate: Number.NEGATIVE_INFINITY, country: "CA" },
    { rate: 1.35, country: "CA" },
    { code: "", rate: 1.35, country: "CA" },
  ])("omits all currency keys for incomplete or invalid input %j", async (currency) => {
    const bodies = captureBodies();
    mount(currency);
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expectNoCurrency(bodies[0].meta);
  });

  it("keeps the existing meta shape when no option is set", async () => {
    const bodies = captureBodies();
    mount();
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(Object.keys(bodies[0].meta).sort()).toEqual([
      "client_version",
      "language",
      "request_at",
      "request_id",
      "schema_version",
      "session_id",
      "source",
      "timezone",
    ]);
  });

  it("uses updated currency on the next request and omits it after removal", async () => {
    const bodies = captureBodies();
    const instance = mount({ code: "USD", rate: 1, country: "US" });
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    const update = { currency: { code: "CAD", rate: 1.35, country: "CA" } };
    instance.update(update);
    instance.setValue("zapatos");
    await vi.waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1].meta).toMatchObject({ currency: "CAD", currency_rate: 1.35, country: "CA" });
    const remove = { currency: undefined };
    instance.update(remove);
    instance.setValue("zapatos rojos");
    await vi.waitFor(() => expect(bodies).toHaveLength(3));
    expectNoCurrency(bodies[2].meta);
  });
});
