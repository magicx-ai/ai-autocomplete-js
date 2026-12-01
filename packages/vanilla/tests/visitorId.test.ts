import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse } from "../src/shared-types";
import type { CoreOptions } from "../src/types";
import { forgetVisitorId, keepVisitorId, readAnalyticsConsent } from "../src/utils/visitorId";
import { server } from "./mocks/server";

const STORED = "6f1c1f8e-7d0b-4a55-9a43-0d8f4a5b6c7d";
const HOST = "0b9d5c52-3a0e-4a4e-8f0c-9a6f3f1f2b11";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const stored = () => document.cookie.match(/(?:^|; )aia_vid=([^;]*)/)?.[1];
const store = (value: string) => {
  document.cookie = `aia_vid=${value}; Path=/`;
};
const clear = () => {
  document.cookie = "aia_vid=; Path=/; Max-Age=0";
};

interface Call {
  type: string;
  visitor_id?: string;
}

const instances: AIAutocomplete[] = [];

/** A headless instance, its first impression already sent. */
async function start(
  opts: Partial<CoreOptions>,
  flag = true,
): Promise<{ instance: AIAutocomplete; impression: Call | undefined }> {
  const calls: Call[] = [];
  const response: AutocompleteResponse = {
    data: {
      raw_query: "",
      input: [],
      suggestions: [
        {
          parameter: "task",
          text: "type",
          required: true,
          options: [{ text: "email", is_tappable: true, kind: null }],
        },
      ],
    },
    meta: {
      request_id: "r-1",
      request_at: "2026-03-03T12:00:00Z",
      funnel_telemetry: true,
      ...(flag && { sdk_visitor_id: true }),
    },
  };
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(response)),
    http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
      calls.push((await request.json()) as Call);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  const instance = new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    ...opts,
  });
  instances.push(instance);
  await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));
  return { instance, impression: calls.find((c) => c.type === "impression") };
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(clear);
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  vi.restoreAllMocks();
  server.resetHandlers();
});
afterAll(() => server.close());

describe("the visitor id the SDK keeps", () => {
  it("is created once consent is given, and rides on events", async () => {
    const { instance, impression } = await start({ analyticsConsent: true });
    expect(stored()).toMatch(UUID_V4);
    expect(impression?.visitor_id).toBe(stored());
    expect(instance.getVisitorId()).toBe(stored());
  });

  it("is the stored one when there is one, shared by every instance on the page", async () => {
    store(STORED);
    const first = await start({ analyticsConsent: () => true });
    const second = await start({ analyticsConsent: () => true });
    expect(first.impression?.visitor_id).toBe(STORED);
    expect(second.impression?.visitor_id).toBe(STORED);
  });

  it("replaces a stored value that is not a UUID v4", async () => {
    store("not-a-uuid");
    const { impression } = await start({ analyticsConsent: true });
    expect(impression?.visitor_id).toMatch(UUID_V4);
    expect(stored()).toBe(impression?.visitor_id);
  });

  it.each([
    ["no option", undefined],
    ["an unanswered choice", () => undefined],
    [
      "a throwing function",
      () => {
        throw new Error("consent tool not loaded");
      },
    ],
  ])("touches no cookie with %s", async (_name, analyticsConsent) => {
    store(STORED);
    const { instance, impression } = await start({ analyticsConsent });
    expect(impression).not.toHaveProperty("visitor_id");
    expect(instance.getVisitorId()).toBeUndefined();
    expect(stored()).toBe(STORED);
  });

  it("is removed on a declined choice, and no event carries one", async () => {
    store(STORED);
    const { impression } = await start({ analyticsConsent: false });
    expect(impression).not.toHaveProperty("visitor_id");
    expect(stored()).toBeUndefined();
  });

  it("is neither read nor created while the server's switch is off", async () => {
    const { instance, impression } = await start({ analyticsConsent: true }, false);
    expect(impression).not.toHaveProperty("visitor_id");
    expect(instance.getVisitorId()).toBeUndefined();
    expect(stored()).toBeUndefined();
  });

  it("gives way to the host's visitorId, whatever it returns", async () => {
    const given = await start({ visitorId: HOST, analyticsConsent: true });
    expect(given.impression?.visitor_id).toBe(HOST);
    // The Shopify embed before consent: a function with nothing to give.
    const none = await start({ visitorId: () => undefined, analyticsConsent: true });
    expect(none.impression).not.toHaveProperty("visitor_id");
    expect(stored()).toBeUndefined();
    // Nor is a host's own cookie of that name removed.
    store(STORED);
    await start({ visitorId: HOST, analyticsConsent: false });
    expect(stored()).toBe(STORED);
  });

  it("follows a changed choice at once", async () => {
    let choice: boolean | undefined;
    const { instance } = await start({ analyticsConsent: () => choice });
    choice = true;
    instance.refreshAnalyticsConsent();
    expect(stored()).toMatch(UUID_V4);
    choice = false;
    instance.refreshAnalyticsConsent();
    expect(stored()).toBeUndefined();
    instance.update({ analyticsConsent: true });
    expect(stored()).toMatch(UUID_V4);
    instance.update({ analyticsConsent: false });
    expect(stored()).toBeUndefined();
  });
});

describe("visitor id storage", () => {
  it("writes a year-long first-party cookie, renewed on every use", () => {
    const write = vi.spyOn(document, "cookie", "set");
    keepVisitorId(document);
    keepVisitorId(document);
    expect(write).toHaveBeenCalledTimes(2);
    for (const [cookie] of write.mock.calls) {
      expect(cookie).toMatch(/; Path=\/; Max-Age=31536000; SameSite=Lax$/);
    }
  });

  it("gives no id where the cookie does not stick or cannot be read", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    expect(keepVisitorId(document)).toBeUndefined();
    vi.spyOn(document, "cookie", "get").mockImplementation(() => {
      throw new DOMException("sandboxed", "SecurityError");
    });
    expect(keepVisitorId(document)).toBeUndefined();
    expect(() => forgetVisitorId(document)).not.toThrow();
  });

  it("reads only a boolean as an answer", () => {
    expect(readAnalyticsConsent(true)).toBe(true);
    expect(readAnalyticsConsent(() => false)).toBe(false);
    expect(readAnalyticsConsent(undefined)).toBeUndefined();
    expect(readAnalyticsConsent("yes" as unknown as boolean)).toBeUndefined();
  });
});
