import type { CustomFieldsReport, MatchedItem, Product } from "../shared-types";

/**
 * Where the product strip links a server-matched item to. The server sends a
 * bare `handle`, not an absolute URL, so the link stays on the storefront
 * the widget is running on. A relative path resolves against the page the
 * widget is on, which for a storefront embed is the shop itself.
 */
export const PRODUCT_PATH_PREFIX = "/products/";

/**
 * A stand-in origin to resolve a relative `item_url` against, so the URL parser
 * can say whether the value stays a path on whatever page the widget is on.
 * Never rendered; only its `origin` is compared.
 */
const RELATIVE_BASE = "https://relative.invalid";

/**
 * Accepts a merchant-named `item_url` only when it is a web address: an
 * absolute http(s) URL or a root-relative path. The value comes from a catalog
 * file the merchant uploaded and lands on the card's `href` verbatim, so a
 * `javascript:` or other scheme is dropped rather than rendered — the card
 * then falls back to the handle, or to no link at all.
 *
 * "Root-relative" is decided by the URL parser, not by the leading characters:
 * a browser reads `/\evil.example/x` as `//evil.example/x` (a backslash is a
 * slash in http URLs) and strips tabs and newlines before parsing, so
 * `/\t/evil.example/x` is protocol-relative too. Resolving against a stand-in
 * origin and checking that the origin survived catches every such spelling.
 */
function webUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(value, `${RELATIVE_BASE}/`);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
  if (value.startsWith("/")) return parsed.origin === RELATIVE_BASE ? value : undefined;
  return /^https?:\/\//i.test(value) ? value : undefined;
}

/**
 * Maps one item the `/suggest` response reported onto the strip's `Product`
 * shape. Pure, so a Tier 3 consumer rendering its own strip from
 * `customFields` gets the same cards the built-in one draws.
 *
 * The link is the item's own `item_url` when the catalog named one, else the
 * `/products/{handle}` path a Shopify item implies, opened on the chosen
 * variant when there is one. An item with neither yields a card without a
 * `url`: still activatable, still emitting `onProductSelect`, just nothing for
 * cmd-click to open.
 */
export function productFromMatchedItem(item: MatchedItem, language?: string): Product {
  const url = webUrl(item.item_url) ?? productPath(item);
  return {
    id: item.source_id,
    title: item.title,
    ...(url && { url }),
    imageUrl: item.image_url || null,
    ...(item.price && { price: formatPrice(item.price, item.currency, language) }),
    ...(isMarkedDown(item) && {
      compareAtPrice: formatPrice(item.compare_at_price, item.currency, language),
    }),
    ...(item.vendor && { vendor: item.vendor }),
    ...(typeof item.available === "boolean" && { available: item.available }),
  };
}

/**
 * Whether the item carries a struck price worth showing: one that reads as a
 * number above the price. The server already sends it only then; checking
 * again keeps a card from striking through a lower or unreadable figure.
 */
function isMarkedDown(item: MatchedItem): item is MatchedItem & { compare_at_price: string } {
  if (!item.price || !item.compare_at_price) return false;
  const now = Number(item.price);
  const was = Number(item.compare_at_price);
  return Number.isFinite(now) && Number.isFinite(was) && was > now;
}

function formatPrice(price: string, currency?: string, language?: string): string {
  if (language === undefined || !currency || !/^\d+(\.\d+)?$/.test(price)) return price;
  try {
    return new Intl.NumberFormat(language, { style: "currency", currency }).format(Number(price));
  } catch {
    return price;
  }
}

function productPath(item: MatchedItem): string | undefined {
  if (!item.handle) return undefined;
  const path = `${PRODUCT_PATH_PREFIX}${encodeURIComponent(item.handle)}`;
  return item.variant_id ? `${path}?variant=${encodeURIComponent(item.variant_id)}` : path;
}

/**
 * The strip's contents for a response's catalog report. `null` — no block on
 * the response — is an empty strip rather than "keep the previous one": the
 * previous items answered a previous query, and a strip must never show
 * results belonging to an older one.
 */
export function productsFromCustomFields(
  report: CustomFieldsReport | null | undefined,
  language?: string,
): Product[] {
  return (report?.items.matched ?? []).map((item) => productFromMatchedItem(item, language));
}
