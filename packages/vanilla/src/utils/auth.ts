import type { AccessTokenConfig, APIConfig, APIKeyConfig } from "../shared-types";
import { TokenManager } from "./tokenManager";

/** Default backend origin used when apiConfig.endpoint is not set. */
export const DEFAULT_API_ORIGIN = "https://api.ai-autocomplete.com";
export const DEFAULT_SUGGEST_ENDPOINT = `${DEFAULT_API_ORIGIN}/api/suggest`;

/**
 * The CDN in front of each of our API hosts. It serves the API host's starting
 * state at the same paths, and every option and product image. Any other
 * endpoint (localhost, a consumer's own proxy) has no CDN.
 */
export const CDN_HOSTS: ReadonlyMap<string, string> = new Map([
  ["api.ai-autocomplete.com", "cdn.ai-autocomplete.com"],
  ["dev-api.ai-autocomplete.com", "dev-cdn.ai-autocomplete.com"],
]);

// Keyed by getAccessToken function reference (stable across React re-renders)
const tokenManagers = new WeakMap<AccessTokenConfig["getAccessToken"], TokenManager>();

export function isAccessTokenConfig(config?: APIConfig): config is AccessTokenConfig {
  return config?.type === "accessToken";
}

export function getApiKeyConfig(config?: APIConfig): APIKeyConfig | undefined {
  if (!config || isAccessTokenConfig(config)) return undefined;
  return config;
}

export function getTokenManager(config: AccessTokenConfig): TokenManager {
  let manager = tokenManagers.get(config.getAccessToken);
  if (!manager) {
    manager = new TokenManager(config);
    tokenManagers.set(config.getAccessToken, manager);
  }
  return manager;
}

/**
 * Builds shared (non-auth) request headers used by every backend call.
 * Mirrors what /suggest sends so /api/telemetry/events sees the same envelope.
 */
export function buildHeaders(apiConfig?: APIConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(apiConfig?.appIdentifier && { "X-App-Identifier": apiConfig.appIdentifier }),
    ...apiConfig?.headers,
  };
}

/**
 * Returns the Authorization header value for an API-key config, or `null` if no
 * apiKey is set (matches /suggest's behavior of sending the request without an
 * Authorization header in that case — the warn lives in api.ts so it fires only
 * for the user-visible suggest call).
 */
export function buildApiKeyAuthHeader(apiConfig?: APIConfig): string | null {
  const apiKeyConfig = getApiKeyConfig(apiConfig);
  const apiKey = apiKeyConfig?.apiKey;
  if (!apiKey) return null;
  const scheme = apiKeyConfig?.authScheme ?? "Bearer";
  return scheme === "Basic" ? `Basic ${btoa(apiKey)}` : `Bearer ${apiKey}`;
}
