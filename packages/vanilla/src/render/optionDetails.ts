import type { SuggestionOption } from "../shared-types";
import { sanitizeOptionIconSvg } from "./optionIcon";
import { imageSources, OPTION_IMAGE_WIDTH } from "./shopifyImage";

/**
 * The picture an option may carry (`image_url`) and the number of catalog
 * items behind it (`item_count`). Both are optional on the wire — present
 * only when the server includes them for the catalog being searched — and
 * both are drawn by the built-in dropdown: the picture as a square thumbnail
 * before the text, the count as a muted label at the row's trailing edge.
 * These helpers are what the three packages' rows share, and are exported
 * for a custom dropdown that renders options itself.
 */

/**
 * The `src` to draw an option's `image_url` with, or `null` when the URL must
 * not be loaded. Only an `http(s)` URL is accepted — resolved against the
 * page, so a root-relative path from a same-origin catalog still works —
 * which keeps `javascript:`, `data:` and `blob:` sources out of an `<img>`
 * the server populates. A Shopify-hosted picture is asked for at a thumbnail
 * width (`shopifyImageSrc`) rather than as the full-size original.
 */
export function optionImageSrc(url: string | undefined): string | null {
  return optionImageSources(url)[0] ?? null;
}

/**
 * The URLs an option row tries for `image_url`, in order: what
 * `optionImageSrc` returns, then the original when that was a Shopify
 * thumbnail, for an `<img>` whose first load fails. Empty when the URL must
 * not be loaded.
 */
export function optionImageSources(url: string | undefined): string[] {
  const href = loadableImageUrl(url);
  return href ? imageSources(href, OPTION_IMAGE_WIDTH) : [];
}

function loadableImageUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed === "") return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed, typeof document === "undefined" ? undefined : document.baseURI);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  return parsed.href;
}

/**
 * An option's `item_count` as the built-in rows print it: the number alone,
 * grouped the way the page's locale groups numbers (`"1,200"`). The unit word
 * after it is the stylesheet's — `--aia-option-count-unit` (default
 * `"items"`, `--aia-option-count-unit-one` for a count of 1) — so a consumer
 * names what is being counted, or blanks it, without a render option. `null`
 * for an absent, negative or non-integer count: a count the server did not
 * send is not a count of zero.
 */
export function formatOptionCount(count: number | undefined): string | null {
  if (count === undefined || !Number.isInteger(count) || count < 0) return null;
  return count.toLocaleString();
}

/** The unit `optionCountLabel` appends when given none: `"1 item"`, `"12 items"`. */
export const DEFAULT_OPTION_COUNT_UNIT = { one: "item", other: "items" } as const;

/**
 * A full label for an option's `item_count`, for a custom dropdown that
 * prints the unit itself: `formatOptionCount` followed by the unit — one
 * word for every count, or a singular/plural pair — or the number alone for
 * an empty unit. `null` when there is no count.
 */
export function optionCountLabel(
  count: number | undefined,
  unit: string | { one: string; other: string } = DEFAULT_OPTION_COUNT_UNIT,
): string | null {
  const number = formatOptionCount(count);
  if (number === null) return null;
  const word = typeof unit === "string" ? unit : count === 1 ? unit.one : unit.other;
  return word === "" ? number : `${number} ${word}`;
}

/**
 * Whether `option` carries a picture the built-in dropdown would draw: an
 * `image_url` that `optionImageSrc` accepts. (The dropdown still skips it
 * when its images are switched off.)
 */
export function optionHasImage(option: SuggestionOption): boolean {
  return optionImageSrc(option.image_url) !== null;
}

/** Whether each `icon_svg` seen so far survives the sanitizer — parsing is too costly to repeat every render. */
const drawableIcons = new Map<string, boolean>();

function optionHasIcon(option: SuggestionOption): boolean {
  const svg = option.icon_svg;
  if (!svg) return false;
  let drawable = drawableIcons.get(svg);
  if (drawable === undefined) {
    drawable = sanitizeOptionIconSvg(svg) !== null;
    if (drawableIcons.size >= 256) drawableIcons.clear();
    drawableIcons.set(svg, drawable);
  }
  return drawable;
}

/**
 * Whether a list's rows may lead with their icon or picture at all. Leading
 * visuals are all-or-nothing per list: if any tappable option would draw
 * neither, no row draws one, so a list never mixes rows with and without a
 * visual before the text. Non-tappable rows don't count — they're
 * informational and typically carry neither. The three packages' grids gate
 * `showIcons` / `showImages` on this.
 */
export function optionsShowLeadingVisuals(
  options: readonly SuggestionOption[],
  showIcons: boolean,
  showImages: boolean,
): boolean {
  if (!showIcons && !showImages) return false;
  return options.every(
    (option) =>
      !option.is_tappable ||
      (showImages && optionHasImage(option)) ||
      (showIcons && optionHasIcon(option)),
  );
}
