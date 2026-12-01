import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type {
  AutocompleteResponse,
  InputItem,
  RecentlySuggested,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

const PLACEHOLDER: Suggestion = {
  parameter: "placeholder",
  text: "Create a",
  required: true,
  options: [],
};

const SPECIAL: Suggestion = {
  parameter: "special_instructions",
  text: "special instructions",
  required: false,
  options: [],
};

const SIZE: Suggestion = {
  parameter: "size",
  text: "size",
  required: true,
  options: [
    { text: "large", is_tappable: true, kind: null },
    { text: "small", is_tappable: true, kind: null },
  ],
};

const TOPPING: Suggestion = {
  parameter: "topping",
  text: "topping",
  required: true,
  options: [
    { text: "cheese", is_tappable: true, kind: null },
    { text: "pepperoni", is_tappable: true, kind: null },
  ],
};

function response(suggestions: Suggestion[], input: InputItem[] = []): AutocompleteResponse {
  return {
    data: { raw_query: "", input, suggestions },
    meta: { request_id: "req", request_at: "2026-07-22T12:00:00Z" },
  };
}

interface CapturedBody {
  data: { raw_query: string; recently_suggested?: RecentlySuggested[] };
}

function serveByQuery(map: (rawQuery: string) => AutocompleteResponse): CapturedBody[] {
  const bodies: CapturedBody[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as CapturedBody;
      bodies.push(body);
      return HttpResponse.json(map(body.data.raw_query));
    }),
  );
  return bodies;
}

function headless(): AIAutocomplete {
  const el = document.createElement("div");
  return new AIAutocomplete(el, { renderMode: "headless", apiConfig: { apiKey: "test" } });
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("pending span — open", () => {
  it("opens on the first keystroke past covered text, snapshotting on-screen suggestions", async () => {
    serveByQuery(() => response([SPECIAL]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    expect(instance.getState().pendingSpan).toBeNull();
    instance.handleTextChange("n");

    const span = instance.getState().pendingSpan;
    expect(span).not.toBeNull();
    expect(span?.anchor).toBe(0);
    expect(span?.snapshot).toEqual([SPECIAL]);

    instance.destroy();
  });

  it("anchors past covered text (selection coverage + filterBase), and the next fetch carries recently_suggested", async () => {
    const bodies = serveByQuery((raw) => {
      if (raw === "") return response([TOPPING]);
      return response([SPECIAL]);
    });
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([TOPPING]));

    // Selecting "cheese" covers the text and fires a fetch → [SPECIAL] on screen.
    instance.selectOption(
      TOPPING.options?.[0] ?? { text: "cheese", is_tappable: true, kind: null },
    );
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SPECIAL]));
    expect(instance.getState().pendingSpan).toBeNull();

    // First keystroke past the covered text opens the span at the covered offset.
    instance.handleTextChange("cheese none");
    const span = instance.getState().pendingSpan;
    expect(span?.anchor).toBe("cheese ".length);
    expect(span?.snapshot).toEqual([SPECIAL]);

    // The debounced fetch for the trailing text carries the hint.
    await vi.waitFor(() => {
      const last = bodies[bodies.length - 1];
      expect(last.data.recently_suggested).toEqual([
        { parameter: "special_instructions", text: "special instructions" },
      ]);
    });

    instance.destroy();
  });

  it("does not open when there are no suggestions on screen", async () => {
    serveByQuery(() => response([]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

    instance.handleTextChange("hello");
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });

  it("does not open when only placeholder suggestions are on screen", async () => {
    const bodies = serveByQuery(() => response([PLACEHOLDER]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([PLACEHOLDER]));

    // Plain intent typing at session start with only the placeholder showing:
    // no span, and therefore no hint on any resulting fetch.
    instance.handleTextChange("xyz thing");
    expect(instance.getState().pendingSpan).toBeNull();

    await vi.waitFor(() => expect(bodies.length).toBeGreaterThanOrEqual(2));
    for (const body of bodies) {
      expect(body.data).not.toHaveProperty("recently_suggested");
    }

    instance.destroy();
  });

  it("snapshots only actionable suggestions and never sends placeholder entries on the wire", async () => {
    const bodies = serveByQuery((raw) => {
      if (raw === "") return response([PLACEHOLDER, SPECIAL]);
      // Later responses keep a placeholder on screen alongside a new
      // actionable suggestion — neither placeholder may reach the payload.
      return response([PLACEHOLDER, SIZE]);
    });
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([PLACEHOLDER, SPECIAL]));

    instance.handleTextChange("xyz");
    const span = instance.getState().pendingSpan;
    expect(span?.snapshot).toEqual([SPECIAL]);

    // Fetch responses flip the actionable suggestion to SIZE; the next fetch's
    // union carries snapshot (SPECIAL) then current (SIZE), no placeholders.
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([PLACEHOLDER, SIZE]));
    instance.handleTextChange("xyz thing more");
    await vi.waitFor(() => {
      const last = bodies[bodies.length - 1];
      expect(last.data.recently_suggested).toEqual([
        { parameter: "special_instructions", text: "special instructions" },
        { parameter: "size", text: "size", options: ["large", "small"] },
      ]);
    });
    for (const body of bodies) {
      const types = (body.data.recently_suggested ?? []).map((r) => r.parameter);
      expect(types).not.toContain("placeholder");
    }

    instance.destroy();
  });

  it("omits recently_suggested entirely when no span is open", async () => {
    const bodies = serveByQuery(() => response([TOPPING]));
    const instance = headless();
    await vi.waitFor(() => expect(bodies.length).toBeGreaterThanOrEqual(1));

    expect(bodies[0].data).not.toHaveProperty("recently_suggested");

    instance.destroy();
  });
});

