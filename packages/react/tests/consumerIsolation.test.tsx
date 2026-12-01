import { render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * The DOM markers the consumer-isolation reset in appearance.css scopes to:
 * everything the component renders sits under `[data-aia-input-wrapper]` or
 * `[data-aia-dropdown]`, and a consumer's own submit button sits inside a
 * `[data-aia-submit-slot]` the reset steps around.
 */
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () =>
      HttpResponse.json({
        data: {
          raw_query: "",
          input: [],
          suggestions: [
            {
              parameter: "task",
              text: "type",
              required: true,
              options: [{ text: "email", is_tappable: true, kind: "email" }],
            },
          ],
        },
        meta: { request_id: "r", request_at: "2026-03-03T12:00:00Z" },
      }),
    ),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("consumer isolation markers", () => {
  it("renders everything under the two reset roots, with the built-in submit inside the wrapper", async () => {
    const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());

    const root = container.firstElementChild as HTMLElement;
    const wrapper = root.querySelector("[data-aia-input-wrapper]");
    const dropdown = root.querySelector("[data-aia-dropdown]");
    expect(wrapper).not.toBeNull();
    expect(dropdown).not.toBeNull();
    expect(Array.from(root.children)).toEqual([dropdown, wrapper]);
    expect(wrapper?.contains(root.querySelector("[data-aia-input]"))).toBe(true);
    expect(wrapper?.contains(root.querySelector("[data-aia-submit]"))).toBe(true);
    expect(root.querySelector("[data-aia-submit-slot]")).toBeNull();
  });

  it("wraps a consumer-provided submit button in a slot the reset skips", () => {
    const { container } = render(
      <AIAutocomplete
        onSubmit={vi.fn()}
        submitButton={
          <button type="button" className="my-button">
            Go
          </button>
        }
      />,
    );
    const slot = container.querySelector("[data-aia-submit-slot]");
    expect(slot).not.toBeNull();
    expect(slot?.hasAttribute("data-aia-submit")).toBe(true);
    expect(slot?.querySelector("button.my-button")).not.toBeNull();
    expect(container.querySelector("[data-aia-input-wrapper]")?.contains(slot)).toBe(true);
  });
});
