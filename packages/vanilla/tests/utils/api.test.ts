import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fetchSuggestions } from "../../src/utils/api";
import { MOCK_INITIAL_RESPONSE } from "../mocks/handlers";
import { server } from "../mocks/server";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const TEST_API_CONFIG = { apiKey: "mk_test_key" };
const TEST_SESSION_ID = "test-session-id";

describe("fetchSuggestions", () => {
  it("sends a POST request and returns parsed response", async () => {
    const result = await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
    });
    expect(result).toEqual(MOCK_INITIAL_RESPONSE);
  });

  it("sends Authorization Bearer header with API key", async () => {
    let capturedHeader = "";

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", ({ request }) => {
        capturedHeader = request.headers.get("Authorization") ?? "";
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: { apiKey: "mk_live_abc" },
    });
    expect(capturedHeader).toBe("Bearer mk_live_abc");
  });

  it("sends correct request body with data and meta envelope", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions(
      "Create a {{TASK_1}}",
      [
        {
          id: "param-1",
          placeholder: "{{TASK_1}}",
          parameter: "task",
          text: "automation",
          kind: "automation",
          suggestionParameter: "task",
          suggestionPlaceholder: "type",
          options: [],
        },
      ],
      { sessionId: TEST_SESSION_ID, source: "full-sdk", apiConfig: TEST_API_CONFIG },
    );

    const body = capturedBody as { data: Record<string, unknown>; meta: Record<string, unknown> };
    expect(body.data).toEqual({
      raw_query: "Create a {{TASK_1}}",
      accepts_traditional_autocomplete: true,
      client_option_parameters: [],
      completed_params: [
        { placeholder: "{{TASK_1}}", parameter: "task", text: "automation", kind: "automation" },
      ],
    });
    expect(body.meta).toHaveProperty("request_id");
    expect(body.meta).toHaveProperty("request_at");
    expect(body.meta).toHaveProperty("language");
    expect(body.meta).toHaveProperty("client_version", require("../../package.json").version);
    expect(body.meta).toHaveProperty("session_id", TEST_SESSION_ID);
  });

  it.each([
    { clientOptionParameters: ["Which image"], expected: ["Which image"] },
    { expected: [] },
  ])("sends client_option_parameters $expected", async ({ expected, ...clientOptions }) => {
    let capturedBody: { data: Record<string, unknown> } | undefined;

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as { data: Record<string, unknown> };
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      ...clientOptions,
    });

    expect(capturedBody?.data).toHaveProperty("client_option_parameters", expected);
  });

  it("strips client-only fields from completed params", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions(
      "test",
      [
        {
          id: "param-1",
          placeholder: "{{TASK_1}}",
          parameter: "task",
          text: "automation",
          kind: "automation",
          suggestionParameter: "task",
          suggestionPlaceholder: "type",
          options: [{ text: "email", is_tappable: true, kind: "email" }],
          metadata: { tag: "abc" },
        },
      ],
      { sessionId: TEST_SESSION_ID, source: "full-sdk", apiConfig: TEST_API_CONFIG },
    );

    const params = (capturedBody as { data: { completed_params: Record<string, unknown>[] } }).data
      .completed_params;
    const param = params[0];
    expect(param).not.toHaveProperty("id");
    expect(param).not.toHaveProperty("metadata");
    expect(param).not.toHaveProperty("suggestionType");
    expect(param).not.toHaveProperty("suggestionPlaceholder");
    expect(param).not.toHaveProperty("options");
  });

  it("sends the option's full value instead of its shortened display text", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions(
      "test",
      [
        {
          id: "param-1",
          placeholder: "{{TASK_1}}",
          parameter: "category",
          text: "Shoes",
          value: "Apparel > Footwear > Shoes",
          kind: "category",
          suggestionParameter: "category",
          suggestionPlaceholder: "category",
          options: [],
        },
      ],
      { sessionId: TEST_SESSION_ID, source: "full-sdk", apiConfig: TEST_API_CONFIG },
    );

    const params = (capturedBody as { data: { completed_params: Record<string, unknown>[] } }).data
      .completed_params;
    expect(params[0]).toHaveProperty("text", "Apparel > Footwear > Shoes");
  });

  it("falls back to the display text when the param carries no separate value", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions(
      "test",
      [
        {
          id: "param-1",
          placeholder: "{{TASK_1}}",
          parameter: "task",
          text: "automation",
          kind: "automation",
          suggestionParameter: "task",
          suggestionPlaceholder: "type",
          options: [],
        },
      ],
      { sessionId: TEST_SESSION_ID, source: "full-sdk", apiConfig: TEST_API_CONFIG },
    );

    const params = (capturedBody as { data: { completed_params: Record<string, unknown>[] } }).data
      .completed_params;
    expect(params[0]).toHaveProperty("text", "automation");
  });

  it("includes identified_params in the request body when non-empty", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza with cheese none", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      identifiedParams: [{ id: "i1", parameter: "special_instructions", text: "none" }],
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data.identified_params).toEqual([
      { parameter: "special_instructions", text: "none" },
    ]);
  });

  it("omits identified_params entirely when empty", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      identifiedParams: [],
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty("identified_params");
  });

  it("includes recently_suggested in the request body when provided", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza with cheese none", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      recentlySuggested: [{ parameter: "special_instructions", text: "special instructions" }],
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data.recently_suggested).toEqual([
      { parameter: "special_instructions", text: "special instructions" },
    ]);
  });

  it("omits recently_suggested entirely when not provided or empty", async () => {
    const capturedBodies: Record<string, unknown>[] = [];

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
    });
    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      recentlySuggested: [],
    });

    for (const body of capturedBodies) {
      expect((body as { data: Record<string, unknown> }).data).not.toHaveProperty(
        "recently_suggested",
      );
    }
  });

  it("includes additional_context in the request body when provided", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
      additionalContext: { tier: "gold" },
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data.additional_context).toEqual({ tier: "gold" });
  });

  it("always sends accepts_traditional_autocomplete: true", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data.accepts_traditional_autocomplete).toBe(true);
  });

  it("omits additional_context entirely when not provided", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("Pizza", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
    });

    const body = capturedBody as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty("additional_context");
  });

  it("sends request without auth when no API key is provided", async () => {
    let capturedAuth = "";

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", ({ request }) => {
        capturedAuth = request.headers.get("Authorization") ?? "";
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("", [], { sessionId: TEST_SESSION_ID, source: "full-sdk" });
    expect(capturedAuth).toBe("");
  });

  it("throws on HTTP error response", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        return new HttpResponse(null, { status: 500, statusText: "Internal Server Error" });
      }),
    );

    await expect(
      fetchSuggestions("", [], { sessionId: TEST_SESSION_ID, source: "full-sdk" }),
    ).rejects.toThrow("API error: 500");
  });

  it("supports abort signal cancellation", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchSuggestions("", [], {
        sessionId: TEST_SESSION_ID,
        source: "full-sdk",
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });

  it("sends the provided session_id in meta verbatim", async () => {
    let capturedBody: Record<string, unknown> = {};

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    await fetchSuggestions("", [], {
      sessionId: "abc-123-session",
      source: "full-sdk",
      apiConfig: TEST_API_CONFIG,
    });

    const body = capturedBody as { meta: Record<string, unknown> };
    expect(body.meta.session_id).toBe("abc-123-session");
  });
});

