import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { sendTelemetry } from "../../src/utils/telemetry";
import { server } from "../mocks/server";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const API_KEY_CONFIG = { apiKey: "mk_test_key" };

describe("sendTelemetry", () => {
  it("POSTs to /api/telemetry/events on the same origin as the suggest endpoint", async () => {
    const seen: string[] = [];
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        seen.push(request.url);
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s-1",
      type: "pill",
      queryData: {},
      apiConfig: API_KEY_CONFIG,
    });

    expect(seen).toEqual(["https://api.ai-autocomplete.com/api/telemetry/events"]);
  });

  it("derives the telemetry endpoint from a custom apiConfig.endpoint, preserving the path prefix", async () => {
    const seen: string[] = [];
    server.use(
      http.post("https://staging.example.com/v2/telemetry/events", ({ request }) => {
        seen.push(request.url);
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s-1",
      type: "pill",
      queryData: {},
      apiConfig: { ...API_KEY_CONFIG, endpoint: "https://staging.example.com/v2/suggest" },
    });

    expect(seen).toEqual(["https://staging.example.com/v2/telemetry/events"]);
  });

  it("rewrites a relative dev-proxy endpoint (e.g. /api/suggest → /api/telemetry/events)", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: { ...API_KEY_CONFIG, endpoint: "/api/suggest" },
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/telemetry/events");
    fetchSpy.mockRestore();
  });

  it("rewrites a proxied prefix path correctly (e.g. /ac/api/suggest → /ac/api/telemetry/events)", async () => {
    const seen: string[] = [];
    server.use(
      http.post("https://example.com/ac/api/telemetry/events", ({ request }) => {
        seen.push(request.url);
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: { ...API_KEY_CONFIG, endpoint: "https://example.com/ac/api/suggest" },
    });

    expect(seen).toEqual(["https://example.com/ac/api/telemetry/events"]);
  });

  it("sends body shape with source, session_id, type, at (RFC3339), query_data", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "headless-sdk",
      sessionId: "abc-123",
      type: "option",
      queryData: { raw_query: "Create a {{TASK_1}}", selected_option: "email", other_options: [] },
      apiConfig: API_KEY_CONFIG,
    });

    expect(body.source).toBe("headless-sdk");
    expect(body.session_id).toBe("abc-123");
    expect(body.type).toBe("option");
    expect(body.query_data).toEqual({
      raw_query: "Create a {{TASK_1}}",
      selected_option: "email",
      other_options: [],
    });
    expect(body).not.toHaveProperty("latency_ms");
    // RFC3339 / ISO8601 (toISOString)
    expect(typeof body.at).toBe("string");
    expect(body.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  });

  it("sets Bearer Authorization header from apiKey by default", async () => {
    let auth = "";
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        auth = request.headers.get("Authorization") ?? "";
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: { apiKey: "mk_live_xyz" },
    });

    expect(auth).toBe("Bearer mk_live_xyz");
  });

  it("sets Basic Authorization header when authScheme=Basic", async () => {
    let auth = "";
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        auth = request.headers.get("Authorization") ?? "";
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: { apiKey: "user:pass", authScheme: "Basic" },
    });

    expect(auth).toBe(`Basic ${btoa("user:pass")}`);
  });

  it("uses access token via TokenManager when apiConfig is accessToken type", async () => {
    let auth = "";
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        auth = request.headers.get("Authorization") ?? "";
        return new HttpResponse(null, { status: 202 });
      }),
    );

    const accessTokenConfig = {
      type: "accessToken" as const,
      accessToken: "tok_initial",
      getAccessToken: vi
        .fn()
        .mockResolvedValue({ accessToken: "tok_refreshed", expiresAt: Date.now() + 300_000 }),
    };

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: accessTokenConfig,
    });

    expect(auth).toBe("Bearer tok_initial");
    expect(accessTokenConfig.getAccessToken).not.toHaveBeenCalled();
  });

  it("forwards appIdentifier and custom headers", async () => {
    let appId = "";
    let custom = "";
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        appId = request.headers.get("X-App-Identifier") ?? "";
        custom = request.headers.get("X-Custom") ?? "";
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
      apiConfig: {
        apiKey: "k",
        appIdentifier: "playground",
        headers: { "X-Custom": "hello" },
      },
    });

    expect(appId).toBe("playground");
    expect(custom).toBe("hello");
  });

  it("sends without an Authorization header when no auth credentials are available (matches /suggest)", async () => {
    let calls = 0;
    let auth: string | null = null;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", ({ request }) => {
        calls++;
        auth = request.headers.get("Authorization");
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "pill",
      queryData: {},
    });

    expect(calls).toBe(1);
    expect(auth).toBeNull();
  });

  it("swallows network errors silently", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", () => {
        return HttpResponse.error();
      }),
    );

    await expect(
      sendTelemetry({
        source: "full-sdk",
        sessionId: "s",
        type: "pill",
        queryData: {},
        apiConfig: API_KEY_CONFIG,
      }),
    ).resolves.toBeUndefined();
  });

  it("does not throw on 4xx/5xx responses", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", () => {
        return new HttpResponse(null, { status: 500 });
      }),
    );

    await expect(
      sendTelemetry({
        source: "full-sdk",
        sessionId: "s",
        type: "pill",
        queryData: {},
        apiConfig: API_KEY_CONFIG,
      }),
    ).resolves.toBeUndefined();
  });

  it("sends visitor_id and request_id when present, with keepalive when asked", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      visitorId: "v-1",
      requestId: "r-1",
      type: "product_click",
      queryData: { product_id: "p-1" },
      apiConfig: API_KEY_CONFIG,
      keepalive: true,
    });

    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)).toMatchObject({
      visitor_id: "v-1",
      request_id: "r-1",
      type: "product_click",
    });
    fetchSpy.mockRestore();
  });

  it("drops keepalive for a body over the browser's 64KB keepalive quota", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "impression",
      queryData: { query: "x".repeat(70_000) },
      apiConfig: API_KEY_CONFIG,
      keepalive: true,
    });

    expect(fetchSpy.mock.calls[0][1]).not.toHaveProperty("keepalive");
    fetchSpy.mockRestore();
  });

  it("measures the keepalive quota in bytes, so multibyte text counts in full", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));

    // 25k characters, but 75k bytes in UTF-8.
    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      type: "impression",
      queryData: { query: "검".repeat(25_000) },
      apiConfig: API_KEY_CONFIG,
      keepalive: true,
    });

    expect(fetchSpy.mock.calls[0][1]).not.toHaveProperty("keepalive");
    fetchSpy.mockRestore();
  });

  it("still sends where TextEncoder is missing, sizing the body at its worst case", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("TextEncoder", undefined);

    try {
      await sendTelemetry({
        source: "full-sdk",
        sessionId: "s",
        type: "submit",
        queryData: { query: "red shoes" },
        apiConfig: API_KEY_CONFIG,
        keepalive: true,
      });
      // A small body is under the quota even at 3 bytes per character.
      await sendTelemetry({
        source: "full-sdk",
        sessionId: "s",
        type: "impression",
        queryData: { query: "x".repeat(25_000) },
        apiConfig: API_KEY_CONFIG,
        keepalive: true,
      });
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect((fetchSpy.mock.calls[0][1] as RequestInit).keepalive).toBe(true);
    // 25k characters could be 75k bytes; unmeasurable, so no keepalive.
    expect(fetchSpy.mock.calls[1][1]).not.toHaveProperty("keepalive");
    fetchSpy.mockRestore();
  });

  it("omits visitor_id and request_id when absent", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendTelemetry({
      source: "full-sdk",
      sessionId: "s",
      requestId: null,
      type: "pill",
      queryData: {},
      apiConfig: API_KEY_CONFIG,
    });

    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    // Not asked for keepalive, the request is the one sent before the funnel.
    expect(init).not.toHaveProperty("keepalive");
    const body = JSON.parse(init.body as string);
    expect(body).not.toHaveProperty("visitor_id");
    expect(body).not.toHaveProperty("request_id");
    fetchSpy.mockRestore();
  });
});
