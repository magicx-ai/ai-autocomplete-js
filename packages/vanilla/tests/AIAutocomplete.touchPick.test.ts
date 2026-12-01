import { delay, HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { getCursorOffset, setCursorOffset } from "../src/dom/cursorUtils";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  CoreOptions,
  Suggestion,
} from "../src/shared-types";
import { server } from "./mocks/server";

/**
 * On a touch-primary device, a tapped pick puts the keyboard away and keeps
 * it away: the field is blurred if it was focused, left unfocused if it was
 * not, and the panel stays open (held) on the next question. The keyboard
 * comes back when the shopper taps the field or a chip. A pick made from the
 * keyboard (Enter) keeps focus. `focusInputOnSelect` changes the rule:
 * "always" focuses the field after every pick on every device, "never" on
 * none. Where the pointer hovers the default is unchanged: a pick focuses.
 *
 * jsdom has no keyboard: "the keyboard is up" is read as "the editor holds
 * focus", which is what raises it on a phone.
 */
const ENDPOINT = "https://api.ai-autocomplete.com/api/suggest";

// Generous budgets: the three suites run side by side under `pnpm -r test`,
// and a starved worker must not turn a slow response into a failure.
vi.setConfig({ testTimeout: 30_000 });
function until(assertion: () => void) {
  return vi.waitFor(assertion, { timeout: 8000, interval: 20 });
}

const ask = (
  parameter: string,
  options: string[],
  extra: Partial<Suggestion> = {},
): Suggestion => ({
  parameter,
  text: parameter,
  required: true,
  options: options.map((text) => ({ text, is_tappable: true, kind: null })),
  ...extra,
});

const QUESTIONS = [
  ask("colour", ["black", "white"]),
  ask("size", ["small", "large"]),
  ask("fit", ["slim", "loose"]),
  ask("material", ["cotton", "linen"]),
];

let questions: Suggestion[] = QUESTIONS;
let touchPrimary = true;
const realMatchMedia = window.matchMedia;

function respond(body: AutocompleteRequest): AutocompleteResponse {
  const next = questions[body.data.completed_params.length];
  return {
    data: { raw_query: body.data.raw_query, input: [], suggestions: next ? [next] : [] },
    meta: { request_id: "req", request_at: "2026-11-27T12:00:00Z" },
  };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  touchPrimary = true;
  questions = QUESTIONS;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
    },
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  server.use(
    http.post(ENDPOINT, async ({ request }) =>
      HttpResponse.json(respond((await request.json()) as AutocompleteRequest)),
    ),
  );
});
afterEach(() => {
  server.resetHandlers();
  window.matchMedia = realMatchMedia;
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

async function mount(options: Partial<CoreOptions> = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const instance = new AIAutocomplete(el, {
    apiConfig: { apiKey: "test" },
    autoFocus: false,
    ...options,
  } as CoreOptions);
  await until(() => expect(instance.getState().suggestions.length).toBe(1));
  const input = el.querySelector<HTMLElement>("[data-aia-input]");
  if (!input) throw new Error("no input");
  input.focus();
  await until(() => expect(instance.getState().isDropdownOpen).toBe(true));
  return { el, instance, input };
}

/** The shopper puts the keyboard away: the field blurs, the panel stays. */
function dismissKeyboard(instance: AIAutocomplete, input: HTMLElement) {
  input.blur();
  expect(instance.getState().isFocused).toBe(false);
}

async function tapOption(el: HTMLElement, instance: AIAutocomplete, text: string) {
  // Rows take no tap while the last answer's press plays or its request loads.
  await until(() => {
    const s = instance.getState();
    expect(s.isLoading || s.inSelectionAnimation).toBe(false);
  });
  const find = () =>
    Array.from(el.querySelectorAll<HTMLElement>("[data-aia-option]")).find(
      (row) => row.textContent === text && !row.hasAttribute("data-aia-loading"),
    );
  await until(() => expect(find()).toBeDefined());
  find()?.dispatchEvent(tapClick());
}

/** The click a finger or a mouse produces: it carries a click count. */
const tapClick = () => new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
/** The click a key press or assistive activation produces: no pointer, no count. */
const pointerlessClick = () =>
  new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 });

