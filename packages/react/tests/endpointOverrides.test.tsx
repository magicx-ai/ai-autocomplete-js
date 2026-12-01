import type { APIConfig } from "@magicx-eng/ai-autocomplete-vanilla";
import { render } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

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
});
afterAll(() => {
  server.events.removeListener("request:start", record);
  server.close();
});

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OWN: APIConfig = {
  apiKey: "k",
  endpoint: "https://search.example.com/v2/complete",
  telemetryEndpoint: "https://search.example.com/v2/events",
  startingStateEndpoint: "https://search.example.com/v2/start",
  locationEndpoint: "https://search.example.com/v2/places",
};

describe("<AIAutocomplete> endpoint overrides", () => {
  it("passes apiConfig's endpoint overrides through to the requests it makes", async () => {
    server.use(
      http.get(`${OWN.startingStateEndpoint}/:productId/:language`, () =>
        HttpResponse.json(MOCK_INITIAL_RESPONSE),
      ),
      http.post(OWN.endpoint as string, () => HttpResponse.json(MOCK_INITIAL_RESPONSE)),
      http.post(OWN.telemetryEndpoint as string, () => new HttpResponse(null)),
    );
    const { unmount } = render(<AIAutocomplete apiConfig={OWN} productId={PRODUCT_ID} />);

    // jsdom's language is en-US, so the starting state is read in English.
    await expect
      .poll(() => requests)
      .toContain(`https://search.example.com/v2/start/${PRODUCT_ID}/en`);
    expect(requests.every((url) => new URL(url).host === "search.example.com")).toBe(true);
    unmount();
  });
});
