import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { MOCK_INITIAL_RESPONSE } from "./responses";

/**
 * Lightweight `global.fetch` stub. Returns the default `MOCK_INITIAL_RESPONSE`
 * for /api/suggest and 202 for /api/telemetry/events. Override on a per-test
 * basis with `setFetchResponse(...)`.
 *
 * Simpler than MSW for the controller's needs (no streaming, no headers
 * introspection). If component tests later need richer fixtures, we can swap
 * in MSW without changing the controller tests.
 */
export interface CapturedRequest {
  url: string;
  body: unknown;
}

export interface FetchStub {
  fetchSpy: jest.Mock;
  /** Captured /api/suggest request bodies in arrival order. */
  requests: CapturedRequest[];
  setFetchResponse: (response: AutocompleteResponse) => void;
  setFetchError: (status: number, body?: unknown) => void;
  /**
   * Replace the request handler with a custom one. Handler receives the parsed
   * request body and returns the AutocompleteResponse to send back. Useful
   * for tests that need different responses based on the request shape.
   */
  setFetchHandler: (handler: (body: unknown) => AutocompleteResponse) => void;
}

export function installFetchStub(): FetchStub {
  const fetchSpy = jest.fn();
  const requests: CapturedRequest[] = [];

  const recordIfSuggest = (url: string, init?: RequestInit): void => {
    if (!url.includes("/api/suggest")) return;
    let body: unknown = null;
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    requests.push({ url, body });
  };

  const setFetchResponse = (response: AutocompleteResponse): void => {
    fetchSpy.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/telemetry/events")) {
        return Promise.resolve({ ok: true, status: 202, json: async () => ({}) });
      }
      recordIfSuggest(url, init);
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => response,
      });
    });
  };

  const setFetchError = (status: number, body: unknown = {}): void => {
    fetchSpy.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/telemetry/events")) {
        return Promise.resolve({ ok: true, status: 202, json: async () => ({}) });
      }
      recordIfSuggest(url, init);
      return Promise.resolve({
        ok: false,
        status,
        json: async () => body,
        text: async () => JSON.stringify(body),
      });
    });
  };

  const setFetchHandler = (handler: (body: unknown) => AutocompleteResponse): void => {
    fetchSpy.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("/api/telemetry/events")) {
        return Promise.resolve({ ok: true, status: 202, json: async () => ({}) });
      }
      recordIfSuggest(url, init);
      let parsed: unknown = null;
      if (init?.body && typeof init.body === "string") {
        try {
          parsed = JSON.parse(init.body);
        } catch {
          parsed = init.body;
        }
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => handler(parsed),
      });
    });
  };

  setFetchResponse(MOCK_INITIAL_RESPONSE);
  (globalThis as { fetch: typeof fetch }).fetch = fetchSpy as unknown as typeof fetch;

  return { fetchSpy, requests, setFetchResponse, setFetchError, setFetchHandler };
}
