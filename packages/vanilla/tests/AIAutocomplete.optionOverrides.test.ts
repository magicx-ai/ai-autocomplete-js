import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  CoreOptions,
  Suggestion,
  SuggestionOption,
} from "../src/shared-types";
import { server } from "./mocks/server";

const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

function opt(text: string): SuggestionOption {
  return { text, is_tappable: true, kind: null };
}

/** The server's own options are deliberately present so a test can prove they are never shown. */
const LOCATION: Suggestion = {
  parameter: "location",
  text: "location",
  required: true,
  options: [opt("Paris"), opt("Rome")],
};

const CATEGORY: Suggestion = {
  parameter: "category",
  text: "category",
  required: true,
  options: [opt("hotel"), opt("hostel")],
};

function suggestResponse(suggestions: Suggestion[], rawQuery = ""): AutocompleteResponse {
  // Typed text the server hands back as `in_progress` for the pill it
  // suggests, the way a real server does when the text is an unfinished
  // answer for it. Without this the SDK would (correctly) read the text as
  // consumed and treat the re-suggested pill as a fresh position with an
  // empty phrase — see the fallback suite.
  const input =
    rawQuery.length > 0
      ? [
          {
            parameter: suggestions[0]?.parameter ?? "",
            text: rawQuery,
            state: "in_progress" as const,
          },
        ]
      : [];
  return {
    data: { raw_query: rawQuery, input, suggestions },
    meta: { request_id: "req", request_at: "2026-09-03T12:00:00Z" },
  };
}

/**
 * Counts requests and, unless told otherwise, suggests `location` until it has
 * been answered and `category` after — so a selection moves on to a pill
 * without an override instead of re-suggesting the one just filled.
 */
function mockServer(pick?: (body: AutocompleteRequest) => Suggestion[]) {
  const requests: AutocompleteRequest[] = [];
  server.use(
    http.post(ENDPOINT, async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      requests.push(body);
      const suggestions = pick
        ? pick(body)
        : body.data.completed_params.length > 0
          ? [CATEGORY]
          : [LOCATION];
      return HttpResponse.json(suggestResponse(suggestions, body.data.raw_query));
    }),
  );
  return requests;
}

function build(opts: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
    autoFocus: false,
    ...opts,
  } as CoreOptions);
  return { el, instance };
}

/** Wait past the fast (100ms) and slow (300ms) debounce windows, then for any request to land. */
async function settle(instance: AIAutocomplete) {
  await new Promise((r) => setTimeout(r, 450));
  await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
}

const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => consoleWarn.mockClear());
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("optionOverrides request parameters", () => {
  it("sends the optionOverrides keys as client_option_parameters", async () => {
    const requests = mockServer();
    const { instance } = build({ optionOverrides: { "Which image": () => [] } });

    try {
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      expect(requests[0].data).toHaveProperty("client_option_parameters", ["Which image"]);
    } finally {
      instance.destroy();
    }
  });

  it("sends an empty client_option_parameters array without optionOverrides", async () => {
    const requests = mockServer();
    const { instance } = build();

    try {
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      expect(requests[0].data).toHaveProperty("client_option_parameters", []);
    } finally {
      instance.destroy();
    }
  });

  it("sends the new optionOverrides keys on the next request after update", async () => {
    const requests = mockServer();
    const { instance } = build({ optionOverrides: { "Which image": () => [] } });

    try {
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));

      instance.update({
        optionOverrides: { "Which video": () => [], "Which audio": () => [] },
      });
      instance.handleTextChange("new query");

      await vi.waitFor(() => expect(requests).toHaveLength(2));
      expect(requests[1].data.raw_query).toBe("new query");
      expect(requests[1].data).toHaveProperty("client_option_parameters", [
        "Which video",
        "Which audio",
      ]);
    } finally {
      instance.destroy();
    }
  });
});

