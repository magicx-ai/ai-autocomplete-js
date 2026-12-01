import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, LAST_SEARCH_KEY } from "../src/AIAutocomplete";
import type { AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function response(searchIds: boolean): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions: [
        {
          parameter: "task",
          text: "type",
          required: true,
          options: [
            { text: "email", is_tappable: true, kind: null },
            { text: "sms", is_tappable: true, kind: null },
          ],
        },
      ],
    },
    meta: {
      request_id: "r-1",
      request_at: "2026-03-03T12:00:00Z",
      funnel_telemetry: true,
      ...(searchIds && { search_ids: true }),
    },
  };
}

interface Sent {
  events: Array<{ type: string; session_id: string; search_id?: string }>;
  requests: Array<{ meta: { session_id: string; search_id?: string } }>;
}

function capture(searchIds = true): Sent {
  const sent: Sent = { events: [], requests: [] };
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      sent.requests.push((await request.json()) as Sent["requests"][number]);
      return HttpResponse.json(response(searchIds));
    }),
    http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
      sent.events.push((await request.json()) as Sent["events"][number]);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return sent;
}

const instances: AIAutocomplete[] = [];
function mount() {
  const instance = new AIAutocomplete(document.createElement("div"), {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
    resetOnSubmit: false,
  });
  instances.push(instance);
  return instance;
}

const lastSearch = () => {
  const raw = sessionStorage.getItem(LAST_SEARCH_KEY);
  return raw ? (JSON.parse(raw) as { id: string; at: number }) : null;
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  for (const i of instances.splice(0)) i.destroy();
  server.resetHandlers();
});
afterAll(() => server.close());

describe("search_id", () => {
  it("rides on requests and events once the server asks for it, and is kept for the tab", async () => {
    const sent = capture();
    const instance = mount();
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));

    // The first request goes before the server has said anything.
    expect(sent.requests[0].meta).not.toHaveProperty("search_id");
    const id = instance.getSearchId();
    expect(id).toMatch(UUID_V4);
    expect(id).not.toBe(sent.events[0].session_id);
    expect(sent.events.find((e) => e.type === "impression")?.search_id).toBe(id);
    // Not kept until the search is handed off.
    expect(lastSearch()).toBeNull();

    instance.handleTextChange("se");
    await vi.waitFor(() => expect(sent.requests.length).toBeGreaterThan(1));
    expect(sent.requests.at(-1)?.meta.search_id).toBe(id);
  });

  it("is never sent, read or kept while the server does not ask for it", async () => {
    const sent = capture(false);
    const instance = mount();
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));
    instance.handleTextChange("se");
    await vi.waitFor(() => expect(sent.requests.length).toBeGreaterThan(1));

    expect(instance.getSearchId()).toBeUndefined();
    for (const r of sent.requests) expect(r.meta).not.toHaveProperty("search_id");
    for (const e of sent.events) expect(e).not.toHaveProperty("search_id");
    expect(lastSearch()).toBeNull();
  });

  it("starts a new search with the shopper's next input after a submit, not before", async () => {
    const sent = capture();
    const instance = mount();
    instance.on("submit", () => {});
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));
    const first = instance.getSearchId();

    instance.recordSubmit({ query: "email", completed_params: [] } as never);
    // The handoff itself, and anything sent before the next input, is the first search.
    expect(instance.getSearchId()).toBe(first);
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "submit")).toBe(true));
    expect(sent.events.find((e) => e.type === "submit")?.search_id).toBe(first);
    expect(lastSearch()?.id).toBe(first);

    instance.handleTextChange("sms");
    const second = instance.getSearchId();
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
    // The session is unchanged: only reset() rotates it.
    const sessions = new Set(sent.events.map((e) => e.session_id));
    expect(sessions.size).toBe(1);
  });

  it("starts a new search on reset(), with the session", async () => {
    const sent = capture();
    const instance = mount();
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));
    const first = instance.getSearchId();

    instance.reset();
    expect(instance.getSearchId()).not.toBe(first);
  });

  it("keeps the search through a product pick until the next input", async () => {
    const sent = capture();
    const instance = mount();
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));
    const first = instance.getSearchId();

    instance.selectProduct({ id: "p-1", title: "Shirt" });
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "product_click")).toBe(true));
    expect(sent.events.find((e) => e.type === "product_click")?.search_id).toBe(first);
    expect(instance.getSearchId()).toBe(first);

    instance.selectOption(instance.getState().filteredOptions[0]);
    expect(instance.getSearchId()).not.toBe(first);
  });

  it("starts a new search when a question is skipped after a handoff", async () => {
    const sent = capture();
    const instance = mount();
    await vi.waitFor(() => expect(sent.events.some((e) => e.type === "impression")).toBe(true));
    const first = instance.getSearchId();

    instance.recordSubmit({ query: "email", completed_params: [] } as never);
    instance.skipActivePill();
    expect(instance.getSearchId()).not.toBe(first);
  });

  it("keeps the search a pick handed off, not the one a second widget draws later", async () => {
    const sent = capture();
    const hero = mount();
    const header = mount();
    await vi.waitFor(() =>
      expect(sent.events.filter((e) => e.type === "impression").length).toBe(2),
    );

    hero.selectProduct({ id: "p-1", title: "Shirt" });
    const picked = hero.getSearchId();
    header.handleTextChange("se");
    await vi.waitFor(() => expect(sent.requests.length).toBeGreaterThan(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(lastSearch()?.id).toBe(picked);
  });
});
