import { delay, HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { plainTextLength, setCursorOffset } from "../src/dom/cursorUtils";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  AutocompleteResult,
} from "../src/shared-types";
import { server } from "./mocks/server";

const TASK_RESPONSE: AutocompleteResponse = {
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
    ],
  },
  meta: { request_id: "test-1", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete (vanilla core)", () => {
  it("sets up container with magicx-aia class and data attributes", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
    });

    expect(el.classList.contains("magicx-aia")).toBe(true);
    expect(el.dataset.pillPlacement).toBe("dropdown");
    expect(el.dataset.optionsPosition).toBe("below");
    expect(el.dataset.animations).toBe("on");
    expect(el.dataset.aiaOptionsStyle).toBe("floating");
    expect(el.dataset.mode).toBe("light"); // matchMedia mocked to matches: false → "light"

    instance.destroy();
  });

  it("applies custom mode, optionsPosition, animations, pillPlacement", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      mode: "dark",
      optionsPosition: "above",
      animations: false,
      pillPlacement: "dropdown",
    });

    expect(el.dataset.mode).toBe("dark");
    expect(el.dataset.optionsPosition).toBe("above");
    expect(el.dataset.animations).toBe("off");
    expect(el.dataset.pillPlacement).toBe("dropdown");

    instance.destroy();
  });

  it("autoFocus places a visible collapsed caret inside the empty input", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    document.body.appendChild(el); // focus only works on connected elements
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    const input = el.querySelector<HTMLElement>(".magicx-aia-input");
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    const sel = document.getSelection();
    expect(sel?.rangeCount).toBe(1);
    expect(sel?.isCollapsed).toBe(true);
    expect(input?.contains(sel?.anchorNode ?? null)).toBe(true);

    instance.destroy();
    el.remove();
  });

  it("fetches suggestions on mount and updates state", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
    });

    await vi.waitFor(() => {
      const state = instance.getState();
      expect(state.suggestions.length).toBeGreaterThan(0);
    });

    const state = instance.getState();
    expect(state.suggestions[0].parameter).toBe("task");
    expect(state.actionableSuggestions.length).toBe(1);
    expect(state.filteredOptions.length).toBe(2);

    instance.destroy();
  });

  it("setMode updates data-mode attribute", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    expect(el.dataset.mode).toBe("light");
    instance.setMode("dark");
    expect(el.dataset.mode).toBe("dark");

    instance.destroy();
  });

  it("update() changes data attributes", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    instance.update({ optionsPosition: "above", animations: false, optionsStyle: "classic" });
    expect(el.dataset.optionsPosition).toBe("above");
    expect(el.dataset.animations).toBe("off");
    expect(el.getAttribute("data-aia-options-style")).toBe("classic");

    instance.destroy();
  });

  it("reset() clears state and re-fetches", async () => {
    let fetchCount = 0;
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => {
        fetchCount++;
        return HttpResponse.json(TASK_RESPONSE);
      }),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      expect(fetchCount).toBeGreaterThanOrEqual(1);
    });

    const initialFetchCount = fetchCount;
    instance.reset();

    await vi.waitFor(() => {
      expect(fetchCount).toBeGreaterThan(initialFetchCount);
    });

    instance.destroy();
  });

  it("on() subscribes to events and returns unsubscribe function", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const onChange = vi.fn();
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    const off = instance.on("change", onChange);
    instance.setValue("hello");

    // onChange fires via store subscription on next tick
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalledWith("hello");
    });

    off();
    instance.setValue("world");
    // Give it time to potentially fire
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).toHaveBeenCalledTimes(1);

    instance.destroy();
  });

  it("destroy() cleans up without errors", () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    expect(() => instance.destroy()).not.toThrow();
  });

  it("pillsController.setActivePill reorders suggestions", async () => {
    const multiSuggestionResponse: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          {
            parameter: "task",
            text: "type",
            required: true,
            options: [{ text: "email", is_tappable: true, kind: "email" }],
          },
          {
            parameter: "goal",
            text: "goal",
            required: true,
            options: [{ text: "onboard", is_tappable: true, kind: null }],
          },
        ],
      },
      meta: { request_id: "test-2", request_at: "2026-03-03T12:00:00Z" },
    };

    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(multiSuggestionResponse),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      expect(instance.getState().actionableSuggestions.length).toBe(2);
    });

    expect(instance.getState().actionableSuggestions[0].parameter).toBe("task");
    instance.setActivePill(1);
    expect(instance.getState().actionableSuggestions[0].parameter).toBe("goal");
    // The tapped pill's first option is highlighted (so the pill reads selected).
    expect(instance.getState().activeDropdownIndex).toBe(0);

    instance.destroy();
  });

  it("auto: tapping the active pill highlights its first option, making it selected", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      dropdownTrigger: "auto",
    });
    instance.setFocused(true);

    await vi.waitFor(() => {
      expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
    });

    // Open with nothing highlighted → active pill sits in the `first` tier.
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().activeDropdownIndex).toBe(-1);
    expect(instance.getState().isActivePillSelected).toBe(false);

    // Tapping highlights the first option → pill becomes selected.
    instance.setActivePill(0);
    expect(instance.getState().activeDropdownIndex).toBe(0);
    expect(instance.getState().isActivePillSelected).toBe(true);

    instance.destroy();
    el.remove();
  });

  it("manual: tapping a pill opens the dropdown and highlights its first option (selected)", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const el = document.createElement("div");
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      dropdownTrigger: "manual",
    });

    await vi.waitFor(() => {
      expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
    });

    // Closed dropdown → not selected.
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(instance.getState().isActivePillSelected).toBe(false);

    instance.setActivePill(0);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().activeDropdownIndex).toBe(0);
    expect(instance.getState().isActivePillSelected).toBe(true);

    instance.destroy();
  });

  describe("placeholder prefix suppression", () => {
    const PLACEHOLDER_RESPONSE: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          { parameter: "placeholder", text: "Create a", required: true, options: [] },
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
      meta: { request_id: "test-ph", request_at: "2026-03-03T12:00:00Z" },
    };

    it("skips fetch while typed text is a prefix of the server placeholder, and fetches once deviated", async () => {
      let fetchCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () => {
          fetchCount++;
          return HttpResponse.json(PLACEHOLDER_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      // Wait for the initial mount fetch to land and the placeholder suggestion to be in state
      await vi.waitFor(() => {
        expect(fetchCount).toBe(1);
        expect(instance.getState().suggestions.some((s) => s.parameter === "placeholder")).toBe(
          true,
        );
      });

      // Type a case-insensitive prefix of "Create a" — no new fetch should fire,
      // even after the slow debounce window has elapsed.
      instance.handleTextChange("cr");
      await new Promise((r) => setTimeout(r, 400));
      expect(fetchCount).toBe(1);

      instance.handleTextChange("Create");
      await new Promise((r) => setTimeout(r, 400));
      expect(fetchCount).toBe(1);

      // Deviate from the placeholder — a fetch should now be scheduled.
      instance.handleTextChange("Createx");
      await vi.waitFor(() => {
        expect(fetchCount).toBe(2);
      });

      instance.destroy();
    });

    it("fetches on text that starts the placeholder when prependPlaceholder is false", async () => {
      let fetchCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () => {
          fetchCount++;
          return HttpResponse.json(PLACEHOLDER_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        prependPlaceholder: false,
      });
      await vi.waitFor(() => {
        expect(fetchCount).toBe(1);
        expect(instance.getState().placeholderText).toBe("Create a");
      });

      // "cr" starts "Create a", but the placeholder is only a hint here, so it is typed text like any other.
      instance.handleTextChange("cr");
      await vi.waitFor(() => {
        expect(fetchCount).toBe(2);
      });

      instance.destroy();
    });

    it("filters next-pill cached options without firing a fetch while typing past an exact-match promote", async () => {
      let fetchCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          fetchCount++;
          const body = (await request.json()) as { data: { raw_query: string } };
          // First request: empty query → placeholder + task pill
          if (body.data.raw_query === "") {
            return HttpResponse.json(PLACEHOLDER_RESPONSE);
          }
          // Subsequent request (after the email promote) → next pill
          return HttpResponse.json({
            data: {
              raw_query: body.data.raw_query,
              input: [],
              suggestions: [
                { parameter: "placeholder", text: "Create a", required: true, options: [] },
                {
                  parameter: "goal",
                  text: "goal",
                  required: true,
                  options: [
                    { text: "to onboard new users", is_tappable: true, kind: null },
                    { text: "to get feedback", is_tappable: true, kind: null },
                  ],
                },
              ],
            },
            meta: { request_id: "next", request_at: "2026-03-03T12:00:00Z" },
          } satisfies AutocompleteResponse);
        }),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      // Initial fetch lands with placeholder + task pill cached.
      await vi.waitFor(() => expect(fetchCount).toBe(1));

      // User types through the placeholder and into an exact-match option.
      instance.handleTextChange("Create a email");

      // maybePromoteExactMatch bolds "email" client-side, then the
      // post-promote fetch fires for the next pill.
      await vi.waitFor(() => {
        expect(instance.getState().completedParams).toHaveLength(1);
        expect(instance.getState().completedParams[0].text).toBe("email");
        expect(fetchCount).toBe(2);
      });
      await vi.waitFor(() => {
        expect(
          instance
            .getState()
            .suggestions.some(
              (s) =>
                s.parameter === "goal" &&
                (s.options ?? []).some((o) => o.text === "to onboard new users"),
            ),
        ).toBe(true);
      });

      // User starts typing "to" — both cached options contain "to", so no
      // request should fire. Wait past the slow-debounce window to be sure.
      instance.handleTextChange("Create a email t");
      await new Promise((r) => setTimeout(r, 400));
      expect(fetchCount).toBe(2);

      instance.handleTextChange("Create a email to");
      await new Promise((r) => setTimeout(r, 400));
      expect(fetchCount).toBe(2);

      instance.destroy();
    });
  });

  describe("optionOverrides", () => {
    // Regression: applyOptionOverrides used to MERGE override options with the
    // server's (prepend + dedupe) while the derive layer showed only the
    // override's. Server options the user never saw stayed in state and could
    // be exact-match promoted, and leaked into the re-edit options cache.
    const NEWSLETTER = { text: "newsletter", is_tappable: true, kind: null } as const;

    it("stores override options in place of server options", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        optionOverrides: { task: () => [NEWSLETTER] },
      });

      await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
      const state = instance.getState();
      const stored = state.suggestions.find((s) => s.parameter === "task");
      expect(stored?.options?.map((o) => o.text)).toEqual(["newsletter"]);
      expect(state.filteredOptions.map((o) => o.text)).toEqual(["newsletter"]);

      instance.destroy();
    });

    it("does not promote the exact text of a server option hidden by an override", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        optionOverrides: { task: () => [NEWSLETTER] },
      });
      await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

      // "email" is a server option for "task", but the override hides it.
      instance.handleTextChange("email");
      await new Promise((r) => setTimeout(r, 400));
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("promotes an override option's exact text and caches override options on the param", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        optionOverrides: { task: () => [NEWSLETTER] },
      });
      await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));

      instance.handleTextChange("newsletter");
      await vi.waitFor(() => {
        expect(instance.getState().completedParams).toHaveLength(1);
      });
      const param = instance.getState().completedParams[0];
      expect(param.text).toBe("newsletter");
      // Re-edit cache holds the override's options, not the server's.
      expect(param.options.map((o) => o.text)).toEqual(["newsletter"]);

      instance.destroy();
    });

    it("an override is asked again with the typed phrase, and its answer is what promotion consults", async () => {
      // The override answers on the SDK's typing debounce with the phrase the
      // user typed for the pill. Its answer is stored as the suggestion's
      // options, so the dropdown shows it and exact-match promotion reads it.
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const asked: string[] = [];
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        optionOverrides: {
          task: (q) => {
            asked.push(q);
            return q ? [{ text: `${q} digest`, is_tappable: true, kind: null }] : [NEWSLETTER];
          },
        },
      });
      await vi.waitFor(() => expect(instance.getState().suggestions.length).toBeGreaterThan(0));
      expect(asked).toEqual([""]);

      instance.handleTextChange("42");
      // Between two asks the previous answer is filtered locally: nothing in
      // [newsletter] matches "42", so the list is empty until the tick.
      expect(instance.getState().filteredOptions).toEqual([]);
      await vi.waitFor(() => expect(asked).toContain("42"));
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["42 digest"]);
      expect(instance.getState().completedParams).toHaveLength(0);

      // Typing the answered option in full promotes it — from the answer, on
      // the keystroke, exactly as a server option would.
      instance.handleTextChange("42 digest");
      await vi.waitFor(() => expect(instance.getState().completedParams).toHaveLength(1));
      expect(instance.getState().completedParams[0].text).toBe("42 digest");

      instance.destroy();
    });
  });

  describe("selectOption with placeholder prefix", () => {
    const PLACEHOLDER_RESPONSE: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          { parameter: "placeholder", text: "Create a", required: true, options: [] },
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
      meta: { request_id: "test-ph-sel", request_at: "2026-03-03T12:00:00Z" },
    };

    it("expands typed prefix of placeholder into placeholder + option on selection", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(PLACEHOLDER_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().placeholderText).toBe("Create a");
        expect(instance.getState().filteredOptions.length).toBe(2);
      });

      // User types "Cre" — a prefix of "Create a". No fetch fires (suppressed).
      instance.handleTextChange("Cre");

      const option = instance.getState().filteredOptions.find((o) => o.text === "email");
      expect(option).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: asserted above
      instance.selectOption(option!);

      expect(instance.getState().text).toBe("Create a email ");
      expect(instance.getState().completedParams).toHaveLength(1);
      expect(instance.getState().completedParams[0].text).toBe("email");

      instance.destroy();
    });

    it("shows the placeholder but does not prepend it when prependPlaceholder is false", async () => {
      let requests = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () => {
          requests++;
          return HttpResponse.json(PLACEHOLDER_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        prependPlaceholder: false,
      });

      await vi.waitFor(() => {
        expect(instance.getState().placeholderText).toBe("Create a");
        expect(instance.getState().filteredOptions.length).toBe(2);
      });

      const option = instance.getState().filteredOptions.find((o) => o.text === "email");
      // biome-ignore lint/style/noNonNullAssertion: two options asserted above
      instance.selectOption(option!);

      // Just the option (the input's first letter is capitalised as always), with no "Create a" before it.
      expect(instance.getState().text).toBe("Email ");
      expect(instance.getState().completedParams).toHaveLength(1);
      await vi.waitFor(() => expect(requests).toBe(2));

      instance.destroy();
    });

    it("picks an option over a typed prefix of the placeholder without restoring it when prependPlaceholder is false", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(PLACEHOLDER_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        prependPlaceholder: false,
      });
      await vi.waitFor(() => expect(instance.getState().filteredOptions.length).toBe(2));

      instance.handleTextChange("aut");
      const option = instance.getState().filteredOptions.find((o) => o.text === "automation");
      // biome-ignore lint/style/noNonNullAssertion: "aut" filters to automation
      instance.selectOption(option!);

      expect(instance.getState().text).toBe("automation ");

      instance.destroy();
    });

    it("uppercases the first letter when the user typed the placeholder prefix in lowercase", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(PLACEHOLDER_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().placeholderText).toBe("Create a");
      });

      // Bypass the auto-capitalize in the React layer by writing directly.
      instance.handleTextChange("cre");

      const option = instance.getState().filteredOptions.find((o) => o.text === "email");
      // biome-ignore lint/style/noNonNullAssertion: asserted in earlier test
      instance.selectOption(option!);

      expect(instance.getState().text).toBe("Create a email ");

      instance.destroy();
    });

    it("does not inject the placeholder when typed text is not a prefix of it", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(PLACEHOLDER_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().placeholderText).toBe("Create a");
      });

      // "Make" is NOT a prefix of "Create a" — placeholder must not be injected.
      // (Skip the deviation fetch by selecting before debounce completes.)
      instance.handleTextChange("Make");

      // "Make" is a real filter query (unlike a placeholder prefix), so it
      // filters every option out of the dropdown. Take the option off the
      // suggestion itself — selectOption accepts any option the consumer holds.
      expect(instance.getState().filteredOptions).toHaveLength(0);
      const option = instance
        .getState()
        .actionableSuggestions[0].options?.find((o) => o.text === "email");
      // biome-ignore lint/style/noNonNullAssertion: asserted in earlier test
      instance.selectOption(option!);

      expect(instance.getState().text).toBe("email ");

      instance.destroy();
    });
  });

  // A pill is an atomic chip: the caret sits beside it, never inside. Landing
  // on its trailing edge (where Backspace-over-the-following-space leaves you)
  // means "act on the whole pill" — Backspace deletes it, ArrowLeft selects it.
  describe("caret at a pill's trailing edge", () => {
    const TWO_OPTIONS: AutocompleteResponse = {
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
        ],
      },
      meta: { request_id: "test-edge", request_at: "2026-03-03T12:00:00Z" },
    };

    async function withOnePill() {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_OPTIONS),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(2);
      });
      const option = instance.getState().filteredOptions.find((o) => o.text === "email");
      // biome-ignore lint/style/noNonNullAssertion: asserted by the waitFor above
      instance.selectOption(option!);
      // "Email " — the pill spans [0, 5), with the convention trailing space.
      expect(instance.getState().text).toBe("Email ");
      expect(instance.getState().completedParams).toHaveLength(1);
      return { el, instance };
    }

    it("Backspace at the trailing edge deletes the whole pill, not one character", async () => {
      const { instance } = await withOnePill();

      // Offset 5 == end of "Email": where Backspace over the trailing space lands.
      expect(instance.removeParamAtCaret(5)).toBe(true);

      // Empty, NOT " ". A stranded space is non-empty text, which would keep
      // the placeholder suppressed and send the next request as `raw_query: " "`
      // instead of taking scheduleFetch's empty-session restart.
      expect(instance.getState().text).toBe("");
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("collapses the space seam so a deleted middle pill doesn't double-space", async () => {
      const { instance } = await withOnePill();
      // Put the pill between two spaces: "Send |Email| later".
      instance.handleTextChange("Send Email later");

      expect(instance.removeParamAtCaret("Send Email".length)).toBe(true);
      expect(instance.getState().text).toBe("Send later");

      instance.destroy();
    });

    it("drops a leading pill's separating space too", async () => {
      const { instance } = await withOnePill();
      instance.handleTextChange("Email later");

      expect(instance.removeParamAtCaret(5)).toBe(true);
      expect(instance.getState().text).toBe("later");

      instance.destroy();
    });

    // Clamping alone left a filterBase that pointed past the pill aimed at the
    // wrong word — or at the end of the text, which reads as an empty filter
    // query — until the next response happened to reset it.
    it("shifts filterBase left by what the delete removed, not just clamps it", async () => {
      const { instance } = await withOnePill();
      // Selecting an option parks filterBase at the end of the text (6).
      expect(instance.getState().filterBase).toBe(6);
      instance.handleTextChange("Send Email now");

      expect(instance.removeParamAtCaret("Send Email".length)).toBe(true);

      // filterBase 6 sat INSIDE the pill, so it collapses to the deletion
      // point (5). Clamping alone would have left it at 6, mid-word.
      expect(instance.getState().text).toBe("Send now");
      expect(instance.getState().filterBase).toBe(5);

      instance.destroy();
    });

    // The case above is decided by the Math.max floor, not the subtraction —
    // any non-zero removal collapses to the same 5. This one pins the shift
    // magnitude: only subtracting the full removed length gives 11.
    it("shifts a filterBase that sits well past the pill by the full removed length", async () => {
      const { instance } = await withOnePill();
      const second = instance.getState().filteredOptions.find((o) => o.text === "automation");
      // biome-ignore lint/style/noNonNullAssertion: TWO_OPTIONS always carries it
      instance.selectOption(second!);
      // "Email automation " — selecting parks filterBase at the end (17).
      expect(instance.getState().filterBase).toBe(17);
      instance.handleTextChange("Email automation later");

      // Delete the FIRST pill: 5 chars + the leading seam = 6 removed.
      expect(instance.removeParamAtCaret(5)).toBe(true);

      expect(instance.getState().text).toBe("automation later");
      // 17 pointed at the "l" of "later"; in the new text that "l" is at 11.
      // Clamp-only would have left 16, the end of the text.
      expect(instance.getState().filterBase).toBe(11);

      instance.destroy();
    });

    it("leaves a sibling pill bold and locatable when the pill before it goes", async () => {
      const { instance } = await withOnePill();
      const second = instance.getState().filteredOptions.find((o) => o.text === "automation");
      // biome-ignore lint/style/noNonNullAssertion: TWO_OPTIONS always carries it
      instance.selectOption(second!);
      expect(instance.getState().completedParams.map((p) => p.text)).toEqual([
        "Email",
        "automation",
      ]);

      expect(instance.removeParamAtCaret(5)).toBe(true);

      expect(instance.getState().text).toBe("automation ");
      expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["automation"]);
      // Still resolvable as a completed segment, i.e. still rendered as a pill.
      expect(
        instance
          .getState()
          .segments.filter((s) => s.type === "completed")
          .map((s) => s.value),
      ).toEqual(["automation"]);

      instance.destroy();
    });

    it("Backspace strictly inside a pill still demotes it and deletes one character", async () => {
      const { instance } = await withOnePill();

      // Offset 3 is mid-"Email" — only reachable by clicking into the pill.
      expect(instance.removeParamAtCaret(3)).toBe(true);

      expect(instance.getState().text).toBe("Emil ");
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("ArrowLeft at the trailing edge selects the pill and shows its options", async () => {
      const { instance } = await withOnePill();

      expect(instance.startEditingParamAtCaret(5)).toBe(true);

      const state = instance.getState();
      expect(state.editingParam?.text).toBe("Email");
      // Caret stays at the trailing edge — it never enters the pill.
      expect(state.caretOffset).toBe(5);
      expect(state.filteredOptions.map((o) => o.text)).toEqual(["email", "automation"]);

      instance.destroy();
    });

    // Hovering an option is enough to set activeDropdownIndex, so the highlight
    // is commonly live when the user arrows back through their text. At the
    // grid's left edge ArrowLeft has nowhere to go, so it must reach the pill
    // rather than being swallowed by grid navigation.
    it("ArrowLeft selects the pill even while a left-column option is highlighted", async () => {
      const { el, instance } = await withOnePill();
      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector("[data-aia-input]")).toBeTruthy();
      });
      instance.setActiveDropdownIndex(0); // left column

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: asserted in the waitFor above
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, 5); // the pill's trailing edge
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));

      expect(instance.getState().editingParam?.text).toBe("Email");

      instance.destroy();
      el.remove();
    });

    // Reachable as ArrowLeft (select pill) → ArrowDown (the ArrowDown branch
    // lets you descend into the grid while editing) → ArrowLeft. The
    // left-column fall-through must not collapse the edit session the user is
    // browsing options for.
    it("ArrowLeft from the grid's left column does not tear down an active re-edit", async () => {
      const { el, instance } = await withOnePill();
      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector("[data-aia-input]")).toBeTruthy();
      });

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: asserted in the waitFor above
      editable!.focus();
      expect(instance.startEditingParamAtCaret(5)).toBe(true);
      instance.setActiveDropdownIndex(0); // descended into the grid

      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));

      expect(instance.getState().editingParam?.text).toBe("Email");

      instance.destroy();
      el.remove();
    });

    // The whole point of selecting the pill: the next keystroke acts on all of
    // it, through the beforeinput → replaceEditingRange path. That route must
    // land on the same text as Backspace at the trailing edge — including
    // dropping the stranded space, or the placeholder stays suppressed and the
    // next request goes out as `raw_query: " "`.
    it("after ArrowLeft selection, a delete replaces the entire pill", async () => {
      const { instance } = await withOnePill();
      expect(instance.startEditingParamAtCaret(5)).toBe(true);

      expect(instance.replaceEditingRange("")).toBe(true);

      expect(instance.getState().text).toBe("");
      expect(instance.getState().completedParams).toHaveLength(0);

      instance.destroy();
    });

    it("keeps the separator when the selected pill is replaced by typing", async () => {
      const { instance } = await withOnePill();
      instance.handleTextChange("Email later");
      expect(instance.startEditingParamAtCaret(5)).toBe(true);

      // Not a delete — the typed text still needs its separating space.
      expect(instance.replaceEditingRange("x")).toBe(true);

      expect(instance.getState().text).toBe("x later");

      instance.destroy();
    });

    // Identified params render as chips indistinguishable from completed ones,
    // so Backspace has to treat them the same way. Re-edit stays completed-only
    // (they carry no cached options), which the second assertion pins.
    it("deletes an identified chip whole too, but never re-edits one", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json({
            data: {
              raw_query: "",
              input: [
                {
                  parameter: "topic",
                  text: "welcome email",
                  state: "completed",
                  source: "identified",
                },
              ],
              suggestions: [],
            },
            meta: { request_id: "test-ident", request_at: "2026-03-03T12:00:00Z" },
          } satisfies AutocompleteResponse),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      instance.handleTextChange("Send welcome email now");
      await vi.waitFor(() => {
        expect(instance.getState().identifiedParams.map((p) => p.text)).toEqual(["welcome email"]);
      });

      const chipEnd = "Send welcome email".length;
      expect(instance.startEditingParamAtCaret(chipEnd)).toBe(false);
      expect(instance.getState().editingParam).toBeNull();

      expect(instance.removeParamAtCaret(chipEnd)).toBe(true);
      expect(instance.getState().text).toBe("Send now");
      expect(instance.getState().identifiedParams).toHaveLength(0);

      instance.destroy();
      el.remove();
    });

    it("does not select a pill from any other caret position", async () => {
      const { instance } = await withOnePill();

      expect(instance.startEditingParamAtCaret(3)).toBe(false); // inside
      expect(instance.startEditingParamAtCaret(6)).toBe(false); // past the space
      expect(instance.getState().editingParam).toBeNull();

      instance.destroy();
    });
  });

  describe("dropdownTrigger", () => {
    it("auto: dropdown opens when textarea is focused and options are available", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        dropdownTrigger: "auto",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
      });

      // Focused on mount → dropdown is open
      instance.setFocused(true);
      expect(instance.getState().isDropdownOpen).toBe(true);

      // Blur → dropdown closes
      instance.setFocused(false);
      expect(instance.getState().isDropdownOpen).toBe(false);

      instance.destroy();
      el.remove();
    });

    it("manual: dropdown stays closed until pill is tapped", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        dropdownTrigger: "manual",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
      });

      // Dropdown should be closed even though options are available
      expect(instance.getState().isDropdownOpen).toBe(false);

      // Tap a pill → dropdown opens
      instance.setActivePill(0);
      expect(instance.getState().isDropdownOpen).toBe(true);

      instance.destroy();
    });

    it("manual: dropdown closes after selecting an option", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        dropdownTrigger: "manual",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
      });

      // Tap pill to open
      instance.setActivePill(0);
      expect(instance.getState().isDropdownOpen).toBe(true);

      // Select an option → dropdown closes
      const option = instance.getState().filteredOptions[0];
      instance.selectOption(option);
      expect(instance.getState().isDropdownOpen).toBe(false);

      instance.destroy();
    });

    it("ArrowDown navigates linearly when grid renders one column despite columns=2 prop", async () => {
      const THREE_OPTIONS_RESPONSE: AutocompleteResponse = {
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
                { text: "form", is_tappable: true, kind: "form" },
              ],
            },
          ],
        },
        meta: { request_id: "test-cols-1", request_at: "2026-03-03T12:00:00Z" },
      };
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector(".magicx-aia-grid")).toBeTruthy();
      });

      // Container query collapses the grid to one column at narrow widths;
      // simulate that by setting the computed track count to 1.
      const grid = el.querySelector<HTMLElement>(".magicx-aia-grid");
      // biome-ignore lint/style/noNonNullAssertion: asserted in waitFor above
      grid!.style.gridTemplateColumns = "1fr";

      instance.setActiveDropdownIndex(0);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(1);

      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(2);

      instance.destroy();
      el.remove();
    });

    it("ArrowDown interleaves columns when grid renders two columns", async () => {
      const THREE_OPTIONS_RESPONSE: AutocompleteResponse = {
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
                { text: "form", is_tappable: true, kind: "form" },
              ],
            },
          ],
        },
        meta: { request_id: "test-cols-2", request_at: "2026-03-03T12:00:00Z" },
      };
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector(".magicx-aia-grid")).toBeTruthy();
      });

      const grid = el.querySelector<HTMLElement>(".magicx-aia-grid");
      // biome-ignore lint/style/noNonNullAssertion: asserted in waitFor above
      grid!.style.gridTemplateColumns = "1fr 1fr";

      instance.setActiveDropdownIndex(0);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // 2-column column-major bucket order over [0,1,2]: [0, 2, 1]
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(2);

      // Index 2 sits on the bottom (last) row of the 2-col grid, so ArrowDown
      // exits to the input rather than wrapping.
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      instance.destroy();
      el.remove();
    });

    it("ArrowRight navigates within row when a wrapper element sits between option and grid", async () => {
      // Regression: framework wrappers (e.g. Angular's `<aia-suggestion-item>`)
      // put a component tag between the option `<div>` and the grid container.
      // `getEffectiveColumns()` used to read `firstOption.parentElement` and
      // call it the grid — but the wrapper's default `gridTemplateColumns` is
      // `"none"`, which split-by-space gives `["none"]` (length 1) and
      // collapsed ArrowLeft/Right to a single column. The walk-up implementation
      // skips wrappers and finds the real grid.
      const FOUR_OPTIONS_RESPONSE: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions: [
            {
              parameter: "task",
              text: "type",
              required: true,
              options: [
                { text: "alpha", is_tappable: true, kind: null },
                { text: "beta", is_tappable: true, kind: null },
                { text: "gamma", is_tappable: true, kind: null },
                { text: "delta", is_tappable: true, kind: null },
              ],
            },
          ],
        },
        meta: { request_id: "wrapper-2col", request_at: "2026-05-27T00:00:00Z" },
      };
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(FOUR_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(4);
      });
      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector(".magicx-aia-grid")).toBeTruthy();
      });

      // Simulate Angular's wrapper: re-parent option-0 into a fresh
      // `<aia-suggestion-item>` element that sits between the option and the
      // grid. The wrapper has no `gridTemplateColumns` set — its default is
      // `"none"`, the exact failure mode the walk-up fix addresses.
      const grid = el.querySelector<HTMLElement>(".magicx-aia-grid");
      // biome-ignore lint/style/noNonNullAssertion: asserted in waitFor
      grid!.style.gridTemplateColumns = "1fr 1fr";
      const firstOptionEl = el.querySelector<HTMLElement>('[data-aia-option][id$="option-0"]');
      // biome-ignore lint/style/noNonNullAssertion: just rendered
      const wrapper = document.createElement("aia-suggestion-item");
      // biome-ignore lint/style/noNonNullAssertion: rendered above
      firstOptionEl!.parentElement!.insertBefore(wrapper, firstOptionEl!);
      // biome-ignore lint/style/noNonNullAssertion: rendered above
      wrapper.appendChild(firstOptionEl!);

      instance.setActiveDropdownIndex(0);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: rendered by Tier 1
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      // With the walk-up fix, the keyboard controller finds the 2-column grid
      // even through the `<aia-suggestion-item>` wrapper.
      expect(instance.getState().activeDropdownIndex).toBe(1);

      instance.destroy();
      el.remove();
    });

    it("hidden: dropdown never opens", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        dropdownTrigger: "hidden",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBeGreaterThan(0);
      });

      // Dropdown should be closed
      expect(instance.getState().isDropdownOpen).toBe(false);

      // Even tapping a pill shouldn't open it
      instance.setActivePill(0);
      expect(instance.getState().isDropdownOpen).toBe(false);

      instance.destroy();
    });
  });

  describe("optionsPosition: above — keyboard", () => {
    const THREE_OPTIONS_RESPONSE: AutocompleteResponse = {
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
              { text: "form", is_tappable: true, kind: "form" },
            ],
          },
        ],
      },
      meta: { request_id: "test-above", request_at: "2026-03-03T12:00:00Z" },
    };

    it("ArrowUp from input opens dropdown highlighting the first option in the bottom row", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
        optionsPosition: "above",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector(".magicx-aia-grid")).toBeTruthy();
      });

      // Force the grid into 2 columns (container queries don't fire in jsdom).
      const grid = el.querySelector<HTMLElement>(".magicx-aia-grid");
      // biome-ignore lint/style/noNonNullAssertion: asserted in waitFor above
      grid!.style.gridTemplateColumns = "1fr 1fr";

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // 3 options in a 2-col grid → bottom row starts at index 2 (the only
      // item on its row). ArrowUp should land there, not on the top-left.
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(2);

      instance.destroy();
      el.remove();
    });

    it("ArrowDown on the bottom row exits the dropdown back to the input", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
        optionsPosition: "above",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelector(".magicx-aia-grid")).toBeTruthy();
      });

      const grid = el.querySelector<HTMLElement>(".magicx-aia-grid");
      // biome-ignore lint/style/noNonNullAssertion: asserted in waitFor above
      grid!.style.gridTemplateColumns = "1fr 1fr";

      // Pre-highlight the bottom-row option, then press ArrowDown.
      instance.setActiveDropdownIndex(2);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      instance.destroy();
      el.remove();
    });

    it("ArrowDown from input does NOT open the dropdown (ArrowUp owns opening when above)", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 2,
        optionsPosition: "above",
        dropdownTrigger: "manual",
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      // Manual trigger leaves the dropdown closed until something opens it.
      expect(instance.getState().isDropdownOpen).toBe(false);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      // Still closed, still no highlight.
      expect(instance.getState().isDropdownOpen).toBe(false);
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      instance.destroy();
      el.remove();
    });
  });

  describe("Tab picks the first or highlighted option", () => {
    const THREE_OPTIONS_RESPONSE: AutocompleteResponse = {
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
              { text: "form", is_tappable: true, kind: "form" },
            ],
          },
        ],
      },
      meta: { request_id: "test-tab", request_at: "2026-05-29T12:00:00Z" },
    };

    async function setupOpenDropdown() {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(THREE_OPTIONS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 1,
      });

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions.length).toBe(3);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(instance.getState().isDropdownOpen).toBe(true);
      });

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      const tab = (init: KeyboardEventInit = {}) =>
        // biome-ignore lint/style/noNonNullAssertion: editable asserted above
        editable!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true, ...init }),
        );
      const press = (key: string, init: KeyboardEventInit = {}) =>
        // biome-ignore lint/style/noNonNullAssertion: editable asserted above
        editable!.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
        );
      const down = () => press("ArrowDown");
      return { el, instance, tab, down };
    }

    it("picks the first option when nothing is highlighted", async () => {
      const { el, instance, tab } = await setupOpenDropdown();
      const selectSpy = vi.spyOn(instance, "selectOption");
      expect(instance.getState().activeDropdownIndex).toBe(-1);
      tab();
      expect(selectSpy.mock.calls[0]?.[0]).toMatchObject({ text: "email" });
      instance.destroy();
      el.remove();
    });

    it("picks the highlighted option", async () => {
      const { el, instance, tab, down } = await setupOpenDropdown();
      const selectSpy = vi.spyOn(instance, "selectOption");
      down(); // 0
      down(); // 1
      expect(instance.getState().activeDropdownIndex).toBe(1);
      tab();
      expect(selectSpy.mock.calls[0]?.[0]).toMatchObject({ text: "automation" });
      instance.destroy();
      el.remove();
    });

    it("Shift+Tab retreats the highlight without picking", async () => {
      const { el, instance, tab, down } = await setupOpenDropdown();
      const selectSpy = vi.spyOn(instance, "selectOption");
      down(); // 0
      down(); // 1
      tab({ shiftKey: true }); // back to 0
      expect(instance.getState().activeDropdownIndex).toBe(0);
      expect(selectSpy).not.toHaveBeenCalled();
      instance.destroy();
      el.remove();
    });

    it("Enter commits the option highlighted with the arrow keys", async () => {
      const { el, instance, down } = await setupOpenDropdown();
      const selectSpy = vi.spyOn(instance, "selectOption");
      down(); // highlight index 0
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      expect(selectSpy).toHaveBeenCalled();
      instance.destroy();
      el.remove();
    });

    it("footer hint with an empty input reads 'tab to select' through highlight/escape/reset", async () => {
      const { el, instance, down } = await setupOpenDropdown();
      const footerKey = () => el.querySelector(".magicx-aia-footer-key")?.textContent?.trim();
      const footerHint = () => el.querySelector(".magicx-aia-footer-hint")?.textContent?.trim();
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");

      // 1. Default — empty input, before any Tab. An empty input is the sole
      // state that surfaces "tab to select".
      expect(instance.getState().text).toBe("");
      expect(footerKey()).toBe("tab");
      expect(footerHint()).toBe("to select");

      // 2. A highlighted option → "enter to proceed" (highlight takes priority).
      down();
      expect(instance.getState().activeDropdownIndex).toBe(0);
      await vi.waitFor(() => {
        expect(footerKey()).toBe("enter");
        expect(footerHint()).toBe("to proceed");
      });

      // 3. Escape clears the highlight; the input is still empty → back to
      // "tab to select".
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(instance.getState().activeDropdownIndex).toBe(-1);
      await vi.waitFor(() => {
        expect(footerKey()).toBe("tab");
        expect(footerHint()).toBe("to select");
      });

      // 4. reset() — still empty, still "tab to select".
      instance.reset();
      await vi.waitFor(() => {
        expect(footerKey()).toBe("tab");
        expect(footerHint()).toBe("to select");
      });

      instance.destroy();
      el.remove();
    });

    it("does not re-append the footer node on re-render when it is already last", async () => {
      const { el, instance, down } = await setupOpenDropdown();
      const stack = el.querySelector<HTMLElement>(".aia-stack");
      const footer = el.querySelector<HTMLElement>(".magicx-aia-footer");
      // biome-ignore lint/style/noNonNullAssertion: dropdown is open in setup
      expect(stack!.lastElementChild).toBe(footer);

      // biome-ignore lint/style/noNonNullAssertion: same
      const appendSpy = vi.spyOn(stack!, "appendChild");
      // A highlight re-render keeps the stack's children unchanged.
      down();
      await vi.waitFor(() => {
        // Re-render happened (footer hint updated to the highlighted state).
        expect(el.querySelector(".magicx-aia-footer-key")?.textContent?.trim()).toBe("enter");
      });

      // The footer was not moved/re-appended (it was already last), and it's the
      // same node, still last.
      expect(appendSpy).not.toHaveBeenCalledWith(footer);
      expect(el.querySelector(".magicx-aia-footer")).toBe(footer);
      // biome-ignore lint/style/noNonNullAssertion: same
      expect(stack!.lastElementChild).toBe(footer);

      instance.destroy();
      el.remove();
    });

    it("picks the first option instead of filling the placeholder when a placeholder is visible", async () => {
      const PLACEHOLDER_WITH_OPTIONS: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions: [
            { parameter: "placeholder", text: "Create a", required: true, options: [] },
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
        meta: { request_id: "test-tab-ph", request_at: "2026-05-29T12:00:00Z" },
      };
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(PLACEHOLDER_WITH_OPTIONS),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().placeholderText).toBe("Create a");
        expect(instance.getState().filteredOptions.length).toBe(2);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(instance.getState().isDropdownOpen).toBe(true);
      });

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      const tab = () =>
        // biome-ignore lint/style/noNonNullAssertion: editable asserted above
        editable!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
        );

      // Tab picks the first option rather than committing the placeholder text.
      const selectSpy = vi.spyOn(instance, "selectOption");
      tab();
      expect(selectSpy).toHaveBeenCalledTimes(1);
      expect(selectSpy.mock.calls[0]?.[0]).toMatchObject({ text: "email" });

      instance.destroy();
      el.remove();
    });
  });

  describe("ArrowRight at end of input removes the active pill", () => {
    const TWO_PILLS_RESPONSE: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          {
            parameter: "type",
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
            options: [
              { text: "revenue", is_tappable: true, kind: "revenue" },
              { text: "growth", is_tappable: true, kind: "growth" },
            ],
          },
        ],
      },
      meta: { request_id: "test-arrowright", request_at: "2026-05-29T12:00:00Z" },
    };

    it("drops the active pill and promotes the next pill to active", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      expect(instance.getState().actionableSuggestions[0].text).toBe("type");

      instance.setFocused(true);

      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // Caret at end of the (empty) input + no highlighted option is the gate
      // for the pill-skip behavior.
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, plainTextLength(editable!));
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));

      // The "type" pill is gone entirely (not reordered) and "goal" is active.
      const after = instance.getState();
      expect(after.actionableSuggestions).toHaveLength(1);
      expect(after.actionableSuggestions[0].text).toBe("goal");
      // Dropdown now shows the new active pill's options.
      expect(after.filteredOptions.map((o) => o.text)).toEqual(["revenue", "growth"]);

      instance.destroy();
      el.remove();
    });

    it("leads the question with All when allOption is on, and picking All skips the question", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });
      // Past the starting state: the shopper has typed.
      instance.setValue("shoes ");

      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true);
      });
      expect(instance.getState().filteredOptions[0].text).toBe("All");

      instance.selectOption(instance.getState().filteredOptions[0]);

      const after = instance.getState();
      expect(after.actionableSuggestions.map((s) => s.text)).toEqual(["goal"]);
      expect(after.skippedParams.map((p) => p.parameter)).toEqual(["type"]);
      expect(after.completedParams).toEqual([]);
      expect(after.text).toBe("shoes ");

      instance.destroy();
      el.remove();
    });

    it("a tapped pill highlights its first answer, not All, so Enter answers it", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true);
      });

      instance.setActivePill(1);

      const state = instance.getState();
      expect(state.filteredOptions[0].selectsAll).toBe(true);
      expect(state.filteredOptions[state.activeDropdownIndex]?.text).toBe("revenue");
      instance.destroy();
      el.remove();
    });

    it("takes All off the screen once allOption is turned off", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true);
      });

      instance.update({ allOption: false });

      expect(instance.getState().filteredOptions.some((o) => o.selectsAll)).toBe(false);
      instance.destroy();
      el.remove();
    });

    it("Tab with nothing highlighted picks the first answer, not All", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true);
      });
      instance.setFocused(true);
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, plainTextLength(editable!));
      await vi.waitFor(() => {
        expect(instance.getState().isDropdownOpen).toBe(true);
      });
      const selectSpy = vi.spyOn(instance, "selectOption");
      expect(instance.getState().activeDropdownIndex).toBe(-1);

      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );

      expect(selectSpy.mock.calls[0]?.[0]).toMatchObject({
        text: instance.getState().actionableSuggestions[0]?.options?.[0]?.text,
      });
      expect(selectSpy.mock.calls[0]?.[0].selectsAll).toBeUndefined();
      expect(instance.getState().skippedParams).toEqual([]);

      instance.destroy();
      el.remove();
    });

    it("never leads the starting state's question with All, even once a pick from it changes the text", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      expect(instance.getState().filteredOptions.some((o) => o.selectsAll)).toBe(false);

      // The pick's text lands before the next response does
      instance.setValue("Women ");
      expect(instance.getState().filteredOptions.some((o) => o.selectsAll)).toBe(false);

      instance.destroy();
      el.remove();
    });

    it("drops the All mark from the question on screen once the text is back at the starting state", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, allOption: true });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().filteredOptions[0]?.selectsAll).toBe(true);
      });

      // Cleared back to the start, the question stays on screen without a new answer
      instance.setValue("");
      expect(instance.getState().actionableSuggestions[0].leadsWithAll).not.toBe(true);

      // So moving past the start again before the next answer does not bring All back
      instance.setValue("shoes ");
      expect(instance.getState().filteredOptions.some((o) => o.selectsAll)).toBe(false);

      instance.destroy();
      el.remove();
    });

    it("forgets the skips once the text is cleared, so a new search starts fresh", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.skipActivePill();
      expect(instance.getState().skippedParams).toHaveLength(1);

      instance.setValue("");

      expect(instance.getState().skippedParams).toEqual([]);
      instance.destroy();
      el.remove();
    });

    it("forgets the skips when typing clears a search that held a pick", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      // Given a pick, then a skip of a question
      instance.setValue("{{SHOES_1}} ");
      instance.setCompletedParams([
        {
          id: "pick-1",
          placeholder: "{{SHOES_1}}",
          parameter: "category",
          text: "Shoes",
          kind: null,
          suggestionParameter: "category",
          suggestionPlaceholder: "Category",
          options: [],
        },
      ]);
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      expect(instance.getState().completedParams).toHaveLength(1);
      instance.skipActivePill();
      expect(instance.getState().skippedParams).toHaveLength(1);

      // When the shopper deletes everything (text, then its picks, in two writes)
      instance.handleTextChange("");

      // Then the skips go with them
      expect(instance.getState().completedParams).toEqual([]);
      expect(instance.getState().skippedParams).toEqual([]);
      instance.destroy();
      el.remove();
    });

    it("forgets the skips when only whitespace is left", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.skipActivePill();

      instance.setValue(" ");

      expect(instance.getState().skippedParams).toEqual([]);
      instance.destroy();
      el.remove();
    });

    it("keeps a skip of the starting state's question, made with nothing typed", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      instance.skipActivePill();

      expect(instance.getState().skippedParams).toHaveLength(1);
      instance.destroy();
      el.remove();
    });

    it("adds no All while allOption is off, its default", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
      instance.setValue("shoes ");
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      expect(instance.getState().filteredOptions.some((o) => o.selectsAll)).toBe(false);
      instance.destroy();
      el.remove();
    });

    it("skipActivePill() performs the same skip via the public API", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      instance.skipActivePill();

      const after = instance.getState();
      expect(after.actionableSuggestions.map((s) => s.text)).toEqual(["goal"]);
      expect(after.skippedParams.map((p) => p.parameter)).toEqual(["type"]);

      instance.destroy();
      el.remove();
    });

    it("no-ops during the post-selection window so an answer can't be recorded as a skip", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      // Answer the active pill. For ~170ms (inSelectionAnimation) the answered
      // suggestion is still at index 0 while its fetch is in flight — a skip
      // in that window would mark the just-given answer as declined.
      instance.setFocused(true);
      instance.selectOption({ text: "email", is_tappable: true, kind: "email" });
      expect(instance.getState().inSelectionAnimation).toBe(true);

      instance.skipActivePill();

      expect(instance.getState().skippedParams).toHaveLength(0);
      // And the rendered button reflects the guard rather than silently
      // swallowing clicks: disabled even though uiLoading is suppressed.
      // (waitFor: renders are batched, so the DOM updates a tick later.)
      await vi.waitFor(() => {
        expect(el.querySelector<HTMLButtonElement>(".magicx-aia-skip")?.disabled).toBe(true);
      });

      instance.destroy();
      el.remove();
    });

    it("the option grid ignores a second tap inside the post-selection window", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
          await delay(300);
          return HttpResponse.json(TWO_PILLS_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(el.querySelectorAll("[data-aia-option]:not([data-aia-loading])").length).toBe(2);
      });

      // Answer the active pill by tapping its first option, then tap the
      // second option while the answered pill's options are still on screen
      // for the press animation. The second tap must not become a second
      // param for the same pill (a fast double-tap did exactly that).
      const rows = () => el.querySelectorAll<HTMLElement>("[data-aia-option]");
      rows()[0]?.click();
      expect(instance.getState().inSelectionAnimation).toBe(true);
      // Renders are batched in a microtask; let the post-answer render land
      // (well inside the 170ms window) before the second tap.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(instance.getState().inSelectionAnimation).toBe(true);
      rows()[1]?.click();

      expect(instance.getState().completedParams).toHaveLength(1);

      instance.destroy();
      el.remove();
    });

    it("no-ops during re-edit — an already answered param isn't skippable", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.selectOption({ text: "email", is_tappable: true, kind: "email" });
      await vi.waitFor(() => {
        expect(instance.getState().completedParams).toHaveLength(1);
        expect(instance.getState().inSelectionAnimation).toBe(false);
      });

      instance.startEditingParam(instance.getState().completedParams[0].id);
      expect(instance.getState().editingParam).not.toBeNull();
      const suggestionsBefore = instance.getState().suggestions;

      instance.skipActivePill();

      expect(instance.getState().skippedParams).toHaveLength(0);
      expect(instance.getState().suggestions).toBe(suggestionsBefore);

      instance.destroy();
      el.remove();
    });

    it("does not resurrect a pill skipped while a request was in flight", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
          await delay(250);
          return HttpResponse.json(TWO_PILLS_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      // Typing schedules a debounced fetch; wait for it to actually be on the
      // wire, then skip "type" mid-flight. The request went out before the
      // skip, so its response still suggests the dismissed type.
      instance.handleTextChange("Send an email to my customers");
      await vi.waitFor(() => {
        expect(instance.getState().isLoading).toBe(true);
      });
      instance.skipActivePill();
      expect(instance.getState().skippedParams.map((p) => p.parameter)).toEqual(["type"]);

      await vi.waitFor(() => {
        expect(instance.getState().isLoading).toBe(false);
      });

      // The stale response must not visually undo the skip.
      expect(instance.getState().actionableSuggestions.map((s) => s.parameter)).not.toContain(
        "type",
      );

      instance.destroy();
      el.remove();
    });

    it("Tier 1 renders the dropdown's skip button and clicking it skips the active pill", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.setFocused(true);

      // Empty input hides the button (mirrors the footer's "tab to select"
      // state); it appears once the user has typed. The caret report matters:
      // the dropdown only opens with the caret at the end of the text, which
      // real typing guarantees but a programmatic setValue doesn't.
      expect(el.querySelector(".magicx-aia-skip")).toBeNull();
      instance.handleTextChange("e");
      instance.handleCaretMove(1);

      const skip = await vi.waitFor(() => {
        const btn = el.querySelector<HTMLButtonElement>(".magicx-aia-skip");
        expect(btn).toBeTruthy();
        return btn;
      });
      expect(skip?.getAttribute("aria-label")).toBe("Skip type");
      skip?.click();

      const after = instance.getState();
      expect(after.actionableSuggestions.map((s) => s.text)).toEqual(["goal"]);
      expect(after.skippedParams.map((p) => p.parameter)).toEqual(["type"]);

      instance.destroy();
      el.remove();
    });

    it("omits the skip button when showSkipButton is false", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        showSkipButton: false,
      });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.setFocused(true);

      expect(el.querySelector(".magicx-aia-pill-bar")).toBeTruthy();
      expect(el.querySelector(".magicx-aia-skip")).toBeNull();

      instance.destroy();
      el.remove();
    });

    it("removes the last remaining pill and fires the skip-carrying fetch", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(1);
      });

      instance.setFocused(true);
      await vi.waitFor(() => {
        expect(instance.getState().isDropdownOpen).toBe(true);
      });
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, plainTextLength(editable!));

      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));

      // The last pill is gone and there are no options left to show. Skipping
      // the last cached pill fires an immediate fetch (so the server hears
      // about the skip), so the dropdown holds a loading skeleton instead of
      // closing outright — same as consuming the last cached pill by selection.
      const after = instance.getState();
      expect(after.actionableSuggestions).toHaveLength(0);
      expect(after.filteredOptions).toHaveLength(0);
      expect(after.isLoading).toBe(true);
      expect(after.skippedParams.map((p) => p.parameter)).toEqual(["task"]);

      instance.destroy();
      el.remove();
    });

    it("auto mode reopens the dropdown when the next fetch returns suggestions", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 1,
        dropdownTrigger: "auto",
      });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(1);
      });
      instance.setFocused(true);
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, plainTextLength(editable!));

      // Skip the last pill → its options are gone immediately.
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(instance.getState().filteredOptions).toHaveLength(0);

      // Next fetch returns fresh suggestions; typing moves the caret to the
      // end, so auto mode reopens the dropdown on its own.
      instance.handleTextChange("send an email");
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions.length).toBeGreaterThan(0);
      });
      // biome-ignore lint/style/noNonNullAssertion: same
      setCursorOffset(editable!, plainTextLength(editable!));
      await vi.waitFor(() => {
        expect(instance.getState().isDropdownOpen).toBe(true);
      });

      instance.destroy();
      el.remove();
    });

    /** Focus the editor and park the caret at the end — the skip gate. */
    function armSkip(el: HTMLElement): HTMLElement {
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      if (!editable) throw new Error("editor not rendered");
      editable.focus();
      setCursorOffset(editable, plainTextLength(editable));
      return editable;
    }

    function pressArrowRight(editable: HTMLElement) {
      editable.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    }

    it("sends skipped suggestions to the server as completed_params with text 'skipped'", async () => {
      const bodies: AutocompleteRequest[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          bodies.push((await request.json()) as AutocompleteRequest);
          return HttpResponse.json(TWO_PILLS_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.setFocused(true);
      const editable = armSkip(el);

      // Skipping with a cached pill left doesn't fetch — the next pill is shown
      // from cache and the skip rides along on whatever request goes out next.
      pressArrowRight(editable);
      expect(bodies).toHaveLength(1);
      expect(instance.getState().skippedParams.map((p) => p.parameter)).toEqual(["type"]);

      // Skipping the last cached pill consumes the cache, so a request fires —
      // carrying both skips.
      pressArrowRight(editable);
      await vi.waitFor(() => {
        expect(bodies).toHaveLength(2);
      });
      expect(bodies[1].data.completed_params).toEqual([
        { placeholder: "", parameter: "type", text: "skipped", kind: null },
        { placeholder: "", parameter: "goal", text: "skipped", kind: null },
      ]);

      instance.destroy();
      el.remove();
    });

    it("records a repeatedly skipped suggestion type only once", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.setFocused(true);
      const editable = armSkip(el);

      pressArrowRight(editable);
      pressArrowRight(editable);
      expect(instance.getState().skippedParams.map((p) => p.parameter)).toEqual(["type", "goal"]);

      // The (mock) server re-suggests both types; skipping "type" again must
      // not append a duplicate entry.
      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      pressArrowRight(editable);
      expect(instance.getState().skippedParams.map((p) => p.parameter)).toEqual(["type", "goal"]);

      instance.destroy();
      el.remove();
    });

    it("includes skipped suggestions in the onSubmit result", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TWO_PILLS_RESPONSE),
        ),
      );
      const results: AutocompleteResult[] = [];
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        columns: 1,
        onSubmit: (result) => results.push(result),
      });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      instance.handleTextChange("send a note");
      instance.setFocused(true);
      const editable = armSkip(el);
      pressArrowRight(editable);

      editable.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

      expect(results).toHaveLength(1);
      expect(results[0].completed_params).toEqual([
        { placeholder: "", parameter: "type", text: "skipped", kind: null },
      ]);

      instance.destroy();
      el.remove();
    });
  });

  // Previously a selection only reached the server once the cached pill list
  // ran dry, so every pill after the first was answered against suggestions
  // the server had computed before it knew any of the answers. Each answer now
  // goes back immediately, so the next parameter is conditioned on it.
  describe("every answered suggestion refetches", () => {
    const TWO_PILLS_RESPONSE: AutocompleteResponse = {
      data: {
        raw_query: "",
        input: [],
        suggestions: [
          {
            parameter: "type",
            text: "type",
            required: true,
            options: [{ text: "email", is_tappable: true, kind: "email" }],
          },
          {
            parameter: "goal",
            text: "goal",
            required: true,
            options: [{ text: "revenue", is_tappable: true, kind: null }],
          },
        ],
      },
      meta: { request_id: "test-refetch", request_at: "2026-08-11T12:00:00Z" },
    };

    function captureBodies() {
      const bodies: AutocompleteRequest[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          bodies.push((await request.json()) as AutocompleteRequest);
          return HttpResponse.json(TWO_PILLS_RESPONSE);
        }),
      );
      return bodies;
    }

    it("fetches after the first selection even though a cached pill remains", async () => {
      const bodies = captureBodies();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });
      expect(bodies).toHaveLength(1);

      // One of two pills answered — the old rule suppressed this request.
      instance.selectOption({ text: "email", is_tappable: true, kind: "email" });

      await vi.waitFor(() => {
        expect(bodies).toHaveLength(2);
      });
      // And it carries the answer, so the server can condition on it.
      expect(bodies[1].data.completed_params).toEqual([
        { placeholder: "{{TYPE_1}}", parameter: "type", text: "Email", kind: "email" },
      ]);
      expect(bodies[1].data.raw_query).toBe("{{TYPE_1}} ");

      instance.destroy();
    });

    it("issues exactly one request per selection", async () => {
      const bodies = captureBodies();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      instance.selectOption({ text: "email", is_tappable: true, kind: "email" });
      await vi.waitFor(() => {
        expect(bodies).toHaveLength(2);
      });

      // The immediate request must not be joined by a second one from the
      // debounced scheduler. Wait past both debounce windows (100ms / 300ms).
      await new Promise((r) => setTimeout(r, 400));
      expect(bodies).toHaveLength(2);

      instance.destroy();
    });

    it("does not wait for the debounce window's char-count gate", async () => {
      const bodies = captureBodies();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" }, columns: 1 });

      await vi.waitFor(() => {
        expect(instance.getState().actionableSuggestions).toHaveLength(2);
      });

      instance.selectOption({ text: "email", is_tappable: true, kind: "email" });

      // The request is in flight before control returns from selectOption: no
      // debounce timer, and no raw-query length delta to clear. (Under the old
      // rule this stayed false — no request fired at all with a pill cached.)
      expect(instance.getState().isLoading).toBe(true);
      await vi.waitFor(() => {
        expect(bodies).toHaveLength(2);
      });

      instance.destroy();
    });
  });

  // /api/suggest must tag `meta.source` the way the SDK's `pill`/`option`
  // telemetry already does (see telemetry.test.ts's "source defaults"
  // tests); without it every request reads as `endpoint-direct`, even from a
  // fully SDK-integrated product. This locks suggest-side parity with that
  // existing telemetry behavior.
  describe("source", () => {
    function captureSuggestSources() {
      const sources: (string | undefined)[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          const body = (await request.json()) as {
            meta: { source?: string };
          };
          sources.push(body.meta.source);
          return HttpResponse.json(TASK_RESPONSE);
        }),
      );
      return sources;
    }

    it("sends source: full-sdk on the initial mount fetch for renderMode 'full'", async () => {
      const sources = captureSuggestSources();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "full",
        apiConfig: { apiKey: "test" },
      });

      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));
      expect(sources[0]).toBe("full-sdk");

      instance.destroy();
    });

    it("sends source: headless-sdk on the initial mount fetch for renderMode 'dropdown'", async () => {
      const sources = captureSuggestSources();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "dropdown",
        apiConfig: { apiKey: "test" },
      });

      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));
      expect(sources[0]).toBe("headless-sdk");

      instance.destroy();
    });

    it("sends source: headless-sdk on the initial mount fetch for renderMode 'headless'", async () => {
      const sources = captureSuggestSources();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
      });

      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));
      expect(sources[0]).toBe("headless-sdk");

      instance.destroy();
    });

    it("explicit opts.source overrides the renderMode-derived default on /api/suggest", async () => {
      const sources = captureSuggestSources();
      const instance = new AIAutocomplete(document.createElement("div"), {
        renderMode: "headless",
        source: "full-sdk",
        apiConfig: { apiKey: "test" },
      });

      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));
      expect(sources[0]).toBe("full-sdk");

      instance.destroy();
    });

    it("keeps sending the same source on typing-triggered fetches within one session", async () => {
      const sources = captureSuggestSources();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, {
        renderMode: "full",
        apiConfig: { apiKey: "test" },
      });

      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));

      instance.setValue("pizza");
      await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(2));

      expect(sources.every((s) => s === "full-sdk")).toBe(true);

      instance.destroy();
    });
  });

  describe("session_id", () => {
    function captureSessionIds() {
      const sessionIds: string[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          const body = (await request.json()) as {
            meta: { session_id: string };
          };
          sessionIds.push(body.meta.session_id);
          return HttpResponse.json(TASK_RESPONSE);
        }),
      );
      return sessionIds;
    }

    it("sends a session_id on the initial mount fetch", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });

      expect(sessionIds[0]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );

      instance.destroy();
    });

    it("keeps the same session_id across typing-triggered fetches within one session", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });

      instance.setValue("hello world");
      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(2);
      });

      const unique = new Set(sessionIds);
      expect(unique.size).toBe(1);

      instance.destroy();
    });

    it("reset() after typing fires exactly one new fetch (not two)", async () => {
      let fetchCount = 0;
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () => {
          fetchCount++;
          return HttpResponse.json(TASK_RESPONSE);
        }),
      );
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => expect(fetchCount).toBe(1));

      instance.setValue("something the user typed");
      instance.reset();

      // Wait past the debounce window (~100ms) plus the slow debounce (~300ms)
      // to make sure no extra request is in flight.
      await new Promise((r) => setTimeout(r, 500));

      expect(fetchCount).toBe(2);

      instance.destroy();
    });

    it("rotates session_id after reset() — next fetch carries a new id", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      const instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });
      const initialId = sessionIds[0];

      instance.reset();
      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(2);
      });

      expect(sessionIds[sessionIds.length - 1]).not.toBe(initialId);

      instance.destroy();
    });

    it("Tier 1 (full): Enter key auto-resets and rotates session_id (no manual reset needed)", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const onSubmit = vi.fn();
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit,
      });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });
      const beforeSubmit = sessionIds[sessionIds.length - 1];

      instance.setValue("type something");
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

      expect(onSubmit).toHaveBeenCalledTimes(1);

      // No manual reset — the SDK should have done it.
      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThan(1);
      });
      expect(sessionIds[sessionIds.length - 1]).not.toBe(beforeSubmit);
      // Text was cleared by the auto-reset.
      expect(instance.getState().text).toBe("");

      instance.destroy();
      el.remove();
    });

    it("Tier 1 (full): built-in submit button click auto-resets", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const onSubmit = vi.fn();
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit,
      });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });
      const beforeSubmit = sessionIds[sessionIds.length - 1];

      instance.setValue("query");
      const button = el.querySelector<HTMLElement>("[data-aia-submit]");
      expect(button).toBeTruthy();
      // biome-ignore lint/style/noNonNullAssertion: asserted above
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

      expect(onSubmit).toHaveBeenCalledTimes(1);

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThan(1);
      });
      expect(sessionIds[sessionIds.length - 1]).not.toBe(beforeSubmit);
      expect(instance.getState().text).toBe("");

      instance.destroy();
      el.remove();
    });

    it("Tier 1 (full): resetOnSubmit: false keeps the query and session after Enter and the button", async () => {
      const sessionIds = captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const onSubmit = vi.fn();
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit,
        resetOnSubmit: false,
      });

      await vi.waitFor(() => {
        expect(sessionIds.length).toBeGreaterThanOrEqual(1);
      });
      const beforeSubmit = sessionIds[sessionIds.length - 1];

      instance.setValue("black shirt");
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      // The first submit is in progress until its page takes over, and a
      // second one is ignored meanwhile; the shopper coming back ends it.
      const back = new Event("pageshow");
      Object.defineProperty(back, "persisted", { value: true });
      window.dispatchEvent(back);
      const button = el.querySelector<HTMLElement>("[data-aia-submit]");
      // biome-ignore lint/style/noNonNullAssertion: built-in button is rendered by default
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(instance.getState().text).toBe("black shirt");
      // A reset would issue its empty-session fetch synchronously; none did.
      expect(sessionIds[sessionIds.length - 1]).toBe(beforeSubmit);

      // Still the consumer's to start a new session when it wants one.
      instance.reset();
      expect(instance.getState().text).toBe("");

      instance.destroy();
      el.remove();
    });

    it("Tier 1 (full): with submitProgress off, Enter and then the button both submit the kept query", async () => {
      captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const onSubmit = vi.fn();
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit,
        resetOnSubmit: false,
        submitProgress: false,
      });

      instance.setValue("black shirt");
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
      editable!.focus();
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      const button = el.querySelector<HTMLElement>("[data-aia-submit]");
      // biome-ignore lint/style/noNonNullAssertion: built-in button is rendered by default
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(instance.getState().text).toBe("black shirt");

      instance.destroy();
      el.remove();
    });

    it("Tier 1 (full): with submitProgress off, update({ resetOnSubmit }) takes effect on the next Enter of the same query", async () => {
      captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit: vi.fn(),
        resetOnSubmit: false,
        submitProgress: false,
      });
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      const enter = () =>
        // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
        editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.focus();

      instance.setValue("kept");
      enter();
      expect(instance.getState().text).toBe("kept");

      instance.update({ resetOnSubmit: true });
      enter();
      expect(instance.getState().text).toBe("");

      instance.destroy();
      el.remove();
    });

    it("Tier 1 (full): update({ resetOnSubmit }) takes effect on the next submit", async () => {
      captureSessionIds();
      const el = document.createElement("div");
      document.body.appendChild(el);
      const instance = new AIAutocomplete(el, {
        apiConfig: { apiKey: "test" },
        onSubmit: vi.fn(),
        resetOnSubmit: false,
      });
      const editable = el.querySelector<HTMLElement>("[data-aia-input]");
      const enter = () =>
        // biome-ignore lint/style/noNonNullAssertion: editable is built by renderInput
        editable!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      // biome-ignore lint/style/noNonNullAssertion: same
      editable!.focus();

      instance.setValue("kept");
      enter();
      expect(instance.getState().text).toBe("kept");

      instance.update({ resetOnSubmit: true });
      // A changed query: the submit in progress ignores a repeat of the same one.
      instance.setValue("kept, then cleared");
      enter();
      expect(instance.getState().text).toBe("");

      instance.destroy();
      el.remove();
    });

    it("Tier 3 (headless): Enter key fires onSubmit WITHOUT auto-reset (consumer owns it)", async () => {
      captureSessionIds();
      const el = document.createElement("div");
      const onSubmit = vi.fn();
      const instance = new AIAutocomplete(el, {
        renderMode: "headless",
        apiConfig: { apiKey: "test" },
        onSubmit,
      });

      instance.setValue("typed query");
      instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      // No auto-reset — text remains. Tier 2/3 consumers must call reset() themselves.
      expect(instance.getState().text).toBe("typed query");

      instance.destroy();
    });
  });
});