describe("optionOverrides — asking", () => {
  it("asks the moment its pill becomes active, with the empty phrase, and never shows the server's options", async () => {
    mockServer();
    const calls: { query: string; type: string }[] = [];
    let release: ((options: SuggestionOption[]) => void) | null = null;
    const { instance } = build({
      optionOverrides: {
        location: (query, _signal, suggestion) => {
          calls.push({ query, parameter: suggestion.parameter });
          return new Promise((r) => {
            release = r;
          });
        },
      },
    });

    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ query: "", parameter: "location" });

    // While the consumer is answering: the pill is there, the server's list is
    // not, and the pill reports that it is searching.
    const pending = instance.getState();
    expect(pending.actionableSuggestions[0]?.parameter).toBe("location");
    expect(pending.suggestions[0]?.options).toEqual([]);
    expect(pending.filteredOptions).toEqual([]);
    expect(pending.isSearchingOptions).toBe(true);

    release?.([opt("Melbourne"), opt("Sydney")]);
    await vi.waitFor(() => expect(instance.getState().isSearchingOptions).toBe(false));
    const answered = instance.getState();
    expect(answered.filteredOptions.map((o) => o.text)).toEqual(["Melbourne", "Sydney"]);
    expect(answered.suggestions[0]?.options?.map((o) => o.text)).toEqual(["Melbourne", "Sydney"]);
    expect(consoleWarn).not.toHaveBeenCalled();

    instance.destroy();
  });

  it("applies a plain-array answer synchronously, with no loading state", async () => {
    mockServer();
    const seen: boolean[] = [];
    const { instance } = build({
      optionOverrides: { location: () => [opt("Melbourne")] },
    });
    instance.subscribe((s) => seen.push(s.isSearchingOptions));
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Melbourne"]),
    );
    expect(seen).not.toContain(true);
    instance.destroy();
  });

  it("asks with the phrase already typed when the response lands late", async () => {
    let releaseResponse: (() => void) | null = null;
    server.use(
      http.post(ENDPOINT, async () => {
        await new Promise<void>((r) => {
          releaseResponse = r;
        });
        return HttpResponse.json(suggestResponse([LOCATION]));
      }),
    );
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (q) => {
          asked.push(q);
          return [];
        },
      },
    });
    // The user has moved on before the mount response arrives.
    instance.handleTextChange("Mel");
    await vi.waitFor(() => expect(releaseResponse).not.toBeNull());
    releaseResponse?.();
    await vi.waitFor(() => expect(asked).toEqual(["Mel"]));
    instance.destroy();
  });

  it("leaves a date pill alone: a calendar has no options to ask for", async () => {
    mockServer(() => [
      {
        parameter: "travel_date",
        text: "date",
        required: true,
        type: { kind: "date", date_format: "YYYY-MM-DD" },
        options: [],
      },
    ]);
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        travel_date: (q) => {
          asked.push(q);
          return [opt("never shown")];
        },
      },
    });
    await settle(instance);
    expect(instance.getState().activeFormatType).toBe("date");
    expect(asked).toEqual([]);
    instance.destroy();
  });

  it("asks for the next pill when the active one is skipped", async () => {
    mockServer(() => [LOCATION, CATEGORY]);
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: () => {
          asked.push("location");
          return [opt("Melbourne")];
        },
        category: () => {
          asked.push("category");
          return [opt("hotel")];
        },
      },
    });
    await vi.waitFor(() => expect(asked).toEqual(["location"]));
    instance.skipActivePill();
    await vi.waitFor(() => expect(asked).toEqual(["location", "category"]));
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["hotel"]);
    instance.destroy();
  });
});

