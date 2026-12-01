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

it("the built-in submit button submits an exact completion as its completed param", async () => {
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
                    parameter: "Color",
                    text: "Color",
                    required: true,
                    options: [{ text: "Pink", is_tappable: true, kind: null }],
                  },
                ]
              : [
                  {
                    parameter: "",
                    text: "",
                    required: false,
                    type: { kind: "traditional_autocomplete" },
                    options: ["Blue", "Blueberry Latte", "Blue Haven", "Ocean Blue"].map(
                      (text) => ({
                        text,
                        parameter: "Color",
                        is_tappable: true,
                        kind: null,
                      }),
                    ),
                  },
                ],
        },
        meta: {
          request_id: "req",
          request_at: "2026-11-11T12:00:00Z",
          traditional_autocomplete: true,
        },
      };
      return HttpResponse.json(response);
    }),
  );
  const onSubmit = vi.fn();
  render(<AIAutocomplete onSubmit={onSubmit} apiConfig={{ apiKey: "test" }} />);
  await screen.findByText("Pink");
  const editor = screen.getByRole("combobox");
  fireEvent.focus(editor);
  editor.textContent = "blue";
  setCursorOffset(editor, 4);
  fireEvent.input(editor);
  await vi.waitFor(() => {
    const options = document.querySelectorAll("[data-aia-option]");
    expect(options).toHaveLength(4);
    expect(options[1].textContent).toContain("Blueberry Latte");
  });

  const button = document.querySelector<HTMLButtonElement>("[data-aia-submit]");
  if (!button) throw new Error("The submit button must exist");
  fireEvent.click(button);

  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit.mock.calls[0][0].completed_params).toEqual([
    expect.objectContaining({ parameter: "Color", text: "Blue" }),
  ]);
});
