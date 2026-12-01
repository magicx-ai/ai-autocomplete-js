import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type { AutocompleteResponse } from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * A tap on an identified date chip goes through the same click path as a tap
 * on a completed param, so it must open the calendar even when the browser put
 * the tap's caret somewhere else (iOS snaps it to a word boundary) — and the
 * next selectionchange must not close the pick the tap opened.
 */
const TEXT = "Fly to vegas on september 5th";

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: TEXT,
    input: [
      { parameter: "text", text: "Fly to vegas on ", state: "completed" },
      {
        parameter: "travel_date",
        text: "september 5th",
        state: "completed",
        source: "identified",
        type: { kind: "date", date_format: "YYYY-MM-DD" },
      },
    ],
    suggestions: [],
  },
  meta: { request_id: "tap-date", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("tapping an identified date chip", () => {
  let el: HTMLElement;
  let instance: AIAutocomplete;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 7, 24)); // 24 August 2026
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
    );
    el = document.createElement("div");
    document.body.appendChild(el);
    instance = new AIAutocomplete(el, { apiConfig: { apiKey: "test" } });
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    instance.handleTextChange(TEXT);
    await vi.waitFor(() => expect(instance.getState().identifiedParams.length).toBe(1));
    await vi.waitFor(() => expect(chip()).not.toBeNull());
  });

  afterEach(() => {
    instance.destroy();
    el.remove();
    vi.useRealTimers();
  });

  const editor = () => el.querySelector<HTMLElement>("[data-aia-input]") as HTMLElement;
  const chip = () => {
    const id = instance.getState().identifiedParams[0]?.id;
    return id ? editor().querySelector<HTMLElement>(`strong[data-param-id="${id}"]`) : null;
  };

  /** The tap's caret, as iOS may leave it: in plain text, nowhere near the chip. */
  const strayCaret = () => {
    const text = editor().firstChild as Node;
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(text, 2);
    range.collapse(true);
    sel?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  };

  it("opens the calendar for the tapped date despite a stray caret", () => {
    strayCaret();
    expect(instance.getState().editingIdentified).toBeNull();

    chip()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(instance.getState().editingIdentified?.iso).toBe("2026-09-05");

    // The stray caret was pulled onto the chip, so the next selectionchange
    // reads it inside the pick rather than ending it.
    document.dispatchEvent(new Event("selectionchange"));
    expect(instance.getState().editingIdentified?.iso).toBe("2026-09-05");
  });
});
