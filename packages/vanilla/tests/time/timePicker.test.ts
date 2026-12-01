import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, AutocompleteResult, Suggestion } from "../../src/shared-types";
import { TIME_META_KEY } from "../../src/time/time";
import { server } from "../mocks/server";

/**
 * A time suggestion that ALSO carries options, as the server sends them. They
 * must never be shown or matched — only read for where the wheel opens.
 */
const TIME_SUGGESTION: Suggestion = {
  parameter: "pickup_time",
  text: "pickup time",
  required: true,
  type: { kind: "time" },
  options: [
    { text: "9 AM", is_tappable: true, kind: null },
    { text: "10 AM", is_tappable: true, kind: null },
    { text: "11 AM", is_tappable: true, kind: null },
  ],
};

const NEXT: Suggestion = {
  parameter: "car_type",
  text: "car type",
  required: true,
  options: [{ text: "SUV", is_tappable: true, kind: null }],
};

const at = (h: number, m = 0) => h * 60 + m;

function responseWith(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "time-1", request_at: "2026-11-09T12:00:00Z" },
  };
}

/** Answers with the time suggestion until a time has been given, then moves on. */
function serveTime(lead_in?: string) {
  const bodies: Array<{
    data: { raw_query: string; completed_params?: Array<{ text?: string }> };
  }> = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as (typeof bodies)[number];
      bodies.push(body);
      const answered = (body.data.completed_params ?? []).length > 0;
      return HttpResponse.json(
        responseWith([answered ? NEXT : { ...TIME_SUGGESTION, ...(lead_in ? { lead_in } : {}) }]),
      );
    }),
  );
  return bodies;
}

async function openWheel(opts: { onSubmit?: (r: AutocompleteResult) => void } = {}) {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, ...opts });
  await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("time"));
  instance.setFocused(true);
  instance.handleCaretMove(0);
  return instance;
}

