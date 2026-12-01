import {
  type AutocompleteRequest,
  type AutocompleteResponse,
  getCursorOffset,
  type Suggestion,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * The Tier 1 editor on a touch-primary device: a tapped pick puts the
 * keyboard away and keeps it away (the editor is blurred if it was focused,
 * left unfocused if it was not) and the panel stays open on the next
 * question. A pick made from the keyboard keeps focus. `focusInputOnSelect`
 * changes the rule; on desktop the default still focuses the editor.
 *
 * jsdom has no keyboard: "up" is read as "the editor holds focus".
 */
// Generous budgets: the three suites run side by side under `pnpm -r test`,
// and a starved worker must not turn a slow response into a failure.
vi.setConfig({ testTimeout: 30_000 });
function until(assertion: () => void) {
  return vi.waitFor(assertion, { timeout: 8000, interval: 20 });
}

const ask = (parameter: string, options: string[]): Suggestion => ({
  parameter,
  text: parameter,
  required: true,
  options: options.map((text) => ({ text, is_tappable: true, kind: null })),
});
const QUESTIONS = [
  ask("colour", ["black", "white"]),
  ask("size", ["small", "large"]),
  ask("fit", ["slim", "loose"]),
  ask("material", ["cotton", "linen"]),
];

function respond(body: AutocompleteRequest): AutocompleteResponse {
  const next = QUESTIONS[body.data.completed_params.length];
  return {
    data: { raw_query: body.data.raw_query, input: [], suggestions: next ? [next] : [] },
    meta: { request_id: "r", request_at: "2026-11-27T00:00:00Z" },
  };
}

let touchPrimary = true;
const realMatchMedia = window.matchMedia;

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  touchPrimary = true;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
    },
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) =>
      HttpResponse.json(respond((await request.json()) as AutocompleteRequest)),
    ),
  );
});
afterEach(() => {
  server.resetHandlers();
  window.matchMedia = realMatchMedia;
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

const liveOption = (text: string) =>
  screen
    .queryAllByRole("option")
    .find((el) => el.textContent === text && !el.hasAttribute("data-aia-loading"));

async function tapOption(text: string) {
  await until(() => expect(liveOption(text)).toBeDefined());
  // The rows take no tap while the previous answer's press animation plays.
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
  await until(() => expect(liveOption(text)).toBeDefined());
  // A finger's or a mouse's click carries a click count; one with none comes
  // from the keyboard or assistive activation.
  // biome-ignore lint/style/noNonNullAssertion: waited for above
  fireEvent.click(liveOption(text)!, { detail: 1 });
}

async function mount(props: Partial<React.ComponentProps<typeof AIAutocomplete>> = {}) {
  render(<AIAutocomplete onSubmit={vi.fn()} autoFocus={false} {...props} />);
  const editor = screen.getByRole("combobox");
  act(() => editor.focus());
  await until(() => expect(liveOption("black")).toBeDefined());
  return editor;
}

const chips = (editor: HTMLElement) =>
  [...editor.querySelectorAll('strong[data-seg="completed"]')].map((el) =>
    el.textContent?.trim().toLowerCase(),
  );

const panelIsOpen = () =>
  screen.getByRole("combobox").getAttribute("aria-expanded") === "true" &&
  screen.queryAllByRole("option").length > 0;

describe("<AIAutocomplete> — a tapped pick on a touch device puts the keyboard away", () => {
  it("does not focus the editor across three picks made with the keyboard away", async () => {
    const editor = await mount();
    act(() => editor.blur());
    const focus = vi.spyOn(editor, "focus");

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(editor);

    await tapOption("large");
    await until(() => expect(liveOption("slim")).toBeDefined());
    await tapOption("slim");
    await until(() => expect(liveOption("cotton")).toBeDefined());

    expect(chips(editor)).toEqual(["black", "large", "slim"]);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(editor);
    expect(panelIsOpen()).toBe(true);
  });

  it("blurs the editor when the option is tapped with the keyboard up, and keeps the panel", async () => {
    const editor = await mount();
    expect(document.activeElement).toBe(editor);

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(document.activeElement).not.toBe(editor);
    expect(chips(editor)).toEqual(["black"]);
    expect(panelIsOpen()).toBe(true);

    // The following pick leaves the keyboard away.
    const focus = vi.spyOn(editor, "focus");
    await tapOption("large");
    await until(() => expect(liveOption("slim")).toBeDefined());
    expect(focus).not.toHaveBeenCalled();
    expect(panelIsOpen()).toBe(true);
  });

  it("keeps focus and the caret for a pick made from the keyboard (Enter on an option)", async () => {
    const editor = await mount();

    fireEvent.keyDown(editor, { key: "ArrowDown" });
    fireEvent.keyDown(editor, { key: "Enter" });
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(chips(editor)).toHaveLength(1);
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
  });

  it("keeps focus for a row activated without a pointer (assistive activation, Enter on the row)", async () => {
    const editor = await mount();

    // biome-ignore lint/style/noNonNullAssertion: mount waited for it
    fireEvent.click(liveOption("black")!, { detail: 0 });
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(chips(editor)).toEqual(["black"]);
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
  });

  it("focuses on the next tap on the field, caret at the end", async () => {
    const editor = await mount();
    act(() => editor.blur());
    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());
    expect(document.activeElement).not.toBe(editor);

    // biome-ignore lint/style/noNonNullAssertion: the wrapper is always rendered
    fireEvent.click(document.querySelector("[data-aia-input-wrapper]")!);

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
    expect(panelIsOpen()).toBe(true);
  });

  it("still focuses to re-edit a tapped chip", async () => {
    const editor = await mount();
    act(() => editor.blur());
    await tapOption("black");
    await until(() => expect(chips(editor)).toEqual(["black"]));

    // biome-ignore lint/style/noNonNullAssertion: asserted above
    fireEvent.click(editor.querySelector('strong[data-seg="completed"]')!);

    expect(document.activeElement).toBe(editor);
    await until(() => expect(liveOption("white")).toBeDefined());
  });

  it('focusInputOnSelect="always" focuses the editor after a pick, keyboard away or up', async () => {
    const editor = await mount({ focusInputOnSelect: "always" });
    act(() => editor.blur());

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);

    await tapOption("large");
    await until(() => expect(liveOption("slim")).toBeDefined());
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
  });

  it('focusInputOnSelect="never" on a touch device still puts the keyboard away', async () => {
    const editor = await mount({ focusInputOnSelect: "never" });
    expect(document.activeElement).toBe(editor);

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(document.activeElement).not.toBe(editor);
    expect(panelIsOpen()).toBe(true);

    const focus = vi.spyOn(editor, "focus");
    await tapOption("large");
    await until(() => expect(liveOption("slim")).toBeDefined());
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("<AIAutocomplete> — a pick where the pointer hovers (desktop) is unchanged", () => {
  beforeEach(() => {
    touchPrimary = false;
  });

  it("focuses the editor after a pick made while it was not focused", async () => {
    const editor = await mount({ closeDropdownOnBlur: false });
    act(() => editor.blur());

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
  });

  it("keeps focus after a pick made while it was focused", async () => {
    const editor = await mount();

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(editor.textContent?.length);
  });

  it('focusInputOnSelect="never" does not focus the editor after an unfocused pick', async () => {
    const editor = await mount({ focusInputOnSelect: "never", closeDropdownOnBlur: false });
    act(() => editor.blur());
    const focus = vi.spyOn(editor, "focus");

    await tapOption("black");
    await until(() => expect(liveOption("small")).toBeDefined());

    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(editor);
  });
});
