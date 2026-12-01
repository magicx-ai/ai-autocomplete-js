import type { APIConfig } from "../shared-types";

/**
 * Every URL the SDK sends a request to, and where each one comes from.
 *
 * By default the SDK talks to the hosted Intent-1 service. Each endpoint can be
 * replaced through `apiConfig`:
 *
 * | Request            | Option                          | Default                                            |
 * |--------------------|---------------------------------|----------------------------------------------------|
 * | Suggestions        | `endpoint`                      | `https://api.ai-autocomplete.com/api/suggest`      |
 * | Telemetry          | `telemetryEndpoint`             | beside `endpoint`: `…/suggest` → `…/telemetry/events` |
 * | Starting state     | `startingStateEndpoint`         | beside `endpoint`: `…/suggest` → `…/starting-state` |
 * | Location search    | `locationEndpoint`              | beside `endpoint`: `…/suggest` → `…/locations/autocomplete` |
 *
 * A URL derived "beside `endpoint`" exists only when `endpoint`'s path ends in
 * `/suggest` (for the location search, `/suggest/` too — each request keeps the
 * matching it has always had). When it does not, and no override is set, the
 * request is not sent: telemetry is skipped, the starting state is asked for
 * with an ordinary suggestion request, and the location field takes typed text
 * only.
 *
 * This is the only file that names a default host or derives a URL from the
 * suggestion endpoint; `endpointsSource.test.ts` keeps it that way.
 */

/** Origin of the hosted service, used when `apiConfig.endpoint` is not set. */
export const DEFAULT_API_ORIGIN = "https://api.ai-autocomplete.com";

/** Path of the suggestion endpoint on the hosted service. */
export const SUGGEST_PATH = "/api/suggest";

/** The suggestion endpoint used when `apiConfig.endpoint` is not set. */
export const DEFAULT_SUGGEST_ENDPOINT = `${DEFAULT_API_ORIGIN}${SUGGEST_PATH}`;

/** Path segment that replaces `/suggest` for the telemetry endpoint. */
export const TELEMETRY_PATH = "/telemetry/events";

/** Path segment that replaces `/suggest` for the starting-state endpoint. */
export const STARTING_STATE_PATH = "/starting-state";

/** Path segment that replaces `/suggest` for the location search endpoint. */
export const LOCATION_SEARCH_PATH = "/locations/autocomplete";

/**
 * The CDN in front of each hosted API host. It serves the API host's starting
 * state at the same paths, and every option and product image. Any other
 * endpoint (localhost, a consumer's own server or proxy) has no CDN.
 */
export const CDN_HOSTS: ReadonlyMap<string, string> = new Map([
  ["api.ai-autocomplete.com", "cdn.ai-autocomplete.com"],
  ["dev-api.ai-autocomplete.com", "dev-cdn.ai-autocomplete.com"],
]);

/** `/suggest` at the end of the path, before any query or fragment. */
const SUGGEST_SEGMENT = /\/suggest(?=[?#]|$)/;

/** The suggestion endpoint: `apiConfig.endpoint`, else the hosted default. */
export function suggestEndpoint(apiConfig?: APIConfig): string {
  return apiConfig?.endpoint ?? DEFAULT_SUGGEST_ENDPOINT;
}

/**
 * The URL beside the suggestion endpoint whose `/suggest` path segment is
 * replaced by `path`, keeping the origin, any path prefix, query and fragment
 * (`/ac/api/suggest?x=1` → `/ac/api/telemetry/events?x=1`). Null when the
 * suggestion endpoint does not end in `/suggest`.
 */
export function besideSuggest(apiConfig: APIConfig | undefined, path: string): string | null {
  const suggest = suggestEndpoint(apiConfig);
  if (!SUGGEST_SEGMENT.test(suggest)) return null;
  return suggest.replace(SUGGEST_SEGMENT, path);
}

/**
 * Where telemetry events go: `apiConfig.telemetryEndpoint`, else beside the
 * suggestion endpoint. Null — telemetry is not sent — when the suggestion
 * endpoint does not end in `/suggest` and no telemetry endpoint is set.
 */
export function telemetryEndpoint(apiConfig?: APIConfig): string | null {
  return apiConfig?.telemetryEndpoint || besideSuggest(apiConfig, TELEMETRY_PATH);
}

/**
 * Where the location search goes: `apiConfig.locationEndpoint`, else beside the
 * suggestion endpoint. Null — the field takes typed text only — when the
 * suggestion endpoint's path does not end in `/suggest` or `/suggest/` and no
 * location endpoint is set. Unlike the other siblings it accepts the trailing
 * slash, and it reads the query as everything after the first `?`.
 */
export function locationSearchEndpoint(apiConfig?: APIConfig): string | null {
  if (apiConfig?.locationEndpoint) return apiConfig.locationEndpoint;
  const suggest = suggestEndpoint(apiConfig);
  // Split at the first "?" only: `split("?", 2)` would drop anything after a
  // second one.
  const at = suggest.indexOf("?");
  const path = at < 0 ? suggest : suggest.slice(0, at);
  const query = at < 0 ? "" : suggest.slice(at + 1);
  if (!/\/suggest\/?$/.test(path)) return null;
  const sibling = path.replace(/\/suggest\/?$/, LOCATION_SEARCH_PATH);
  return query ? `${sibling}?${query}` : sibling;
}

/**
 * The base the starting state is read from, before `/{productId}` and the
 * language path: `apiConfig.startingStateEndpoint` as given, else beside the
 * suggestion endpoint, on that host's CDN when it has one. Null — the starting
 * state is asked for with an ordinary suggestion request — when the suggestion
 * endpoint does not end in `/suggest` and no starting-state endpoint is set.
 */
export function startingStateBase(apiConfig?: APIConfig): string | null {
  if (apiConfig?.startingStateEndpoint) return apiConfig.startingStateEndpoint;
  const beside = besideSuggest(apiConfig, STARTING_STATE_PATH);
  return beside === null ? null : onCdn(beside);
}

/**
 * Appends `suffix` to a URL's path, before any query or fragment:
 * `https://x/a?b=1` + `/p` → `https://x/a/p?b=1`. A trailing slash on the path
 * is dropped first, so the result never has `//`.
 */
export function appendPath(url: string, suffix: string): string {
  const at = url.search(/[?#]/);
  const path = at < 0 ? url : url.slice(0, at);
  const rest = at < 0 ? "" : url.slice(at);
  return `${path.replace(/\/+$/, "")}${suffix}${rest}`;
}

/** The image CDN origin (always https) for a suggestion endpoint, or null when it has none. */
export function imageCdnOriginFor(endpoint: string | undefined): string | null {
  let host: string;
  try {
    host = new URL(endpoint ?? DEFAULT_SUGGEST_ENDPOINT).host;
  } catch {
    return null;
  }
  const cdnHost = CDN_HOSTS.get(host);
  return cdnHost ? `https://${cdnHost}` : null;
}

/** Moves an https URL on a hosted API host to that host's CDN; any other URL is unchanged. */
function onCdn(url: string): string {
  return url.replace(/^https:\/\/([^/?#]+)/, (origin, host: string) => {
    const cdnHost = CDN_HOSTS.get(host);
    return cdnHost ? `https://${cdnHost}` : origin;
  });
}
