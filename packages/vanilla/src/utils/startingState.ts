import type { APIConfig, AutocompleteResponse } from "../shared-types";
import { appendPath, startingStateBase } from "./endpoints";

/**
 * The URL a product's starting state is read from: `/{productId}` and the
 * language path appended to `apiConfig.startingStateEndpoint` when set, else
 * to the suggestion endpoint's sibling (`…/suggest` →
 * `…/starting-state/{productId}`), so it is served by the same environment,
 * on that environment's CDN host when it has one (see ./endpoints). The
 * language code follows. Traditional tags `zh-Hant`, `zh-TW`, `zh-HK` and
 * `zh-MO` use `zh-TW`, regardless of case or underscores. A script subtag
 * takes priority over the region: `Hant` uses `zh-TW`, while `Hans` uses `zh`.
 * Other tags use the lowercase primary subtag (`es-MX` → `…/es`, `fr_CA` →
 * `…/fr`). A primary subtag without two or three letters reads the bare URL.
 * Undefined for an endpoint that does not end in `/suggest`: the starting
 * state is then a suggestion request like any other.
 */
export function startingStateUrl(
  productId: string,
  apiConfig?: APIConfig,
  language?: string,
): string | undefined {
  const base = startingStateBase(apiConfig);
  if (base === null) return undefined;
  return appendPath(base, `/${encodeURIComponent(productId)}${languagePath(language)}`);
}

/** Returns the regional registry code path, else the primary subtag path or an empty string. */
function languagePath(language?: string): string {
  const tag = language?.replace(/_/g, "-").toLowerCase() ?? "";
  const [primary, second = ""] = tag.split("-");
  if (primary !== "zh") return /^[a-z]{2,3}$/.test(primary) ? `/${primary}` : "";
  // The server reads only the second subtag for a Chinese script or region.
  if (/^[a-z]{4}$/.test(second)) return second === "hant" ? "/zh-TW" : "/zh";
  return ["tw", "hk", "mo"].includes(second) ? "/zh-TW" : "/zh";
}

/**
 * Settles a starting-state request. Resolves to null when it failed in any
 * way, so the caller asks for the starting state with a suggestion request.
 */
export async function readStartingState(
  pending: Promise<Response>,
): Promise<AutocompleteResponse | null> {
  try {
    const response = await pending;
    if (!response.ok) return null;
    // A 2xx from something other than our endpoint (a proxy page, an empty
    // body) is not a starting state either.
    const body = (await response.json()) as AutocompleteResponse | null;
    return Array.isArray(body?.data?.suggestions) ? body : null;
  } catch {
    return null;
  }
}