describe("optionOverrides — typing", () => {
  it("re-asks on the SDK's debounce with the typed phrase, shows the answer unfiltered, and keeps the server out of it", async () => {
    const requests = mockServer();
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: async (q) => {
          asked.push(q);
          if (q === "") return [opt("Melbourne"), opt("Sydney")];
          // A fuzzy answer: nothing here contains the phrase.
          return [opt("Kilda")];
        },
      },
    });
    await vi.waitFor(() => expect(asked).toEqual([""]));
    expect(requests).toHaveLength(1);

    instance.handleTextChange("St");
    // Before the tick, the last answer is filtered locally by what was typed.
    expect(instance.getState().filteredOptions).toEqual([]);
    instance.handleTextChange("Sy");
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Sydney"]);

    await settle(instance);
    expect(asked).toEqual(["", "Sy"]);
    // The answer was produced FOR "Sy": listed as-is, not substring-filtered.
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Kilda"]);
    // Only the mount request went to the server.
    expect(requests).toHaveLength(1);

    instance.destroy();
  });

  it("aborts the in-flight ask when a newer phrase goes out, and on destroy", async () => {
    mockServer();
    const signals: AbortSignal[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (_q, signal) => {
          signals.push(signal);
          return new Promise(() => {});
        },
      },
    });
    await vi.waitFor(() => expect(signals).toHaveLength(1));

    instance.handleTextChange("Me");
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    instance.destroy();
    expect(signals[1].aborted).toBe(true);
  });

  it("never applies a superseded answer", async () => {
    mockServer();
    const pending = new Map<string, (o: SuggestionOption[]) => void>();
    const { instance } = build({
      optionOverrides: {
        location: (q) =>
          new Promise((r) => {
            pending.set(q, r);
          }),
      },
    });
    await vi.waitFor(() => expect(pending.has("")).toBe(true));
    instance.handleTextChange("Me");
    await vi.waitFor(() => expect(pending.has("Me")).toBe(true));

    // The newer ask answers first, then the stale one tries to.
    pending.get("Me")?.([opt("Melbourne")]);
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Melbourne"]),
    );
    pending.get("")?.([opt("stale")]);
    await new Promise((r) => setTimeout(r, 20));
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Melbourne"]);
    expect(instance.getState().isSearchingOptions).toBe(false);

    instance.destroy();
  });

  it("promotes text that exactly matches an option the moment the answer lands", async () => {
    mockServer();
    let release: ((o: SuggestionOption[]) => void) | null = null;
    const { instance } = build({
      optionOverrides: {
        location: (q) => {
          if (q === "") return [];
          return new Promise((r) => {
            release = r;
          });
        },
      },
    });
    await settle(instance);
    instance.handleTextChange("Melbourne");
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(instance.getState().completedParams).toHaveLength(0);

    release?.([opt("Melbourne"), opt("Melbourne Airport")]);
    await vi.waitFor(() => expect(instance.getState().completedParams).toHaveLength(1));
    const param = instance.getState().completedParams[0];
    expect(param.text).toBe("Melbourne");
    expect(param.parameter).toBe("location");
    // The answer is the re-edit cache for the param it answered.
    expect(param.options.map((o) => o.text)).toEqual(["Melbourne", "Melbourne Airport"]);

    instance.destroy();
  });
});

