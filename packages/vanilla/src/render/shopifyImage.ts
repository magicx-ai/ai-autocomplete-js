/**
 * Small pictures from Shopify's image CDN, for PNG and WebP uploads.
 *
 * A Shopify catalog's `image_url` is the original upload, drawn here in a
 * 40px option square or a 116px product card. PNG product photos are the
 * heavy ones: an 830×1080 PNG is 1–2 MB, and picking one category on a
 * test store loaded 16.5 MB of them. WebP uploads are lighter but
 * still far more than a tile needs: opening the search on another store loaded
 * 992 KB of them for six category tiles, 48 KB at `width=120`. Shopify
 * resizes on request (`?width=`) and caches every resize at its edge. JPEG
 * uploads are left as they are (tens to a few hundred KB).
 *
 * `format=pjpg` is set too, because some PNG uploads carry megabytes of Adobe
 * XMP metadata that Shopify copies into every resize: one product
 * photo came back 1.6 MB at `width=200` as PNG and 4.1 MB as AVIF, while
 * `width=200&format=pjpg` (a progressive JPEG, metadata dropped) was 28 KB.
 * Shopify keeps a PNG that has an alpha channel as WebP/AVIF instead, so a
 * transparent cut-out is never flattened. A WebP upload gets `width` alone:
 * it has no such bloat, and Shopify's own pick (AVIF or WebP) is smaller than
 * a JPEG (48 KB against 68 KB for twelve tiles).
 *
 * Only Shopify-hosted PNG and WebP files are touched —
 * `cdn.shopify.com/s/files/…` and a store's own `/cdn/shop/…`. Any other URL
 * comes back unchanged. The widths are fixed
 * (three times the default drawn size, for 3× phone screens) rather than
 * measured, so every visitor asks for the same URL and hits the same cached
 * resize.
 */

/** Option thumbnails (40px) and completed-chip pictures (20px). */
export const OPTION_IMAGE_WIDTH = 120;

/** Product-strip cards (116px). */
export const PRODUCT_IMAGE_WIDTH = 360;

/** The upload kinds that are sized down, and the `format` each is asked for. */
type ShopifyUpload = { format: "pjpg" | null };

function shopifyUpload(url: URL): ShopifyUpload | null {
  const path = url.pathname;
  const hosted =
    (url.hostname === "cdn.shopify.com" && path.startsWith("/s/files/")) ||
    path.startsWith("/cdn/shop/");
  if (!hosted) return null;
  if (/\.png$/i.test(path)) return { format: "pjpg" };
  if (/\.webp$/i.test(path)) return { format: null };
  return null;
}

/**
 * `url` asked for at `width` when it is a Shopify-hosted PNG (with
 * `format=pjpg`) or WebP; otherwise `url` unchanged. Any `width` already on
 * the URL is replaced, and a PNG's `format` too; other parameters (`v=`, the
 * cache-busting version) are kept. A
 * root-relative URL (a store's own `/cdn/shop/…`) is read against the page and
 * stays relative.
 */
export function shopifyImageSrc(url: string, width: number): string {
  let parsed: URL;
  try {
    parsed = new URL(url, typeof document === "undefined" ? undefined : document.baseURI);
  } catch {
    return url;
  }
  const upload = shopifyUpload(parsed);
  if (!upload) return url;
  parsed.searchParams.set("width", String(width));
  if (upload.format) parsed.searchParams.set("format", upload.format);
  return url.startsWith("/") && !url.startsWith("//")
    ? `${parsed.pathname}${parsed.search}${parsed.hash}`
    : parsed.href;
}

/**
 * The URLs to try, in order, for a picture at `width`: the small Shopify
 * version, then the original if that one fails to load (an `<img>` error).
 * One entry when `shopifyImageSrc` leaves the URL as it is.
 */
export function imageSources(url: string, width: number): string[] {
  const small = shopifyImageSrc(url, width);
  return small === url ? [url] : [small, url];
}

/**
 * How much of a product card's square tile a photo fills, across and down:
 * the tile shows it whole (`object-fit: contain`), so a tall photo leaves a
 * margin either side and a wide one a margin above and below. The add-to-cart
 * button reads these (as `--aia-product-photo-fill-x` / `-y` on the card) to
 * sit inside the photo's own corner rather than the tile's. Null for a size
 * that isn't known yet.
 */
export function productPhotoFill(
  naturalWidth: number,
  naturalHeight: number,
): { x: number; y: number } | null {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null;
  const ratio = naturalWidth / naturalHeight;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { x: round(Math.min(ratio, 1)), y: round(Math.min(1 / ratio, 1)) };
}

/**
 * The URLs a product card tries for `imageUrl`, in order (`imageSources` at
 * the card width): trimmed, sized down when it is a Shopify-hosted PNG or WebP, with
 * the original as the fallback. Empty for an absent or blank URL.
 */
export function productImageSources(url: string | null | undefined): string[] {
  const trimmed = url?.trim();
  return trimmed ? imageSources(trimmed, PRODUCT_IMAGE_WIDTH) : [];
}

/**
 * The `src` a product card draws `imageUrl` with first: trimmed, and sized
 * down when it is a Shopify-hosted PNG or WebP. `undefined` for an absent or blank URL.
 */
export function productImageSrc(url: string | null | undefined): string | undefined {
  return productImageSources(url)[0];
}
