import type {
  AutocompleteRequest,
  AutocompleteResponse,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function respond(rawQuery: string): AutocompleteResponse {
  return {
    data: {
      raw_query: "",
      input: [],
      suggestions:
        rawQuery === "청녀"
          ? [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                options: [{ text: "청년주택", parameter: "brand", is_tappable: true, kind: null }],
              },
            ]
          : [
              {
                parameter: "type",
                text: "type",
                required: true,
                options: [{ text: "toy", is_tappable: true, kind: null }],
              },
            ],
    },
    meta: {
      request_id: "req",
      request_at: "2026-11-23T12:00:00Z",
      traditional_autocomplete: true,
    },
  };
}

// While an IME composes 녀 after 청, the option row bolds "청" and the half-built "년",
// which carries the partial marker so it draws fainter.
it("bolds the option text that the composing text matches", async () => {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      return HttpResponse.json(respond(body.data.raw_query));
    }),
  );
  render(<AIAutocomplete apiConfig={{ apiKey: "test" }} />);
  await screen.findByText("toy");
  const editor = screen.getByRole("combobox");
  fireEvent.focus(editor);
  fireEvent.compositionStart(editor);
  editor.textContent = "청녀";
  setCursorOffset(editor, 2);
  fireEvent.input(editor, { data: "녀", inputType: "insertCompositionText", isComposing: true });

  await vi.waitFor(() => {
    const option = document.querySelector("[data-aia-option]");
    expect(option?.textContent).toContain("청년주택");
    const strongs = Array.from(option?.querySelectorAll("strong") ?? []);
    expect(strongs.map((strong) => strong.textContent)).toEqual(["청", "년"]);
    expect(strongs.map((strong) => strong.hasAttribute("data-aia-match-partial"))).toEqual([
      false,
      true,
    ]);
  });
});