const press = (instance: AIAutocomplete, key: string) =>
  instance.handleKeyDown(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("time wheel in the core", () => {
  it("replaces a time suggestion's options with the wheel, opened on the middle suggested time", async () => {
    serveTime();
    const instance = await openWheel();

    const state = instance.getState();
    expect(state.timeView).toEqual({ minutes: at(10), touched: false });
    // The server's own options are never on screen, yet the panel stays up.
    expect(state.filteredOptions).toEqual([]);
    expect(state.isDropdownOpen).toBe(true);
    expect(state.dateView).toBeNull();

    instance.destroy();
  });

  it("has no time view for any other pill", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([NEXT])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(1));
    expect(instance.getState().timeView).toBeNull();
    instance.destroy();
  });

  it("turns the wheel without committing, snapped to the 5-minute step", async () => {
    serveTime();
    const instance = await openWheel();

    instance.setTime(at(18, 32));
    expect(instance.getState().timeView).toEqual({ minutes: at(18, 30), touched: true });
    instance.stepTime(5);
    expect(instance.getState().timeView?.minutes).toBe(at(18, 35));
    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });

  it("commits the wheel's time in its written form, with the exact time in metadata", async () => {
    const bodies = serveTime("at");
    const instance = await openWheel();

    instance.setTime(at(19, 30));
    instance.commitTime();

    const state = instance.getState();
    expect(state.completedParams).toHaveLength(1);
    expect(state.completedParams[0].text).toBe("7:30 PM");
    expect(state.completedParams[0].parameter).toBe("pickup_time");
    expect(state.completedParams[0].metadata?.[TIME_META_KEY]).toBe("19:30");
    // The lead-in comes along, as it does for a date.
    expect(state.text).toBe("At 7:30 PM ");
    // Answering fetches what comes next, conditioned on the time.
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));
    const sent = bodies[bodies.length - 1].data;
    expect(sent.completed_params?.[0].text).toBe("7:30 PM");
    expect(instance.getState().timeView).toBeNull();

    instance.destroy();
  });

  it("re-opens a committed time on the wheel at that time", async () => {
    serveTime();
    const instance = await openWheel();
    instance.setTime(at(19, 30));
    instance.commitTime();
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("options"));

    const param = instance.getState().completedParams[0];
    instance.startEditingParam(param.id);
    expect(instance.getState().activeFormatType).toBe("time");
    expect(instance.getState().timeView).toEqual({ minutes: at(19, 30), touched: false });
    expect(instance.getState().isDropdownOpen).toBe(true);

    instance.setTime(at(20));
    instance.commitTime();
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().completedParams[0].text).toBe("8:00 PM");
    expect(instance.getState().text).toContain("8:00 PM");
    expect(instance.getState().text).not.toContain("7:30 PM");

    instance.destroy();
  });

  it("starts the next time pill on its own suggested time, not where the last wheel was", async () => {
    const RETURN_TIME: Suggestion = {
      ...TIME_SUGGESTION,
      parameter: "return_time",
      text: "return time",
      options: [
        { text: "5 PM", is_tappable: true, kind: null },
        { text: "6 PM", is_tappable: true, kind: null },
        { text: "7 PM", is_tappable: true, kind: null },
      ],
    };
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { completed_params?: unknown[] } };
        const answered = (body.data.completed_params ?? []).length;
        return HttpResponse.json(responseWith([answered ? RETURN_TIME : TIME_SUGGESTION]));
      }),
    );
    const instance = await openWheel();
    instance.setTime(at(9, 45));
    instance.commitTime();

    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("return_time"),
    );
    expect(instance.getState().timeView).toEqual({ minutes: at(18), touched: false });
    // The first pill's draft is gone, not merely hidden behind its key.
    expect(instance.getState().timeDraft).toBeNull();

    instance.destroy();
  });

  // Regression: the draft was keyed per pill but never cleared, and
  // `pill:<parameter>` recurs. When the same parameter came back, the wheel
  // opened on the old time already `touched`, so Enter committed it instead of
  // submitting. Each test below asserts both halves.
  describe("does not resurrect a turned wheel when the same parameter comes back", () => {
    /** Keeps suggesting the time parameter whatever has been answered. */
    function serveTimeForever() {
      const bodies: unknown[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json(responseWith([TIME_SUGGESTION]));
        }),
      );
      return bodies;
    }

    async function expectFreshWheel(instance: AIAutocomplete, onSubmit: ReturnType<typeof vi.fn>) {
      expect(instance.getState().timeView).toEqual({ minutes: at(10), touched: false });
      expect(instance.getState().timeDraft).toBeNull();
      // An untouched wheel lets Enter through to submit; a resurrected one
      // would have swallowed it as a commit.
      press(instance, "Enter");
      expect(onSubmit).toHaveBeenCalledTimes(1);
    }

    it("after the time was committed", async () => {
      const bodies = serveTimeForever();
      const onSubmit = vi.fn();
      const instance = await openWheel({ onSubmit });
      instance.setTime(at(21, 40));
      instance.commitTime();
      expect(instance.getState().completedParams[0]?.text).toBe("9:40 PM");

      await vi.waitFor(() => expect(bodies).toHaveLength(2));
      await vi.waitFor(() => {
        expect(instance.getState().isLoading).toBe(false);
        expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("pickup_time");
      });
      await expectFreshWheel(instance, onSubmit);

      instance.destroy();
    });

    it("after the pill was skipped", async () => {
      const bodies = serveTimeForever();
      const onSubmit = vi.fn();
      const instance = await openWheel({ onSubmit });
      instance.setTime(at(21, 40));
      instance.skipActivePill();

      await vi.waitFor(() => expect(bodies).toHaveLength(2));
      await vi.waitFor(() => {
        expect(instance.getState().isLoading).toBe(false);
        expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("pickup_time");
      });
      await expectFreshWheel(instance, onSubmit);

      instance.destroy();
    });
  });

  it("is a no-op when no time pill is active", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(responseWith([NEXT])),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(1));
    instance.setTime(at(7));
    instance.stepTime(5);
    instance.commitTime();
    expect(instance.getState().timeDraft).toBeNull();
    expect(instance.getState().completedParams).toHaveLength(0);
    instance.destroy();
  });
});