describe("access token mode", () => {
  it("sends Authorization Bearer header with access token", async () => {
    let capturedHeader = "";

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", ({ request }) => {
        capturedHeader = request.headers.get("Authorization") ?? "";
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    // Each test needs a unique config object so the WeakMap creates a fresh TokenManager
    const accessTokenConfig = {
      type: "accessToken" as const,
      accessToken: "tok_initial",
      getAccessToken: vi.fn().mockResolvedValue({
        accessToken: "tok_refreshed",
        expiresAt: Date.now() + 300_000,
      }),
    };

    await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: accessTokenConfig,
    });
    expect(capturedHeader).toBe("Bearer tok_initial");
    expect(accessTokenConfig.getAccessToken).not.toHaveBeenCalled();
  });

  it("calls getAccessToken when no initial token is provided", async () => {
    let capturedHeader = "";

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", ({ request }) => {
        capturedHeader = request.headers.get("Authorization") ?? "";
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    const accessTokenConfig = {
      type: "accessToken" as const,
      getAccessToken: vi.fn().mockResolvedValue({
        accessToken: "tok_fetched",
        expiresAt: Date.now() + 300_000,
      }),
    };

    await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: accessTokenConfig,
    });
    expect(capturedHeader).toBe("Bearer tok_fetched");
    expect(accessTokenConfig.getAccessToken).toHaveBeenCalledOnce();
  });

  it("retries on 401: force-refreshes token and succeeds on retry", async () => {
    let requestCount = 0;

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", ({ request }) => {
        requestCount++;
        const auth = request.headers.get("Authorization") ?? "";
        if (auth === "Bearer tok_expired") {
          return new HttpResponse(null, { status: 401, statusText: "Unauthorized" });
        }
        return HttpResponse.json(MOCK_INITIAL_RESPONSE);
      }),
    );

    const accessTokenConfig = {
      type: "accessToken" as const,
      accessToken: "tok_expired",
      getAccessToken: vi.fn().mockResolvedValue({
        accessToken: "tok_fresh",
        expiresAt: Date.now() + 300_000,
      }),
    };

    const result = await fetchSuggestions("", [], {
      sessionId: TEST_SESSION_ID,
      source: "full-sdk",
      apiConfig: accessTokenConfig,
    });

    expect(result).toEqual(MOCK_INITIAL_RESPONSE);
    expect(requestCount).toBe(2);
    expect(accessTokenConfig.getAccessToken).toHaveBeenCalledOnce();
  });

  it("does NOT retry on 401 in API key mode", async () => {
    let requestCount = 0;

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        requestCount++;
        return new HttpResponse(null, { status: 401, statusText: "Unauthorized" });
      }),
    );

    await expect(
      fetchSuggestions("", [], {
        sessionId: TEST_SESSION_ID,
        source: "full-sdk",
        apiConfig: { apiKey: "mk_bad_key" },
      }),
    ).rejects.toThrow("API error: 401");

    expect(requestCount).toBe(1);
  });

  it("throws error after 401 retry also returns 401 (no infinite loop)", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        return new HttpResponse(null, { status: 401, statusText: "Unauthorized" });
      }),
    );

    const accessTokenConfig = {
      type: "accessToken" as const,
      accessToken: "tok_always_bad",
      getAccessToken: vi.fn().mockResolvedValue({
        accessToken: "tok_still_bad",
        expiresAt: Date.now() + 300_000,
      }),
    };

    await expect(
      fetchSuggestions("", [], {
        sessionId: TEST_SESSION_ID,
        source: "full-sdk",
        apiConfig: accessTokenConfig,
      }),
    ).rejects.toThrow("API error: 401");

    // getAccessToken called exactly once for the retry, then it gives up
    expect(accessTokenConfig.getAccessToken).toHaveBeenCalledOnce();
  });
});