describe("optionOverrides — the server as fallback", () => {
  it("asks the server once when the override answers empty for a typed phrase, and does not re-ask the override for it", async () => {
    // The server keeps suggesting `location` — the shape that would loop if
    // the miss weren't remembered: miss → server → same pill → ask → miss …
    const requests = mockServer(() => [LOCATION]);
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (q) => {
          asked.push(q);
          return q === "" ? [opt("Melbourne")] : [];
        },
      },
    });
    await vi.waitFor(() => expect(asked).toEqual([""]));

    instance.handleTextChange("zz");
    await settle(instance);
    // One consumer miss, one server request carrying the typed text.
    expect(asked).toEqual(["", "zz"]);
    expect(requests).toHaveLength(2);
    expect(requests[1].data.raw_query).toBe("zz");
    // The server re-suggested the same type with "zz" still in progress for
    // it; the pill is back with no options, and the consumer was not asked
    // "zz" a second time. (Had the server consumed "zz" as plain text instead,
    // the pill would be a fresh position and its default list — "" — would be
    // asked for, which is a different question.)
    await new Promise((r) => setTimeout(r, 450));
    expect(asked).toEqual(["", "zz"]);
    expect(requests).toHaveLength(2);
    expect(instance.getState().suggestions[0]?.options).toEqual([]);
    expect(instance.getState().isSearchingOptions).toBe(false);

    // A new phrase is a new question, for the consumer first.
    instance.handleTextChange("Me");
    await settle(instance);
    expect(asked).toEqual(["", "zz", "Me"]);
    expect(requests).toHaveLength(3);

    instance.destroy();
  });

  it("does not re-request the server when the override has no default list", async () => {
    const requests = mockServer();
    const { instance } = build({ optionOverrides: { location: () => [] } });
    await settle(instance);
    expect(requests).toHaveLength(1);
    // The pill stays on screen with nothing to pick.
    expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("location");
    expect(instance.getState().filteredOptions).toEqual([]);
    instance.destroy();
  });

  it("answers the pill: a selection sends the answer to the server, whose next pill is asked normally", async () => {
    const requests = mockServer();
    const { instance } = build({
      optionOverrides: { location: () => [opt("Melbourne"), opt("Sydney")] },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(2));

    instance.selectOption(opt("Melbourne"));
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].data.completed_params.map((p) => p.text)).toEqual(["Melbourne"]);
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("category"),
    );
    // No override for `category`: the server's options show, and no search state lingers.
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["hotel", "hostel"]);
    expect(instance.getState().optionSearch).toBeNull();

    instance.destroy();
  });
});

describe("optionOverrides — re-edit", () => {
  async function completeMelbourne(asked: string[]) {
    const requests = mockServer();
    const { instance } = build({
      optionOverrides: {
        location: async (q) => {
          asked.push(q);
          if (q === "") return [opt("Melbourne"), opt("Sydney")];
          if (q.toLowerCase().startsWith("sy")) return [opt("Sydney")];
          return [];
        },
      },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(2));
    instance.selectOption(opt("Melbourne"));
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("category"),
    );
    await new Promise((r) => setTimeout(r, 200));
    return { instance, requests };
  }

  it("asks for the tapped param's options, then for each replacement phrase, and waits for the answer before judging a no-match", async () => {
    const asked: string[] = [];
    const { instance, requests } = await completeMelbourne(asked);
    const requestsBefore = requests.length;
    const param = instance.getState().completedParams[0];

    instance.startEditingParam(param.id);
    await vi.waitFor(() => expect(asked).toEqual(["", ""]));
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual([
        "Melbourne",
        "Sydney",
      ]),
    );

    instance.replaceEditingRange("Sy");
    // Locally, "Sy" still matches Sydney; the override is asked on the tick.
    expect(instance.getState().editingParam).not.toBeNull();
    await vi.waitFor(() => expect(asked).toEqual(["", "", "Sy"]));
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Sydney"]),
    );
    // Still re-editing, and the server was not asked.
    expect(instance.getState().editingParam).not.toBeNull();
    expect(requests).toHaveLength(requestsBefore);

    instance.destroy();
  });

  it("exits the re-edit and asks the server once the override answers empty", async () => {
    const asked: string[] = [];
    const { instance, requests } = await completeMelbourne(asked);
    const requestsBefore = requests.length;
    const param = instance.getState().completedParams[0];

    instance.startEditingParam(param.id);
    await vi.waitFor(() => expect(asked).toEqual(["", ""]));

    instance.replaceEditingRange("zz");
    // The previous answer has no match for "zz", but the override owns the
    // phrase until it answers — the edit must not be abandoned early.
    expect(instance.getState().editingParam).not.toBeNull();
    await vi.waitFor(() => expect(asked).toEqual(["", "", "zz"]));
    await vi.waitFor(() => expect(instance.getState().editingParam).toBeNull());
    await vi.waitFor(() => expect(requests.length).toBeGreaterThan(requestsBefore));

    instance.destroy();
  });
});

