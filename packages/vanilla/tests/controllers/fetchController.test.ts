import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, InputItem, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const TOPPING_SUGGESTION: Suggestion = {
  parameter: "topping",
  text: "topping",
  required: true,
  options: [
    { text: "cheese", is_tappable: true, kind: null },
    { text: "pepperoni", is_tappable: true, kind: null },
  ],
};

function response(input: InputItem[], suggestions: Suggestion[] = []): AutocompleteResponse {
  return {
    data: { raw_query: "", input, suggestions },
    meta: { request_id: "req", request_at: "2026-07-22T12:00:00Z" },
  };
}

function serveByQuery(map: (rawQuery: string) => AutocompleteResponse) {
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as { data: { raw_query: string } };
      return HttpResponse.json(map(body.data.raw_query));
    }),
  );
}

function headless(): { el: HTMLElement; instance: AIAutocomplete } {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, {
    renderMode: "headless",
    apiConfig: { apiKey: "test" },
  });
  return { el, instance };
}

async function settle(instance: AIAutocomplete) {
  // Wait past debounce (100ms) + slow debounce (300ms) windows.
  await new Promise((r) => setTimeout(r, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("FetchController — identified params", () => {
  it("stores identified input tokens as identifiedParams state and segments", async () => {
    serveByQuery((raw) =>
      raw === ""
        ? response([], [TOPPING_SUGGESTION])
        : response(
            [
              { parameter: "intent", text: "Pizza with cheese", state: "completed" },
              {
                parameter: "special_instructions",
                text: "none",
                state: "completed",
                source: "identified",
              },
            ],
            [],
          ),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("Pizza with cheese none");
    await vi.waitFor(() => {
      expect(instance.getState().identifiedParams).toHaveLength(1);
    });

    const state = instance.getState();
    expect(state.identifiedParams[0]).toMatchObject({
      parameter: "special_instructions",
      text: "none",
    });
    expect(state.segments).toContainEqual({
      type: "identified",
      value: "none",
      param: state.identifiedParams[0],
    });

    instance.destroy();
  });

  it("replaces identifiedParams wholesale on each response (latest wins, no merging)", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("ring the doorbell")) {
        return response([
          {
            parameter: "special_instructions",
            text: "ring the doorbell",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      if (raw.endsWith("ring")) {
        return response([
          {
            parameter: "special_instructions",
            text: "ring",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("please ring");
    await vi.waitFor(() => {
      expect(instance.getState().identifiedParams.map((p) => p.text)).toEqual(["ring"]);
    });

    instance.handleTextChange("please ring the doorbell");
    await vi.waitFor(() => {
      expect(instance.getState().identifiedParams.map((p) => p.text)).toEqual([
        "ring the doorbell",
      ]);
    });
    // Wholesale replacement: exactly one param, not ["ring", "ring the doorbell"].
    expect(instance.getState().identifiedParams).toHaveLength(1);

    instance.destroy();
  });

  it("keeps an identified chip's id when a later response names the same words", async () => {
    serveByQuery((raw) =>
      raw.includes("ring")
        ? response([
            {
              parameter: "special_instructions",
              text: "ring",
              state: "completed",
              source: "identified",
            },
          ])
        : response([], [TOPPING_SUGGESTION]),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("please ring");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    const firstId = instance.getState().identifiedParams[0].id;

    instance.handleTextChange("please ring now");
    await settle(instance);
    // The same chip keeps its id, so its × (or a press on it) still names it.
    expect(instance.getState().identifiedParams.map((p) => p.id)).toEqual([firstId]);

    instance.destroy();
  });

  it("keeps both ids when two identified chips carry the same words", async () => {
    const red: InputItem = {
      parameter: "color",
      text: "red",
      state: "completed",
      source: "identified",
    };
    serveByQuery((raw) =>
      raw.includes("red") ? response([red, red]) : response([], [TOPPING_SUGGESTION]),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("red shirt red hat");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(2));
    const ids = instance.getState().identifiedParams.map((p) => p.id);
    expect(new Set(ids).size).toBe(2);

    instance.handleTextChange("red shirt red hat now");
    await settle(instance);
    // Each chip keeps its own id; neither takes the other's.
    expect(instance.getState().identifiedParams.map((p) => p.id)).toEqual(ids);

    instance.destroy();
  });

  it("gives a chip a new id when the same words are read as another parameter", async () => {
    serveByQuery((raw) =>
      raw.includes("ring")
        ? response([
            {
              parameter: raw.endsWith("now") ? "note" : "special_instructions",
              text: "ring",
              state: "completed",
              source: "identified",
            },
          ])
        : response([], [TOPPING_SUGGESTION]),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("please ring");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    const firstId = instance.getState().identifiedParams[0].id;

    instance.handleTextChange("please ring now");
    await settle(instance);
    const after = instance.getState().identifiedParams;
    expect(after.map((p) => p.parameter)).toEqual(["note"]);
    expect(after[0].id).not.toBe(firstId);

    instance.destroy();
  });

  it("clears identifiedParams when a later response carries no identified tokens", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("none")) {
        return response([
          {
            parameter: "special_instructions",
            text: "none",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    instance.handleTextChange("cheese and more");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(0));

    instance.destroy();
  });

  it("skips identified tokens that no longer locate in the current text (changed mid-flight)", async () => {
    let resolveResponse: (() => void) | null = null;
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        if (body.data.raw_query === "") {
          return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
        }
        // Delay the response until the test releases it.
        await new Promise<void>((resolve) => {
          resolveResponse = resolve;
        });
        return HttpResponse.json(
          response([
            {
              parameter: "special_instructions",
              text: "none",
              state: "completed",
              source: "identified",
            },
          ]),
        );
      }),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(resolveResponse).not.toBeNull());

    // Text changes while the request is in flight — "none" no longer present.
    // Release the held response immediately (before the debounced follow-up
    // fetch fires), so the response for "cheese none" lands against the
    // changed text.
    instance.setValue("cheese picante");
    resolveResponse?.();

    await vi.waitFor(() => expect(instance.getState().lastRawQuery).toBe("cheese none"));
    expect(instance.getState().identifiedParams).toHaveLength(0);

    instance.destroy();
  });

  it("never lets an identified token override an overlapping completed param", async () => {
    serveByQuery((raw) => {
      if (raw.includes("{{TOPPING_1}}")) {
        return response([
          // Server (hypothetically) claims "cheese" as identified — but the
          // client already holds it as a completed param. Must be dropped.
          {
            parameter: "special_instructions",
            text: "cheese",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    // Typing an exact option match promotes "cheese" to a completed param.
    instance.handleTextChange("cheese");
    await vi.waitFor(() => expect(instance.getState().completedParams).toHaveLength(1));

    await settle(instance);
    expect(instance.getState().identifiedParams).toHaveLength(0);
    expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["cheese"]);

    instance.destroy();
  });

  it("drops an identified param when the user edits its text (plain text remains)", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("none")) {
        return response([
          {
            parameter: "special_instructions",
            text: "none",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    // User backspaces inside the identified text.
    instance.handleTextChange("cheese non");
    expect(instance.getState().identifiedParams).toHaveLength(0);
    expect(instance.getState().text).toBe("cheese non");

    instance.destroy();
  });

  it("echoes identifiedParams back as identified_params on the next request", async () => {
    const capturedBodies: { data: Record<string, unknown> }[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        capturedBodies.push(body);
        if (body.data.raw_query.endsWith("none")) {
          return HttpResponse.json(
            response([
              {
                parameter: "special_instructions",
                text: "none",
                state: "completed",
                source: "identified",
              },
            ]),
          );
        }
        return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
      }),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("pizza none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    instance.handleTextChange("pizza none thanks a lot");
    await vi.waitFor(() => {
      const last = capturedBodies[capturedBodies.length - 1];
      expect(last.data.identified_params).toEqual([
        { parameter: "special_instructions", text: "none" },
      ]);
    });

    instance.destroy();
  });

  it("reset() clears identifiedParams", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("none")) {
        return response([
          {
            parameter: "special_instructions",
            text: "none",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    instance.reset();
    expect(instance.getState().identifiedParams).toEqual([]);

    instance.destroy();
  });
});

describe("identified params — reconciliation when a completed param is created", () => {
  const SIZE_SUGGESTION: Suggestion = {
    parameter: "size",
    text: "size",
    required: true,
    options: [
      { text: "large", is_tappable: true, kind: null },
      { text: "small", is_tappable: true, kind: null },
    ],
  };

  it("drops an identified param whose span is claimed by a newly selected completed param", async () => {
    const capturedBodies: { data: Record<string, unknown> }[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        capturedBodies.push(body);
        if (body.data.raw_query === "") {
          return HttpResponse.json(response([], [SIZE_SUGGESTION]));
        }
        if (body.data.raw_query.endsWith("note large")) {
          return HttpResponse.json(
            response(
              [
                {
                  parameter: "special_instructions",
                  text: "large",
                  state: "completed",
                  source: "identified",
                },
              ],
              [SIZE_SUGGESTION],
            ),
          );
        }
        return HttpResponse.json(response([], []));
      }),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SIZE_SUGGESTION]));

    // Server identifies "large" in the typed text.
    instance.handleTextChange("note large");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    // Selecting SIZE "large" consumes the same trailing text into a completed
    // param (prefix overlap): the stale identified entry must be dropped so a
    // single request never carries both an identified and a completed param
    // over the same span.
    const option = SIZE_SUGGESTION.options?.find((o) => o.text === "large");
    // biome-ignore lint/style/noNonNullAssertion: fixture defines the option
    instance.selectOption(option!);

    expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["large"]);
    expect(instance.getState().identifiedParams).toHaveLength(0);

    // The post-selection fetch must not echo the dropped identified param.
    await settle(instance);
    const last = capturedBodies[capturedBodies.length - 1];
    expect(last.data).not.toHaveProperty("identified_params");

    instance.destroy();
  });

  it("drops an identified param when completed params are set directly over its text", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("none")) {
        return response([
          {
            parameter: "special_instructions",
            text: "none",
            state: "completed",
            source: "identified",
          },
        ]);
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    // Any path that adds a completed param covering the identified text
    // (promotion, re-edit replacement, controlled updates) must re-validate
    // the identified set.
    instance.setCompletedParams([
      {
        id: "direct-1",
        placeholder: "",
        parameter: "special_instructions",
        text: "none",
        kind: null,
        suggestionParameter: "special_instructions",
        suggestionPlaceholder: "special instructions",
        options: [],
      },
    ]);

    expect(instance.getState().identifiedParams).toHaveLength(0);

    instance.destroy();
  });
});

describe("identified params — reconciliation on controlled text updates", () => {
  it("drops an identified param whose text a controlled setValue removed, and stops echoing it", async () => {
    const capturedBodies: { data: Record<string, unknown> }[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        capturedBodies.push(body);
        if (body.data.raw_query.endsWith("none")) {
          return HttpResponse.json(
            response(
              [
                {
                  parameter: "special_instructions",
                  text: "none",
                  state: "completed",
                  source: "identified",
                },
              ],
              [TOPPING_SUGGESTION],
            ),
          );
        }
        return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
      }),
    );
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    // Controlled mode (React's `value` prop / any Tier 2-3 consumer) writes
    // text straight through setValue, bypassing handleChange. The identified
    // set must still re-validate — otherwise the next request echoes an
    // identified_params entry whose text is no longer anywhere in raw_query.
    instance.setValue("cheese pizza");
    expect(instance.getState().identifiedParams).toEqual([]);

    await settle(instance);
    const last = capturedBodies[capturedBodies.length - 1];
    expect(last.data.raw_query).toBe("cheese pizza");
    expect(last.data).not.toHaveProperty("identified_params");

    instance.destroy();
  });

  it("keeps an identified param that a controlled setValue left intact", async () => {
    serveByQuery((raw) => {
      if (raw.endsWith("none")) {
        return response(
          [
            {
              parameter: "special_instructions",
              text: "none",
              state: "completed",
              source: "identified",
            },
          ],
          [TOPPING_SUGGESTION],
        );
      }
      return response([], [TOPPING_SUGGESTION]);
    });
    const { instance } = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("cheese none");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));

    instance.setValue("cheese none please");
    expect(instance.getState().identifiedParams.map((p) => p.text)).toEqual(["none"]);

    instance.destroy();
  });
});

describe("FetchController — additionalContext", () => {
  it("includes additionalContext on every outbound request", async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
      }),
    );

    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
      additionalContext: { tier: "gold" },
    });
    await settle(instance);

    // A second request (debounced typing fetch) to back up "every", not just the initial one.
    instance.handleTextChange("cheese");
    await settle(instance);

    expect(capturedBodies.length).toBeGreaterThanOrEqual(2);
    for (const captured of capturedBodies) {
      const body = captured as { data: Record<string, unknown> };
      expect(body.data.additional_context).toEqual({ tier: "gold" });
    }

    instance.destroy();
  });

  it("omits additional_context from the wire body when unset", async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
      }),
    );

    const { instance } = headless();
    await settle(instance);

    expect(capturedBodies).toHaveLength(1);
    const body = capturedBodies[0] as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty("additional_context");

    instance.destroy();
  });

  it("picks up a runtime update() of additionalContext on the next request", async () => {
    const capturedBodies: Record<string, unknown>[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(response([], [TOPPING_SUGGESTION]));
      }),
    );

    const { instance } = headless();
    await settle(instance);

    instance.update({ additionalContext: { tier: "gold" } });
    instance.handleTextChange("cheese");
    await settle(instance);

    const lastBody = capturedBodies.at(-1) as { data: Record<string, unknown> };
    expect(lastBody.data.additional_context).toEqual({ tier: "gold" });

    instance.destroy();
  });
});

