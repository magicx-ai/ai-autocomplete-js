import type { AutocompleteResponse, Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import type { KeyboardEvent } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../../src/AIAutocompleteDropdown";
import { useAIAutocomplete } from "../../src/hooks/useAIAutocomplete";
import { server } from "../mocks/server";

/**
 * Tier 2: the host's own textarea forwards its keys and reads `defaultPrevented`
 * on the React event it holds, as the README says, to learn whether the key was
 * the widget's. A send-on-Enter app must not also send the words typed so far
 * when Enter picks the highlighted option.
 */
// Generous budgets: the three suites run side by side under `pnpm -r test`,
// and a starved worker must not turn a slow response into a failure.
vi.setConfig({ testTimeout: 30_000 });
function until(assertion: () => void) {
  return vi.waitFor(assertion, { timeout: 8000, interval: 20 });
}

const COLOUR: Suggestion = {
  parameter: "colour",
  text: "colour",
  required: true,
  options: ["black", "white"].map((text) => ({ text, is_tappable: true, kind: null })),
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
beforeEach(() => {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () => {
      const response: AutocompleteResponse = {
        data: { raw_query: "", input: [], suggestions: [COLOUR] },
        meta: { request_id: "key-prevented", request_at: "2026-12-03T00:00:00Z" },
      };
      return HttpResponse.json(response);
    }),
  );
});
afterEach(() => {
  server.resetHandlers();
  document.body.innerHTML = "";
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

type Forward = "inputProps" | "handleKeyDown";

interface Seen {
  key: string;
  defaultPrevented: boolean;
}

function renderComposer(forward: Forward) {
  const send = vi.fn();
  const onSubmit = vi.fn();
  const seen: Seen[] = [];
  const hook: { current: ReturnType<typeof useAIAutocomplete> | null } = { current: null };

  function Composer() {
    const autocomplete = useAIAutocomplete({ onSubmit });
    hook.current = autocomplete;
    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (forward === "inputProps") autocomplete.inputProps.onKeyDown(event);
      else autocomplete.handleKeyDown(event);
      seen.push({ key: event.key, defaultPrevented: event.defaultPrevented });
      if (event.defaultPrevented) return;
      if (event.key === "Enter") send();
    };
    return (
      <>
        <textarea data-testid="composer" {...autocomplete.inputProps} onKeyDown={onKeyDown} />
        <AIAutocompleteDropdown {...autocomplete.dropdownProps} />
      </>
    );
  }

  const utils = render(<Composer />);
  const field = utils.getByTestId("composer") as HTMLTextAreaElement;
  const state = () => hook.current ?? never();
  return { field, send, onSubmit, seen, state };
}

async function openWithOptions(forward: Forward) {
  const composer = renderComposer(forward);
  act(() => composer.field.focus());
  await until(() => expect(composer.state().dropdownProps.isOpen).toBe(true));
  await until(() =>
    expect(composer.state().dropdownProps.suggestions[0]?.parameter).toBe("colour"),
  );
  return composer;
}

describe.each<Forward>([
  "inputProps",
  "handleKeyDown",
])("useAIAutocomplete — a key forwarded through %s", (forward) => {
  it("reads as prevented on the React event when Enter picks the highlighted option", async () => {
    const { field, send, seen, state } = await openWithOptions(forward);

    fireEvent.keyDown(field, { key: "ArrowDown" });
    await until(() => expect(state().dropdownProps.activeIndex).toBe(0));
    fireEvent.keyDown(field, { key: "Enter" });

    expect(seen.at(-1)).toEqual({ key: "Enter", defaultPrevented: true });
    expect(send).not.toHaveBeenCalled();
    await until(() =>
      expect(state().completedParams.map((param) => param.parameter)).toEqual(["colour"]),
    );
  });

  it("reads as prevented when Enter with nothing highlighted submits through onSubmit", async () => {
    const { field, send, onSubmit, seen, state } = await openWithOptions(forward);
    expect(state().dropdownProps.activeIndex).toBe(-1);

    fireEvent.keyDown(field, { key: "Enter" });

    expect(seen.at(-1)).toEqual({ key: "Enter", defaultPrevented: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("reads as prevented for Shift+Enter too", async () => {
    const { field, send, onSubmit, seen } = await openWithOptions(forward);

    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });

    expect(seen.at(-1)).toEqual({ key: "Enter", defaultPrevented: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("reads as not prevented for a key the widget leaves alone", async () => {
    const { field, seen } = await openWithOptions(forward);

    fireEvent.keyDown(field, { key: "b" });

    expect(seen.at(-1)).toEqual({ key: "b", defaultPrevented: false });
  });
});

function never(): never {
  throw new Error("the hook has not rendered");
}
