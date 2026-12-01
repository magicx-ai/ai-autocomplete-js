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

// A completion with `completes_word: true` completes only the last typed word,
// so only that word is drawn in bold in its options.
it.each([
  [true, "인"],
  [undefined, "빨간 인"],
])("completes_word %s: the option draws %j in bold", async (completesWord, bold) => {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions:
            body.data.raw_query === ""
              ? [
                  {
                    parameter: "type",
                    text: "type",
                    required: true,
                    options: [{ text: "toy", is_tappable: true, kind: null }],
                  },
                ]
              : [
                  {
                    parameter: "",
                    text: "",
                    required: false,
                    type: { kind: "traditional_autocomplete" },
                    options: [
                      {
                        text: "빨간 인형",
                        parameter: "product_type",
                        is_tappable: true,
                        kind: null,
                      },
                    ],
                    ...(completesWord !== undefined && { completes_word: completesWord }),
                  },
                ],
        },
        meta: {
          request_id: "req",
          request_at: "2026-11-23T12:00:00Z",
          traditional_autocomplete: true,
        },
      };
      return HttpResponse.json(response);
    }),
  );
  render(<AIAutocomplete apiConfig={{ apiKey: "test" }} />);
  await screen.findByText("toy");
  const editor = screen.getByRole("combobox");
  fireEvent.focus(editor);
  editor.textContent = "빨간 인";
  setCursorOffset(editor, 4);
  fireEvent.input(editor);

  await vi.waitFor(() => {
    const option = document.querySelector("[data-aia-option]");
    expect(option?.textContent).toContain("빨간 인형");
    expect(option?.querySelector("strong")?.textContent).toBe(bold);
  });
});
