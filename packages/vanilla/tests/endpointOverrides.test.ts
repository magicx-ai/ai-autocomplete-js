import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { APIConfig } from "../src/shared-types";
import { sendTelemetry } from "../src/utils/telemetry";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

// Every request the SDK makes, by URL. MSW errors on anything unhandled, so a
// request to a host no handler covers fails the test too.
const requests: string[] = [];
const record = ({ request }: { request: Request }) => {
  requests.push(request.url);
};

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
  server.events.on("request:start", record);
});
afterEach(() => {
  server.resetHandlers();
  requests.length = 0;
  document.head.querySelectorAll('link[rel="preconnect"]').forEach((link) => {
    link.remove();
  });
});
afterAll(() => {
  server.events.removeListener("request:start", record);
  server.close();
});

/** The hosted service's domain or any of its subdomains, compared on the parsed hostname. */
function isHostedHost(hostname: string): boolean {
  return hostname === "ai-autocomplete.com" || hostname.endsWith(".ai-autocomplete.com");
}

const TELEMETRY_EVENT = {
  type: "pill" as const,
  source: "full-sdk" as const,
  sessionId: "s-1",
  queryData: {},
};

describe("telemetry endpoint", () => {
  it("goes beside the default suggestion endpoint when nothing is configured", async () => {
    server.use(
      http.post(
        "https://api.ai-autocomplete.com/api/telemetry/events",
        () => new HttpResponse(null),
      ),
    );
    await sendTelemetry({ ...TELEMETRY_EVENT, apiConfig: { apiKey: "k" } });
    expect(requests).toEqual(["https://api.ai-autocomplete.com/api/telemetry/events"]);
  });

  it("is not sent for an endpoint not ending in /suggest without an override", async () => {
    await sendTelemetry({
      ...TELEMETRY_EVENT,
      apiConfig: { apiKey: "k", endpoint: "https://search.example.com/v2/complete" },
    });
    expect(requests).toEqual([]);
  });

  it("goes to telemetryEndpoint when set", async () => {
    server.use(http.post("https://events.example.com/collect", () => new HttpResponse(null)));
    await sendTelemetry({
      ...TELEMETRY_EVENT,
      apiConfig: {
        apiKey: "k",
        endpoint: "https://search.example.com/v2/complete",
        telemetryEndpoint: "https://events.example.com/collect",
      },
    });
    expect(requests).toEqual(["https://events.example.com/collect"]);
  });
});

describe("a widget with every endpoint overridden", () => {
  const OWN: APIConfig = {
    apiKey: "k",
    endpoint: "https://search.example.com/v2/complete",
    telemetryEndpoint: "https://search.example.com/v2/events",
    startingStateEndpoint: "https://search.example.com/v2/start",
    locationEndpoint: "https://search.example.com/v2/places",
  };

  it("sends nothing to the hosted service's hosts", async () => {
    server.use(
      http.post(OWN.endpoint as string, () => HttpResponse.json(MOCK_INITIAL_RESPONSE)),
      http.get(`${OWN.startingStateEndpoint}/:productId/:language`, () =>
        HttpResponse.json(MOCK_INITIAL_RESPONSE),
      ),
      http.post(OWN.telemetryEndpoint as string, () => new HttpResponse(null)),
    );
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      apiConfig: OWN,
      productId: "11111111-1111-4111-8111-111111111111",
    });

    // The mount reads the starting state; typing asks for suggestions.
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    instance.setValue("running shoes");
    await expect.poll(() => requests.some((url) => url === OWN.endpoint)).toBe(true);

    expect(requests.length).toBeGreaterThan(1);
    expect(requests.every((url) => new URL(url).host === "search.example.com")).toBe(true);
    expect(requests.some((url) => isHostedHost(new URL(url).hostname))).toBe(false);
    // No connection to the hosted image CDN is warmed either.
    const hints = [...document.head.querySelectorAll('link[rel="preconnect"]')];
    expect(
      hints.some((link) =>
        isHostedHost(new URL(link.getAttribute("href") ?? "", location.href).hostname),
      ),
    ).toBe(false);
    instance.destroy();
  });
});
