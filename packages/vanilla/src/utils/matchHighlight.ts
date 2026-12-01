export interface TextPart {
  text: string;
  bold: boolean;
  /**
   * Set on the last bold part when the typed text ends inside it: an IME is
   * composing that syllable and has typed only its first jamo (녀 of 년).
   * Renderers draw it fainter than the rest of the match.
   */
  partial?: true;
}

/** The word being typed: the text after the last whitespace. */
export function typedFragment(text: string): string {
  return text.slice(text.search(/\S*$/));
}

/** One character reduced to a lowercase base letter, so "É" and "e" compare equal. */
function fold(char: string): string {
  return char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

interface WordMatch {
  /** How many leading characters of the word the fragment spells. */
  length: number;
  /**
   * Where the last matched character starts when the fragment spells only the
   * start of it (a Hangul syllable typed by its first jamo), else `length`.
   */
  partialStart: number;
}

/** How much of `word` spells `foldedFragment` from its start, or null when it does not start with it. */
function matchWordStart(word: string, foldedFragment: string): WordMatch | null {
  let folded = "";
  let count = 0;
  for (const char of word) {
    const charStart = count;
    folded += fold(char);
    count += char.length;
    if (folded.length >= foldedFragment.length) {
      if (!folded.startsWith(foldedFragment)) return null;
      // A combining mark belongs to the letter before it, so it stays in the match.
      const length = count + (word.slice(count).match(/^\p{M}*/u)?.[0].length ?? 0);
      const isPartial = folded.length > foldedFragment.length;
      return { length, partialStart: isPartial ? charStart : length };
    }
    if (!foldedFragment.startsWith(folded)) return null;
  }
  return null;
}

/** The bold parts for `text[start, end)`, the span from `partialStart` marked partial. Empty parts are left out. */
function matchedParts(text: string, start: number, end: number, partialStart: number): TextPart[] {
  const parts: TextPart[] = [];
  if (start < partialStart) parts.push({ text: text.slice(start, partialStart), bold: true });
  if (partialStart < end) {
    parts.push({ text: text.slice(partialStart, end), bold: true, partial: true });
  }
  return parts;
}

export interface PhraseMatch {
  /** How many of the typed words (counted from the end) the option text covers. */
  typedWords: number;
  /** The covered span of the option text. */
  start: number;
  end: number;
  /** Where the partly typed last character starts, or `end` when it is typed in full. */
  partialStart: number;
}

function foldWord(word: string): string {
  return [...word].map(fold).join("");
}

/**
 * The longest run of the typed words, ending at the last one, that reads as a
 * phrase inside `optionText`: every typed word but the last equals a whole
 * option word and the last starts one. Case- and accent-insensitive; the phrase
 * may begin at any option word. Null when not even the last word starts one.
 */
export function matchTypedPhrase(optionText: string, typedText: string): PhraseMatch | null {
  if (/\s$/.test(typedText)) return null;
  const typed = typedText.split(/\s+/).filter(Boolean).map(foldWord);
  const words = [...optionText.matchAll(/\S+/g)].map((found) => ({
    index: found.index ?? 0,
    text: found[0],
    folded: foldWord(found[0]),
  }));
  for (let count = typed.length; count >= 1; count--) {
    const phrase = typed.slice(typed.length - count);
    const last = phrase[count - 1];
    for (let first = 0; first + count <= words.length; first++) {
      const wholeWordsMatch = phrase
        .slice(0, -1)
        .every((word, i) => words[first + i].folded === word);
      if (!wholeWordsMatch) continue;
      const tail = words[first + count - 1];
      const wordMatch = matchWordStart(tail.text, last);
      if (wordMatch) {
        return {
          typedWords: count,
          start: words[first].index,
          end: tail.index + wordMatch.length,
          partialStart: tail.index + wordMatch.partialStart,
        };
      }
    }
  }
  return null;
}

/** `text` split around the bold span `[start, end)`. Empty parts are left out. */
function spanParts(text: string, start: number, end: number, partialStart: number): TextPart[] {
  return [
    { text: text.slice(0, start), bold: false },
    ...matchedParts(text, start, end, partialStart),
    { text: text.slice(end), bold: false },
  ].filter((part) => part.text !== "");
}

/**
 * The first span of `text` that spells `foldedFragment` from any character, a
 * word start or not. Null when there is none.
 */
function matchInsideWord(
  text: string,
  foldedFragment: string,
): { start: number; end: number; partialStart: number } | null {
  let start = 0;
  for (const char of text) {
    // A combining mark belongs to the letter before it, so no match starts on one.
    if (!/^\p{M}/u.test(char)) {
      const wordMatch = matchWordStart(text.slice(start), foldedFragment);
      if (wordMatch) {
        return {
          start,
          end: start + wordMatch.length,
          partialStart: start + wordMatch.partialStart,
        };
      }
    }
    start += char.length;
  }
  return null;
}

const HANGUL = /\p{Script=Hangul}/u;

/**
 * Splits an option's text so what the typed text matches can be drawn in bold:
 * the phrase `matchTypedPhrase` finds when it spans several words, else the
 * start of every word that begins with the last typed word. When no word
 * begins with a Hangul last word, its first occurrence inside a word is bold
 * instead, since Korean compound nouns hold a word mid-word (화이 in 플랫화이트).
 * Latin text keeps word starts only. Case- and accent-insensitive. A last
 * character the typed text spells only the start of is its own part, marked
 * `partial`. The parts always join back into `text`.
 */
export function highlightParts(text: string, typedText: string | undefined): TextPart[] {
  const phrase = typedText ? matchTypedPhrase(text, typedText) : null;
  if (phrase && phrase.typedWords > 1) {
    return spanParts(text, phrase.start, phrase.end, phrase.partialStart);
  }
  const fragment = typedText ? typedFragment(typedText) : "";
  const foldedFragment = foldWord(fragment);
  if (!foldedFragment) return [{ text, bold: false }];
  const parts: TextPart[] = [];
  let hasWordStart = false;
  for (const piece of text.split(/(\s+)/)) {
    if (piece === "") continue;
    const wordMatch = /^\s/.test(piece) ? null : matchWordStart(piece, foldedFragment);
    if (wordMatch) {
      hasWordStart = true;
      const { length, partialStart } = wordMatch;
      parts.push(...matchedParts(piece, 0, length, partialStart));
    }
    const rest = wordMatch ? piece.slice(wordMatch.length) : piece;
    if (rest) parts.push({ text: rest, bold: false });
  }
  if (hasWordStart || !HANGUL.test(fragment)) return parts;
  const inside = matchInsideWord(text, foldedFragment);
  return inside ? spanParts(text, inside.start, inside.end, inside.partialStart) : parts;
}
