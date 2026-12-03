import type {
  AutocompleteRequest,
  AutocompleteResponse,
  AutocompleteResult,
  CompletedParamState,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { setCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { delay, HttpResponse, http } from "msw";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AIAutocompleteProps } from "../src/types";
import { server } from "./mocks/server";
import { untilDom } from "./untilDom";

// A submit hands `onSubmit` the `custom_fields` that answer the submitted
// query. Over completions of the word being typed the stored block answers
// only that word, so the submit waits for the full answer first.

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

/**
 * Completions for an open word. The full answer for anything else comes after
 * `fullAnswerAfter`: a delay in ms, or a promise that the test resolves.
 */
function serve(fullAnswerAfter: number | Promise<void>) {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      const raw = body.data.raw_query;
      const base = { request_id: "req", request_at: "2026-11-27T12:00:00Z" };
      if (raw === "") {
        const response: AutocompleteResponse = {
          data: {
            raw_query: "",
            input: [],
            suggestions: [
              {
                parameter: "Color",
                text: "Color",
                required: true,
                options: [{ text: "Pink", is_tappable: true, kind: null }],
              },
            ],
          },
          meta: base,
        };
        return HttpResponse.json(response);
      }
      if (!raw.endsWith("}}") && body.data.accepts_traditional_autocomplete) {
        const response: AutocompleteResponse = {
          data: {
            raw_query: "",
            input: [],
            suggestions: [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                options: ["Men", "Mens Shoes"].map((text) => ({
                  text,
                  parameter: "category",
                  is_tappable: true,
                  kind: null,
                })),
              },
            ],
            custom_fields: {
              applied_filters: [],
              dropped_filters: [],
              items: { total: 0, matched: [] },
              search_query: raw,
            },
          },
          meta: { ...base, traditional_autocomplete: true },
        };
        return HttpResponse.json(response);
      }
      if (typeof fullAnswerAfter === "number") await delay(fullAnswerAfter);
      else await fullAnswerAfter;
      const response: AutocompleteResponse = {
        data: {
          raw_query: "",
          input: [],
          suggestions: [],
          custom_fields: {
            applied_filters: body.data.completed_params.map((param) => ({
              parameter: param.parameter,
              value: param.text ?? "",
              op: "eq" as const,
            })),
            dropped_filters: [],
            items: { total: 0, matched: [] },
          },
        },
        meta: base,
      };
      return HttpResponse.json(response);
    }),
  );
}

async function typeMen(props: Partial<AIAutocompleteProps>) {
  const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
  render(
    <AIAutocomplete
      onSubmit={onSubmit}
      apiConfig={{ apiKey: "test" }}
      resetOnSubmit={false}
      {...props}
    />,
  );
  await untilDom(() => expect(screen.getByText("Pink")).toBeInTheDocument());
  const editor = screen.getByRole("combobox");
  fireEvent.focus(editor);
  editor.textContent = "men";
  setCursorOffset(editor, 3);
  fireEvent.input(editor);
  await untilDom(() => expect(document.querySelectorAll("[data-aia-option]")).toHaveLength(2));
  return { onSubmit, editor };
}

function submitButton() {
  const button = document.querySelector<HTMLButtonElement>("[data-aia-submit]");
  if (!button) throw new Error("The submit button must exist");
  return button;
}

const MEN_FILTER = [{ parameter: "category", value: "Men", op: "eq" }];

/** A full answer that arrives only when the test calls `send`. */
function heldAnswer() {
  let send: () => void = () => {};
  const sent = new Promise<void>((resolve) => {
    send = resolve;
  });
  return { sent, send };
}

/**
 * Resolves on the first `onSubmit` call. The test then waits on the call,
 * not on a wall-clock poll.
 */
function firstSubmit(onSubmit: ReturnType<typeof vi.fn<(result: AutocompleteResult) => void>>) {
  return new Promise<void>((resolve) => {
    onSubmit.mockImplementationOnce(() => resolve());
  });
}