describe("optionOverrides — the question's icon", () => {
  const PIN = '<svg viewBox="0 0 24 24"><path d="M12 2v20"/></svg>';
  const STAR = '<svg viewBox="0 0 24 24"><path d="M2 12h20"/></svg>';
  const ICONED_LOCATION: Suggestion = { ...LOCATION, icon: "map-pinned", icon_svg: PIN };

  function iconedServer() {
    return mockServer((body) =>
      body.data.completed_params.length > 0 ? [CATEGORY] : [ICONED_LOCATION],
    );
  }

  it("draws the question's icon on each injected option that has no icon or picture of its own", async () => {
    iconedServer();
    const { instance } = build({
      optionOverrides: {
        location: () => [
          opt("Melbourne"),
          { ...opt("Sydney"), icon: "star", icon_svg: STAR },
          { ...opt("Perth"), image_url: "https://cdn.example.com/perth.jpg" },
        ],
      },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(3));

    const [melbourne, sydney, perth] = instance.getState().filteredOptions;
    expect(melbourne).toMatchObject({ text: "Melbourne", icon: "map-pinned", icon_svg: PIN });
    expect(sydney).toMatchObject({ text: "Sydney", icon: "star", icon_svg: STAR });
    expect(perth.icon_svg).toBeUndefined();
    expect(perth.image_url).toBe("https://cdn.example.com/perth.jpg");
    // The stored pill holds the same options, so promotion and the re-edit cache agree with the list.
    expect(instance.getState().suggestions[0]?.options?.[0]?.icon_svg).toBe(PIN);

    instance.destroy();
  });

  it("leaves injected options as the app wrote them when the question has no icon", async () => {
    mockServer();
    const { instance } = build({ optionOverrides: { location: () => [opt("Melbourne")] } });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(1));

    expect(instance.getState().filteredOptions[0]).toEqual(opt("Melbourne"));

    instance.destroy();
  });

  it("keeps the question's icon on the options asked again when the answer is re-edited", async () => {
    iconedServer();
    const { instance } = build({
      optionOverrides: { location: async () => [opt("Melbourne"), opt("Sydney")] },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(2));
    instance.selectOption(instance.getState().filteredOptions[0]);
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("category"),
    );
    const param = instance.getState().completedParams[0];
    expect(param).toMatchObject({ text: "Melbourne", icon: "map-pinned", icon_svg: PIN });

    instance.startEditingParam(param.id);
    await vi.waitFor(() => expect(instance.getState().optionSearch?.status).toBe("done"));
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(2));

    expect(instance.getState().filteredOptions.map((o) => o.icon_svg)).toEqual([PIN, PIN]);
    expect(instance.getState().editingParam?.options.map((o) => o.icon)).toEqual([
      "map-pinned",
      "map-pinned",
    ]);

    // Answered again, the new param still knows its question's icon for the next re-edit.
    instance.selectOption(instance.getState().filteredOptions[1]);
    await vi.waitFor(() => expect(instance.getState().editingParam).toBeNull());
    const again = instance.getState().completedParams.find((p) => p.text === "Sydney");
    expect(again).toMatchObject({
      icon: "map-pinned",
      icon_svg: PIN,
      suggestionIcon: "map-pinned",
      suggestionIconSvg: PIN,
    });

    instance.destroy();
  });
});