describe("pending span — close", () => {
  it("closes when the trailing text becomes covered by an identified param, and the hint stops", async () => {
    const bodies = serveByQuery((raw) => {
      if (raw === "") return response([TOPPING]);
      if (raw.endsWith("none")) {
        return response(
          [],
          [
            {
              parameter: "special_instructions",
              text: "none",
              state: "completed",
              source: "identified",
            },
          ],
        );
      }
      return response([SPECIAL]);
    });
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([TOPPING]));

    instance.selectOption(
      TOPPING.options?.[0] ?? { text: "cheese", is_tappable: true, kind: null },
    );
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SPECIAL]));

    instance.handleTextChange("cheese none");
    expect(instance.getState().pendingSpan).not.toBeNull();

    // Response identifies "none" → trailing text is covered → span closes.
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    expect(instance.getState().pendingSpan).toBeNull();

    // Later fetches (span closed, nothing new typed past coverage) omit the hint.
    const countBefore = bodies.length;
    instance.handleTextChange("cheese none ");
    await new Promise((r) => setTimeout(r, 450));
    for (const body of bodies.slice(countBefore)) {
      expect(body.data).not.toHaveProperty("recently_suggested");
    }

    instance.destroy();
  });

  it("closes when the trailing text becomes covered by a completed param (the ignored-suggestion 'large' flow)", async () => {
    serveByQuery(() => response([SIZE, SPECIAL]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SIZE, SPECIAL]));

    // "large" matches SIZE's option exactly despite SPECIAL being on screen —
    // normal classification (exact-match promote) wins and consumes the span.
    instance.handleTextChange("large");
    await vi.waitFor(() => {
      expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["large"]);
    });
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });

  it("closes when the text is deleted back to the anchor", async () => {
    serveByQuery(() => response([SPECIAL]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("no");
    expect(instance.getState().pendingSpan).not.toBeNull();

    instance.handleTextChange("");
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });

  it("closes on reset()", async () => {
    serveByQuery(() => response([SPECIAL]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

    instance.handleTextChange("no");
    expect(instance.getState().pendingSpan).not.toBeNull();

    instance.reset();
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });

  it("closes when an option selection consumes the span", async () => {
    serveByQuery(() => response([TOPPING]));
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([TOPPING]));

    instance.handleTextChange("chee");
    expect(instance.getState().pendingSpan).not.toBeNull();

    instance.selectOption(
      TOPPING.options?.[0] ?? { text: "cheese", is_tappable: true, kind: null },
    );
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });
});

describe("pending span — flip-flop union", () => {
  it("carries the span snapshot through a suggestion flip-flop, snapshot entries first", async () => {
    const bodies = serveByQuery((raw) => {
      if (raw === "") return response([SPECIAL]);
      // The fetch response flips the on-screen suggestions to SIZE while the
      // span (snapshotting SPECIAL) stays open — no identified coverage yet.
      return response([SIZE]);
    });
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SPECIAL]));

    instance.handleTextChange("ring");
    expect(instance.getState().pendingSpan?.snapshot).toEqual([SPECIAL]);

    // Response flips suggestions to [SIZE]; trailing "ring" stays uncovered.
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SIZE]));
    expect(instance.getState().pendingSpan).not.toBeNull();

    // Next fetch: union = snapshot (SPECIAL) first, then current (SIZE).
    instance.handleTextChange("ring the doorbell");
    await vi.waitFor(() => {
      const last = bodies[bodies.length - 1];
      expect(last.data.recently_suggested).toEqual([
        { parameter: "special_instructions", text: "special instructions" },
        { parameter: "size", text: "size", options: ["large", "small"] },
      ]);
    });

    instance.destroy();
  });
});

describe("pending span — anchor re-basing on edits before the anchor", () => {
  // Selection with an empty input capitalizes the first letter, so the pill's
  // text is "Cheese" — later edits must preserve that casing to keep the pill.
  async function openSpanPastPill(): Promise<AIAutocomplete> {
    serveByQuery((raw) => {
      if (raw === "") return response([TOPPING]);
      return response([SPECIAL]);
    });
    const instance = headless();
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([TOPPING]));
    instance.selectOption(
      TOPPING.options?.[0] ?? { text: "cheese", is_tappable: true, kind: null },
    );
    await vi.waitFor(() => expect(instance.getState().suggestions).toEqual([SPECIAL]));
    expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["Cheese"]);
    instance.handleTextChange("Cheese notes");
    expect(instance.getState().pendingSpan?.anchor).toBe("Cheese ".length);
    return instance;
  }

  it("shifts the anchor when text is inserted before it, keeping close semantics correct", async () => {
    const instance = await openSpanPastPill();

    // Edit BEFORE the anchor (insert "extra " at offset 0) — the span must
    // follow the trailing text instead of pointing mid-pill.
    instance.handleTextChange("extra Cheese notes");
    expect(instance.getState().pendingSpan?.anchor).toBe("extra Cheese ".length);
    // The pill survived the edit — the anchor shift wasn't a close+reopen.
    expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["Cheese"]);

    // Deleting the trailing text back to the (re-based) anchor still closes,
    // and nothing reopens (no uncovered trailing text remains).
    instance.handleTextChange("extra Cheese ");
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });

  it("closes the span when a single splice wipes out the anchor region", async () => {
    const instance = await openSpanPastPill();

    // One deletion from mid-pill through the whole trailing region: the edit
    // straddles the anchor, so the span closes rather than tracking a stale
    // offset — and with no uncovered trailing text left, nothing reopens.
    instance.handleTextChange("Che");
    expect(instance.getState().pendingSpan).toBeNull();

    instance.destroy();
  });
});