/**
 * Stops the SDK's own timers (the submit wait's limit among them), so only the
 * test moves time forward. Call it after the typing, whose debounce runs on real time.
 */
function holdTime() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}

describe("<AIAutocomplete awaitAnswerOnSubmit />", () => {
  it("the submit button waits for the answer to the submitted query, busy meanwhile", async () => {
    const answer = heldAnswer();
    serve(answer.sent);
    const { onSubmit } = await typeMen({ awaitAnswerOnSubmit: true });
    holdTime();
    const submitted = firstSubmit(onSubmit);

    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    await untilDom(() => expect(submitButton().getAttribute("data-aia-submit-state")).toBe("busy"));
    // A second click is the same submit again.
    fireEvent.click(submitButton());
    await act(async () => {
      answer.send();
      await submitted;
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    expect(result.custom_fields?.applied_filters).toEqual(MEN_FILTER);
    expect("custom_fields_stale" in result).toBe(false);
    // Past the submit wait's own limit, nothing submits a second time.
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Enter waits for the answer too", async () => {
    const answer = heldAnswer();
    serve(answer.sent);
    const { onSubmit, editor } = await typeMen({ awaitAnswerOnSubmit: true });
    holdTime();
    const submitted = firstSubmit(onSubmit);

    fireEvent.keyDown(editor, { key: "Enter" });

    expect(onSubmit).not.toHaveBeenCalled();
    await act(async () => {
      answer.send();
      await submitted;
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual(MEN_FILTER);
  });

  it.each([
    ["the submit button", () => fireEvent.click(submitButton())],
    ["Enter", (editor: HTMLElement) => fireEvent.keyDown(editor, { key: "Enter" })],
  ])("%s submits without custom_fields once the wait is over", async (_name, submit) => {
    // The full answer never comes, so only the wait's limit can end the wait.
    serve(heldAnswer().sent);
    const { onSubmit, editor } = await typeMen({
      awaitAnswerOnSubmit: true,
      submitAnswerTimeoutMs: 50,
    });
    holdTime();

    submit(editor);

    expect(onSubmit).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.raw_query).toBe("{{CATEGORY_1}}");
    // Not the completions' block, which is still the one in state.
    expect("custom_fields" in result).toBe(false);
  });

  it.each([
    ["the submit button", () => fireEvent.click(submitButton())],
    ["Enter", (editor: HTMLElement) => fireEvent.keyDown(editor, { key: "Enter" })],
  ])("%s submits a controlled component, whose params come back through its props", async (_name, submit) => {
    const answer = heldAnswer();
    serve(answer.sent);
    const onSubmit = vi.fn<(result: AutocompleteResult) => void>();
    function Controlled() {
      const [value, setValue] = useState("");
      const [params, setParams] = useState<CompletedParamState[]>([]);
      return (
        <AIAutocomplete
          onSubmit={onSubmit}
          apiConfig={{ apiKey: "test" }}
          resetOnSubmit={false}
          awaitAnswerOnSubmit
          value={value}
          onChange={setValue}
          completedParams={params}
          onParamsChange={setParams}
        />
      );
    }
    render(<Controlled />);
    await untilDom(() => expect(screen.getByText("Pink")).toBeInTheDocument());
    const editor = screen.getByRole("combobox");
    fireEvent.focus(editor);
    editor.textContent = "men";
    setCursorOffset(editor, 3);
    fireEvent.input(editor);
    await untilDom(() => expect(document.querySelectorAll("[data-aia-option]")).toHaveLength(2));

    holdTime();
    const submitted = firstSubmit(onSubmit);

    submit(editor);

    expect(onSubmit).not.toHaveBeenCalled();
    await act(async () => {
      answer.send();
      await submitted;
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].custom_fields?.applied_filters).toEqual(MEN_FILTER);
  });

  it("without the option, the button submits at once and marks the block stale", async () => {
    serve(80);
    const { onSubmit } = await typeMen({});

    fireEvent.click(submitButton());

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(result.custom_fields?.applied_filters).toEqual([]);
    expect(result.custom_fields_stale).toBe(true);
  });
});