describe("optionOverrides — failures", () => {
  it("contains a rejection: logs once, treats it as empty, and hands the phrase to the server", async () => {
    const requests = mockServer();
    const { instance } = build({
      optionOverrides: {
        location: async (q) => {
          if (q === "") return [opt("Melbourne")];
          throw new Error("search down");
        },
      },
    });
    await vi.waitFor(() => expect(instance.getState().filteredOptions).toHaveLength(1));

    instance.handleTextChange("zz");
    await settle(instance);
    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(instance.getState().error).toBeNull();
    expect(requests).toHaveLength(2);

    instance.handleTextChange("zzz");
    await settle(instance);
    // Later failures on the same instance are not logged again.
    expect(consoleWarn).toHaveBeenCalledTimes(1);

    instance.destroy();
  });

  it("update({ optionOverrides }) swaps what the next ask calls", async () => {
    mockServer();
    const first: string[] = [];
    const second: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (q) => {
          first.push(q);
          return [opt("Melbourne")];
        },
      },
    });
    await vi.waitFor(() => expect(first).toEqual([""]));

    instance.update({
      optionOverrides: {
        location: (q) => {
          second.push(q);
          return [opt("Sydney")];
        },
      },
    });
    // The swap re-asks the pill on screen through the new record at once…
    expect(second).toEqual([""]);
    instance.handleTextChange("Sy");
    await settle(instance);
    // …and the old record is never consulted again.
    expect(first).toEqual([""]);
    expect(second).toEqual(["", "Sy"]);
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Sydney"]);

    instance.destroy();
  });

  it("update({ optionOverrides }) abandons the old record's ask in flight and asks the new one", async () => {
    mockServer();
    let releaseOld: ((o: SuggestionOption[]) => void) | null = null;
    const oldSignals: AbortSignal[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (_q, signal) => {
          oldSignals.push(signal);
          return new Promise((r) => {
            releaseOld = r;
          });
        },
      },
    });
    await vi.waitFor(() => expect(releaseOld).not.toBeNull());

    const asked: string[] = [];
    instance.update({
      optionOverrides: {
        location: (q) => {
          asked.push(q);
          return [opt("Sydney")];
        },
      },
    });
    // The pill on screen is asked again through the new record at once…
    expect(asked).toEqual([""]);
    expect(oldSignals[0].aborted).toBe(true);
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Sydney"]);

    // …and the old record's answer, landing late, is dropped.
    releaseOld?.([opt("stale")]);
    await new Promise((r) => setTimeout(r, 20));
    expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["Sydney"]);
    expect(instance.getState().isSearchingOptions).toBe(false);

    // Removing the override releases the pill: no search state lingers.
    instance.update({ optionOverrides: undefined });
    expect(instance.getState().optionSearch).toBeNull();

    instance.destroy();
  });

  it("reset() starts clean: a phrase the old session missed is asked again", async () => {
    mockServer(() => [LOCATION]);
    const asked: string[] = [];
    const { instance } = build({
      optionOverrides: {
        location: (q) => {
          asked.push(q);
          return q === "" ? [] : [opt("Melbourne")];
        },
      },
    });
    await settle(instance);
    expect(asked).toEqual([""]);
    instance.reset();
    await settle(instance);
    expect(asked).toEqual(["", ""]);
    instance.destroy();
  });
});

describe("optionOverrides — Tier 1 rendering", () => {
  it("shows the dropdown's loading skeleton while the override is answering", async () => {
    mockServer();
    let release: ((o: SuggestionOption[]) => void) | null = null;
    const { el, instance } = build({
      renderMode: "full",
      optionOverrides: {
        location: () =>
          new Promise((r) => {
            release = r;
          }),
      },
    });
    instance.setFocused(true);
    await vi.waitFor(() => expect(instance.getState().isSearchingOptions).toBe(true));
    await vi.waitFor(() => {
      const dropdown = el.querySelector("[data-aia-dropdown]");
      expect(dropdown?.classList.contains("magicx-aia-dropdown--visible")).toBe(true);
      expect(dropdown?.hasAttribute("data-aia-loading")).toBe(true);
    });

    release?.([opt("Melbourne")]);
    await vi.waitFor(() => {
      const dropdown = el.querySelector("[data-aia-dropdown]");
      expect(dropdown?.hasAttribute("data-aia-loading")).toBe(false);
      expect(el.textContent).toContain("Melbourne");
    });

    instance.destroy();
  });
});
