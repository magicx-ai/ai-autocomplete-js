import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { MOCK_INITIAL_RESPONSE } from "./mocks/handlers";
import { server } from "./mocks/server";

/**
 * The containment fix lives in the vanilla core, which both wrappers consume.
 * This pins what a React consumer actually sees: a prop callback that throws
 * must not take the widget down with it. It covers the emitter path
 * (`onChange`); the core's own unit tests cover `subscribe()` and
 * `optionOverrides`, which the hook shares.
 */
beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("<AIAutocomplete /> — a throwing consumer callback is contained", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(MOCK_INITIAL_RESPONSE),
      ),
    );
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("keeps the editor working when onChange throws", async () => {
    render(
      <AIAutocomplete
        onChange={() => {
          throw new TypeError("consumer callback blew up");
        }}
      />,
    );

    const editor = await screen.findByRole("combobox");
    editor.textContent = "hello";
    fireEvent.input(editor);

    // The keystroke lands and the component survives — before the fix the
    // throw unwound out of the core's state write. (The first letter is
    // auto-capitalized when the input was empty.)
    expect(editor.textContent).toBe("Hello");
    expect(errorSpy).toHaveBeenCalled();

    // And the widget is still live afterwards.
    editor.textContent = "Hello there";
    fireEvent.input(editor);
    expect(editor.textContent).toBe("Hello there");
  });
});
