import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * A hover highlight ends with the hover. It used to linger after the pointer
 * left the option, so on a storefront with no search button — where Enter is
 * the search — Enter picked an option the pointer was no longer on.
 */

const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
        ],
      },
    ],
  },
  meta: { request_id: "r", request_at: "2026-09-30T00:00:00Z" },
};

async function mount() {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
  const onSubmit = vi.fn();
  render(<AIAutocomplete onSubmit={onSubmit} />);
  await vi.waitFor(() => expect(screen.getByText("automation")).toBeInTheDocument());
  const editor = screen.getByRole("combobox");
  const option = (text: string) => {
    const el = screen.getAllByRole("option").find((o) => o.textContent === text);
    if (!el) throw new Error(`no option ${text}`);
    return el;
  };
  const chips = () =>
    [...editor.querySelectorAll('strong[data-seg="completed"]')].map((el) => el.textContent);
  return { editor, option, chips, onSubmit };
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — a hover highlight ends when the pointer leaves", () => {
  it("un-highlights the option, so Enter searches instead of picking it", async () => {
    const { editor, option, chips, onSubmit } = await mount();
    // Something to search for: an empty query doesn't submit.
    fireEvent.click(option("email"));
    await vi.waitFor(() => {
      expect(chips()).toEqual(["Email"]);
      expect(option("automation").hasAttribute("data-aia-loading")).toBe(false);
    });

    fireEvent.mouseEnter(option("automation"));
    expect(option("automation").getAttribute("aria-selected")).toBe("true");

    fireEvent.mouseLeave(option("automation"));
    expect(option("automation").getAttribute("aria-selected")).toBe("false");

    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    // Searched with the one answer — "automation" was not picked.
    expect(onSubmit.mock.calls[0][0].query).toBe("Email");
  });

  it("still picks the option on Enter while the pointer is on it", async () => {
    const { editor, option, chips, onSubmit } = await mount();
    fireEvent.mouseEnter(option("automation"));
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(chips()).toEqual(["Automation"]));
  });

  it("keeps a keyboard highlight when the pointer leaves a different option", async () => {
    const { editor, option, chips, onSubmit } = await mount();
    fireEvent.keyDown(editor, { key: "ArrowDown" });
    expect(option("email").getAttribute("aria-selected")).toBe("true");

    fireEvent.mouseLeave(option("automation"));
    expect(option("email").getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(chips()).toEqual(["Email"]));
  });
});
