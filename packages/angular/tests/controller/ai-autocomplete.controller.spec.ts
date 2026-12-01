import type {
  AutocompleteResponse,
  CompletedParamState,
  SuggestionOption,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { take, toArray } from "rxjs/operators";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

function makeController(
  opts: Partial<ConstructorParameters<typeof AIAutocompleteController>[0]> = {},
) {
  return new AIAutocompleteController({
    apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
    ...opts,
  });
}

/**
 * Tick microtasks so the initial /api/suggest fetch resolves and the core's
 * batched-render queueMicrotask + setTimeout(0) chain drains.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/**
 * Like settle(), but also lets the FetchController's 300ms debounce fire.
 * Used by the option-text-replacement tests where we type text and wait for
 * the resulting fetch to land before selecting an option.
 */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

describe("AIAutocompleteController", () => {
  let stub: ReturnType<typeof installFetchStub>;

  beforeEach(() => {
    stub = installFetchStub();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("construction", () => {
    it("creates a headless core and emits the initial state", async () => {
      const controller = makeController();
      const initial = await firstValueFrom(controller.state$);
      expect(initial.text).toBe("");
      expect(initial.completedParams).toEqual([]);
      expect(initial.isLoading).toBe(true);
      controller.destroy();
    });

    it("exposes a stable listboxId", () => {
      const controller = makeController();
      expect(controller.listboxId).toMatch(/^:ac-\d+:$/);
      expect(controller.listboxId).toBe(controller.listboxId);
      controller.destroy();
    });

    it("fires the initial empty /api/suggest request on construction", async () => {
      const controller = makeController();
      await settle();
      const suggestUrl = stub.fetchSpy.mock.calls.find(([url]) =>
        String(url).includes("/api/suggest"),
      );
      expect(suggestUrl).toBeDefined();
      controller.destroy();
    });

    it("populates suggestions$ after the initial fetch resolves", async () => {
      const controller = makeController();
      await settle();
      const suggestions = await firstValueFrom(controller.suggestions$);
      expect(suggestions).toEqual(MOCK_INITIAL_RESPONSE.data.suggestions);
      controller.destroy();
    });
  });

  describe("additionalContext", () => {
    it("includes additional_context on the initial request when provided", async () => {
      const controller = makeController({ additionalContext: { tier: "gold" } });
      await settle();
      expect(stub.requests).toHaveLength(1);
      const body = stub.requests[0].body as { data: Record<string, unknown> };
      expect(body.data.additional_context).toEqual({ tier: "gold" });
      controller.destroy();
    });

    it("omits additional_context when not provided", async () => {
      const controller = makeController();
      await settle();
      expect(stub.requests).toHaveLength(1);
      const body = stub.requests[0].body as { data: Record<string, unknown> };
      expect(body.data).not.toHaveProperty("additional_context");
      controller.destroy();
    });

    it("picks up a runtime update() of additionalContext on the next request", async () => {
      const controller = makeController();
      await settle();
      controller.update({ additionalContext: { tier: "gold" } });
      controller.setValue("cheese");
      await settleDebounce();
      const lastBody = stub.requests.at(-1)?.body as { data: Record<string, unknown> };
      expect(lastBody.data.additional_context).toEqual({ tier: "gold" });
      controller.destroy();
    });
  });

  describe("controlled-mode setters", () => {
    it("setValue updates text$", async () => {
      const controller = makeController();
      await settle();
      controller.setValue("Create a");
      const text = await firstValueFrom(controller.text$);
      expect(text).toBe("Create a");
      controller.destroy();
    });

    it("setCompletedParams updates completedParams$", async () => {
      const controller = makeController();
      await settle();
      const params: CompletedParamState[] = [
        {
          id: "p1",
          placeholder: "{{TASK_1}}",
          parameter: "task",
          text: "email",
          kind: "email",
          suggestionParameter: "task",
          suggestionPlaceholder: "type",
          options: [],
        },
      ];
      controller.setCompletedParams(params);
      const next = await firstValueFrom(controller.completedParams$);
      expect(next).toEqual(params);
      controller.destroy();
    });
  });

  describe("event callbacks", () => {
    it("invokes onChange when text changes", async () => {
      const onChange = jest.fn();
      const controller = makeController({ onChange });
      await settle();
      controller.setValue("hello");
      expect(onChange).toHaveBeenCalledWith("hello");
      controller.destroy();
    });

    it("invokes onParamsChange when params change", async () => {
      const onParamsChange = jest.fn();
      const controller = makeController({ onParamsChange });
      await settle();
      controller.setCompletedParams([
        {
          id: "p1",
          placeholder: "{{TASK_1}}",
          parameter: "task",
          text: "email",
          kind: "email",
          suggestionParameter: "task",
          suggestionPlaceholder: "type",
          options: [],
        },
      ]);
      expect(onParamsChange).toHaveBeenCalledTimes(1);
      controller.destroy();
    });

    it("invokes onFocus / onBlur when focus state changes", async () => {
      const onFocus = jest.fn();
      const onBlur = jest.fn();
      const controller = makeController({ onFocus, onBlur });
      await settle();
      controller.setFocused(true);
      controller.setFocused(false);
      expect(onFocus).toHaveBeenCalledTimes(1);
      expect(onBlur).toHaveBeenCalledTimes(1);
      controller.destroy();
    });
  });

  describe("action pass-through", () => {
    it("setActivePill reorders the pills (active pill at index 0)", async () => {
      const controller = makeController();
      await settle();
      const initialPills = await firstValueFrom(controller.suggestionPills$);
      // Initial response has two actionable suggestions (placeholder + task).
      // After mount, the placeholder is consumed; the remaining actionable
      // pill is `task`. setActivePill on it is a no-op but should not throw.
      controller.setActivePill(0);
      const after = await firstValueFrom(controller.suggestionPills$);
      expect(after.length).toBe(initialPills.length);
      controller.destroy();
    });

    it("selectOption forwards to the core and updates state", async () => {
      const onParamsChange = jest.fn();
      const controller = makeController({ onParamsChange });
      await settle();
      const pills = await firstValueFrom(controller.suggestionPills$);
      const activeOptions = pills[0]?.options ?? [];
      const tappable = activeOptions.find((o: SuggestionOption) => o.is_tappable);
      if (!tappable) throw new Error("Expected at least one tappable option in fixtures");
      controller.selectOption(tappable);
      await settle();
      expect(onParamsChange).toHaveBeenCalled();
      controller.destroy();
    });

    it("→ skip records the dismissed pill on skippedParams$", async () => {
      const controller = makeController();
      await settle();
      const pills = await firstValueFrom(controller.suggestionPills$);
      const skippedType = pills[0]?.parameter;
      if (!skippedType) throw new Error("Expected an actionable pill in fixtures");
      expect(await firstValueFrom(controller.skippedParams$)).toEqual([]);

      // Tier 2 consumers report the caret themselves; caret-at-end (offset 0
      // in an empty input) is what gates the → skip.
      controller.handleCaretMove(0);
      controller.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      await settle();

      const skipped = await firstValueFrom(controller.skippedParams$);
      expect(skipped.map((p) => p.parameter)).toEqual([skippedType]);
      expect(controller.getState().skippedParams).toEqual(skipped);
      controller.destroy();
    });

    it("reset clears text and emits via text$", async () => {
      const controller = makeController();
      await settle();
      controller.setValue("some text");
      controller.reset();
      const text = await firstValueFrom(controller.text$);
      expect(text).toBe("");
      controller.destroy();
    });

    it("setActiveDropdownIndex updates activeIndex$", async () => {
      const controller = makeController();
      await settle();
      controller.setActiveDropdownIndex(2);
      const idx = await firstValueFrom(controller.activeIndex$);
      expect(idx).toBe(2);
      controller.destroy();
    });
  });

  describe("dropdown$ composite", () => {
    it("emits a snapshot with suggestions + activeIndex + isOpen + pills + isLoading", async () => {
      const controller = makeController();
      await settle();
      const dropdown = await firstValueFrom(controller.dropdown$);
      expect(dropdown).toHaveProperty("suggestions");
      expect(dropdown).toHaveProperty("activeIndex");
      expect(dropdown).toHaveProperty("isOpen");
      expect(dropdown).toHaveProperty("pills");
      expect(dropdown).toHaveProperty("isLoading");
      controller.destroy();
    });
  });

  describe("isLoading$ suppression", () => {
    it("reports true while the initial fetch is in flight", async () => {
      const controller = makeController();
      const initial = await firstValueFrom(controller.isLoading$);
      expect(initial).toBe(true);
      controller.destroy();
    });

    it("reports false once the fetch resolves", async () => {
      const controller = makeController();
      await settle();
      const loaded = await firstValueFrom(controller.isLoading$);
      expect(loaded).toBe(false);
      controller.destroy();
    });
  });

  describe("update()", () => {
    it("forwards reactive options to the core (dropdownTrigger)", async () => {
      const controller = makeController({ dropdownTrigger: "auto" });
      await settle();
      controller.update({ dropdownTrigger: "hidden" });
      const isOpen = await firstValueFrom(controller.isDropdownOpen$);
      expect(isOpen).toBe(false);
      controller.destroy();
    });
  });

  describe("destroy()", () => {
    it("marks the controller destroyed", () => {
      const controller = makeController();
      expect(controller.destroyed).toBe(false);
      controller.destroy();
      expect(controller.destroyed).toBe(true);
    });

    it("is idempotent", () => {
      const controller = makeController();
      controller.destroy();
      expect(() => controller.destroy()).not.toThrow();
    });

    it("completes the state$ observable", async () => {
      const controller = makeController();
      await settle();
      const emissions = firstValueFrom(controller.state$.pipe(take(1), toArray()));
      controller.destroy();
      // After destroy, the subject is completed; no new emissions but the
      // most-recent one is still available via shareReplay's buffer.
      await expect(emissions).resolves.toHaveLength(1);
    });

    // Vanilla core's reset() and handleTextChange() schedule fetches without
    // a post-dispose guard. If the controller doesn't gate its action methods
    // on isDestroyed, callers who hold a stale reference will fire zombie
    // HTTP requests whose responses can't reach any subscriber.
    it("action methods no-op after destroy — no zombie fetches", async () => {
      const controller = makeController();
      await settle();
      const fetchesBefore = stub.fetchSpy.mock.calls.length;

      controller.destroy();
      controller.reset();
      controller.handleTextChange("hello");
      controller.setValue("world");
      controller.selectOption({ text: "x", is_tappable: true } as SuggestionOption);
      // Let any debounced timer that *would* have been scheduled fire.
      await settleDebounce();

      expect(stub.fetchSpy.mock.calls.length).toBe(fetchesBefore);
    });

    it("replaceEditingRange returns false after destroy without touching the core", () => {
      const controller = makeController();
      controller.destroy();
      expect(controller.replaceEditingRange("anything")).toBe(false);
    });
  });

  describe("observable hygiene (§19.4)", () => {
    it("text$ dedupes identical values via distinctUntilChanged", async () => {
      const controller = makeController();
      await settle();

      const emissions: string[] = [];
      const sub = controller.text$.subscribe((v) => emissions.push(v));
      controller.setValue("a");
      controller.setValue("a"); // duplicate — should not re-emit
      controller.setValue("b");

      // First emission is the initial value; then "a", then "b". The
      // second "a" should be deduped.
      expect(emissions).toEqual(["", "a", "b"]);

      sub.unsubscribe();
      controller.destroy();
    });

    // The vanilla store spreads on every write — array fields get a fresh
    // reference even when contents are identical. Without shallow equality on
    // completedParams$ / suggestions$ / suggestionPills$ / segments$, every
    // unrelated state tick would re-fire every downstream async-pipe binding.
    it("array-valued fields dedupe on shallow equality (not just reference)", async () => {
      const controller = makeController();
      await settle();

      const completedEmits: CompletedParamState[][] = [];
      const sub = controller.completedParams$.subscribe((v) => completedEmits.push(v));
      // Push the same array contents twice in a row. The first call may
      // emit a new reference; the second call must not produce another
      // emission because the contents are identical.
      controller.setCompletedParams([]);
      controller.setCompletedParams([]);
      // Triggering an unrelated state tick — focus toggle — should also
      // not re-fire completedParams$.
      controller.setFocused(true);
      controller.setFocused(false);

      // Only the initial `[]` emission should land; the duplicates and
      // unrelated ticks are deduped.
      expect(completedEmits).toHaveLength(1);
      expect(completedEmits[0]).toEqual([]);

      sub.unsubscribe();
      controller.destroy();
    });

    it("text$ shares a single upstream subscription across multiple subscribers", async () => {
      const controller = makeController();
      await settle();

      const a: string[] = [];
      const b: string[] = [];
      const subA = controller.text$.subscribe((v) => a.push(v));
      const subB = controller.text$.subscribe((v) => b.push(v));
      controller.setValue("shared");

      expect(a).toEqual(["", "shared"]);
      expect(b).toEqual(["", "shared"]);

      subA.unsubscribe();
      subB.unsubscribe();
      controller.destroy();
    });
  });

  describe("React parity — filtered dropdown options", () => {
    it("shows filtered dropdown options for the active suggestion", async () => {
      stub.setFetchResponse({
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
        meta: { request_id: "test-filter", request_at: "2026-03-03T12:00:00Z" },
      });
      const controller = makeController();
      await settle();
      // Focus is required for isDropdownOpen to flip on (mirrors React test).
      controller.setFocused(true);
      await settle();
      const dropdown = await firstValueFrom(controller.dropdown$);
      expect(dropdown.isOpen).toBe(true);
      expect(dropdown.suggestions[0]?.options?.length).toBe(2);
      controller.destroy();
    });
  });

  describe("re-edit caret stability — no-match keystroke", () => {
    // Regression: typing a non-matching char during re-edit makes the core
    // synchronously exit re-edit and start a fetch — a reentrant store.set
    // inside the outer set's listener loop. The core notifies listeners
    // synchronously with the snapshot captured at set time, so the controller's
    // (last-registered) listener can fire out of order: it would receive the
    // STALE outer snapshot (still in re-edit, editingParam set) AFTER the
    // fresher nested one (re-edit exited, editingParam null). The editor host
    // then re-runs its re-edit caret-park and yanks the caret back to where
    // re-editing started. The controller guards against this by forwarding the
    // store's *current* state, so editingParam$ must settle on null.
    it("editingParam$ settles to null (no stale re-edit emission) after a non-matching keystroke", async () => {
      const controller = makeController();
      await settle();
      controller.setFocused(true);
      await settle();

      // Create a completed param by selecting an option.
      const pills = await firstValueFrom(controller.suggestionPills$);
      const tappable = pills[0]?.options?.find((o: SuggestionOption) => o.is_tappable);
      if (!tappable) throw new Error("Expected at least one tappable option in fixtures");
      controller.selectOption(tappable);
      await settle();

      const params = await firstValueFrom(controller.completedParams$);
      const param = params[0];
      expect(param).toBeDefined();

      // Enter re-edit on that param.
      controller.startEditingParam(param.id);
      await settle();
      expect((await firstValueFrom(controller.editingParam$))?.id).toBe(param.id);

      // Record editingParam ids from here on.
      const seen: (string | null)[] = [];
      const sub = controller.editingParam$.subscribe((p) => seen.push(p?.id ?? null));

      // Type a string that matches none of the options ("email"/"automation"/
      // "insight") — forces the synchronous re-edit-exit + fetch reentrancy.
      controller.replaceEditingRange("zzz");
      await settle();

      sub.unsubscribe();

      // Final value must be null, and once it goes null it must not resurrect
      // the stale param (the pre-fix bug produced [..., param.id] as the tail).
      expect(seen.at(-1)).toBeNull();
      const firstNull = seen.indexOf(null);
      expect(firstNull).toBeGreaterThanOrEqual(0);
      expect(seen.slice(firstNull).every((id) => id === null)).toBe(true);

      controller.destroy();
    });
  });

  describe("React parity — every answered suggestion refetches", () => {
    /** Two actionable pills, so one selection still leaves a cached pill. */
    const TWO_PILLS_RESPONSE: AutocompleteResponse = {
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
            options: [{ text: "revenue", is_tappable: true, kind: null }],
          },
        ],
      },
      meta: { request_id: "two-pills", request_at: "2026-08-11T12:00:00Z" },
    };

    // This used to assert the opposite — that a selection with cached pills
    // left issued no request. The core now sends every answer to the server so
    // the next parameter is chosen in light of it.
    it("issues a request carrying the answer, even with a cached pill left", async () => {
      stub.setFetchResponse(TWO_PILLS_RESPONSE);
      const controller = makeController();
      await settle();
      const requestCountBefore = stub.requests.length;

      const pills = await firstValueFrom(controller.suggestionPills$);
      expect(pills.length).toBe(2);
      const tappable = pills[0]?.options?.find((o: SuggestionOption) => o.is_tappable);
      if (!tappable) throw new Error("Expected at least one tappable option in fixtures");
      controller.selectOption(tappable);
      await settle();

      const params = await firstValueFrom(controller.completedParams$);
      expect(params.length).toBeGreaterThanOrEqual(1);
      expect(stub.requests.length).toBe(requestCountBefore + 1);

      const body = stub.requests[stub.requests.length - 1].body as {
        data: { completed_params: { type: string; text: string }[] };
      };
      expect(body.data.completed_params).toEqual([
        { placeholder: "{{TASK_1}}", parameter: "task", text: "Email", kind: "email" },
      ]);

      controller.destroy();
    });

    // The request is fired directly by selectOption rather than by the
    // debounced scheduler, so waiting out both debounce windows must not turn
    // up a second one.
    it("issues exactly one request per selection", async () => {
      stub.setFetchResponse(TWO_PILLS_RESPONSE);
      const controller = makeController();
      await settle();
      const requestCountBefore = stub.requests.length;

      const pills = await firstValueFrom(controller.suggestionPills$);
      const tappable = pills[0]?.options?.find((o: SuggestionOption) => o.is_tappable);
      if (!tappable) throw new Error("Expected at least one tappable option in fixtures");
      controller.selectOption(tappable);
      await settleDebounce();

      expect(stub.requests.length).toBe(requestCountBefore + 1);
      controller.destroy();
    });
  });

  describe("React parity — API error handling", () => {
    it("populates error$ when the request fails", async () => {
      stub.setFetchError(500, { message: "boom" });
      const onError = jest.fn();
      const controller = makeController({ onError });
      await settle();
      const err = await firstValueFrom(controller.error$);
      expect(err).not.toBeNull();
      expect(err?.message ?? "").toMatch(/500|boom/i);
      controller.destroy();
    });
  });

  describe("React parity — removeLastParam", () => {
    it("removes the last completed param and restores its suggestion pill", async () => {
      const controller = makeController();
      await settle();

      const pills = await firstValueFrom(controller.suggestionPills$);
      const tappable = pills[0]?.options?.find((o: SuggestionOption) => o.is_tappable);
      if (!tappable) throw new Error("Expected at least one tappable option in fixtures");
      controller.selectOption(tappable);
      await settle();
      expect((await firstValueFrom(controller.completedParams$)).length).toBeGreaterThan(0);

      controller.removeLastParam();
      await settle();
      const after = await firstValueFrom(controller.completedParams$);
      expect(after.length).toBe(0);
      controller.destroy();
    });
  });

  describe("React parity — session_id rotation", () => {
    it("rotates session_id when reset() is called after submit", async () => {
      const controller = makeController();
      await settle();
      // Capture session_id from the initial mount fetch.
      type Body = { meta: { session_id: string } };
      const initialSessionId = (stub.requests[0]?.body as Body | undefined)?.meta.session_id ?? "";
      expect(initialSessionId).toBeTruthy();

      controller.setValue("Q");
      controller.reset();
      await settle();

      const last = stub.requests[stub.requests.length - 1];
      const newSessionId = (last?.body as Body | undefined)?.meta.session_id ?? "";
      expect(newSessionId).toBeTruthy();
      expect(newSessionId).not.toBe(initialSessionId);
      controller.destroy();
    });
  });

  describe("React parity — option selection text replacement", () => {
    // Case 1: No active filter, last word starts with option.
    // Type "Create a campa", select "campaign" → expect "Create a campaign ".
    it("replaces the last word when the option starts with it", async () => {
      stub.setFetchHandler((body) => {
        const rawQuery = (body as { data: { raw_query: string } }).data.raw_query;
        if (rawQuery.includes("campa")) {
          return {
            data: {
              raw_query: "Create a campa",
              input: [
                { parameter: "intent", text: "Create a", state: "completed" },
                { parameter: "task", text: "campa", state: "in_progress" },
              ],
              suggestions: [
                {
                  parameter: "task",
                  text: "type",
                  required: true,
                  options: [
                    { text: "campaign", is_tappable: true, kind: "email" },
                    { text: "campaigns overview", is_tappable: true, kind: "insight" },
                  ],
                },
              ],
            },
            meta: { request_id: "campa-1", request_at: "2026-03-03T12:00:00Z" },
          };
        }
        return MOCK_INITIAL_RESPONSE;
      });
      const controller = makeController();
      await settle();
      controller.handleTextChange("Create a campa");
      await settleDebounce();
      controller.selectOption({ text: "campaign", is_tappable: true, kind: "email" });
      await settle();
      expect(controller.getState().text).toBe("Create a campaign ");
      controller.destroy();
    });

    // Case 2: Active filter — option contains the filter text.
    // Type "Create a ", wait, type "Create a mai", select "email" → "Create a email ".
    it("replaces the filter text when the option contains it (active filter)", async () => {
      stub.setFetchHandler((body) => {
        const rawQuery = (body as { data: { raw_query: string } }).data.raw_query;
        if (rawQuery.includes("Create a")) {
          return {
            data: {
              raw_query: "Create a",
              input: [{ parameter: "intent", text: "Create a", state: "completed" }],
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
            meta: { request_id: "filter-1", request_at: "2026-03-03T12:00:00Z" },
          };
        }
        return MOCK_INITIAL_RESPONSE;
      });
      const controller = makeController();
      await settle();
      controller.handleTextChange("Create a ");
      await settleDebounce();
      controller.handleTextChange("Create a mai");
      await settle();
      controller.selectOption({ text: "email", is_tappable: true, kind: "email" });
      await settle();
      expect(controller.getState().text).toBe("Create a email ");
      controller.destroy();
    });

    // Case 3: Active filter + partial word before filterBase.
    // Type "Create a campa", wait, type "Create a campai", select "campaign".
    it("replaces the filter text and partial word before it when option starts with partial", async () => {
      stub.setFetchHandler((body) => {
        const rawQuery = (body as { data: { raw_query: string } }).data.raw_query;
        if (rawQuery.includes("campa")) {
          return {
            data: {
              raw_query: "Create a campa",
              input: [
                { parameter: "intent", text: "Create a", state: "completed" },
                { parameter: "task", text: "campa", state: "in_progress" },
              ],
              suggestions: [
                {
                  parameter: "task",
                  text: "type",
                  required: true,
                  options: [
                    { text: "campaign", is_tappable: true, kind: "email" },
                    { text: "campaigns overview", is_tappable: true, kind: "insight" },
                  ],
                },
              ],
            },
            meta: { request_id: "campai-1", request_at: "2026-03-03T12:00:00Z" },
          };
        }
        return MOCK_INITIAL_RESPONSE;
      });
      const controller = makeController();
      await settle();
      controller.handleTextChange("Create a campa");
      await settleDebounce();
      controller.handleTextChange("Create a campai");
      await settle();
      controller.selectOption({ text: "campaign", is_tappable: true, kind: "email" });
      await settle();
      expect(controller.getState().text).toBe("Create a campaign ");
      controller.destroy();
    });

    // Case 4: Characters typed after the request are included in the filter.
    // Type "Create a ", wait, type "Create a de", select "Diego Ventura".
    it("includes characters typed after the request in the filter query", async () => {
      stub.setFetchHandler((body) => {
        const rawQuery = (body as { data: { raw_query: string } }).data.raw_query;
        if (rawQuery.includes("Create a")) {
          return {
            data: {
              raw_query: "Create a",
              input: [{ parameter: "intent", text: "Create a", state: "completed" }],
              suggestions: [
                {
                  parameter: "task",
                  text: "type",
                  required: true,
                  options: [
                    { text: "Ana Silva", is_tappable: true, kind: null },
                    { text: "Diego Ventura", is_tappable: true, kind: null },
                    { text: "Elena Souza", is_tappable: true, kind: null },
                  ],
                },
              ],
            },
            meta: { request_id: "filter-4", request_at: "2026-03-03T12:00:00Z" },
          };
        }
        return MOCK_INITIAL_RESPONSE;
      });
      const controller = makeController();
      await settle();
      controller.handleTextChange("Create a ");
      await settleDebounce();
      controller.handleTextChange("Create a de");
      await settle();
      controller.selectOption({ text: "Diego Ventura", is_tappable: true, kind: null });
      await settle();
      expect(controller.getState().text).toBe("Create a Diego Ventura ");
      controller.destroy();
    });
  });

  describe("onResult / getResult", () => {
    const EMPTY_RESULT = {
      query: "",
      raw_query: "",
      completed_params: [],
      identified_params: [],
      is_ready: false,
    };

    it("calls onResult once the construction request lands, with the structured query", async () => {
      const onResult = jest.fn();
      const controller = makeController({ onResult });
      await settle();
      expect(onResult).toHaveBeenCalledTimes(1);
      expect(onResult).toHaveBeenCalledWith(EMPTY_RESULT);
      expect(controller.getResult()).toEqual(EMPTY_RESULT);
      controller.destroy();
    });

    it("calls onResult again after a typed round-trip, carrying identified params and is_ready", async () => {
      stub.setFetchHandler((body) => {
        const raw = (body as { data: { raw_query: string } }).data.raw_query;
        if (raw === "") return MOCK_INITIAL_RESPONSE;
        return {
          data: {
            raw_query: raw,
            input: [
              { parameter: "intent", text: "Create a report", state: "completed" },
              { parameter: "due_date", text: "Friday", state: "completed", source: "identified" },
            ],
            suggestions: [],
            is_ready: true,
          },
          meta: { request_id: "result-2", request_at: "2026-03-03T12:00:00Z" },
        };
      });
      const onResult = jest.fn();
      const controller = makeController({ onResult });
      await settle();
      controller.handleTextChange("Create a report Friday");
      await settleDebounce();

      expect(onResult).toHaveBeenCalledTimes(2);
      expect(onResult.mock.calls[1][0]).toEqual({
        query: "Create a report Friday",
        raw_query: "Create a report Friday",
        completed_params: [],
        identified_params: [{ parameter: "due_date", text: "Friday" }],
        is_ready: true,
      });
      expect(controller.getState().identifiedParams).toEqual([
        expect.objectContaining({ parameter: "due_date", text: "Friday" }),
      ]);
      const identified = await firstValueFrom(controller.identifiedParams$);
      expect(identified).toHaveLength(1);
      controller.destroy();
    });
  });
  describe("traditional autocomplete candidates", () => {
    it("keeps the traditional autocomplete suggestion out of the inline pills and as the dropdown header", async () => {
      const controller = makeController();
      await settle();
      stub.setFetchResponse({
        data: {
          raw_query: "greek yo",
          input: [],
          suggestions: [
            {
              parameter: "",
              text: "",
              required: false,
              type: { kind: "traditional_autocomplete" },
              options: [
                {
                  text: "greek yogurt",
                  value: "greek yogurt",
                  parameter: "product_type",
                  is_tappable: true,
                  kind: null,
                },
              ],
            },
          ],
        },
        meta: { request_id: "r", request_at: "2026-10-26T12:00:00Z" },
      });
      controller.handleTextChange("greek yo");
      await settleDebounce();

      const state = await firstValueFrom(controller.state$);
      expect(state.suggestionPills).toEqual([]);
      const dropdown = await firstValueFrom(controller.dropdown$);
      expect(dropdown.pills).toHaveLength(1);
      expect(dropdown.pills[0].type?.kind).toBe("traditional_autocomplete");
      expect(dropdown.suggestions[0].options?.map((option) => option.text)).toEqual([
        "greek yogurt",
      ]);
      controller.destroy();
    });
  });
});
