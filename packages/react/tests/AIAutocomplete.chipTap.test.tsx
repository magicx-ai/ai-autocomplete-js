import type {
  AutocompleteResponse,
  CompletedParamState,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * Regression, end to end through the real core: on mobile, tapping a completed
 * param started re-edit on the LAST param. iOS parks the focusing tap's caret
 * at the end of the text (inside the last chip when the input ends with one),
 * which starts re-edit on that chip; the click on the tapped chip must then
 * override it and survive the next selectionchange. Replays: stray caret → click on the tapped chip →
 * trailing selectionchange.
 */
const EMPTY: AutocompleteResponse = {
  data: { raw_query: "", input: [], suggestions: [] },
  meta: { request_id: "t", request_at: "2026-10-06T00:00:00Z" },
};

const param = (id: string, text: string): CompletedParamState => ({
  id,
  placeholder: "",
  parameter: "type",
  text,
  kind: null,
  suggestionParameter: "type",
  suggestionPlaceholder: "[type]",
  options: [{ text: "boots", is_tappable: true, kind: null }],
});

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — tapping a completed param", () => {
  function setup() {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(EMPTY)),
    );
    render(
      <AIAutocomplete
        onSubmit={vi.fn()}
        apiConfig={{ apiKey: "mk_test_key" }}
        autoFocus={false}
        value="Shoes for trail running"
        completedParams={[param("p1", "Shoes"), param("p2", "trail running")]}
      />,
    );
    const editor = screen.getByRole("combobox");
    const chips = () => editor.querySelectorAll<HTMLElement>('strong[data-seg="completed"]');
    expect(chips()).toHaveLength(2);
    // A real tap focuses the field on touch-down, before `click` fires. Without
    // this, the wrapper's click → focus() runs on an unfocused editor and jsdom
    // resets the selection to offset 0 — an artifact no browser reproduces.
    act(() => {
      editor.focus();
    });
    return { editor, chips };
  }

  const strayCaretAtEnd = (last: HTMLElement) => {
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(last.firstChild as Node, "trail running".length);
    range.collapse(true);
    sel?.addRange(range);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
  };

  const editingIds = (chips: () => NodeListOf<HTMLElement>) =>
    Array.from(chips())
      .filter((c) => c.classList.contains("magicx-aia-segment--editing"))
      .map((c) => c.dataset.paramId);

  it("re-edits the tapped chip and keeps it through a trailing selectionchange", () => {
    const { chips } = setup();
    strayCaretAtEnd(chips()[1]);
    // Unchanged pre-existing behaviour: the stray caret alone selects the last chip.
    expect(editingIds(chips)).toEqual(["p2"]);

    fireEvent.click(chips()[0]);
    expect(editingIds(chips)).toEqual(["p1"]);

    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(editingIds(chips)).toEqual(["p1"]);
  });

  it("re-edits the last chip when that is the one tapped", () => {
    const { chips } = setup();
    strayCaretAtEnd(chips()[1]);
    fireEvent.click(chips()[1]);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(editingIds(chips)).toEqual(["p2"]);
  });
});
