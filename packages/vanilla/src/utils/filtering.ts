import type { SuggestionOption } from "../shared-types";

/**
 * Returns a filter base that respects the server-suggested placeholder. When
 * `filterBase` hasn't been set by a fetch yet (still 0) and `text` starts with
 * `placeholderText`, the placeholder occupies the same role as `filterBase` —
 * the user's filter query is whatever they typed past it. Returns `filterBase`
 * unchanged otherwise.
 */
export function effectiveFilterBase(
  text: string,
  filterBase: number,
  placeholderText: string,
): number {
  if (filterBase > 0 || !placeholderText) return filterBase;
  if (text.toLowerCase().startsWith(placeholderText.toLowerCase())) {
    return placeholderText.length;
  }
  return filterBase;
}

/**
 * The placeholder text that acts as the query's lead-in: all of it, or none
 * when the consumer shows the placeholder as a hint only
 * (`prependPlaceholder: false`).
 */
export function leadIn(placeholderText: string, prependPlaceholder: boolean | undefined): string {
  return prependPlaceholder === false ? "" : placeholderText;
}

/**
 * True while the user is still typing a prefix of the server-provided
 * placeholder and hasn't completed a param yet. In that window the typed text
 * is the user retyping the suggested lead-in, NOT a filter query — so the
 * dropdown must not filter by it and the scheduler must not fetch on it.
 *
 * Shared by `deriveAll` and `FetchController.scheduleFetch` so the two can't
 * disagree about whether the user is filtering.
 */
export function isTypingPlaceholderPrefix(
  text: string,
  completedParamCount: number,
  placeholderText: string,
): boolean {
  return (
    completedParamCount === 0 &&
    text.length > 0 &&
    placeholderText.length > 0 &&
    placeholderText.toLowerCase().startsWith(text.toLowerCase())
  );
}

/**
 * Extracts the effective filter query from the region after filterBase.
 * If the server marked the region as in_progress, the full region is used.
 * Otherwise, filtering only starts after the first space (to avoid filtering
 * mid-word when the user continues typing a word that was already in the input).
 */
export function extractFilterQuery(
  text: string,
  filterBase: number,
  isInProgress: boolean,
): string {
  const rawRegion = text.slice(filterBase);
  if (isInProgress || filterBase === 0 || text[filterBase - 1] === " ") {
    return rawRegion;
  }
  const spaceIdx = rawRegion.indexOf(" ");
  return spaceIdx === -1 ? "" : rawRegion.slice(spaceIdx + 1);
}

/**
 * Finds the longest word-boundary-aligned suffix of `prefix` that matches a
 * prefix of `optionText` (case-insensitive). Returns the number of characters
 * to remove from the end of `prefix` to avoid duplication.
 */
export function findPrefixOverlap(prefix: string, optionText: string): number {
  // Normalize internal whitespace so words.join(" ") roundtrips losslessly
  const trimmed = prefix.trimEnd().replace(/\s+/g, " ");
  if (trimmed.length === 0 || optionText.length === 0) return 0;

  const words = trimmed.split(" ");
  const optionLower = optionText.toLowerCase();

  // Try from longest suffix (all words) to shortest (last word only)
  for (let i = 0; i < words.length; i++) {
    const candidate = words.slice(i).join(" ");
    if (optionLower.startsWith(candidate.toLowerCase())) {
      const suffixStart = trimmed.length - candidate.length;
      return prefix.length - suffixStart;
    }
  }

  return 0;
}

// The server matches a typed phrase at a word start of the value, folding case,
// accents and each run of "_", "-" and spaces.
function foldForWordStart(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[_\-\s]+/g, " ");
}

function startsAWord(text: string, foldedQuery: string): boolean {
  const folded = foldForWordStart(text).trim();
  return folded.startsWith(foldedQuery) || folded.includes(` ${foldedQuery}`);
}

/**
 * Filters options using partial substring match on the text after the last completed param.
 * With `byWordStart` the typed text must instead start a word of the option, the way the
 * server completes a typed word, so "a" does not reach "Medium Heat".
 */
export function filterOptions(
  options: SuggestionOption[] | undefined,
  query: string,
  byWordStart = false,
): SuggestionOption[] {
  if (!options) return [];
  const trimmed = query.trimStart();
  if (!trimmed) return options;
  // The trailing separator stays: the server never completes a finished word ("joe " is not "Joe's").
  const folded = byWordStart ? foldForWordStart(trimmed).trimStart() : "";
  // Separators alone fold to nothing, which the server does not complete, so they keep the substring match.
  if (folded) return options.filter((o) => !o.is_tappable || startsAWord(o.text, folded));
  const lower = trimmed.toLowerCase();
  return options.filter((o) => !o.is_tappable || o.text.toLowerCase().includes(lower));
}

/**
 * Finds an exact match for the trimmed filter query against options.
 */
export function findExactMatch(
  options: SuggestionOption[] | undefined,
  query: string,
): SuggestionOption | null {
  if (!options) return null;
  const trimmed = query.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return options.find((o) => o.is_tappable && o.text.toLowerCase() === lower) ?? null;
}

/**
 * Finds the option that the typed text matches exactly. Use it for the
 * exact-match decision only, never to filter the option list.
 *
 * The filter query is compared first. With `phraseExactMatch` on (the server
 * sent `meta.phrase_exact_match`), the phrase
 * from the start of the cut word to the end of the text is compared next.
 * That second compare applies only when the user typed more after the cut
 * word, so a lone first word never matches.
 */
export function findTypedExactMatch(
  options: SuggestionOption[] | undefined,
  text: string,
  filterBase: number,
  isInProgress: boolean,
  phraseExactMatch: boolean,
): SuggestionOption | null {
  const query = extractFilterQuery(text, filterBase, isInProgress);
  const match = findExactMatch(options, query);
  if (match || !phraseExactMatch || !query.trim()) return match;
  // No word was cut, so the phrase is the filter query itself.
  if (query === text.slice(filterBase)) return null;
  const cutWordStart = text.lastIndexOf(" ", filterBase - 1) + 1;
  return findExactMatch(options, text.slice(cutWordStart));
}

/**
 * Marks the one option the phrase being typed is spelling out as the live
 * match. The phrase is what follows the last chip, so it may lead in with
 * words of its own ("by text me"): the longest word-aligned tail of it that
 * starts a tappable option's text (case-insensitive, at least two characters)
 * wins, and the first such option is marked. Returns the list unchanged when
 * no tail spells out an option.
 */
export function markLiveMatch(options: SuggestionOption[], phrase: string): SuggestionOption[] {
  const folded = phrase.replace(/^\s+/, "").toLowerCase();
  for (let start = 0; start < folded.length; ) {
    const tail = folded.slice(start);
    if (tail.trim().length >= 2) {
      // The All row skips the question rather than answering it, so a word it spells never lights it.
      const i = options.findIndex(
        (o) => o.is_tappable && !o.selectsAll && o.text.toLowerCase().startsWith(tail),
      );
      if (i >= 0) return options.map((o, j) => (j === i ? { ...o, liveMatch: true } : o));
    }
    const space = folded.indexOf(" ", start);
    if (space < 0) break;
    start = space + 1;
  }
  return options;
}
