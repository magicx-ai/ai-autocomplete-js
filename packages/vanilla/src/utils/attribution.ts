/** Base URL for the Intent-1 attribution link in the dropdown footer. */
export const ATTRIBUTION_URL = "https://magicx.ai/intent-1";

/**
 * Builds the attribution link URL, appending a `utm_source` query param derived
 * from the current page's hostname. This lets analytics attribute the referral to
 * the embedding site even when that site sends a `no-referrer` policy (which
 * otherwise strips the Referer header and surfaces the visit as `$direct`).
 *
 * Falls back to the bare base URL when there is no browser `location` (SSR /
 * non-browser env) or the hostname can't be read.
 */
export function buildAttributionUrl(base: string = ATTRIBUTION_URL): string {
  try {
    if (typeof window === "undefined" || !window.location) return base;
    const host = window.location.hostname;
    if (!host) return base;
    const url = new URL(base);
    url.searchParams.set("utm_source", host);
    return url.toString();
  } catch {
    return base;
  }
}