const activeQuestion = (instance: AIAutocomplete) =>
  instance.getState().actionableSuggestions[0]?.parameter;

const chips = (input: HTMLElement) =>
  Array.from(input.querySelectorAll("strong[data-param-id]")).map((chip) =>
    chip.textContent?.trim().toLowerCase(),
  );

describe("AIAutocomplete — a tapped pick on a touch device puts the keyboard away", () => {
  it("does not focus the field when the option is tapped with the keyboard away", async () => {
    const { el, instance, input } = await mount();
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");
    const open: boolean[] = [];
    const stop = instance.subscribe((s) => open.push(s.isDropdownOpen));

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isFocused).toBe(false);
    // The panel never closed between the tap and the next question.
    expect(open.length).toBeGreaterThan(0);
    expect(open.every(Boolean)).toBe(true);
    expect(instance.getState().dropdownHeld).toBe(true);
    expect(
      el.querySelector("[data-aia-dropdown]")?.classList.contains("magicx-aia-dropdown--visible"),
    ).toBe(true);
    stop();
    instance.destroy();
  });

  it("never focuses across a chain of three picks", async () => {
    const { el, instance, input } = await mount();
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await tapOption(el, instance, "large");
    await until(() => expect(activeQuestion(instance)).toBe("fit"));
    await tapOption(el, instance, "slim");
    await until(() => expect(activeQuestion(instance)).toBe("material"));

    await until(() => expect(chips(input)).toEqual(["black", "large", "slim"]));
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("blurs the field when the option is tapped with the keyboard up, without a closed frame", async () => {
    const { el, instance, input } = await mount();
    expect(document.activeElement).toBe(input);
    const open: boolean[] = [];
    const held: boolean[] = [];
    const stop = instance.subscribe((s) => {
      open.push(s.isDropdownOpen);
      if (!s.isFocused) held.push(s.dropdownHeld);
    });

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isFocused).toBe(false);
    // The panel never closed, and was latched in every state after the blur.
    expect(open.every(Boolean)).toBe(true);
    expect(held.length).toBeGreaterThan(0);
    expect(held.every(Boolean)).toBe(true);
    stop();

    // The following pick starts with the keyboard away, and leaves it away.
    const focus = vi.spyOn(input, "focus");
    await tapOption(el, instance, "large");
    await until(() => expect(activeQuestion(instance)).toBe("fit"));
    expect(focus).not.toHaveBeenCalled();
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("keeps focus and the caret for a pick made from the keyboard (Enter on an option)", async () => {
    const { instance, input } = await mount();

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => expect(instance.getState().completedParams).toHaveLength(1));
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toHaveLength(1));

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isFocused).toBe(true);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it("keeps focus for a row activated without a pointer (Enter on it, assistive activation)", async () => {
    const { el, instance, input } = await mount();
    const row = Array.from(el.querySelectorAll<HTMLElement>("[data-aia-option]")).find(
      (r) => r.textContent === "black",
    );

    row?.dispatchEvent(pointerlessClick());
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isFocused).toBe(true);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it("keeps focus for a skip button activated without a pointer, and blurs for a tapped one", async () => {
    const { el, instance, input } = await mount();
    // An answer from the keyboard first: the skip button shows once the
    // field has text, and the field keeps focus.
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    const skip = () => el.querySelector<HTMLElement>("[data-aia-skip]:not([disabled])");
    await until(() => expect(skip()).not.toBeNull());
    expect(document.activeElement).toBe(input);

    skip()?.dispatchEvent(pointerlessClick());
    expect(instance.getState().skippedParams).toHaveLength(1);
    expect(document.activeElement).toBe(input);

    await until(() => expect(activeQuestion(instance)).toBe("fit"));
    await until(() => expect(skip()).not.toBeNull());
    skip()?.dispatchEvent(tapClick());
    expect(instance.getState().skippedParams).toHaveLength(2);
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("blurs the field for a tapped skip and a tapped checkbox, too", async () => {
    questions = [
      ask("toppings", ["ham", "olives"], { type: { kind: "multi_select" } }),
      QUESTIONS[1],
      QUESTIONS[2],
    ];
    const { instance, input } = await mount();
    const options = instance.getState().actionableSuggestions[0].options ?? [];

    instance.selectOption(options[0]);
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(instance.getState().multiSelectView?.picked).toEqual(["ham"]);

    input.focus();
    instance.skipActivePill();
    expect(document.activeElement).not.toBe(input);
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("focuses on the next tap on the field, with the caret at the end", async () => {
    const { el, instance, input } = await mount();
    dismissKeyboard(instance, input);
    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(document.activeElement).not.toBe(input);

    el.querySelector<HTMLElement>("[data-aia-input-wrapper]")?.click();

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isFocused).toBe(true);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("still focuses to re-edit a tapped chip, and the re-pick puts the keyboard away again", async () => {
    const { el, instance, input } = await mount();
    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));
    expect(document.activeElement).not.toBe(input);

    // Tapping the chip re-edits it, which needs the field.
    input.querySelector<HTMLElement>("strong[data-param-id]")?.click();
    expect(document.activeElement).toBe(input);
    await until(() => expect(instance.getState().editingParam?.text.toLowerCase()).toBe("black"));

    await tapOption(el, instance, "white");
    await until(() => expect(chips(input)).toEqual(["white"]));
    await until(() => expect(instance.getState().isLoading).toBe(false));
    await Promise.resolve();

    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("does not focus for a re-pick made after the keyboard was put away", async () => {
    const { el, instance, input } = await mount();
    await tapOption(el, instance, "black");
    await until(() => expect(chips(input)).toEqual(["black"]));
    input.querySelector<HTMLElement>("strong[data-param-id]")?.click();
    await until(() => expect(instance.getState().editingParam?.text.toLowerCase()).toBe("black"));
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");

    await tapOption(el, instance, "white");
    await until(() => expect(chips(input)).toEqual(["white"]));
    await until(() => expect(instance.getState().isLoading).toBe(false));
    await Promise.resolve();

    expect(focus).not.toHaveBeenCalled();
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("removes a chip with its × without focusing", async () => {
    const { el, instance, input } = await mount({ showChipRemove: true });
    dismissKeyboard(instance, input);
    await tapOption(el, instance, "black");
    await until(() => expect(chips(input)).toEqual(["black"]));
    const focus = vi.spyOn(input, "focus");

    instance.removeParam(instance.getState().completedParams[0].id);

    await until(() => expect(chips(input)).toEqual([]));
    await Promise.resolve();
    expect(focus).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("submits after picks made with the keyboard away", async () => {
    const onSubmit = vi.fn();
    const { el, instance, input } = await mount({ onSubmit, resetOnSubmit: false });
    dismissKeyboard(instance, input);
    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    el.querySelector<HTMLElement>("[data-aia-submit]")?.click();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0][0].completed_params;
    expect(sent.map((p: { parameter: string }) => p.parameter)).toEqual(["colour"]);
    instance.destroy();
  });

  it("closes on the next tap outside, as the hold-open rules say", async () => {
    const { el, instance, input } = await mount();
    dismissKeyboard(instance, input);
    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    document.body.dispatchEvent(new Event("pointerup", { bubbles: true, composed: true }));

    await until(() => expect(instance.getState().isDropdownOpen).toBe(false));
    instance.destroy();
  });

  it("keeps the panel through a skip of the only question on screen", async () => {
    const { instance, input } = await mount();
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");

    // The question leaves the panel empty until the request the skip fires
    // starts loading: the hold must outlast that gap.
    instance.skipActivePill();
    expect(instance.getState().dropdownHeld).toBe(true);
    expect(instance.getState().isDropdownOpen).toBe(true);

    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(instance.getState().isDropdownOpen).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("lets go of the hold when a pick leaves nothing to show", async () => {
    questions = [QUESTIONS[0]];
    const { el, instance, input } = await mount();
    dismissKeyboard(instance, input);

    await tapOption(el, instance, "black");
    await until(() => expect(instance.getState().suggestions).toEqual([]));
    await until(() => expect(instance.getState().isLoading).toBe(false));

    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(instance.getState().dropdownHeld).toBe(false);
    instance.destroy();
  });

  it("commits a checkbox list after several taps and Done without focusing", async () => {
    questions = [
      ask("toppings", ["ham", "olives", "basil"], { type: { kind: "multi_select" } }),
      // One entry per picked value: two answers in, the size is asked.
      QUESTIONS[1],
      QUESTIONS[1],
    ];
    const { instance, input } = await mount();
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");
    const options = instance.getState().actionableSuggestions[0].options ?? [];

    instance.selectOption(options[0]);
    instance.selectOption(options[2]);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.commitMultiSelect();
    expect(instance.getState().dropdownHeld).toBe(true);

    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(instance.getState().completedParams.map((p) => p.text.toLowerCase())).toEqual([
      "ham",
      "basil",
    ]);
    expect(focus).not.toHaveBeenCalled();
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("switches the question from the pill bar without focusing", async () => {
    questions = [ask("colour", ["black", "white"])];
    server.use(
      http.post(ENDPOINT, () =>
        HttpResponse.json({
          data: { raw_query: "", input: [], suggestions: [QUESTIONS[0], QUESTIONS[1]] },
          meta: { request_id: "req", request_at: "2026-11-27T12:00:00Z" },
        }),
      ),
    );
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      autoFocus: false,
    } as CoreOptions);
    await until(() => expect(instance.getState().suggestions.length).toBe(2));
    const input = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    input.focus();
    await until(() => expect(instance.getState().isDropdownOpen).toBe(true));
    dismissKeyboard(instance, input);
    const focus = vi.spyOn(input, "focus");

    instance.setActivePill(1);
    await Promise.resolve();

    expect(activeQuestion(instance)).toBe("size");
    expect(focus).not.toHaveBeenCalled();
    expect(instance.getState().isFocused).toBe(false);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });
});

describe("AIAutocomplete — a pick where the pointer hovers (desktop) is unchanged", () => {
  beforeEach(() => {
    touchPrimary = false;
  });

  it("focuses the field after a pick made while it was not focused", async () => {
    // closeDropdownOnBlur: false keeps the panel up without focus on desktop.
    const { el, instance, input } = await mount({ closeDropdownOnBlur: false });
    input.blur();

    await tapOption(el, instance, "black");
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it("keeps focus and the caret after a pick made while it was focused", async () => {
    const { el, instance, input } = await mount();

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isFocused).toBe(true);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it("focuses for a pill bar tap", async () => {
    const { instance, input } = await mount({ closeDropdownOnBlur: false });
    input.blur();

    instance.setActivePill(0);
    await Promise.resolve();

    expect(document.activeElement).toBe(input);
    instance.destroy();
  });
});

describe("AIAutocomplete — focusInputOnSelect", () => {
  it('"always" on a touch device: a pick made with the keyboard away focuses the field', async () => {
    const { el, instance, input } = await mount({ focusInputOnSelect: "always" });
    dismissKeyboard(instance, input);

    await tapOption(el, instance, "black");
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it('"always" on a touch device: a pick made with the keyboard up keeps focus', async () => {
    const { el, instance, input } = await mount({ focusInputOnSelect: "always" });

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isFocused).toBe(true);
    expect(getCursorOffset(input)).toBe(instance.getState().text.length);
    instance.destroy();
  });

  it('"never" on a desktop: a pick made while the field is not focused does not focus it', async () => {
    touchPrimary = false;
    const { el, instance, input } = await mount({
      focusInputOnSelect: "never",
      closeDropdownOnBlur: false,
    });
    input.blur();
    const focus = vi.spyOn(input, "focus");

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(input);
    instance.destroy();
  });

  it('"never" on a desktop: a focused field is not blurred (there is no keyboard to put away)', async () => {
    touchPrimary = false;
    const { el, instance, input } = await mount({ focusInputOnSelect: "never" });

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    expect(document.activeElement).toBe(input);
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it('"never" on a touch device: a tapped pick still puts the keyboard away', async () => {
    const { el, instance, input } = await mount({ focusInputOnSelect: "never" });
    expect(document.activeElement).toBe(input);

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().isFocused).toBe(false);
    expect(instance.getState().isDropdownOpen).toBe(true);

    // And a pick made with the keyboard away does not focus the field.
    const focus = vi.spyOn(input, "focus");
    await tapOption(el, instance, "large");
    await until(() => expect(activeQuestion(instance)).toBe("fit"));
    expect(focus).not.toHaveBeenCalled();
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("follows update()", async () => {
    const { el, instance, input } = await mount();
    instance.update({ focusInputOnSelect: "always" });

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    expect(document.activeElement).toBe(input);
    instance.destroy();
  });
});

describe("AIAutocomplete — a pick where matchMedia cannot say", () => {
  // An embedded webview or an old engine: no answer means "not touch", so a
  // pick behaves as it does on a desktop and never throws.
  it("focuses the field when matchMedia is missing", async () => {
    const { el, instance, input } = await mount({ closeDropdownOnBlur: false });
    input.blur();
    (window as { matchMedia?: unknown }).matchMedia = undefined;

    await tapOption(el, instance, "black");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    await until(() => expect(chips(input)).toEqual(["black"]));

    expect(document.activeElement).toBe(input);
    instance.destroy();
  });

  // Headless, so only the pick path runs: the renderers ask matchMedia about
  // motion and layout on their own, outside this rule.
  it("does not throw or blur when matchMedia throws", async () => {
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
    } as CoreOptions);
    await until(() => expect(instance.getState().suggestions.length).toBe(1));
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    field.addEventListener("focus", () => instance.setFocused(true));
    field.addEventListener("blur", () => instance.setFocused(false));
    field.focus();
    window.matchMedia = (() => {
      throw new Error("matchMedia is not supported");
    }) as unknown as typeof window.matchMedia;

    expect(() => instance.selectOption(instance.getState().filteredOptions[0])).not.toThrow();

    expect(instance.getState().completedParams).toHaveLength(1);
    expect(instance.focusesInputOnSelect()).toBe(true);
    expect(document.activeElement).toBe(field);
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    instance.destroy();
  });
});

describe("AIAutocomplete — headless: the host owns the field", () => {
  async function headless(options: Partial<CoreOptions> = {}) {
    const setCursor = vi.fn();
    const instance = new AIAutocomplete(document.createElement("div"), {
      apiConfig: { apiKey: "test" },
      renderMode: "headless",
      setCursor,
      ...options,
    } as CoreOptions);
    await until(() => expect(instance.getState().suggestions.length).toBe(1));
    // The host's own field, reporting focus the way a wrapper does.
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    field.addEventListener("focus", () => instance.setFocused(true));
    field.addEventListener("blur", () => instance.setFocused(false));
    field.focus();
    await until(() => expect(instance.getState().isDropdownOpen).toBe(true));
    const pick = (text: string) => {
      const option = instance.getState().filteredOptions.find((o) => o.text === text);
      if (!option) throw new Error(`no option ${text}`);
      instance.selectOption(option);
    };
    return { instance, setCursor, pick, field };
  }

  async function reEditFirstChip(instance: AIAutocomplete) {
    await until(() => expect(instance.getState().isLoading).toBe(false));
    instance.startEditingParam(instance.getState().completedParams[0].id);
    expect(instance.getState().editingParam).not.toBeNull();
  }

  it("a tapped pick blurs the host's focused field and keeps the panel open", async () => {
    const { instance, pick, field } = await headless();

    pick("black");

    expect(document.activeElement).not.toBe(field);
    expect(instance.getState().isFocused).toBe(false);
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(instance.getState().isDropdownOpen).toBe(true);
    instance.destroy();
  });

  it("setCursor is not called for a re-pick on a touch device", async () => {
    const { instance, setCursor, pick, field } = await headless();
    pick("black");
    await reEditFirstChip(instance);
    field.focus();
    setCursor.mockClear();

    pick("white");
    await Promise.resolve();

    expect(instance.getState().completedParams[0].text.toLowerCase()).toBe("white");
    expect(document.activeElement).not.toBe(field);
    expect(setCursor).not.toHaveBeenCalled();
    instance.destroy();
  });

  it("setCursor is called for a re-pick made from the keyboard, which keeps the field", async () => {
    const { instance, setCursor, pick, field } = await headless();
    pick("black");
    await reEditFirstChip(instance);
    field.focus();
    setCursor.mockClear();

    instance.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    instance.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    await Promise.resolve();

    expect(instance.getState().editingParam).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(setCursor).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it("a pick made inside the host's own keydown handler keeps the field focused, with no hint", async () => {
    const { instance, field } = await headless();
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") instance.selectOption(instance.getState().filteredOptions[0]);
    });

    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    expect(instance.getState().completedParams).toHaveLength(1);
    expect(document.activeElement).toBe(field);
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    // A later pick with no key press or click in flight counts as a tap again.
    await until(() => expect(instance.getState().inSelectionAnimation).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 0));
    instance.selectOption(instance.getState().filteredOptions[0]);
    expect(document.activeElement).not.toBe(field);
    instance.destroy();
  });

  it("selectOption with fromKeyboard keeps the host's field focused (its own Enter handler)", async () => {
    const { instance, pick, field } = await headless();
    const option = instance.getState().filteredOptions[0];

    instance.selectOption(option, { fromKeyboard: true });

    expect(instance.getState().completedParams).toHaveLength(1);
    expect(document.activeElement).toBe(field);
    expect(instance.getState().isFocused).toBe(true);
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    // Without the hint the same call counts as a tap.
    await until(() => expect(instance.getState().inSelectionAnimation).toBe(false));
    pick("small");
    expect(document.activeElement).not.toBe(field);
    instance.destroy();
  });

  it("on a desktop the field keeps focus and setCursor is called", async () => {
    touchPrimary = false;
    const { instance, setCursor, pick, field } = await headless();
    pick("black");
    await reEditFirstChip(instance);
    setCursor.mockClear();

    pick("white");
    await Promise.resolve();

    expect(document.activeElement).toBe(field);
    expect(setCursor).toHaveBeenCalledTimes(1);
    instance.destroy();
  });

  it('"always" on a touch device: the field keeps focus and setCursor is called', async () => {
    const { instance, setCursor, pick, field } = await headless({ focusInputOnSelect: "always" });
    pick("black");
    expect(document.activeElement).toBe(field);
    await reEditFirstChip(instance);
    setCursor.mockClear();

    pick("white");
    await Promise.resolve();

    expect(setCursor).toHaveBeenCalledTimes(1);
    instance.destroy();
  });
});

describe("AIAutocomplete — a tapped pick and a submit waiting for its answer", () => {
  /** Answers to anything but the starting state take a while. */
  function slowAnswers(ms: number) {
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as AutocompleteRequest;
        if (body.data.completed_params.length > 0) await delay(ms);
        return HttpResponse.json(respond(body));
      }),
    );
  }
  const press = (input: HTMLElement, key: string) =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  it("a pick while the submit waits cancels the wait, blurs the field and leaves nothing marked", async () => {
    slowAnswers(500);
    const onSubmit = vi.fn();
    const { instance, input } = await mount({
      onSubmit,
      awaitAnswerOnSubmit: true,
      resetOnSubmit: false,
    });
    // An answer from the keyboard (the field keeps focus), then Enter again:
    // the submit waits for the answer to "black", which is still on its way.
    press(input, "ArrowDown");
    press(input, "Enter");
    expect(instance.getState().completedParams).toHaveLength(1);
    press(input, "Enter");
    expect(instance.getState().isSubmitting).toBe(true);
    expect(document.activeElement).toBe(input);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const open: boolean[] = [];
    const stop = instance.subscribe((state) => open.push(state.isDropdownOpen));

    // A tap on another option: the shopper moved on from the submit.
    const other = QUESTIONS[0].options?.[1];
    if (!other) throw new Error("no option");
    instance.selectOption(other);

    expect(instance.getState().isSubmitting).toBe(false);
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().completedParams).toHaveLength(2);
    expect(open.every(Boolean)).toBe(true);
    stop();

    await until(() => expect(instance.getState().isLoading).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(instance.getState().isSubmitting).toBe(false);
    expect(instance.getState().isDropdownOpen).toBe(true);

    // The next submit is a submit of its own.
    submitButton(input)?.dispatchEvent(tapClick());
    await until(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    instance.destroy();
  });

  it("a submit tapped right after a tapped pick waits for that pick's answer and delivers it", async () => {
    slowAnswers(300);
    const onSubmit = vi.fn();
    const { el, instance, input } = await mount({
      onSubmit,
      awaitAnswerOnSubmit: true,
      resetOnSubmit: false,
    });
    await tapOption(el, instance, "black");
    expect(document.activeElement).not.toBe(input);

    submitButton(input)?.dispatchEvent(tapClick());
    expect(instance.getState().isSubmitting).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();

    await until(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].completed_params).toHaveLength(1);
    // The blur the pick caused did not cancel the submit. What is still
    // marked is the hand-off to the host's page, which ends the usual way.
    instance.endSubmitProgress();
    expect(instance.getState().isSubmitting).toBe(false);
    expect(document.activeElement).not.toBe(input);
    instance.destroy();
  });

  it("Enter with nothing highlighted submits and keeps the field; Enter on an option picks and keeps it", async () => {
    const onSubmit = vi.fn();
    const { instance, input } = await mount({ onSubmit, resetOnSubmit: false });

    press(input, "ArrowDown");
    press(input, "Enter");
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    press(input, "Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(instance.getState().completedParams).toHaveLength(1);
    expect(document.activeElement).toBe(input);
    instance.destroy();
  });

  it("a tapped submit button is not a pick: the field keeps its focus", async () => {
    const onSubmit = vi.fn();
    const { instance, input } = await mount({ onSubmit, resetOnSubmit: false });
    press(input, "ArrowDown");
    press(input, "Enter");
    await until(() => expect(activeQuestion(instance)).toBe("size"));

    submitButton(input)?.dispatchEvent(tapClick());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
    instance.destroy();
  });
});

describe("AIAutocomplete — a tapped pick with startingState: false", () => {
  const KIND = ask("kind", ["shirt", "shorts"]);

  it("holds the panel on the next question, and closes it when the only chip is removed", async () => {
    const requests: AutocompleteRequest[] = [];
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        const body = (await request.json()) as AutocompleteRequest;
        requests.push(body);
        const next = body.data.completed_params.length === 0 ? KIND : QUESTIONS[1];
        return HttpResponse.json({
          data: { raw_query: body.data.raw_query, input: [], suggestions: [next] },
          meta: { request_id: "req", request_at: "2026-11-27T12:00:00Z" },
        });
      }),
    );
    const el = document.createElement("div");
    document.body.appendChild(el);
    const instance = new AIAutocomplete(el, {
      apiConfig: { apiKey: "test" },
      autoFocus: false,
      startingState: false,
    } as CoreOptions);
    const input = el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
    input.focus();
    expect(instance.getState().isDropdownOpen).toBe(false);
    await typeAtEnd(instance, input, "sh");
    await until(() => expect(activeQuestion(instance)).toBe("kind"));
    await until(() => expect(instance.getState().isDropdownOpen).toBe(true));

    await tapOption(el, instance, "shirt");
    await until(() => expect(activeQuestion(instance)).toBe("size"));
    expect(document.activeElement).not.toBe(input);
    expect(instance.getState().dropdownHeld).toBe(true);
    expect(instance.getState().isDropdownOpen).toBe(true);

    // Back at an empty input: nothing is asked or shown, and the hold that
    // kept the panel up through the pick does not keep it up on nothing.
    const asked = requests.length;
    instance.removeParam(instance.getState().completedParams[0].id);
    expect(instance.getState().text.trim()).toBe("");
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(instance.getState().dropdownHeld).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(requests.length).toBe(asked);
    expect(instance.getState().isDropdownOpen).toBe(false);
    expect(instance.getState().isLoading).toBe(false);

    // Typing again starts over, with the field the shopper tapped.
    input.focus();
    await typeAtEnd(instance, input, "sh");
    await until(() => expect(activeQuestion(instance)).toBe("kind"));
    await until(() => expect(instance.getState().isDropdownOpen).toBe(true));
    instance.destroy();
  });
});

/** Typed text, with the caret after it as a real keystroke leaves it (jsdom's stays at 0). */
async function typeAtEnd(instance: AIAutocomplete, input: HTMLElement, text: string) {
  instance.handleTextChange(text);
  await until(() => expect(input.textContent).toContain(text));
  setCursorOffset(input, text.length);
  await until(() => expect(instance.getState().caretOffset).toBe(text.length));
}

function submitButton(input: HTMLElement) {
  return input.closest("[data-aia-input-wrapper]")?.querySelector<HTMLElement>("[data-aia-submit]");
}
