import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";

const TWO_PILL_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
        ],
      },
      {
        parameter: "goal",
        text: "goal",
        required: true,
        options: [{ text: "increase signups", is_tappable: true, kind: null }],
      },
    ],
  },
  meta: { request_id: "r-1", request_at: "2026-03-03T12:00:00Z", funnel_telemetry: true },
};

const FLAG_OFF_RESPONSE: AutocompleteResponse = {
  ...TWO_PILL_RESPONSE,
  meta: { request_id: "r-1", request_at: "2026-03-03T12:00:00Z" },
};

interface TelemetryCall {
  source: string;
  type: string;
  query_data: Record<string, unknown>;
  session_id: string;
  visitor_id?: string;
  request_id?: string;
  language?: string;
}

function captureTelemetry(): TelemetryCall[] {
  const calls: TelemetryCall[] = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () =>
      HttpResponse.json(TWO_PILL_RESPONSE),
    ),
    http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
      calls.push((await request.json()) as TelemetryCall);
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return calls;
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("telemetry firing from core AIAutocomplete", () => {
  it("fires a pill event when setActivePill is called", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(2),
    );

    instance.setActivePill(1);

    await vi.waitFor(() => expect(calls.some((c) => c.type === "pill")).toBe(true));
    const pill = calls.find((c) => c.type === "pill");
    expect(pill?.query_data).toEqual({
      raw_query: "",
      selected_pill: "goal",
      other_pills: ["type"],
    });

    instance.destroy();
  });

  it("leaves the All row out of an option event's other options", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
      allOption: true,
    });
    // Past the starting state, so the answer leads with All
    instance.setValue("shoes ");
    await vi.waitFor(() => expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true));

    const email = instance.getState().filteredOptions.find((o) => o.text === "email");
    // biome-ignore lint/style/noNonNullAssertion: the response's question offers email
    instance.selectOption(email!);

    await vi.waitFor(() => expect(calls.some((c) => c.type === "option")).toBe(true));
    const option = calls.find((c) => c.type === "option");
    expect(option?.query_data.other_options).toEqual(["automation"]);

    instance.destroy();
  });

  it("fires an option event when selectOption is called", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

    const [first] = instance.getState().filteredOptions;
    instance.selectOption(first);

    await vi.waitFor(() => expect(calls.some((c) => c.type === "option")).toBe(true));
    const option = calls.find((c) => c.type === "option");
    expect(option?.query_data).toEqual({
      raw_query: "",
      selected_option: "email",
      other_options: ["automation"],
      // Funnel fields: this response has funnel_telemetry on.
      key: "task",
      position: 1,
      chip_origin: "tap",
    });

    instance.destroy();
  });

  it("fires an option event when the server response triggers an auto-match", async () => {
    const calls: TelemetryCall[] = [];
    let requestCount = 0;

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        requestCount++;
        const body = (await request.json()) as { data: { raw_query: string } };
        const raw = body.data.raw_query;
        // Second request: server reports an in_progress segment that exactly
        // matches one of the options, triggering the auto-match path.
        if (raw.length > 0) {
          return HttpResponse.json({
            data: {
              raw_query: raw,
              input: [{ parameter: "task", text: "email", state: "in_progress" }],
              suggestions: [
                {
                  parameter: "task",
                  text: "type",
                  required: true,
                  options: [
                    { text: "email", is_tappable: true, kind: "email" },
                    { text: "automation", is_tappable: true, kind: "automation" },
                  ],
                },
              ],
            },
            meta: { request_id: "r-2", request_at: "2026-03-03T12:00:00Z" },
          } satisfies AutocompleteResponse);
        }
        return HttpResponse.json(TWO_PILL_RESPONSE);
      }),
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
        calls.push((await request.json()) as TelemetryCall);
        return new HttpResponse(null, { status: 202 });
      }),
    );

    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() => expect(requestCount).toBe(1));

    // Type text matching an existing option
    instance.handleTextChange("email");

    await vi.waitFor(() => expect(requestCount).toBe(2));
    await vi.waitFor(() =>
      expect(
        calls.some((c) => c.type === "option" && c.query_data.selected_option === "email"),
      ).toBe(true),
    );

    const option = calls.find(
      (c) => c.type === "option" && c.query_data.selected_option === "email",
    );
    expect(option?.query_data).toMatchObject({
      selected_option: "email",
      other_options: ["automation"],
      // The first response turned funnel telemetry on, so the pill and the
      // option's place come along.
      key: "task",
      position: 1,
      chip_origin: "typed",
    });

    instance.destroy();
  });

  it("source defaults to full-sdk for renderMode 'full'", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "full",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(1),
    );
    instance.setActivePill(0);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].source).toBe("full-sdk");

    instance.destroy();
  });

  it("source defaults to headless-sdk for renderMode 'dropdown'", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "dropdown",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(1),
    );
    instance.setActivePill(0);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].source).toBe("headless-sdk");

    instance.destroy();
  });

  it("source defaults to headless-sdk for renderMode 'headless'", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(1),
    );
    instance.setActivePill(0);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].source).toBe("headless-sdk");

    instance.destroy();
  });

  it("explicit opts.source overrides the renderMode-derived default", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      source: "full-sdk",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(1),
    );
    instance.setActivePill(0);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].source).toBe("full-sdk");

    instance.destroy();
  });

  it("uses the same session_id for events within one session and a new one after reset()", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(2),
    );

    instance.setActivePill(0);
    instance.setActivePill(1);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
    const session1 = calls[0].session_id;
    expect(calls[1].session_id).toBe(session1);

    instance.reset();
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(1),
    );
    instance.setActivePill(0);

    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(3));
    expect(calls[calls.length - 1].session_id).not.toBe(session1);

    instance.destroy();
  });

  describe("funnel events", () => {
    const VISITOR_ID = "6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d";

    function captureWithRequestIds(): {
      calls: TelemetryCall[];
      requestIds: string[];
      keepalives: boolean[];
    } {
      const calls: TelemetryCall[] = [];
      const requestIds: string[] = [];
      const keepalives: boolean[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          const body = (await request.json()) as { meta: { request_id: string } };
          requestIds.push(body.meta.request_id);
          return HttpResponse.json(TWO_PILL_RESPONSE);
        }),
        http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
          keepalives.push(request.keepalive);
          calls.push((await request.json()) as TelemetryCall);
          return new HttpResponse(null, { status: 202 });
        }),
      );
      return { calls, requestIds, keepalives };
    }

    it("sends an impression of the pills and options in display order, tied to the response", async () => {
      const { calls, requestIds } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        visitorId: VISITOR_ID,
      });

      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));
      const impression = calls.find((c) => c.type === "impression");
      expect(impression?.query_data).toEqual({
        query: "",
        pills: [
          { key: "task", options: ["email", "automation"] },
          { key: "goal", options: ["increase signups"] },
        ],
        product_ids: [],
      });
      expect(impression?.request_id).toBe(requestIds[0]);
      expect(impression?.visitor_id).toBe(VISITOR_ID);

      instance.destroy();
    });

    it("does not resend an impression when a response shows the same thing again", async () => {
      const { calls, requestIds } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

      instance.handleTextChange("send");
      await vi.waitFor(() => expect(requestIds).toHaveLength(2));
      // Let the second response land before counting.
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

      expect(calls.filter((c) => c.type === "impression")).toHaveLength(1);
      instance.destroy();
    });

    it("sends search_started once per session, and again after reset()", async () => {
      const { calls } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });

      instance.handleTextChange("s");
      instance.handleTextChange("se");
      instance.handleTextChange("");
      instance.handleTextChange("s");
      await vi.waitFor(() => expect(calls.some((c) => c.type === "search_started")).toBe(true));
      expect(calls.filter((c) => c.type === "search_started")).toHaveLength(1);

      instance.reset();
      instance.handleTextChange("t");
      await vi.waitFor(() =>
        expect(calls.filter((c) => c.type === "search_started")).toHaveLength(2),
      );
      const [first, second] = calls.filter((c) => c.type === "search_started");
      expect(first.session_id).not.toBe(second.session_id);

      instance.destroy();
    });

    it("names the pill an option answered and where the option sat", async () => {
      const { calls } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

      instance.selectOption(instance.getState().filteredOptions[1]);

      await vi.waitFor(() => expect(calls.some((c) => c.type === "option")).toBe(true));
      expect(calls.find((c) => c.type === "option")?.query_data).toMatchObject({
        selected_option: "automation",
        key: "task",
        position: 2,
      });
      instance.destroy();
    });

    it("does not count text the consumer fills in as the shopper starting a search", async () => {
      const { calls, requestIds } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

      // A query carried over from the previous page: fetched like typing...
      instance.prefillText("linen shirts");
      await vi.waitFor(() => expect(requestIds).toHaveLength(2));
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
      // ...and a controlled value pushed in.
      instance.setValue("");
      instance.setValue("wool coats");
      await new Promise((r) => setTimeout(r, 50));
      expect(calls.filter((c) => c.type === "search_started")).toHaveLength(0);

      // The shopper typing is still a start.
      instance.setValue("");
      instance.handleTextChange("s");
      await vi.waitFor(() =>
        expect(calls.filter((c) => c.type === "search_started")).toHaveLength(1),
      );
      instance.destroy();
    });

    it("does not count a prefill or value set from inside a listener, or through update()", async () => {
      const { calls, requestIds } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

      // A host that seeds the field once the first state arrives: the write
      // is delivered after prefillText returns.
      let seeded = false;
      const unsubscribe = instance.subscribe(() => {
        if (seeded) return;
        seeded = true;
        instance.prefillText("linen shirts");
      });
      instance.setActivePill(0);
      await vi.waitFor(() => expect(requestIds.length).toBeGreaterThanOrEqual(2));
      unsubscribe();
      instance.setValue("");
      instance.update({ value: "wool coats" });
      await new Promise((r) => setTimeout(r, 50));

      expect(instance.getState().text).toBe("wool coats");
      expect(calls.filter((c) => c.type === "search_started")).toHaveLength(0);
      instance.destroy();
    });

    it("counts picking an option into an empty field as a start", async () => {
      const { calls } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

      instance.selectOption(instance.getState().filteredOptions[0]);

      await vi.waitFor(() =>
        expect(calls.filter((c) => c.type === "search_started")).toHaveLength(1),
      );
      instance.destroy();
    });

    it("ranks an option by the server's list, whatever the shopper filtered", async () => {
      const { calls } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

      // Typing filters the list down to "automation", first on screen.
      instance.handleTextChange("aut");
      await vi.waitFor(() =>
        expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["automation"]),
      );
      instance.selectOption(instance.getState().filteredOptions[0]);

      await vi.waitFor(() => expect(calls.some((c) => c.type === "option")).toBe(true));
      // Second in the server's list, as the impression reported it.
      expect(calls.find((c) => c.type === "option")?.query_data).toMatchObject({
        selected_option: "automation",
        key: "task",
        position: 2,
      });
      instance.destroy();
    });

    it("sends a product_click with the product and the response it came from", async () => {
      const { calls, requestIds, keepalives } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(requestIds).toHaveLength(1));
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

      instance.selectProduct({ id: "p-9", title: "Linen shirt" });

      await vi.waitFor(() => expect(calls.some((c) => c.type === "product_click")).toBe(true));
      const click = calls.find((c) => c.type === "product_click");
      // Not one of the cards on screen, so there is no position to report.
      expect(click?.query_data).toEqual({ query: "", product_id: "p-9", position: null });
      expect(click?.request_id).toBe(requestIds[0]);
      // With the flag on, every event rides keepalive so a navigation cannot drop it.
      expect(keepalives.length).toBeGreaterThan(0);
      expect(keepalives.every(Boolean)).toBe(true);

      instance.destroy();
    });

    it("hands the product to onProductAddToCart and sends no event of its own", async () => {
      const { calls, requestIds } = captureWithRequestIds();
      const added: string[] = [];
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        onProductAddToCart: (product) => {
          added.push(product.id);
          return Promise.resolve();
        },
      });
      await vi.waitFor(() => expect(requestIds).toHaveLength(1));
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
      const before = calls.length;

      expect(instance.hasProductAddToCart()).toBe(true);
      await instance.addProductToCart({ id: "p-9", title: "Linen shirt" });

      expect(added).toEqual(["p-9"]);
      // The store's own analytics see the cart add; the SDK records nothing for it.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(calls.slice(before).map((c) => c.type)).toEqual([]);

      instance.destroy();
    });

    it("rejects with the handler's error, and does nothing without a handler", async () => {
      const failing = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        onProductAddToCart: () => Promise.reject(new Error("422")),
      });
      await expect(failing.addProductToCart({ id: "p", title: "P" })).rejects.toThrow("422");
      failing.destroy();

      const bare = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      expect(bare.hasProductAddToCart()).toBe(false);
      await expect(bare.addProductToCart({ id: "p", title: "P" })).resolves.toBeUndefined();
      bare.destroy();
    });

    it("reports filled pills as key and value, leaving skipped params out", async () => {
      const { calls } = captureWithRequestIds();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));

      instance.recordSubmit({
        query: "email for increase signups",
        raw_query: "{{TASK_1}} for {{GOAL_1}}",
        completed_params: [
          { placeholder: "{{TASK_1}}", parameter: "task", text: "email", kind: "email" },
          { placeholder: "{{GOAL_1}}", parameter: "goal", text: "increase signups", kind: null },
          { placeholder: "", parameter: "audience", text: "skipped", kind: null },
        ],
        identified_params: [],
        is_ready: true,
      });

      await vi.waitFor(() => expect(calls.some((c) => c.type === "submit")).toBe(true));
      expect(calls.find((c) => c.type === "submit")?.query_data).toEqual({
        query: "email for increase signups",
        completed_pills: [
          { key: "task", value: "email" },
          { key: "goal", value: "increase signups" },
        ],
      });

      instance.destroy();
    });

    it("sends a submit with the query the consumer receives", async () => {
      const { calls } = captureWithRequestIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit: () => {},
      });
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
      // Typed, so it is also the session's search_started.
      instance.handleTextChange("send a note");
      await vi.waitFor(() => expect(calls.some((c) => c.type === "search_started")).toBe(true));
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

      await vi.waitFor(() => expect(calls.some((c) => c.type === "submit")).toBe(true));
      const submit = calls.find((c) => c.type === "submit");
      expect(submit?.query_data).toEqual({ query: "send a note", completed_pills: [] });
      // Sent before Tier 1's auto-reset rotates the session.
      const started = calls.find((c) => c.type === "search_started");
      expect(submit?.session_id).toBe(started?.session_id);

      instance.destroy();
      el.remove();
    });

    it("adds the catalog's origin id to a product_click on a server-matched card", async () => {
      const calls: TelemetryCall[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json({
            ...TWO_PILL_RESPONSE,
            data: {
              ...TWO_PILL_RESPONSE.data,
              custom_fields: {
                items: {
                  total: 1,
                  matched: [
                    {
                      source_id: "src-1",
                      origin_id: "gid://shopify/Product/42",
                      title: "Linen shirt",
                      handle: "linen-shirt",
                    },
                  ],
                },
              },
            },
          }),
        ),
        http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
          calls.push((await request.json()) as TelemetryCall);
          return new HttpResponse(null, { status: 202 });
        }),
      );
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });
      await vi.waitFor(() => expect(instance.getState().products).toHaveLength(1));

      instance.selectProduct(instance.getState().products[0]);

      await vi.waitFor(() => expect(calls.some((c) => c.type === "product_click")).toBe(true));
      expect(calls.find((c) => c.type === "product_click")?.query_data).toEqual({
        query: "",
        product_id: "src-1",
        origin_id: "gid://shopify/Product/42",
        position: 1,
      });
      instance.destroy();
    });

    it("sends no funnel events, and pill / option without ids, while the flag is off", async () => {
      const calls: TelemetryCall[] = [];
      const keepalives: boolean[] = [];
      const visitorId = vi.fn(() => VISITOR_ID);
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(FLAG_OFF_RESPONSE),
        ),
        http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
          keepalives.push(request.keepalive);
          calls.push((await request.json()) as TelemetryCall);
          return new HttpResponse(null, { status: 202 });
        }),
      );
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        visitorId,
      });
      await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

      instance.selectOption(instance.getState().filteredOptions[0]);
      instance.handleTextChange("send a note");
      instance.selectProduct({ id: "p-9", title: "Linen shirt" });

      await vi.waitFor(() => expect(calls.some((c) => c.type === "option")).toBe(true));
      // Let any funnel event that slipped through land before checking.
      await new Promise((r) => setTimeout(r, 50));
      expect(calls.map((c) => c.type)).toEqual(["option"]);
      // Exactly the pre-funnel payload: no pill key or position either.
      expect(calls[0].query_data).toEqual({
        raw_query: "",
        selected_option: "email",
        other_options: ["automation"],
      });
      expect(calls[0]).not.toHaveProperty("visitor_id");
      expect(calls[0]).not.toHaveProperty("request_id");
      // The request itself is the pre-funnel one: no keepalive either.
      expect(keepalives).toEqual([false]);
      // A lazy visitor id is never asked for, so the host creates no cookie.
      expect(visitorId).not.toHaveBeenCalled();
      instance.destroy();
    });

    it("holds a search_started typed before the first response, and sends it once the flag is on", async () => {
      const calls: TelemetryCall[] = [];
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => {
        release = r;
      });
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
          await gate;
          return HttpResponse.json(TWO_PILL_RESPONSE);
        }),
        http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
          calls.push((await request.json()) as TelemetryCall);
          return new HttpResponse(null, { status: 202 });
        }),
      );
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });

      instance.handleTextChange("s");
      await new Promise((r) => setTimeout(r, 50));
      expect(calls).toHaveLength(0);

      release();
      await vi.waitFor(() =>
        expect(calls.filter((c) => c.type === "search_started")).toHaveLength(1),
      );
      instance.destroy();
    });

    it("calls a lazy visitorId only once the flag is on", async () => {
      const { calls } = captureWithRequestIds();
      const visitorId = vi.fn(() => VISITOR_ID);
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        visitorId,
      });
      await vi.waitFor(() => expect(calls.some((c) => c.type === "impression")).toBe(true));
      expect(calls.find((c) => c.type === "impression")?.visitor_id).toBe(VISITOR_ID);
      expect(visitorId).toHaveBeenCalled();
      instance.destroy();
    });
  });
});

