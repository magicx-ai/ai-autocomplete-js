import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { computeSelectionPatch } from "../../src/selection/SelectionFlow";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../../src/shared-types";
import { buildQuery } from "../../src/utils/buildQuery";
import { indexOfParamText } from "../../src/utils/locateParamText";
import { deriveSegments, reconcileParams } from "../../src/utils/segments";

/**
 * Randomised answer sequences built to collide: answers that equal, start,
 * contain or sit inside earlier answers and the lead-in. After every answer the
 * earlier chips must be exactly where they were, every chip must render once,
 * in order, on its own answer, and the query must carry one token per answer,
 * never spliced into a word. Seeded, so a failure reproduces.
 */

const ANSWERS = [
  "m",
  "M",
  "me",
  "mesh",
  "mesh black",
  "black mesh",
  "a",
  "an",
  "a m",
  "m m",
  "am",
  "s",
  "xs",
  "wide",
  "extra wide",
  "10",
  "1",
  "$50",
  "under $50",
  "t-shirt",
  "shirt",
  "红色",
  "红",
];

const LEAD_INS = [
  "",
  "Women's shoes in",
  "Show me",
  "a man's",
  "Summer mesh",
  "Create a",
  "size 10 shoes",
  "我要红色",
  "Men's t-shirts",
];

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
const WORD = /[\p{L}\p{N}]/u;

interface Sim {
  text: string;
  completedParams: CompletedParamState[];
  filterBase: number;
}

function completedSpans(text: string, params: CompletedParamState[]) {
  const spans: { start: number; end: number; id: string; value: string }[] = [];
  let pos = 0;
  for (const seg of deriveSegments(text, params)) {
    if (seg.type === "completed") {
      spans.push({ start: pos, end: pos + seg.value.length, id: seg.param.id, value: seg.value });
    }
    pos += seg.value.length;
  }
  return spans;
}

/**
 * Known limitation, not covered here: params carry no offsets, so an answer
 * that also appears as a whole word in plain text EARLIER in the input (a
 * lead-in "size 10 shoes" answered "10") renders its chip on that earlier
 * word. `run` reports such sequences instead of asserting on them.
 */
function answerRepeatsPlainText(
  text: string,
  params: CompletedParamState[],
  answer: string,
): boolean {
  // The plain text before the answer just appended: earlier chips blanked out.
  let plain = text.slice(0, text.length - answer.length - 1);
  for (const span of completedSpans(text, params.slice(0, -1))) {
    plain = plain.slice(0, span.start) + " ".repeat(span.end - span.start) + plain.slice(span.end);
  }
  let at = plain.indexOf(answer);
  while (at !== -1) {
    if (indexOfParamText(plain, answer, at) === at) {
      const probe = indexOfParamText(`${plain} ${answer}`, answer, at);
      if (probe === at) return true;
    }
    at = plain.indexOf(answer, at + 1);
  }
  return false;
}