describe("time wheel keyboard", () => {
  it("steps the time with the vertical arrows, down being later", async () => {
    serveTime();
    const instance = await openWheel();

    press(instance, "ArrowDown");
    expect(instance.getState().timeView).toEqual({ minutes: at(10, 5), touched: true });
    press(instance, "ArrowUp");
    press(instance, "ArrowUp");
    expect(instance.getState().timeView?.minutes).toBe(at(9, 55));

    instance.destroy();
  });

  it("wraps around midnight in both directions, flipping AM/PM", async () => {
    serveTime();
    const instance = await openWheel();

    instance.setTime(at(23, 55));
    press(instance, "ArrowDown");
    expect(instance.getState().timeView?.minutes).toBe(at(0)); // 11:55 PM → 12:00 AM
    press(instance, "ArrowUp");
    expect(instance.getState().timeView?.minutes).toBe(at(23, 55)); // and back

    instance.destroy();
  });

  it("submits on Enter while the wheel only shows its suggestion", async () => {
    serveTime();
    const results: AutocompleteResult[] = [];
    const instance = await openWheel({ onSubmit: (r) => results.push(r) });

    press(instance, "Enter");
    expect(results).toHaveLength(1);
    expect(instance.getState().completedParams).toHaveLength(0);

    instance.destroy();
  });

  it("commits on Enter once the wheel has been moved", async () => {
    serveTime();
    const results: AutocompleteResult[] = [];
    const instance = await openWheel({ onSubmit: (r) => results.push(r) });

    press(instance, "ArrowDown");
    press(instance, "Enter");
    expect(results).toHaveLength(0);
    expect(instance.getState().completedParams[0]?.text).toBe("10:05 AM");

    instance.destroy();
  });

  it("puts a moved wheel back on its suggestion with Escape", async () => {
    serveTime();
    const instance = await openWheel();

    press(instance, "ArrowDown");
    press(instance, "Escape");
    expect(instance.getState().timeView).toEqual({ minutes: at(10), touched: false });

    instance.destroy();
  });
});

describe("time wheel in the rendered dropdown (Tier 1)", () => {
  async function mount(opts: Record<string, unknown> = {}) {
    serveTime();
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, ...opts });
    await vi.waitFor(() => expect(instance.getState().activeFormatType).toBe("time"));
    instance.setFocused(true);
    instance.handleCaretMove(0);
    await vi.waitFor(() => expect(el.querySelector("[data-aia-time-wheel]")).not.toBeNull());
    return { el, instance };
  }

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the wheel in place of the options, and Done answers with its time", async () => {
    const { el, instance } = await mount();
    const dropdown = el.querySelector(".magicx-aia-dropdown");
    expect(dropdown?.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
    expect(el.querySelector(".magicx-aia-option")).toBeNull();

    // Tap 8 on the hour wheel (index 8 of 12, 1, 2 …), then Done.
    el.querySelectorAll<HTMLElement>(
      '[data-aia-time-column="hour"] [data-aia-time-row]',
    )[8].click();
    expect(instance.getState().timeView).toEqual({ minutes: at(8), touched: true });
    el.querySelector<HTMLButtonElement>("[data-aia-time-done]")?.click();
    expect(instance.getState().completedParams[0]?.text).toBe("8:00 AM");

    instance.destroy();
  });

  it("keeps the panel up for the wheel when pills render elsewhere", async () => {
    // With no pill bar in the dropdown the wheel is all it has to show — and a
    // time pill has no options, so the options gate alone would hide it.
    const { el, instance } = await mount({ pillPlacement: "hidden" });
    const dropdown = el.querySelector(".magicx-aia-dropdown");
    expect(dropdown?.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
    instance.destroy();
  });
});
