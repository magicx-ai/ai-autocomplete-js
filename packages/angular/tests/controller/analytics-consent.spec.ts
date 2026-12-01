import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { type FetchStub, installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

const HOST = "0b9d5c52-3a0e-4a4e-8f0c-9a6f3f1f2b11";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const stored = (): string | undefined => document.cookie.match(/(?:^|; )aia_vid=([^;]*)/)?.[1];

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe("AIAutocompleteController visitor id kept by the SDK", () => {
  let stub: FetchStub;
  const controllers: AIAutocompleteController[] = [];

  function make(opts: ConstructorParameters<typeof AIAutocompleteController>[0] = {}) {
    const c = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      ...opts,
    });
    controllers.push(c);
    return c;
  }

  beforeEach(() => {
    document.cookie = "aia_vid=; Path=/; Max-Age=0";
    stub = installFetchStub();
    stub.setFetchHandler(() => ({
      ...MOCK_INITIAL_RESPONSE,
      meta: { ...MOCK_INITIAL_RESPONSE.meta, funnel_telemetry: true, sdk_visitor_id: true },
    }));
  });

  afterEach(() => {
    for (const c of controllers.splice(0)) c.destroy();
  });

  it("keeps an id once consent is given, when no visitorId is passed", async () => {
    const controller = make({ analyticsConsent: true });
    await settle();
    expect(stored()).toMatch(UUID_V4);
    expect(controller.getVisitorId()).toBe(stored());
  });

  it("gives way to the host's visitorId", async () => {
    const controller = make({ visitorId: HOST, analyticsConsent: true });
    await settle();
    expect(controller.getVisitorId()).toBe(HOST);
    expect(stored()).toBeUndefined();
  });

  it("touches no cookie without analyticsConsent", async () => {
    const controller = make();
    await settle();
    expect(controller.getVisitorId()).toBeUndefined();
    expect(stored()).toBeUndefined();
  });

  it("follows a changed choice through update() and refreshAnalyticsConsent()", async () => {
    let choice: boolean | undefined;
    const controller = make({ analyticsConsent: () => choice });
    await settle();
    expect(stored()).toBeUndefined();

    choice = true;
    controller.refreshAnalyticsConsent();
    expect(stored()).toMatch(UUID_V4);
    controller.update({ analyticsConsent: false });
    expect(stored()).toBeUndefined();
  });

  it("answers undefined once destroyed", async () => {
    const controller = make({ analyticsConsent: true });
    await settle();
    controller.destroy();
    expect(controller.getVisitorId()).toBeUndefined();
    expect(() => controller.refreshAnalyticsConsent()).not.toThrow();
  });
});