describe("telemetry language", () => {
  async function firstPillEvent(language?: string): Promise<TelemetryCall | undefined> {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
      ...(language !== undefined && { language }),
    });
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(2),
    );
    instance.setActivePill(1);
    await vi.waitFor(() => expect(calls.some((c) => c.type === "pill")).toBe(true));
    instance.destroy();
    return calls.find((c) => c.type === "pill");
  }

  it("sends the configured language with each event", async () => {
    expect((await firstPillEvent("es-MX"))?.language).toBe("es-MX");
  });

  it("sends the browser language when the option is not set, as /suggest does", async () => {
    expect((await firstPillEvent())?.language).toBe(navigator.language);
  });

  it("sends the language a later update() sets", async () => {
    const calls = captureTelemetry();
    const instance = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions.length).toBeGreaterThanOrEqual(2),
    );
    instance.update({ language: "es" });
    instance.setActivePill(1);
    await vi.waitFor(() => expect(calls.some((c) => c.type === "pill")).toBe(true));
    expect(calls.find((c) => c.type === "pill")?.language).toBe("es");
    instance.destroy();
  });
});

describe("impression while visible (meta.visible_impression)", () => {
  const VISIBLE_RESPONSE: AutocompleteResponse = {
    ...TWO_PILL_RESPONSE,
    meta: { ...TWO_PILL_RESPONSE.meta, visible_impression: true },
  };
  const ONE_PILL_RESPONSE: AutocompleteResponse = {
    data: { ...TWO_PILL_RESPONSE.data, suggestions: TWO_PILL_RESPONSE.data.suggestions.slice(1) },
    meta: VISIBLE_RESPONSE.meta,
  };

  function capture(responses: AutocompleteResponse[]) {
    const calls: TelemetryCall[] = [];
    const requestIds: string[] = [];
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { meta: { request_id: string } };
        requestIds.push(body.meta.request_id);
        return HttpResponse.json(responses[Math.min(requestIds.length, responses.length) - 1]);
      }),
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
        calls.push((await request.json()) as TelemetryCall);
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const impressions = () => calls.filter((c) => c.type === "impression");
    return { calls, requestIds, impressions };
  }

  function mount() {
    return new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });
  }

  async function settled(instance: AIAutocomplete, requestIds: string[], n: number) {
    await vi.waitFor(() => expect(requestIds).toHaveLength(n));
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    // Let telemetry sends and a deferred open-time impression run.
    await new Promise((r) => setTimeout(r, 0));
  }

  it("sends none on mount, while the dropdown is closed", async () => {
    // Given a widget mounted and never focused
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE]);
    const instance = mount();

    // When the starting state lands
    await settled(instance, requestIds, 1);

    // Then nothing was on screen, so nothing was sent
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(impressions()).toHaveLength(0);
    instance.destroy();
  });

  it("sends one when the dropdown opens, with what it shows and the response that put it there", async () => {
    // Given the starting state landed while closed
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE]);
    const instance = mount();
    await settled(instance, requestIds, 1);

    // When the visitor focuses the input and the dropdown opens
    instance.setFocused(true);
    await vi.waitFor(() => expect(impressions()).toHaveLength(1));

    // Then the impression is what opened, tied to that response
    expect(impressions()[0].query_data).toEqual({
      query: "",
      pills: [
        { key: "task", options: ["email", "automation"] },
        { key: "goal", options: ["increase signups"] },
      ],
      product_ids: [],
    });
    expect(impressions()[0].request_id).toBe(requestIds[0]);
    instance.destroy();
  });

  it("sends one for each response that changes what the open dropdown shows", async () => {
    // Given an open dropdown that already sent its impression
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE, ONE_PILL_RESPONSE]);
    const instance = mount();
    await settled(instance, requestIds, 1);
    instance.setFocused(true);
    await vi.waitFor(() => expect(impressions()).toHaveLength(1));

    // When typing brings a response with other pills
    instance.handleTextChange("send");
    await settled(instance, requestIds, 2);

    // Then that response is a second impression, tied to it
    expect(impressions()).toHaveLength(2);
    expect(impressions()[1].query_data.pills).toEqual([
      { key: "goal", options: ["increase signups"] },
    ]);
    expect(impressions()[1].request_id).toBe(requestIds[1]);
    instance.destroy();
  });

  it("sends none for a response that lands while closed, and one when it is opened again", async () => {
    // Given a dropdown that was opened and then closed
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE, ONE_PILL_RESPONSE]);
    const instance = mount();
    await settled(instance, requestIds, 1);
    instance.setFocused(true);
    await vi.waitFor(() => expect(impressions()).toHaveLength(1));
    instance.setFocused(false);

    // When a response lands while it is closed
    instance.handleTextChange("send");
    await settled(instance, requestIds, 2);

    // Then nothing is sent until it opens again
    expect(impressions()).toHaveLength(1);
    instance.setFocused(true);
    await vi.waitFor(() => expect(impressions()).toHaveLength(2));
    expect(impressions()[1].query_data.pills).toEqual([
      { key: "goal", options: ["increase signups"] },
    ]);
    instance.destroy();
  });

  it("sends again when the same dropdown is closed and reopened", async () => {
    // Given an open dropdown that sent its impression
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE]);
    const instance = mount();
    await settled(instance, requestIds, 1);
    instance.setFocused(true);
    await vi.waitFor(() => expect(impressions()).toHaveLength(1));

    // When it closes and opens again on the same content
    instance.setFocused(false);
    instance.setFocused(true);

    // Then the second showing is its own impression
    await vi.waitFor(() => expect(impressions()).toHaveLength(2));
    instance.destroy();
  });

  it("sends none after reset(), until the dropdown opens", async () => {
    // Given a visitor whose dropdown is closed after a search
    const { requestIds, impressions } = capture([VISIBLE_RESPONSE]);
    const instance = mount();
    await settled(instance, requestIds, 1);

    // When the widget resets and fetches the starting state again
    instance.reset();
    await settled(instance, requestIds, 2);

    // Then no impression was sent
    expect(impressions()).toHaveLength(0);
    instance.destroy();
  });
});
