import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import type {
  AutocompleteRequest,
  AutocompleteResponse,
  SuggestionOption,
} from "../../src/shared-types";
import { server } from "../mocks/server";

/**
 * The real core, driven through random sessions of colliding answers: pick,
 * filter-then-pick, Backspace a chip, re-edit a chip. After every action each
 * answer is still a chip, once, in order, not spliced into a word, and every
 * request carries one token per answer and no token inside a word. Seeded.
 */

const POOL = ["m", "me", "mesh", "mesh black", "s", "xs", "a", "an", "10", "1", "wide", "red"];
const LEAD_IN = "Women's shoes in";
const WORD = /[\p{L}\p{N}]/u;
const TOKEN = /\{\{[A-Z0-9_]+\}\}/g;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const opt = (text: string): SuggestionOption => ({ text, is_tappable: true, kind: null });

function respond(body: AutocompleteRequest, stepOptions: string[][]): AutocompleteResponse {
  const answered = body.data.completed_params.filter((p) => p.text !== "skipped");
  const types = new Set(answered.map((p) => p.parameter));
  const nextIndex = stepOptions.findIndex((_, i) => !types.has(`q${i}`));
  const suggestions =
    nextIndex === -1
      ? []
      : [
          {
            parameter: `q${nextIndex}`,
            text: `q${nextIndex}`,
            required: true,
            options: stepOptions[nextIndex].map(opt),
          },
        ];
  if (body.data.raw_query.trim() === "" && answered.length === 0) {
    suggestions.unshift({ parameter: "placeholder", text: LEAD_IN, required: true, options: [] });
  }
  return {
    data: { raw_query: body.data.raw_query, input: [], suggestions },
    meta: { request_id: "r", request_at: "2026-09-30T00:00:00Z" },
  };
}

function check(instance: AIAutocomplete, context: string) {
  const state = instance.getState();
  let pos = 0;
  const chips: { start: number; end: number; id: string; value: string }[] = [];
  for (const seg of state.segments) {
    if (seg.type === "completed") {
      chips.push({ start: pos, end: pos + seg.value.length, id: seg.param.id, value: seg.value });
    }
    pos += seg.value.length;
  }
  const ctx = `${context}\n  text ${JSON.stringify(state.text)}`;
  expect(
    chips.map((c) => c.id),
    ctx,
  ).toEqual(state.completedParams.map((p) => p.id));
  for (const [i, chip] of chips.entries()) {
    expect(chip.value, ctx).toBe(state.completedParams[i].text);
    if (WORD.test(state.text[chip.start]) && chip.start > 0) {
      expect(WORD.test(state.text[chip.start - 1]), `${ctx}\n  chip ${chip.value}`).toBe(false);
    }
    if (WORD.test(state.text[chip.end - 1]) && chip.end < state.text.length) {
      expect(WORD.test(state.text[chip.end]), `${ctx}\n  chip ${chip.value}`).toBe(false);
    }
  }
}

function checkRequest(req: AutocompleteRequest, context: string) {
  const { raw_query: raw, completed_params: params } = req.data;
  const real = params.filter((p) => p.text !== "skipped");
  const tokens = raw.match(TOKEN) ?? [];
  const ctx = `${context}\n  query ${JSON.stringify(raw)}`;
  expect(tokens.length, ctx).toBe(real.length);
  for (const m of raw.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    expect(WORD.test(raw[start - 1] ?? " "), ctx).toBe(false);
    expect(WORD.test(raw[end] ?? " "), ctx).toBe(false);
  }
}

async function session(seed: number) {
  const rand = mulberry32(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  // Each question offers three distinct answers from the colliding pool.
  const stepOptions = Array.from({ length: 4 }, () => {
    const shuffled = [...POOL].sort(() => rand() - 0.5);
    return shuffled.slice(0, 3);
  });
  const requests: AutocompleteRequest[] = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
      const body = (await request.json()) as AutocompleteRequest;
      requests.push(body);
      return HttpResponse.json(respond(body, stepOptions));
    }),
  );
  const instance = new AIAutocomplete(document.createElement("div"), {
    apiConfig: { apiKey: "test" },
    renderMode: "headless",
  });
  const log = [`seed ${seed}, questions ${JSON.stringify(stepOptions)}`];
  const idle = () =>
    vi.waitFor(() => {
      const s = instance.getState();
      expect(s.editingParam).toBeNull();
      expect(s.inSelectionAnimation).toBe(false);
    });

  try {
    await vi.waitFor(() => expect(instance.getState().actionableSuggestions.length).toBe(1));
    for (let action = 0; action < 7; action++) {
      await idle();
      const state = instance.getState();
      const roll = rand();
      if (roll < 0.15 && state.completedParams.length > 0) {
        // Backspace a random chip: the caret sits at its end.
        const target = pick(state.completedParams);
        const chip = state.segments.reduce<{ pos: number; end: number }>(
          (acc, seg) => {
            const end = acc.pos + seg.value.length;
            return seg.type === "completed" && seg.param.id === target.id
              ? { pos: end, end }
              : { pos: end, end: acc.end };
          },
          { pos: 0, end: -1 },
        ).end;
        log.push(`backspace ${JSON.stringify(target.text)}`);
        instance.removeParamAtCaret(chip);
      } else if (roll < 0.3 && state.completedParams.length > 0) {
        // Re-edit a random chip to a different answer from its question.
        const target = pick(state.completedParams);
        const replacement = target.options.find((o) => o.text !== target.text);
        if (!replacement) continue;
        log.push(`re-edit ${JSON.stringify(target.text)} → ${JSON.stringify(replacement.text)}`);
        instance.startEditingParam(target.id);
        instance.selectOption(replacement);
      } else {
        const question = state.actionableSuggestions[0];
        if (!question?.options?.length) break;
        const answer = pick(question.options);
        if (rand() < 0.4 && state.completedParams.length > 0) {
          // Filter first by typing the start of the answer.
          const typed = answer.text.slice(0, 1 + Math.floor(rand() * answer.text.length));
          log.push(`type ${JSON.stringify(typed)}`);
          instance.handleTextChange(state.text + typed);
          // Typed text that exactly matches an option (the whole answer, or a
          // shorter answer it starts with: "m" while "mesh" is offered)
          // promotes that option to a chip on the spot.
          const promoted = () =>
            instance.getState().completedParams.length > state.completedParams.length;
          await vi.waitFor(() =>
            expect(
              promoted() || instance.getState().filteredOptions.some((o) => o.text === answer.text),
            ).toBe(true),
          );
          if (promoted()) {
            log.push(
              `promoted ${JSON.stringify(instance.getState().completedParams.at(-1)?.text)}`,
            );
            await idle();
            check(instance, log.join("\n  "));
            continue;
          }
        }
        log.push(`pick ${JSON.stringify(answer.text)}`);
        instance.selectOption(answer);
      }
      await idle();
      check(instance, log.join("\n  "));
    }
    await vi.waitFor(() => expect(instance.getState().isLoading).toBe(false));
    for (const req of requests) checkRequest(req, log.join("\n  "));
  } finally {
    instance.destroy();
  }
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

describe("the core under random colliding sessions", () => {
  for (let seed = 1; seed <= 20; seed++) {
    it(`session ${seed}`, () => session(seed), 20000);
  }
});
