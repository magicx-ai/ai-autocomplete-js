import { type LocationPlace, parsePlaces } from "../location/location";
import type {
  APIConfig,
  AutocompleteRequest,
  AutocompleteResponse,
  CompletedParam,
  CompletedParamState,
  CurrencyOptions,
  IdentifiedParamState,
  RecentlySuggested,
  SkippedParamState,
} from "../shared-types";
import { buildApiKeyAuthHeader, buildHeaders, getTokenManager, isAccessTokenConfig } from "./auth";
import { suggestEndpoint } from "./endpoints";
import { toWireIdentifiedParams } from "./identifiedParams";
import { withSkippedParams } from "./skippedParams";

// Replaced at build time by tsup/vitest `define` config with the package.json version.
declare const __SDK_VERSION__: string;
const SDK_VERSION = __SDK_VERSION__;

/**
 * The /suggest wire format this SDK speaks, sent as `meta.schema_version` on
 * every request. The server answers in the same format.
 */
export const SCHEMA_VERSION = "1.0";

let hasWarnedMissingKey = false;

function toWireParam(param: CompletedParamState, includeText: boolean): CompletedParam {
  return {
    placeholder: param.placeholder,
    parameter: param.parameter,
    // The server matches on the full value (e.g. a hierarchical option's
    // whole path), not the shortened label the input displays — see
    // SuggestionOption.value.
    ...(includeText && { text: param.value ?? param.text }),
    kind: param.kind,
  };
}

/** The language a request sends: the configured one, else the browser language, else `en-US`. */
export function resolveLanguage(language?: string): string {
  return language ?? (typeof navigator !== "undefined" ? navigator.language : "en-US");
}

/** The browser's IANA time zone, or undefined where the runtime names none. */
export function resolveTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

function buildRequestBody(
  rawQuery: string,
  completedParams: CompletedParamState[],
  includeText: boolean,
  sessionId: string,
  requestId: string,
  source: "full-sdk" | "headless-sdk",
  identifiedParams?: IdentifiedParamState[],
  recentlySuggested?: RecentlySuggested[],
  skippedParams?: SkippedParamState[],
  additionalContext?: Record<string, unknown>,
  language?: string,
  currency?: CurrencyOptions,
  clientOptionParameters?: string[],
  traditionalAutocompleteOnly?: boolean,
  searchId?: string,
  fullAnswer?: boolean,
): AutocompleteRequest {
  const rawCount = completedParams.find(
    (p) => p.parameter === "contact" && p.metadata?.contact_account_count,
  )?.metadata?.contact_account_count;
  const contactAccountCount = typeof rawCount === "number" ? rawCount : undefined;

  const timezone = resolveTimezone();
  return {
    data: {
      raw_query: rawQuery,
      // A full answer is asked for by not offering to show completions.
      ...(!fullAnswer && { accepts_traditional_autocomplete: true }),
      ...(traditionalAutocompleteOnly && { traditional_autocomplete_only: true }),
      client_option_parameters: clientOptionParameters ?? [],
      // Skipped suggestions ride in the same array, appended, marked with
      // `text: "skipped"` — see `withSkippedParams`.
      completed_params: withSkippedParams(
        completedParams.map((p) => toWireParam(p, includeText)),
        skippedParams ?? [],
      ),
      ...(identifiedParams &&
        identifiedParams.length > 0 && {
          identified_params: toWireIdentifiedParams(identifiedParams),
        }),
      ...(recentlySuggested &&
        recentlySuggested.length > 0 && {
          recently_suggested: recentlySuggested,
        }),
      ...(contactAccountCount != null && { contact_account_count: contactAccountCount }),
      ...(additionalContext !== undefined && { additional_context: additionalContext }),
    },
    meta: {
      request_id: requestId,
      request_at: new Date().toISOString(),
      language: resolveLanguage(language),
      ...(timezone && { timezone }),
      ...(currency?.code &&
        Number.isFinite(currency.rate) &&
        currency.rate > 0 && {
          currency: currency.code,
          currency_rate: currency.rate,
          ...(currency.country !== undefined && { country: currency.country }),
        }),
      client_version: SDK_VERSION,
      session_id: sessionId,
      ...(searchId && { search_id: searchId }),
      source,
      schema_version: SCHEMA_VERSION,
    },
  };
}

async function doFetch(
  endpoint: string,
  headers: Record<string, string>,
  token: string,
  body: string,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(endpoint, {
    method: "POST",
    headers: { ...headers, Authorization: `Bearer ${token}` },
    body,
    signal,
  });
}

