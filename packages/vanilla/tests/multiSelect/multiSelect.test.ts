import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse, Suggestion } from "../../src/shared-types";
import { server } from "../mocks/server";

const MULTI: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};
const NEXT: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "room",
  text: "room",
  required: true,
  options: [{ text: "Suite", is_tappable: true, kind: null }],
};
interface RequestBody {
  data: {
    raw_query: string;
    completed_params?: Array<{ parameter: string; text: string; group?: string }>;
  };
}
function responseWith(suggestion: Suggestion): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions: [suggestion] },
    meta: { request_id: "multi", request_at: "2026-11-12T00:00:00Z" },
  };
}
function serve(suggestion = MULTI) {
  const bodies: RequestBody[] = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as RequestBody;
      bodies.push(body);
      return HttpResponse.json(
        responseWith(body.data.completed_params?.length ? NEXT : suggestion),
      );
    }),
  );
  return bodies;
}
const instances: AIAutocomplete[] = [];
async function open(onSubmit = vi.fn(), parameter = "amenity") {
  const instance = new AIAutocomplete(document.createElement("div"), {
    apiConfig: { apiKey: "test" },
    onSubmit,
  });
  instances.push(instance);
  await vi.waitFor(() => {
    expect(instance.getState().actionableSuggestions[0]?.parameter).toBe(parameter);
    expect(instance.getState().isLoading).toBe(false);
  });
  instance.setFocused(true);
  instance.handleCaretMove(instance.getState().text.length);
  return instance;
}
function press(instance: AIAutocomplete, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  instance.handleKeyDown(event);
  return event;
}
function pick(instance: AIAutocomplete, ...indices: number[]) {
  for (const index of indices) instance.toggleMultiSelectOption(MULTI.options[index]);
}
async function nextQuestion(instance: AIAutocomplete) {
  await vi.waitFor(() =>
    expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("room"),
  );
}
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("multi_select questions", () => {
  it("opens all four options with no picks", async () => {
    serve();
    const instance = await open();
    expect(instance.getState().multiSelectView).toEqual({ picked: [] });
    expect(instance.getState().filteredOptions).toEqual(MULTI.options);
    expect(instance.getState().isDropdownOpen).toBe(true);
  });

  it.each([
    "selectOption",
    "toggleMultiSelectOption",
  ] as const)("%s toggles without completing or requesting", async (action) => {
    const bodies = serve();
    const instance = await open();
    const count = bodies.length;
    vi.useFakeTimers();
    instance[action](MULTI.options[0]);
    expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool"] });
    expect(instance.getState().completedParams).toEqual([]);
    await vi.runOnlyPendingTimersAsync();
    expect(bodies).toHaveLength(count);
    instance[action](MULTI.options[0]);
    expect(instance.getState().multiSelectView).toEqual({ picked: [] });
    expect(instance.getState().completedParams).toEqual([]);
    await vi.runOnlyPendingTimersAsync();
    expect(bodies).toHaveLength(count);
  });

  it("commits two values as one group and sends separate wire entries without the group", async () => {
    const bodies = serve();
    const instance = await open();
    pick(instance, 0, 1);
    instance.commitMultiSelect();
    const state = instance.getState();
    expect(state.text).toContain("Pool and Spa");
    expect(state.completedParams).toHaveLength(2);
    expect(state.completedParams.map(({ parameter, text }) => ({ parameter, text }))).toEqual([
      { parameter: "amenity", text: "Pool" },
      { parameter: "amenity", text: "Spa" },
    ]);
    const group = state.completedParams[0].group;
    expect(group).toEqual(expect.any(String));
    expect(group?.length).toBeGreaterThan(0);
    expect(state.completedParams[1].group).toBe(group);
    expect(state.multiSelectDraft).toBeNull();
    await nextQuestion(instance);
    const sent = bodies[1].data;
    expect(sent.raw_query).toContain("{{AMENITY_1}} and {{AMENITY_2}}");
    expect(sent.completed_params?.map(({ parameter, text }) => ({ parameter, text }))).toEqual([
      { parameter: "amenity", text: "Pool" },
      { parameter: "amenity", text: "Spa" },
    ]);
    for (const param of sent.completed_params ?? []) expect(param).not.toHaveProperty("group");
    expect(instance.getState().multiSelectView).toBeNull();
  });

  it.each([
    {
      indices: [0, 1, 2],
      text: "Pool, Spa and Gym",
      raw: "{{AMENITY_1}}, {{AMENITY_2}} and {{AMENITY_3}}",
    },
    { indices: [1, 0], text: "Spa and Pool", raw: "{{AMENITY_1}} and {{AMENITY_2}}" },
  ])("keeps pick order and joins $text", async ({ indices, text, raw }) => {
    const bodies = serve();
    const instance = await open();
    pick(instance, ...indices);
    instance.commitMultiSelect();
    expect(instance.getState().text).toContain(text);
    expect(instance.getState().completedParams.map((param) => param.text)).toEqual(
      indices.map((index) => MULTI.options[index].text),
    );
    await nextQuestion(instance);
    expect(bodies[1].data.raw_query).toContain(raw);
  });

  it("fades the ticked list out on Done instead of dropping it", async () => {
    serve();
    const instance = await open();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async () => {
        await held;
        return HttpResponse.json(responseWith(NEXT));
      }),
    );
    pick(instance, 0, 1);
    instance.commitMultiSelect();
    await vi.waitFor(() => expect(instance.getState().dropdownLoading).toBe(true));
    const state = instance.getState();
    expect(state.multiSelectView).toBeNull();
    expect(state.dropdownMultiSelect).toEqual({ picked: ["Pool", "Spa"] });
    expect(state.dropdownOptions.map((o) => o.text)).toEqual(MULTI.options.map((o) => o.text));
    release();
    await nextQuestion(instance);
  });

  it("renders the joined answer as one completed segment containing both members", async () => {
    serve();
    const instance = await open();
    pick(instance, 0, 1);
    instance.commitMultiSelect();
    const state = instance.getState();
    const segments = state.segments.filter((segment) => segment.type === "completed");
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({
      value: "Pool and Spa",
      param: state.completedParams[0],
      params: state.completedParams,
    });
    if (segments[0].type === "completed") expect(segments[0].params).toHaveLength(2);
  });

  it("Backspace at the chip trailing edge removes every member and the joined text", async () => {
    serve();
    const instance = await open();
    pick(instance, 0, 1);
    instance.commitMultiSelect();
    await nextQuestion(instance);
    let trailingEdge = 0;
    for (const segment of instance.getState().segments) {
      trailingEdge += segment.value.length;
      if (segment.type === "completed") break;
    }
    expect(instance.removeParamAtCaret(trailingEdge)).toBe(true);
    expect(instance.getState().text).not.toMatch(/Pool|Spa/);
    expect(
      instance.getState().completedParams.filter((param) => param.parameter === "amenity"),
    ).toEqual([]);
  });

  it("Done without picks declines the question", async () => {
    serve();
    const instance = await open();
    instance.commitMultiSelect();
    expect(instance.getState().skippedParams).toEqual(
      expect.arrayContaining([expect.objectContaining({ parameter: "amenity" })]),
    );
    expect(instance.getState().completedParams).toEqual([]);
  });

  it("Space picks highlighted rows and Enter commits without submitting", async () => {
    serve();
    const onSubmit = vi.fn();
    const instance = await open(onSubmit);
    const text = instance.getState().text;
    press(instance, "ArrowDown");
    expect(instance.getState().activeDropdownIndex).toBe(0);
    expect(press(instance, " ").defaultPrevented).toBe(true);
    expect(instance.getState().text).toBe(text);
    expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool"] });
    press(instance, "ArrowDown");
    expect(press(instance, " ").defaultPrevented).toBe(true);
    expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool", "Spa"] });
    expect(press(instance, "Enter").defaultPrevented).toBe(true);
    expect(instance.getState().text).toContain("Pool and Spa");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Tab walks the checkbox rows without ticking them", async () => {
    serve();
    const instance = await open();
    press(instance, "ArrowDown");
    expect(press(instance, "Tab").defaultPrevented).toBe(true);
    expect(instance.getState().activeDropdownIndex).toBe(1);
    press(instance, "Tab");
    expect(instance.getState().activeDropdownIndex).toBe(2);
    expect(instance.getState().multiSelectView).toEqual({ picked: [] });
    expect(instance.getState().completedParams).toHaveLength(0);
  });

  it("Enter with no picks commits the highlighted option", async () => {
    serve();
    const onSubmit = vi.fn();
    const instance = await open(onSubmit);
    press(instance, "ArrowDown");
    expect(press(instance, "Enter").defaultPrevented).toBe(true);
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().completedParams[0].text).toBe("Pool");
    expect(instance.getState().text.trim()).toBe("Pool");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    "sp",
    "Spa",
  ])("typing %s filters without losing picks or completing a value", async (phrase) => {
    serve();
    const instance = await open();
    pick(instance, 0);
    instance.handleTextChange(instance.getState().text + phrase);
    expect(instance.getState().filteredOptions).toEqual([MULTI.options[1]]);
    expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool"] });
    expect(instance.getState().completedParams).toEqual([]);
  });

  it.each([
    true,
    false,
  ])("typing an unmatched phrase closes the question with picks=%s", async (hasPicks) => {
    serve();
    const instance = await open();
    if (hasPicks) pick(instance, 0);
    instance.handleTextChange(`${instance.getState().text}xyz`);
    expect(instance.getState().multiSelectView).toBeNull();
    if (hasPicks) {
      expect(instance.getState().completedParams).toHaveLength(1);
      expect(instance.getState().completedParams[0]).toMatchObject({
        parameter: "amenity",
        text: "Pool",
      });
      expect(instance.getState().text).toMatch(/Pool xyz$/);
    } else {
      expect(instance.getState().skippedParams).toEqual(
        expect.arrayContaining([expect.objectContaining({ parameter: "amenity" })]),
      );
      expect(instance.getState().text).toMatch(/xyz$/);
      expect(instance.getState().completedParams).toEqual([]);
    }
  });

  // Regression: a multi_select chip was inert when tapped, so its answer could
  // only be changed by removing the chip and waiting for the question again.
  describe("re-editing a multi_select chip", () => {
    async function answered(...indices: number[]) {
      const bodies = serve();
      const instance = await open();
      pick(instance, ...indices);
      instance.commitMultiSelect();
      await nextQuestion(instance);
      return { instance, bodies };
    }

    it("reopens the checkbox list with the chip's values ticked, through either member", async () => {
      const { instance } = await answered(0, 1);
      const [head, second] = instance.getState().completedParams;
      for (const member of [second, head]) {
        instance.exitEditMode();
        instance.startEditingParam(member.id);
        const state = instance.getState();
        expect(state.editingParam?.id).toBe(head.id);
        expect(state.text.slice(state.editingAnchor ?? 0, state.editingTail ?? 0)).toBe(
          "Pool and Spa",
        );
        expect(state.multiSelectView).toEqual({ picked: ["Pool", "Spa"] });
        expect(state.dropdownMultiSelect).toEqual({ picked: ["Pool", "Spa"] });
        expect(state.filteredOptions.map((option) => option.text)).toEqual([
          "Pool",
          "Spa",
          "Gym",
          "Hot tub",
        ]);
        expect(state.isDropdownOpen).toBe(true);
      }
    });

    it("ArrowLeft at the chip's trailing edge reopens it, as it does any other chip", async () => {
      const { instance } = await answered(0, 1);
      let trailingEdge = 0;
      for (const segment of instance.getState().segments) {
        trailingEdge += segment.value.length;
        if (segment.type === "completed") break;
      }
      expect(instance.startEditingParamAtCaret(trailingEdge)).toBe(true);
      expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool", "Spa"] });
    });

    it("reopens a chip that holds a single value", async () => {
      const { instance } = await answered(2);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      expect(instance.getState().multiSelectView).toEqual({ picked: ["Gym"] });
      expect(instance.getState().isDropdownOpen).toBe(true);
    });

    it("Done replaces the chip with the new values and sends them", async () => {
      const { instance, bodies } = await answered(0, 1);
      const before = instance.getState().text;
      instance.startEditingParam(instance.getState().completedParams[0].id);
      // Untick Pool, tick Gym: toggles send nothing.
      instance.selectOption(MULTI.options[0]);
      instance.selectOption(MULTI.options[2]);
      expect(instance.getState().multiSelectView).toEqual({ picked: ["Spa", "Gym"] });
      expect(instance.getState().text).toBe(before);
      const sentBefore = bodies.length;
      instance.commitMultiSelect();
      const state = instance.getState();
      expect(state.editingParam).toBeNull();
      expect(state.multiSelectDraft).toBeNull();
      expect(state.text).toBe(before.replace("Pool and Spa", "Spa and Gym"));
      expect(state.completedParams.map(({ parameter, text }) => ({ parameter, text }))).toEqual([
        { parameter: "amenity", text: "Spa" },
        { parameter: "amenity", text: "Gym" },
      ]);
      expect(state.completedParams[0].group).toBe(state.completedParams[1].group);
      expect(state.segments.filter((segment) => segment.type === "completed")).toHaveLength(1);
      await vi.waitFor(() => expect(bodies.length).toBe(sentBefore + 1));
      const sent = bodies[bodies.length - 1].data;
      expect(sent.raw_query).toContain("{{AMENITY_1}} and {{AMENITY_2}}");
      expect(sent.completed_params?.map((param) => param.text)).toEqual(["Spa", "Gym"]);
    });

    it("the changed chip opens again", async () => {
      const { instance } = await answered(0);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      instance.selectOption(MULTI.options[3]);
      instance.commitMultiSelect();
      expect(instance.getState().text).toContain("Pool and Hot tub");
      instance.startEditingParam(instance.getState().completedParams[1].id);
      expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool", "Hot tub"] });
    });

    it("a tap on a row's text answers with it and what is ticked", async () => {
      const { instance } = await answered(0);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      instance.selectOption(MULTI.options[1], { commit: true });
      expect(instance.getState().editingParam).toBeNull();
      expect(instance.getState().completedParams.map((param) => param.text)).toEqual([
        "Pool",
        "Spa",
      ]);
    });

    it("Done with every value unticked removes the chip", async () => {
      const { instance } = await answered(0, 1);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      instance.selectOption(MULTI.options[0]);
      instance.selectOption(MULTI.options[1]);
      instance.commitMultiSelect();
      const state = instance.getState();
      expect(state.editingParam).toBeNull();
      expect(state.completedParams).toEqual([]);
      expect(state.text).not.toMatch(/Pool|Spa/);
    });

    it("leaving the edit keeps the answer and drops the unsaved ticks", async () => {
      const { instance } = await answered(0, 1);
      const before = instance.getState();
      instance.startEditingParam(before.completedParams[0].id);
      instance.selectOption(MULTI.options[2]);
      instance.exitEditMode();
      const state = instance.getState();
      expect(state.text).toBe(before.text);
      expect(state.completedParams).toEqual(before.completedParams);
      expect(state.multiSelectDraft).toBeNull();
      instance.startEditingParam(before.completedParams[0].id);
      expect(instance.getState().multiSelectView).toEqual({ picked: ["Pool", "Spa"] });
    });

    it("typing over the chip removes every value and filters the checkbox list", async () => {
      const { instance } = await answered(0, 1);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      expect(instance.replaceEditingRange("g")).toBe(true);
      const state = instance.getState();
      expect(state.completedParams).toEqual([]);
      expect(state.text).not.toMatch(/Pool|Spa/);
      expect(state.multiSelectView).toEqual({ picked: [] });
      expect(state.filteredOptions.map((option) => option.text)).toEqual(["Gym"]);
      instance.selectOption(MULTI.options[2]);
      instance.commitMultiSelect();
      expect(instance.getState().completedParams.map((param) => param.text)).toEqual(["Gym"]);
      expect(instance.getState().text).toMatch(/Gym $/);
    });

    it("typing a value out in full does not answer without Done", async () => {
      const { instance } = await answered(0, 1);
      instance.startEditingParam(instance.getState().completedParams[0].id);
      instance.replaceEditingRange("Gym");
      expect(instance.getState().completedParams).toEqual([]);
      expect(instance.getState().editingParam).not.toBeNull();
    });
  });

  it("keeps ordinary option selection immediate", async () => {
    serve(NEXT);
    const instance = await open(vi.fn(), "room");
    expect(instance.getState().multiSelectView).toBeNull();
    instance.selectOption(NEXT.options[0]);
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.getState().completedParams[0]).toMatchObject({
      parameter: "room",
      text: "Suite",
    });
  });

  it("Space types a space without picking the highlighted row while filtering", async () => {
    serve();
    const instance = await open();
    instance.handleTextChange(`${instance.getState().text}hot`);
    instance.handleCaretMove(instance.getState().text.length);
    expect(instance.getState().filteredOptions).toEqual([MULTI.options[3]]);
    press(instance, "ArrowDown");
    expect(instance.getState().activeDropdownIndex).toBe(0);
    expect(instance.getState().isDropdownOpen).toBe(true);

    const event = press(instance, " ");

    expect.soft(event.defaultPrevented).toBe(false);
    expect.soft(instance.getState().multiSelectView?.picked).toEqual([]);
  });

  it("Space types a space instead of ticking a row only the pointer highlighted", async () => {
    serve();
    const instance = await open();
    instance.setActiveDropdownIndex(2);

    const event = press(instance, " ");

    expect(event.defaultPrevented).toBe(false);
    expect(instance.getState().multiSelectView?.picked).toEqual([]);
  });

  it("Enter with no picks does not commit a row only the pointer highlighted", async () => {
    serve();
    const instance = await open();
    instance.setActiveDropdownIndex(0);

    press(instance, "Enter");

    expect(instance.getState().completedParams).toEqual([]);
  });

  it("Space ticks the row once the keyboard moves the highlight after the pointer", async () => {
    serve();
    const instance = await open();
    instance.setActiveDropdownIndex(0);
    press(instance, "ArrowDown");
    expect(instance.getState().activeDropdownIndex).toBe(1);

    expect(press(instance, " ").defaultPrevented).toBe(true);
    expect(instance.getState().multiSelectView?.picked).toEqual([
      MULTI.options[instance.getState().activeDropdownIndex].text,
    ]);
  });

  it("fetches on the typing debounce after text before a chip changes with no filter phrase", async () => {
    const bodies = serve(NEXT);
    const instance = await open(vi.fn(), "room");
    instance.handleTextChange("find ");
    await vi.waitFor(() => {
      expect(bodies).toHaveLength(2);
      expect(instance.getState().isLoading).toBe(false);
    });
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        bodies.push((await request.json()) as RequestBody);
        return HttpResponse.json(responseWith(MULTI));
      }),
    );
    instance.selectOption(NEXT.options[0]);
    await vi.waitFor(() => {
      expect(instance.getState().multiSelectView).toEqual({ picked: [] });
      expect(instance.getState().isLoading).toBe(false);
    });
    const text = instance.getState().text;
    expect(text).toMatch(/^find Suite\s*$/);
    const completedParams = instance.getState().completedParams;
    const count = bodies.length;
    vi.useFakeTimers();

    instance.handleTextChange(text.replace("find", "fi"));

    expect(instance.getState().completedParams).toEqual(completedParams);
    expect(instance.getState().multiSelectView).toEqual({ picked: [] });
    expect(instance.getState().filteredOptions).toEqual(MULTI.options);
    expect(instance.getState().isDropdownOpen).toBe(true);
    await vi.advanceTimersByTimeAsync(99);
    expect(bodies).toHaveLength(count);
    await vi.advanceTimersByTimeAsync(1);
    expect(bodies).toHaveLength(count + 1);
    expect(bodies[count].data.raw_query).toContain("fi {{ROOM_1}}");
  });

  it("selectOption with commit answers with that option right away", async () => {
    const bodies = serve();
    const instance = await open();
    const count = bodies.length;
    instance.selectOption(MULTI.options[1], { commit: true });
    const state = instance.getState();
    expect(state.completedParams.map(({ parameter, text }) => ({ parameter, text }))).toEqual([
      { parameter: "amenity", text: "Spa" },
    ]);
    await nextQuestion(instance);
    expect(bodies.length).toBeGreaterThan(count);
  });

  it("selectOption with commit keeps what was already ticked", async () => {
    serve();
    const instance = await open();
    pick(instance, 0);
    instance.selectOption(MULTI.options[1], { commit: true });
    expect(instance.getState().text).toContain("Pool and Spa");
    expect(instance.getState().completedParams.map(({ text }) => text)).toEqual(["Pool", "Spa"]);
  });

  it.each([
    [
      "Done",
      (instance: AIAutocomplete) => {
        pick(instance, 1);
        instance.commitMultiSelect();
      },
    ],
    [
      "a tap on the row's text",
      (instance: AIAutocomplete) => {
        instance.selectOption(MULTI.options[1], { commit: true });
      },
    ],
  ])("types the lead-in after an earlier answer when %s answers", async (_how, answer) => {
    // Given the room answered first, then amenities asked with a lead-in
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as RequestBody;
        return HttpResponse.json(
          responseWith(body.data.completed_params?.length ? { ...MULTI, lead_in: "with" } : NEXT),
        );
      }),
    );
    const instance = await open(vi.fn(), "room");
    instance.selectOption(NEXT.options[0]);
    await vi.waitFor(() => {
      expect(instance.getState().isLoading).toBe(false);
      expect(instance.getState().multiSelectView).not.toBeNull();
    });

    // When
    answer(instance);

    // Then
    expect(instance.getState().text).toBe("Suite with Spa ");
  });

  it("types the question's lead-in whether the answer comes from Done or a tap on a row's text", async () => {
    serve({ ...MULTI, lead_in: "with" });
    const ticked = await open();
    pick(ticked, 0, 1);
    ticked.commitMultiSelect();
    expect(ticked.getState().text).toBe("With Pool and Spa ");

    const tapped = await open();
    tapped.selectOption(MULTI.options[1], { commit: true });
    expect(tapped.getState().text).toBe("With Spa ");
    expect(tapped.getState().completedParams.map(({ text }) => text)).toEqual(["Spa"]);
  });

  it("selectOption with commit on a ticked option answers without unticking it", async () => {
    serve();
    const instance = await open();
    pick(instance, 0, 1);
    instance.selectOption(MULTI.options[0], { commit: true });
    expect(instance.getState().completedParams.map(({ text }) => text)).toEqual(["Pool", "Spa"]);
  });
});
