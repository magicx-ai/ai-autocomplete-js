const WORD_CHAR = /[\p{L}\p{N}]/u;
// Joins the letters either side of it into one word: "Women's", "t-shirt".
const JOINER = /['\u2019-]/;

/**
 * True when the character at `at`, read walking away from a match in `step`
 * direction (-1 before it, +1 after it), continues the word the match edge is
 * in: a letter or digit, or an apostrophe / hyphen with a letter or digit
 * beyond it. So the "s" of "Women's" and the "shirt" of "t-shirt" are inside
 * a word, while "m," or "(m)" are not.
 */
function continuesWord(text: string, at: number, step: -1 | 1): boolean {
  const ch = text[at];
  if (ch === undefined) return false;
  if (WORD_CHAR.test(ch)) return true;
  const beyond = text[at + step];
  return JOINER.test(ch) && beyond !== undefined && WORD_CHAR.test(beyond);
}

/**
 * True when `text.slice(idx, idx + needle.length)` does not cut a word: a
 * needle edge that is a letter or digit must not continue into the word
 * outside the match. An edge that is itself punctuation or space ("$50",
 * "-shirt") imposes nothing.
 */
function isWholeWordAt(text: string, idx: number, needle: string): boolean {
  const end = idx + needle.length;
  if (WORD_CHAR.test(needle[0]) && continuesWord(text, idx - 1, -1)) return false;
  if (WORD_CHAR.test(needle[needle.length - 1]) && continuesWord(text, end, 1)) return false;
  return true;
}

/**
 * Where a param's `needle` text sits in `text`, searching from `from`: the
 * first whole-word occurrence, else the first occurrence of any kind (-1 when
 * there is none). `accept` rejects occurrences the caller can't use.
 *
 * Preferring whole words keeps a short answer off a word that merely contains
 * it — a size "m" belongs on the standalone "m", not the "m" of "Women's".
 * The fallback keeps text that has no word breaks (Chinese, Japanese) and an
 * answer typed straight against other text locating exactly as before.
 */
export function indexOfParamText(
  text: string,
  needle: string,
  from = 0,
  accept: (idx: number) => boolean = () => true,
): number {
  if (needle.length === 0) return text.indexOf(needle, from);
  let fallback = -1;
  let idx = text.indexOf(needle, from);
  while (idx !== -1) {
    if (accept(idx)) {
      if (isWholeWordAt(text, idx, needle)) return idx;
      if (fallback === -1) fallback = idx;
    }
    idx = text.indexOf(needle, idx + 1);
  }
  return fallback;
}
