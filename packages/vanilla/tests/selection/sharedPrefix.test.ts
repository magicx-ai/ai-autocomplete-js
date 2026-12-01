import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  Suggestion,
  SuggestionOption,
} from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * One answer whose text starts with (or equals) an earlier answer's text.
 * Picking the material "mesh" after the size "m" used to delete the "m" chip
 * as a duplicated prefix, leaving the "m" of "mesh" bolded as the size and
 * "esh" as plain text. These drive the real core against a server that asks
 * size → material → color, and check the text, the chips as rendered, and
 * the query the server receives.
 */

const opt = (text: string): SuggestionOption => ({ text, is_tappable: true, kind: null });
const ask = (type: string, options: string[]): Suggestion => ({
  parameter: type,
  text: type,
  required: true,
  options: options.map(opt),
});

const SIZE = ask("size", ["s", "m", "l", "xl"]);
const MATERIAL = ask("material", ["mesh", "merino wool", "leather"]);
const COLOR = ask("color", ["m", "red", "mesh black"]);

function respond(suggestions: Suggestion[]): AutocompleteResponse {
  return {
    data: { raw_query: "", input: [], suggestions },
    meta: { request_id: "r", request_at: "2026-09-30T00:00:00Z" },
  };
}

/** Asks for whichever of size / material / color is still unanswered. */
function mountStore(placeholder: string) {
  const requests: AutocompleteRequest[] = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      requests.push(body);
      const answered = new Set(body.data.completed_params.map((p) => p.parameter));
      const next = [SIZE, MATERIAL, COLOR].find((s) => !answered.has(s.parameter));
      const lead = requests.length === 1 ? [ask("placeholder", [])] : [];
      if (lead[0]) lead[0].text = placeholder;
      return HttpResponse.json(respond(next ? [...lead, next] : lead));
    }),
  );
  const instance = new AIAutocomplete(document.createElement("div"), {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
  });
  return { instance, requests };
}

async function answer(instance: AIAutocomplete, type: string, text: string) {
  await vi.waitFor(() => {
    const state = instance.getState();
    expect(state.actionableSuggestions[0]?.parameter).toBe(type);
    expect(state.filteredOptions.some((o) => o.text === text)).toBe(true);
  });
  const option = instance.getState().filteredOptions.find((o) => o.text === text);
  // biome-ignore lint/style/noNonNullAssertion: waited for above
  instance.selectOption(option!);
}

/** The text as rendered: plain runs as-is, chips as [type:value]. */
function rendered(instance: AIAutocomplete): string {
  return instance
    .getState()
    .segments.map((s) => (s.type === "text" ? s.value : `[${s.param.parameter}:${s.value}]`))
    .join("");
}

const settle = (requests: AutocompleteRequest[], count: number) =>
  vi.waitFor(() => expect(requests.length).toBeGreaterThanOrEqual(count));

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("an answer that starts with an earlier answer's text", () => {
  it("keeps the size chip when the material starts with it (m → mesh)", async () => {
    const { instance, requests } = mountStore("Shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await settle(requests, 3);

    expect(instance.getState().text).toBe("Shoes in m mesh ");
    expect(rendered(instance)).toBe("Shoes in [size:m] [material:mesh] ");
    expect(requests[2].data.raw_query).toBe("Shoes in {{SIZE_1}} {{MATERIAL_1}} ");
    expect(requests[2].data.completed_params.map((p) => p.text)).toEqual(["m", "mesh"]);
    instance.destroy();
  });

  it("puts the size chip on the standalone m, not the m inside an earlier word", async () => {
    const { instance, requests } = mountStore("Women's shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await settle(requests, 3);

    expect(instance.getState().text).toBe("Women's shoes in m mesh ");
    expect(rendered(instance)).toBe("Women's shoes in [size:m] [material:mesh] ");
    expect(requests[2].data.raw_query).toBe("Women's shoes in {{SIZE_1}} {{MATERIAL_1}} ");
    instance.destroy();
  });

  it("keeps both chips when the answers are identical (m → m)", async () => {
    const { instance, requests } = mountStore("Women's shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await answer(instance, "color", "m");
    await settle(requests, 4);

    expect(rendered(instance)).toBe("Women's shoes in [size:m] [material:mesh] [color:m] ");
    expect(requests[3].data.raw_query).toBe(
      "Women's shoes in {{SIZE_1}} {{MATERIAL_1}} {{COLOR_1}} ",
    );
    instance.destroy();
  });

  it("keeps a multi-word chip whose whole text starts the next answer (mesh → mesh black)", async () => {
    const { instance, requests } = mountStore("Shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await answer(instance, "color", "mesh black");
    await settle(requests, 4);

    expect(rendered(instance)).toBe("Shoes in [size:m] [material:mesh] [color:mesh black] ");
    instance.destroy();
  });

  it("keeps the size chip when the user filters by typing the shared prefix first", async () => {
    const { instance, requests } = mountStore("Shoes in");
    await answer(instance, "size", "m");
    await settle(requests, 2);
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("material"),
    );
    instance.handleTextChange("Shoes in m mes");
    await vi.waitFor(() =>
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["mesh"]),
    );
    await answer(instance, "material", "mesh");

    expect(instance.getState().text).toBe("Shoes in m mesh ");
    expect(rendered(instance)).toBe("Shoes in [size:m] [material:mesh] ");
    instance.destroy();
  });

  it("keeps the size chip when the material is typed out and promoted", async () => {
    const { instance, requests } = mountStore("Women's shoes in");
    await answer(instance, "size", "m");
    await settle(requests, 2);
    await vi.waitFor(() =>
      expect(instance.getState().actionableSuggestions[0]?.parameter).toBe("material"),
    );
    instance.handleTextChange("Women's shoes in m mesh ");

    await vi.waitFor(() =>
      expect(instance.getState().completedParams.map((p) => p.text)).toEqual(["m", "mesh"]),
    );
    expect(rendered(instance)).toBe("Women's shoes in [size:m] [material:mesh] ");
    instance.destroy();
  });

  it("re-edits the size chip at its own position, not inside an earlier word", async () => {
    const { instance, requests } = mountStore("Women's shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await settle(requests, 3);

    const size = instance.getState().completedParams.find((p) => p.parameter === "size");
    // biome-ignore lint/style/noNonNullAssertion: answered above
    instance.startEditingParam(size!.id);
    expect(instance.getState().editingAnchor).toBe("Women's shoes in ".length);

    const large = instance.getState().filteredOptions.find((o) => o.text === "l");
    // biome-ignore lint/style/noNonNullAssertion: the size options are cached on the param
    instance.selectOption(large!);
    await vi.waitFor(() => expect(instance.getState().editingParam).toBeNull());

    expect(instance.getState().text).toBe("Women's shoes in l mesh ");
    expect(rendered(instance)).toBe("Women's shoes in [size:l] [material:mesh] ");
    instance.destroy();
  });

  it("removes only the size chip on backspace, leaving the earlier word intact", async () => {
    const { instance, requests } = mountStore("Women's shoes in");
    await answer(instance, "size", "m");
    await answer(instance, "material", "mesh");
    await settle(requests, 3);

    expect(instance.removeParamAtCaret("Women's shoes in m".length)).toBe(true);
    expect(instance.getState().text).toBe("Women's shoes in mesh ");
    expect(rendered(instance)).toBe("Women's shoes in [material:mesh] ");
    instance.destroy();
  });
});
