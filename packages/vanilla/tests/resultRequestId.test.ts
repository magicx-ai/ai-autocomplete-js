import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteRequest, AutocompleteResult } from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

interface PendingRequest {
  body: AutocompleteRequest;
  signal: AbortSignal;
  release: () => void;
  returned: boolean;
}

const instances: AIAutocomplete[] = [];
const pending: PendingRequest[] = [];
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  for (const request of pending.splice(0)) request.release();
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => server.close());

async function mount() {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const captured = { body, signal: request.signal, release, returned: false };
      pending.push(captured);
      await gate;
      captured.returned = true;
      return HttpResponse.json({
        data: { raw_query: body.data.raw_query, input: [], suggestions: [] },
        // The getter must identify the outgoing request, not this response id.
        meta: { request_id: "unrelated-response-id", request_at: "2026-10-26T00:00:00Z" },
      });
    }),
  );
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
  });
  instances.push(instance);
  const results: AutocompleteResult[] = [];
  const snapshots: (string | null)[] = [];
  instance.on("result", (result) => {
    results.push(result);
    snapshots.push(instance.getRequestId());
  });
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  return { instance, results, snapshots };
}

async function apply(
  index: number,
  instance: AIAutocomplete,
  results: AutocompleteResult[],
  count: number,
) {
  pending[index].release();
  await vi.waitFor(() => {
    expect(results).toHaveLength(count);
    expect(instance.getState().isLoading).toBe(false);
    expect(instance.getResult()).not.toHaveProperty("request_id");
    for (const result of results) expect(result).not.toHaveProperty("request_id");
  });
}

describe("result request attribution", () => {
  it("returns null before any suggest response is applied", async () => {
    const { instance, results } = await mount();
    expect(instance.getState().isLoading).toBe(true);
    expect(results).toEqual([]);
    expect(instance.getRequestId()).toBeNull();
    expect(instance.getResult()).not.toHaveProperty("request_id");
  });

  it("returns the latest applied request id while preserving result payloads", async () => {
    const { instance, results, snapshots } = await mount();
    const firstId = pending[0].body.meta.request_id;
    expect(firstId).toEqual(expect.any(String));
    expect(firstId.length).toBeGreaterThan(0);
    await apply(0, instance, results, 1);
    expect(instance.getRequestId()).toBe(firstId);
    expect(results[0]).not.toHaveProperty("request_id");
    expect(snapshots[0]).toBe(firstId);

    instance.handleTextChange("winter boots");
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    const secondId = pending[1].body.meta.request_id;
    expect(secondId).not.toBe(firstId);
    // A pending request must not replace the last applied response's id.
    expect(instance.getRequestId()).toBe(firstId);
    await apply(1, instance, results, 2);
    expect(instance.getRequestId()).toBe(secondId);
    expect(results[1]).not.toHaveProperty("request_id");
    expect(snapshots[1]).toBe(secondId);
    expect(results[0]).not.toHaveProperty("request_id");
  });

  it("returns null after reset clears the applied request", async () => {
    const { instance, results } = await mount();
    await apply(0, instance, results, 1);
    expect(instance.getRequestId()).toBe(pending[0].body.meta.request_id);
    instance.reset();
    expect(instance.getRequestId()).toBeNull();
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(instance.getRequestId()).toBeNull();
    expect(instance.getResult()).not.toHaveProperty("request_id");
  });

  it("never exposes a superseded request id, even when its response returns last", async () => {
    const { instance, results, snapshots } = await mount();
    await apply(0, instance, results, 1);
    const firstId = pending[0].body.meta.request_id;
    instance.handleTextChange("boots");
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    const superseded = pending[1];
    expect(instance.getRequestId()).toBe(firstId);

    instance.handleTextChange("winter hiking boots");
    await vi.waitFor(() => expect(pending).toHaveLength(3));
    await vi.waitFor(() => expect(superseded.signal.aborted).toBe(true));
    const latestId = pending[2].body.meta.request_id;
    expect(new Set(pending.map(({ body }) => body.meta.request_id)).size).toBe(3);
    expect(instance.getRequestId()).toBe(firstId);
    await apply(2, instance, results, 2);
    expect(instance.getRequestId()).toBe(latestId);

    superseded.release();
    await vi.waitFor(() => expect(superseded.returned).toBe(true));
    // Allow the late response and both debounce windows to finish.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(results).toHaveLength(2);
    expect(instance.getRequestId()).toBe(latestId);
    expect(snapshots).toEqual([firstId, latestId]);
    expect(snapshots).not.toContain(superseded.body.meta.request_id);
  });
});
