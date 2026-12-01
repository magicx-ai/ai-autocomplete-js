import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react-hooks";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import type { UseAIAutocompleteOptions } from "../../src/types";
import { server } from "../mocks/server";

const HOST = "0b9d5c52-3a0e-4a4e-8f0c-9a6f3f1f2b11";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const RESPONSE: AutocompleteResponse = {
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
    sdk_visitor_id: true,
  },
};

const stored = () => document.cookie.match(/(?:^|; )aia_vid=([^;]*)/)?.[1];

interface Call {
  type: string;
  visitor_id?: string;
}

function capture(): Call[] {
  const calls: Call[] = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
    http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
      calls.push((await request.json()) as Call);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return calls;
}

function mount(opts: Partial<UseAIAutocompleteOptions>) {
  return renderHook(
    (props: Partial<UseAIAutocompleteOptions>) =>
      useAIAutocomplete({ apiConfig: { apiKey: "test" }, ...props }),
    { initialProps: opts },
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  // biome-ignore lint/suspicious/noDocumentCookie: the SDK under test reads it
  document.cookie = "aia_vid=; Path=/; Max-Age=0";
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("useAIAutocomplete visitor id kept by the SDK", () => {
  it("keeps an id once consent is given, when no visitorId is passed", async () => {
    const calls = capture();
    const { result, unmount } = mount({ analyticsConsent: true });
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

    expect(stored()).toMatch(UUID_V4);
    expect(calls.find((c) => c.type === "impression")?.visitor_id).toBe(stored());
    expect(result.current.getVisitorId()).toBe(stored());
    unmount();
  });

  it("gives way to the host's visitorId", async () => {
    const calls = capture();
    const { result, unmount } = mount({ visitorId: HOST, analyticsConsent: true });
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

    expect(calls.find((c) => c.type === "impression")?.visitor_id).toBe(HOST);
    expect(result.current.getVisitorId()).toBe(HOST);
    expect(stored()).toBeUndefined();
    unmount();
  });

  it("touches no cookie without analyticsConsent", async () => {
    const calls = capture();
    const { result, unmount } = mount({});
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

    expect(calls.find((c) => c.type === "impression")).not.toHaveProperty("visitor_id");
    expect(result.current.getVisitorId()).toBeUndefined();
    expect(stored()).toBeUndefined();
    unmount();
  });

  it("follows a changed consent prop at once, and a visitorId added after mount", async () => {
    const calls = capture();
    const { rerender, result, unmount } = mount({ analyticsConsent: undefined });
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));
    expect(stored()).toBeUndefined();

    rerender({ analyticsConsent: true });
    expect(stored()).toMatch(UUID_V4);
    rerender({ analyticsConsent: false });
    expect(stored()).toBeUndefined();

    rerender({ analyticsConsent: true, visitorId: HOST });
    expect(result.current.getVisitorId()).toBe(HOST);
    rerender({ analyticsConsent: true });
    expect(result.current.getVisitorId()).toBe(stored());
    unmount();
  });

  it("reads a consent function when asked, and refreshAnalyticsConsent applies it", async () => {
    const calls = capture();
    let choice: boolean | undefined;
    const { result, unmount } = mount({ analyticsConsent: () => choice });
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

    choice = true;
    act(() => result.current.refreshAnalyticsConsent());
    expect(stored()).toMatch(UUID_V4);
    choice = false;
    act(() => result.current.refreshAnalyticsConsent());
    expect(stored()).toBeUndefined();
    unmount();
  });

  it("removes a stored id at once when a visitorId is dropped and consent is declined", async () => {
    const calls = capture();
    // biome-ignore lint/suspicious/noDocumentCookie: a cookie from an earlier page
    document.cookie = "aia_vid=6f1c1f8e-7d0b-4a55-9a43-0d8f4a5b6c7d; Path=/";
    const { rerender, unmount } = mount({ visitorId: HOST, analyticsConsent: false });
    await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));
    // The host owns the id, so the SDK leaves the cookie alone.
    expect(stored()).toBe("6f1c1f8e-7d0b-4a55-9a43-0d8f4a5b6c7d");

    rerender({ analyticsConsent: false });
    expect(stored()).toBeUndefined();
    unmount();
  });
});
