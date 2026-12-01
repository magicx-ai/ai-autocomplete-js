import type { APIConfig } from "../shared-types";
import {
  buildApiKeyAuthHeader,
  buildHeaders,
  DEFAULT_SUGGEST_ENDPOINT,
  getTokenManager,
  isAccessTokenConfig,
} from "./auth";

/** Under the 64KB keepalive quota (bytes, not characters), leaving room for headers. */
const MAX_KEEPALIVE_BODY_BYTES = 60_000;

/**
 * UTF-8 byte length of `text`. Without TextEncoder (some embedded runtimes and
 * test environments) it falls back to the worst case, 3 bytes per UTF-16 unit,
 * so an unmeasurable body goes out without keepalive rather than not at all.
 */
function utf8Length(text: string): number {
  if (typeof TextEncoder === "undefined") return text.length * 3;
  return new TextEncoder().encode(text).length;
}

export type TelemetrySource = "full-sdk" | "headless-sdk" | "endpoint-direct";
/** How a chip was made: the shopper tapped an option, or typed it. */
export type ChipOrigin = "tap" | "typed";
export type TelemetryType =
  | "pill"
  | "option"
  | "search_started"
  | "submit"
  | "product_click"
  | "impression";

export interface TelemetryEvent {
  source: TelemetrySource;
  sessionId: string;
  /** Host-supplied id that outlives the page, joining events to storefront analytics. */
  visitorId?: string;
  /** The search the event belongs to; sent only once the server asked for it. */
  searchId?: string;
  /** The /suggest `meta.request_id` whose response was on screen. */
  requestId?: string | null;
  type: TelemetryType;
  /** BCP 47 tag, the same one /suggest sends as `meta.language`. */
  language?: string;
  queryData: Record<string, unknown>;
  apiConfig?: APIConfig;
  /**
   * Send with fetch keepalive, so a click or submit that navigates away still
   * lands. Set only while funnel telemetry is on; off, requests go out exactly
   * as they did before the funnel existed.
   */
  keepalive?: boolean;
}

/**
 * Telemetry sits next to /suggest on the server, so we derive the URL by
 * rewriting the trailing `/suggest` segment. This preserves whatever origin
 * and path-prefix the consumer configured — including relative dev-proxy
 * paths like "/api/suggest" → "/api/telemetry/events" or "/ac/api/suggest" →
 * "/ac/api/telemetry/events".
 */
function deriveTelemetryEndpoint(suggestEndpoint?: string): string {
  const base = suggestEndpoint ?? DEFAULT_SUGGEST_ENDPOINT;
  return base.replace(/\/suggest(\?|#|$)/, "/telemetry/events$1");
}

/**
 * Resolves Authorization header using the same logic as /suggest:
 * - accessToken mode → Bearer from TokenManager
 * - apiKey mode → Bearer/Basic from configured key
 * - neither → null (request is sent without an Authorization header, matching
 *   /suggest's behavior)
 */
async function resolveAuthHeader(apiConfig?: APIConfig): Promise<string | null> {
  if (isAccessTokenConfig(apiConfig)) {
    const token = await getTokenManager(apiConfig).getToken();
    return `Bearer ${token}`;
  }
  return buildApiKeyAuthHeader(apiConfig);
}

/**
 * Fire-and-forget telemetry POST. Never throws; failures are swallowed so the
 * UI is never disrupted by analytics. Auth headers are constructed via the
 * same helpers used by /suggest, so credential resolution stays consistent
 * across endpoints.
 */
export async function sendTelemetry(event: TelemetryEvent): Promise<void> {
  try {
    const endpoint = deriveTelemetryEndpoint(event.apiConfig?.endpoint);
    const headers = buildHeaders(event.apiConfig);
    const authHeader = await resolveAuthHeader(event.apiConfig);
    if (authHeader) headers.Authorization = authHeader;

    const body = JSON.stringify({
      source: event.source,
      session_id: event.sessionId,
      ...(event.visitorId && { visitor_id: event.visitorId }),
      ...(event.searchId && { search_id: event.searchId }),
      ...(event.requestId && { request_id: event.requestId }),
      type: event.type,
      ...(event.language && { language: event.language }),
      at: new Date().toISOString(),
      query_data: event.queryData,
    });

    await fetch(endpoint, {
      method: "POST",
      headers,
      body,
      // Browsers reject a keepalive request whose body is over 64KB; a body
      // that large goes out as a plain request rather than not at all.
      ...(event.keepalive && utf8Length(body) <= MAX_KEEPALIVE_BODY_BYTES && { keepalive: true }),
    });
  } catch {
    // best-effort
  }
}

/**
 * 1-based rank of an option in the server's list for its pill (the order an
 * `impression` reports), or null when it is not in that list. Sent with
 * `option` events as `position`, next to the pill's `key`, so a selection can
 * be read against the `impression` before it, however the list was filtered.
 */
export function optionPosition(options: readonly { text: string }[], text: string): number | null {
  const index = options.findIndex((o) => o.text === text);
  return index >= 0 ? index + 1 : null;
}