describe("FetchController — in-flight exact-match auto-promotion carries value", () => {
  it("copies the matched option's full value onto the auto-promoted completed param", async () => {
    let requestCount = 0;

    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        requestCount++;
        const body = (await request.json()) as { data: { raw_query: string } };
        const raw = body.data.raw_query;
        // Second request: its OWN response is the first place the option
        // (with its full `value`) appears, so the client has nothing to
        // promote against locally while typing — the match can only be
        // found once this response lands, forcing the in-flight auto-match
        // path in fetchController.ts rather than the client-side promote.
        if (raw.length > 0) {
          return HttpResponse.json(
            response(
              [{ parameter: "category", text: "Shoes", state: "in_progress" }],
              [
                {
                  parameter: "category",
                  text: "category",
                  required: true,
                  options: [
                    {
                      text: "Shoes",
                      value: "Apparel > Footwear > Shoes",
                      is_tappable: true,
                      kind: null,
                    },
                  ],
                },
              ],
            ),
          );
        }
        // First response: no options yet, so nothing is promotable client-side.
        return HttpResponse.json(
          response([], [{ parameter: "category", text: "category", required: true, options: [] }]),
        );
      }),
    );

    const { instance } = headless();
    await vi.waitFor(() => expect(requestCount).toBe(1));

    instance.handleTextChange("Shoes");
    await vi.waitFor(() => expect(requestCount).toBe(2));
    await settle(instance);

    const categoryParam = instance
      .getState()
      .completedParams.find((p) => p.parameter === "category");
    expect(categoryParam).toBeDefined();
    expect(categoryParam?.text).toBe("Shoes");
    expect(categoryParam?.value).toBe("Apparel > Footwear > Shoes");

    instance.destroy();
  });
});
