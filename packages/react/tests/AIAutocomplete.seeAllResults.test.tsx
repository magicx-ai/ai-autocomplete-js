import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AIAutocompleteProps } from "../src/types";
import { server } from "./mocks/server";

/**
 * `seeAllResults`, end to end through the real core: the button ends the open
 * panel while the field holds typed text, and a click submits exactly as the
 * submit button does.
 */
const RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "colour",
        text: "colour",
        required: true,
        options: [
          { text: "black", is_tappable: true, kind: null },
          { text: "white", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "see-all", request_at: "2026-11-20T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(RESPONSE)),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

async function open(props: Partial<AIAutocompleteProps>) {
  const onSubmit = vi.fn();
  render(<AIAutocomplete onSubmit={onSubmit} autoFocus={false} {...props} />);
  fireEvent.focus(screen.getByRole("combobox"));
  await screen.findAllByRole("option");
  return { onSubmit };
}

const seeAll = () => screen.queryByRole("button", { name: "See all results" });

describe("<AIAutocomplete /> seeAllResults", () => {
  it("draws no button by default, even with typed text", async () => {
    await open({ value: "sweater" });
    expect(seeAll()).toBeNull();
  });

  it("draws no button while the field is empty", async () => {
    await open({ seeAllResults: true });
    expect(seeAll()).toBeNull();
  });

  it("keeps the panel full width from the starting state on", async () => {
    // Given See all on and nothing typed yet (no button drawn)
    await open({ seeAllResults: true });
    // Then the dropdown is still marked full width, so no step narrows it
    const dropdown = document.querySelector("[data-aia-dropdown]");
    expect(dropdown?.hasAttribute("data-aia-full-width")).toBe(true);
  });

  it("leaves the panel free to hug its options without seeAllResults", async () => {
    await open({});
    const dropdown = document.querySelector("[data-aia-dropdown]");
    expect(dropdown?.hasAttribute("data-aia-full-width")).toBe(false);
  });

  it("ends the panel in the button once text is typed", async () => {
    await open({ seeAllResults: true, value: "sweater" });
    expect(seeAll()).not.toBeNull();
  });

  it("submits the query like the submit button when clicked", async () => {
    const { onSubmit } = await open({
      seeAllResults: true,
      value: "sweater",
      resetOnSubmit: false,
    });
    const button = seeAll();
    if (!button) throw new Error("no See all results button");
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].query).toBe("sweater");
  });

  it("clears the field after the submit by default", async () => {
    const { onSubmit } = await open({ seeAllResults: true, value: "sweater" });
    const button = seeAll();
    if (!button) throw new Error("no See all results button");
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("combobox").textContent).toBe(""));
  });
});
