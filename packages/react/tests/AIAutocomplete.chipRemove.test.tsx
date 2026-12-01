import type {
  AutocompleteResponse,
  CompletedParamState,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * `showChipRemove`, end to end through the real core: each completed chip ends
 * in a "×" whose press removes that chip, and the rest of the same tap never
 * opens re-edit on the chip that slides under the finger.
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

describe("AIAutocomplete — showChipRemove", () => {
  function setup(showChipRemove?: boolean) {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(EMPTY)),
    );
    const props = {
      onSubmit: vi.fn(),
      apiConfig: { apiKey: "mk_test_key" },
      autoFocus: false,
      value: "Shoes for trail running",
      completedParams: [param("p1", "Shoes"), param("p2", "trail running")],
    };
    const view = render(<AIAutocomplete {...props} showChipRemove={showChipRemove} />);
    const editor = screen.getByRole("combobox");
    const chips = () => editor.querySelectorAll<HTMLElement>('strong[data-seg="completed"]');
    const removes = () => editor.querySelectorAll<HTMLElement>("[data-aia-chip-remove]");
    const rerender = (next: boolean) =>
      view.rerender(<AIAutocomplete {...props} showChipRemove={next} />);
    expect(chips()).toHaveLength(2);
    act(() => {
      editor.focus();
    });
    return { editor, chips, removes, rerender };
  }

  it("draws no × unless the prop is on, and follows the prop", () => {
    const { removes, rerender } = setup();
    expect(removes()).toHaveLength(0);
    rerender(true);
    expect(removes()).toHaveLength(2);
    expect(removes()[0].getAttribute("aria-hidden")).toBe("true");
    expect(removes()[0].hasAttribute("role")).toBe(false);
    rerender(false);
    expect(removes()).toHaveLength(0);
  });

  it("listens for the × only while the prop is on", () => {
    const { editor, rerender } = setup();
    // A stray "×" tells whether the editor's chip-remove listeners are there.
    const pressed = () => {
      const stray = document.createElement("span");
      stray.setAttribute("data-aia-chip-remove", "nobody");
      editor.appendChild(stray);
      const events = ["pointerdown", "touchstart", "mousedown", "click"].map(
        (type) => new MouseEvent(type, { bubbles: true, cancelable: true }),
      );
      act(() => {
        for (const event of events) stray.dispatchEvent(event);
      });
      stray.remove();
      return events.map((event) => event.defaultPrevented);
    };
    expect(pressed()).toEqual([false, false, false, false]);
    rerender(true);
    expect(pressed()).toEqual([true, true, true, true]);
    rerender(false);
    expect(pressed()).toEqual([false, false, false, false]);
  });

  it("removes the pressed chip, keeps focus, and never re-edits the neighbour", async () => {
    const { editor, chips, removes } = setup(true);
    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    act(() => {
      removes()[0].dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    await waitFor(() => expect(chips()).toHaveLength(1));
    expect(chips()[0].dataset.paramId).toBe("p2");
    expect(editor.textContent).toBe("for trail running");
    expect(document.activeElement).toBe(editor);

    // The same tap's touchstart and click now land on the surviving chip.
    const touch = new Event("touchstart", { bubbles: true, cancelable: true });
    act(() => {
      chips()[0].dispatchEvent(touch);
    });
    expect(touch.defaultPrevented).toBe(true);
    fireEvent.click(chips()[0]);
    expect(chips()[0].classList.contains("magicx-aia-segment--editing")).toBe(false);

    // A later, separate tap on the chip re-edits it as usual.
    fireEvent.click(chips()[0]);
    expect(chips()[0].classList.contains("magicx-aia-segment--editing")).toBe(true);
  });
});

describe("AIAutocomplete — a chip that empties the search", () => {
  it("draws a × with showChipRemove off, and its press removes the chip", async () => {
    // Given a report naming "trail running" as the chip whose removal finds 5 items
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          ...EMPTY,
          data: {
            ...EMPTY.data,
            custom_fields: {
              applied_filters: [],
              dropped_filters: [],
              items: { total: 0, matched: [] },
              blocking_filters: [{ parameter: "type", value: "trail running", op: "eq", total: 5 }],
            },
          },
        }),
      ),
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
    const removes = () => editor.querySelectorAll<HTMLElement>("[data-aia-chip-remove]");

    // Then only that chip draws a ×, and a press on it removes the chip
    await waitFor(() => expect(removes()).toHaveLength(1));
    expect(removes()[0].getAttribute("data-aia-chip-remove")).toBe("p2");
    fireEvent.pointerDown(removes()[0], { button: 0, pointerType: "mouse" });
    await waitFor(() =>
      expect(editor.querySelectorAll('strong[data-seg="completed"]')).toHaveLength(1),
    );
  });
});
