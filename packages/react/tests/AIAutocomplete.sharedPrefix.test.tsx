import type {
  AutocompleteRequest,
  AutocompleteResponse,
  Suggestion,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

/**
 * The Tier 1 editor, end to end: picking the material "mesh" after the size
 * "m" used to delete the "m" chip and bold the "m" of "mesh" as the size,
 * leaving "esh" as plain text. The chips are read off the rendered editor.
 */

const ask = (type: string, options: string[]): Suggestion => ({
  parameter: type,
  text: type,
  required: true,
  options: options.map((text) => ({ text, is_tappable: true, kind: null })),
});
const QUESTIONS = [ask("size", ["s", "m", "l"]), ask("material", ["mesh", "leather"])];

function respond(body: AutocompleteRequest): AutocompleteResponse {
  const answered = body.data.completed_params.length;
  const next = QUESTIONS[answered];
  const lead = answered === 0 ? [ask("placeholder", [])] : [];
  if (lead[0]) lead[0].text = "Women's shoes in";
  return {
    data: { raw_query: body.data.raw_query, input: [], suggestions: next ? [...lead, next] : lead },
    meta: { request_id: "r", request_at: "2026-09-30T00:00:00Z" },
  };
}

function pick(text: string) {
  const option = screen.getByRole("option", { name: text, exact: true });
  expect(option.hasAttribute("data-aia-loading")).toBe(false);
  fireEvent.click(option);
}

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete — an answer that starts with an earlier answer", () => {
  it("renders the size and the material as their own chips (m → mesh)", async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    const requests: AutocompleteRequest[] = [];

    async function receiveResponse(action: () => void) {
      await act(async () => {
        const response = new Promise<void>((resolve) => {
          onResult.mockImplementationOnce(() => resolve());
        });
        action();
        await response;
        // Finish the 170ms press, 100ms skeleton fade, and 650ms chip reveal.
        await vi.advanceTimersByTimeAsync(650);
      });
    }
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as AutocompleteRequest;
        requests.push(body);
        return HttpResponse.json(respond(body));
      }),
    );
    await receiveResponse(() => {
      render(<AIAutocomplete onSubmit={vi.fn()} onResult={onResult} />);
    });
    await receiveResponse(() => pick("m"));
    await receiveResponse(() => pick("mesh"));
    expect(requests).toHaveLength(3);

    const editor = screen.getByRole("combobox");
    expect(editor.textContent).toBe("Women's shoes in m mesh ");
    const chips = [...editor.querySelectorAll('strong[data-seg="completed"]')].map(
      (el) => el.textContent,
    );
    expect(chips).toEqual(["m", "mesh"]);
    expect(requests[2].data.raw_query).toBe("Women's shoes in {{SIZE_1}} {{MATERIAL_1}} ");
  });
});
