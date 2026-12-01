import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete, type AIAutocompleteOptions } from "../src/AIAutocomplete";
import type { AutocompleteResponse, InputItem, Suggestion } from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const DESTINATION: Suggestion = {
  parameter: "Hotel destination",
  text: "Hotel destination",
  required: false,
  options: ["Portland", "Porto"].map((text) => ({ text, is_tappable: true, kind: null })),
};

const PORT_WAITING: InputItem = {
  parameter: "Hotel destination",
  text: "Port",
  state: "need_confirmation",
  source: "identified",
};

interface RequestBody {
  data: { raw_query: string; identified_params?: { parameter: string; text: string }[] };
}

function respond(input: InputItem[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input, suggestions: [DESTINATION] },
    meta: { request_id: "req", request_at: "2026-11-16T12:00:00Z" },
  };
}

function serve(input: Record<string, InputItem[]>): RequestBody[] {
  const bodies: RequestBody[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as RequestBody;
      bodies.push(body);
      return HttpResponse.json(respond(input[body.data.raw_query] ?? []));
    }),
  );
  return bodies;
}

function create() {
  const options = {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
  } as AIAutocompleteOptions;
  return new AIAutocomplete(document.createElement("div"), options);
}

async function answered(instance: AIAutocomplete, bodies: RequestBody[], rawQuery: string) {
  await vi.waitFor(() => expect(bodies.map((body) => body.data.raw_query)).toContain(rawQuery));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

const identifiedTexts = (instance: AIAutocomplete) =>
  instance.getState().identifiedParams.map((param) => `${param.parameter}:${param.text}`);

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("a value waiting for confirmation", () => {
  it("shows no pill and is not echoed back", async () => {
    const bodies = serve({ "Hotel near Port ": [PORT_WAITING] });
    const instance = create();
    await answered(instance, bodies, "");

    instance.handleTextChange("Hotel near Port ");
    await answered(instance, bodies, "Hotel near Port ");
    expect(instance.getState().identifiedParams).toEqual([]);

    // Tapping an option sends the next request at once.
    instance.selectOption(DESTINATION.options[0]);
    await vi.waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2].data.identified_params ?? []).toEqual([]);

    instance.destroy();
  });

  it("joins the submitted result when the text has not changed", async () => {
    const bodies = serve({ "Hotel near Port ": [PORT_WAITING] });
    const instance = create();
    await answered(instance, bodies, "");

    instance.handleTextChange("Hotel near Port ");
    await answered(instance, bodies, "Hotel near Port ");
    instance.prepareSubmit();

    expect(identifiedTexts(instance)).toEqual(["Hotel destination:Port"]);
    expect(instance.getResult().identified_params).toEqual([
      { parameter: "Hotel destination", text: "Port" },
    ]);

    instance.destroy();
  });

  it("is not kept from an answer to text the user typed past while it was in flight", async () => {
    const bodies: RequestBody[] = [];
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as RequestBody;
        bodies.push(body);
        if (body.data.raw_query !== "Hotel near Port ") return HttpResponse.json(respond([]));
        await released;
        return HttpResponse.json(respond([PORT_WAITING]));
      }),
    );
    const instance = create();
    await answered(instance, bodies, "");

    instance.handleTextChange("Hotel near Port ");
    await vi.waitFor(() =>
      expect(bodies.map((body) => body.data.raw_query)).toContain("Hotel near Port "),
    );
    instance.handleTextChange("Hotel near Port l");
    release();
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    instance.prepareSubmit();

    expect(instance.getState().identifiedParams).toEqual([]);

    instance.destroy();
  });

  it("does not carry over a reset, even when the new session's requests fail", async () => {
    const bodies = serve({ "Hotel near Port ": [PORT_WAITING] });
    const instance = create();
    await answered(instance, bodies, "");
    instance.handleTextChange("Hotel near Port ");
    await answered(instance, bodies, "Hotel near Port ");

    server.use(http.post(ENDPOINT, () => HttpResponse.error()));
    instance.reset();
    instance.handleTextChange("Hotel near Port ");
    instance.prepareSubmit();

    expect(instance.getState().identifiedParams).toEqual([]);

    instance.destroy();
  });

  it("is dropped once the user types on before the next answer", async () => {
    const bodies = serve({ "Hotel near Port ": [PORT_WAITING] });
    const instance = create();
    await answered(instance, bodies, "");

    instance.handleTextChange("Hotel near Port ");
    await answered(instance, bodies, "Hotel near Port ");
    instance.handleTextChange("Hotel near Portl");
    instance.prepareSubmit();

    expect(instance.getState().identifiedParams).toEqual([]);

    instance.destroy();
  });
});
