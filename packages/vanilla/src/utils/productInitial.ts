interface GraphemeSegmenter {
  segment(input: string): Iterable<{ segment: string }>;
}

// Intl.Segmenter is newer than the SDK's ES2020 target. Older browsers fall
// back to a Unicode code point, so surrogate pairs are never split.
const Segmenter = (Intl as typeof Intl & { Segmenter?: unknown }).Segmenter as
  | (new (
      locale: undefined,
      options: { granularity: "grapheme" },
    ) => GraphemeSegmenter)
  | undefined;
const segmenter = Segmenter ? new Segmenter(undefined, { granularity: "grapheme" }) : null;

/** Uppercase first character for a product tile; an empty title displays "?". */
export function productInitial(title: string): string {
  const text = title.trim().normalize("NFC").toUpperCase();
  if (segmenter) {
    for (const part of segmenter.segment(text)) return part.segment;
  }
  return Array.from(text)[0] ?? "?";
}