export async function fetchSuggestions(
  rawQuery: string,
  completedParams: CompletedParamState[],
  options: {
    sessionId: string;
    /** Sent as `meta.request_id`; telemetry echoes it to join events to this response. Generated when absent. */
    requestId?: string;
    source: "full-sdk" | "headless-sdk";
    maskCompletedText?: boolean;
    signal?: AbortSignal;
    apiConfig?: APIConfig;
    /** Echo of the latest response's identified set. Omitted from the body when empty. */
    identifiedParams?: IdentifiedParamState[];
    /** Pending-span hint: suggestions on screen when the unresolved trailing text began. Omitted when absent/empty. */
    recentlySuggested?: RecentlySuggested[];
    /** Suggestions the user skipped (→). Appended to `completed_params` as `text: "skipped"`. */
    skippedParams?: SkippedParamState[];
    /** Optional user context, included to personalize suggested parameters and options. */
    additionalContext?: Record<string, unknown>;
    /** Sent as `meta.language`. Falls back to the browser language, then `en-US`. */
    language?: string;
    currency?: CurrencyOptions;
    clientOptionParameters?: string[];
    /** Ask for completions only. The server answers nothing else for this request. */
    traditionalAutocompleteOnly?: boolean;
    /** Sent as `meta.search_id`: the search this request belongs to. Omitted when absent. */
    searchId?: string;
    /**
     * Ask for the whole answer (filters, items, questions) even while a word is
     * still being typed: the request does not offer to show completions, so the
     * server answers no traditional autocomplete suggestion in its place.
     */
    fullAnswer?: boolean;
  },
): Promise<AutocompleteResponse> {
  const apiConfig = options.apiConfig;
  const includeText = !options.maskCompletedText;
  const body = buildRequestBody(
    rawQuery,
    completedParams,
    includeText,
    options.sessionId,
    options.requestId ?? crypto.randomUUID(),
    options.source,
    options.identifiedParams,
    options.recentlySuggested,
    options.skippedParams,
    options.additionalContext,
    options.language,
    options.currency,
    options.clientOptionParameters,
    options.traditionalAutocompleteOnly,
    options.searchId,
    options.fullAnswer,
  );
  const endpoint = suggestEndpoint(apiConfig);
  const response = await postWithAuth(endpoint, JSON.stringify(body), apiConfig, options.signal);
  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<AutocompleteResponse>;
}

/**
 * POSTs `jsonBody` to `endpoint` with the API config's headers and auth: an
 * access token (refreshed and retried once on a 401), else the API key header.
 * Shared by every request the SDK makes to the MagicX server.
 */
async function postWithAuth(
  endpoint: string,
  jsonBody: string,
  apiConfig: APIConfig | undefined,
  signal?: AbortSignal,
): Promise<Response> {
  const headers = buildHeaders(apiConfig);

  // === Access token mode ===
  if (isAccessTokenConfig(apiConfig)) {
    const manager = getTokenManager(apiConfig);
    const token = await manager.getToken();

    let response = await doFetch(endpoint, headers, token, jsonBody, signal);

    // 401 retry: force-refresh token and retry exactly once
    if (response.status === 401) {
      const newToken = await manager.getToken(true);
      response = await doFetch(endpoint, headers, newToken, jsonBody, signal);
    }
    return response;
  }

  // === API key mode (default) ===
  const authHeader = buildApiKeyAuthHeader(apiConfig);
  if (!authHeader && !hasWarnedMissingKey) {
    hasWarnedMissingKey = true;
    // biome-ignore lint/suspicious/noConsole: intentional dev warning
    console.warn(
      "[Intent-1] No apiKey in apiConfig. Requests will be sent without an Authorization header.",
    );
  }
  if (authHeader) headers.Authorization = authHeader;

  return fetch(endpoint, { method: "POST", headers, body: jsonBody, signal });
}

/** A location search the server refused; `status` is its HTTP status. */
export class LocationSearchError extends Error {
  constructor(readonly status: number) {
    super(`Location search error: ${status}`);
    this.name = "LocationSearchError";
  }
}

/**
 * Asks the server's location search for places matching `query`. Resolves to
 * the places it returned (at most a handful); rejects with a
 * `LocationSearchError` on an HTTP error (a 404 means the server has no
 * location search), and on a network error or abort.
 */
export async function fetchLocationPlaces(
  endpoint: string,
  query: string,
  options: {
    apiConfig?: APIConfig;
    /** One per search-then-pick, grouping those searches with the pick that ends them. */
    sessionToken: string;
    language?: string;
    signal?: AbortSignal;
  },
): Promise<LocationPlace[]> {
  const body = JSON.stringify({
    query,
    session_token: options.sessionToken,
    language: resolveLanguage(options.language),
  });
  const response = await postWithAuth(endpoint, body, options.apiConfig, options.signal);
  if (!response.ok) throw new LocationSearchError(response.status);
  return parsePlaces(await response.json());
}
