/**
 * Removes the text span `[start, end)` that a chip occupied, together with the
 * separating space the chip leaves stranded.
 *
 * The space that separated the chip has nothing left to separate once the chip
 * is gone: "a <chip> b" would leave "a  b", and a LEADING chip would leave
 * " b". Dropping it matters beyond cosmetics — a stranded " " is non-empty
 * text, so the placeholder stays suppressed (`renderEditableContent` keys off
 * `segments.length`) and the next request goes out as `raw_query: " "` instead
 * of taking `scheduleFetch`'s empty-session restart.
 *
 * Shared by the two routes that delete a whole chip — Backspace at the chip's
 * trailing edge (`removeParamAtCaret`) and a delete while the chip is selected
 * (`ReEditManager.replaceRange`) — so they can't disagree about the result.
 *
 * `removed` is how many characters came out in total; callers shift offsets
 * that sat after the chip (e.g. `filterBase`) by it.
 */
export function removeChipSpan(
  text: string,
  start: number,
  end: number,
): { text: string; removed: number } {
  const before = text.slice(0, start);
  let after = text.slice(end);
  const dropsSeam = (before === "" || before.endsWith(" ")) && after.startsWith(" ");
  if (dropsSeam) after = after.slice(1);
  return { text: before + after, removed: end - start + (dropsSeam ? 1 : 0) };
}