function run(seed: number): "ok" | "known-limitation" {
  const rand = mulberry32(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const leadIn = pick(LEAD_INS);
  const steps = 2 + Math.floor(rand() * 4);
  const sim: Sim = { text: "", completedParams: [], filterBase: 0 };
  const log: string[] = [`seed ${seed}, lead-in ${JSON.stringify(leadIn)}`];

  for (let step = 0; step < steps; step++) {
    const answer = pick(ANSWERS);
    const type = `t${step}`;
    const suggestion: Suggestion = {
      parameter: type,
      text: type,
      required: true,
      options: [opt(answer), opt("other")],
    };

    // Sometimes the user types part of the answer to filter before picking.
    // The typed text sits past filterBase, which is where selection drops it.
    if (step > 0 && rand() < 0.4) {
      sim.text += answer.slice(0, 1 + Math.floor(rand() * answer.length));
    }

    const before = completedSpans(sim.text, sim.completedParams);
    const result = computeSelectionPatch(
      {
        text: sim.text,
        completedParams: sim.completedParams,
        filterBase: sim.filterBase,
        filteredOptions: suggestion.options ?? [],
        actionableSuggestions: [suggestion],
        placeholderText: step === 0 ? leadIn : "",
      },
      opt(answer),
    );
    if (!result) throw new Error("no selection result");
    sim.text = result.patch.text ?? sim.text;
    sim.completedParams = result.patch.completedParams ?? sim.completedParams;
    sim.filterBase = result.patch.filterBase ?? sim.filterBase;
    log.push(`picked ${JSON.stringify(answer)} → ${JSON.stringify(sim.text)}`);
    const placed = sim.completedParams.at(-1)?.text ?? answer;
    if (answerRepeatsPlainText(sim.text, sim.completedParams, placed)) return "known-limitation";
    const context = log.join("\n  ");

    // Nothing lost: every answer still locates in the text.
    const { invalid } = reconcileParams(sim.text, sim.completedParams);
    assert.deepEqual(invalid, [], context);

    // Every answer renders once, in answer order, carrying its own text.
    const after = completedSpans(sim.text, sim.completedParams);
    assert.deepEqual(
      after.map((s) => s.id),
      sim.completedParams.map((p) => p.id),
      context,
    );
    for (const [i, span] of after.entries()) {
      assert.equal(span.value, sim.completedParams[i].text, context);
    }

    // Earlier chips did not move: same start, same end, same text.
    assert.deepEqual(after.slice(0, before.length), before, context);

    // The new answer is the last thing in the text, and nothing sits between
    // the last earlier chip and it but spaces.
    assert.equal(sim.text.endsWith(`${sim.completedParams.at(-1)?.text} `), true, context);
    const newSpan = after[after.length - 1];
    const lastBefore = before[before.length - 1];
    if (lastBefore) {
      assert.equal(sim.text.slice(lastBefore.end, newSpan.start).trim(), "", context);
    }

    // A chip on a word-bounded answer is not glued into a neighbouring word.
    for (const span of after) {
      const first = sim.text[span.start];
      const last = sim.text[span.end - 1];
      if (WORD.test(first) && span.start > 0) {
        assert.equal(
          WORD.test(sim.text[span.start - 1]),
          false,
          `${context}\n  chip ${span.value}`,
        );
      }
      if (WORD.test(last) && span.end < sim.text.length) {
        assert.equal(WORD.test(sim.text[span.end]), false, `${context}\n  chip ${span.value}`);
      }
    }

    // The query carries one token per answer.
    // Each token replaces its answer without splitting another word or token.
    const { rawQuery } = buildQuery(sim.text, sim.completedParams);
    const tokens = rawQuery.match(/\{\{[A-Z0-9_]+\}\}/g) ?? [];
    assert.equal(tokens.length, sim.completedParams.length, `${context}\n  query ${rawQuery}`);
    let rebuilt = sim.text;
    for (const span of [...after].reverse()) {
      rebuilt = rebuilt.slice(0, span.start) + "§" + rebuilt.slice(span.end);
    }
    assert.equal(
      rawQuery.replace(/\{\{[A-Z0-9_]+\}\}/g, "§"),
      rebuilt,
      `${context}\n  query ${rawQuery}`,
    );
  }
  return "ok";
}

/**
 * 3000 seeds in 30 tests of 100. One test of 3000 seeds used most of the 5s
 * test timeout on a busy machine. A test of 100 seeds uses a small part of it.
 */
const SEEDS = 3000;
const BATCH = 100;
const BATCHES = Array.from({ length: SEEDS / BATCH }, (_, i) => ({
  first: i * BATCH + 1,
  last: (i + 1) * BATCH,
}));

describe("answers that collide with earlier answers and the lead-in (fuzzed)", () => {
  it.each(BATCHES)("keeps every earlier chip in place for seeds $first to $last", ({
    first,
    last,
  }) => {
    let known = 0;
    for (let seed = first; seed <= last; seed++) {
      if (run(seed) === "known-limitation") known++;
    }
    // Most sequences must actually be checked, not waved through: fewer than
    // 20% in each batch, the same ratio as 600 of 3000.
    expect(known).toBeLessThan(BATCH / 5);
  });
});
