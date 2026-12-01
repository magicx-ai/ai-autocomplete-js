import { describe, expect, it } from "vitest";
import { locationEndpointFor } from "../../src/location/location";
import type { APIConfig } from "../../src/shared-types";
import {
  CDN_HOSTS as CDN_HOSTS_FROM_AUTH,
  DEFAULT_API_ORIGIN as DEFAULT_API_ORIGIN_FROM_AUTH,
  DEFAULT_SUGGEST_ENDPOINT as DEFAULT_SUGGEST_ENDPOINT_FROM_AUTH,
} from "../../src/utils/auth";
import {
  appendPath,
  besideSuggest,
  CDN_HOSTS,
  DEFAULT_API_ORIGIN,
  DEFAULT_SUGGEST_ENDPOINT,
  suggestEndpoint,
  telemetryEndpoint,
} from "../../src/utils/endpoints";
import { imageCdnOrigin } from "../../src/utils/imageCdn";
import { startingStateUrl } from "../../src/utils/startingState";

const PRODUCT = "p-1";

describe("default endpoints (no configuration)", () => {
  it("are the hosted service's, exactly as before", () => {
    expect(DEFAULT_API_ORIGIN).toBe("https://api.ai-autocomplete.com");
    expect(DEFAULT_SUGGEST_ENDPOINT).toBe("https://api.ai-autocomplete.com/api/suggest");
    expect(suggestEndpoint()).toBe("https://api.ai-autocomplete.com/api/suggest");
    expect(telemetryEndpoint()).toBe("https://api.ai-autocomplete.com/api/telemetry/events");
    expect(locationEndpointFor()).toBe(
      "https://api.ai-autocomplete.com/api/locations/autocomplete",
    );
    expect(startingStateUrl(PRODUCT, undefined, "es")).toBe(
      "https://cdn.ai-autocomplete.com/api/starting-state/p-1/es",
    );
    expect(imageCdnOrigin(undefined)).toBe("https://cdn.ai-autocomplete.com");
  });

  it("keep the dev host mapping", () => {
    const dev: APIConfig = { endpoint: "https://dev-api.ai-autocomplete.com/api/suggest" };
    expect(telemetryEndpoint(dev)).toBe("https://dev-api.ai-autocomplete.com/api/telemetry/events");
    expect(startingStateUrl(PRODUCT, dev)).toBe(
      "https://dev-cdn.ai-autocomplete.com/api/starting-state/p-1",
    );
    expect(imageCdnOrigin(dev.endpoint)).toBe("https://dev-cdn.ai-autocomplete.com");
  });

  it("are still exported from auth, where they were first exported", () => {
    expect(DEFAULT_API_ORIGIN_FROM_AUTH).toBe(DEFAULT_API_ORIGIN);
    expect(DEFAULT_SUGGEST_ENDPOINT_FROM_AUTH).toBe(DEFAULT_SUGGEST_ENDPOINT);
    expect(CDN_HOSTS_FROM_AUTH).toBe(CDN_HOSTS);
  });
});

describe("a custom endpoint ending in /suggest", () => {
  it("derives its siblings on the same origin, prefix and query, with no CDN", () => {
    const proxy: APIConfig = { endpoint: "/ac/api/suggest?tenant=a" };
    expect(telemetryEndpoint(proxy)).toBe("/ac/api/telemetry/events?tenant=a");
    expect(locationEndpointFor(proxy)).toBe("/ac/api/locations/autocomplete?tenant=a");
    expect(startingStateUrl(PRODUCT, proxy, "fr")).toBe("/ac/api/starting-state/p-1/fr?tenant=a");
    expect(imageCdnOrigin(proxy.endpoint)).toBeNull();
  });

  it("keeps each request's trailing-slash rule: only the location search accepts one", () => {
    const own: APIConfig = { endpoint: "https://search.example.com/v2/suggest/" };
    expect(locationEndpointFor(own)).toBe("https://search.example.com/v2/locations/autocomplete");
    expect(telemetryEndpoint(own)).toBeNull();
    expect(startingStateUrl(PRODUCT, own)).toBeUndefined();
  });
});

describe("a custom endpoint not ending in /suggest", () => {
  const own: APIConfig = { endpoint: "https://search.example.com/v2/complete" };

  it("has no derived endpoints, so those requests are not sent", () => {
    expect(besideSuggest(own, "/anything")).toBeNull();
    expect(telemetryEndpoint(own)).toBeNull();
    expect(locationEndpointFor(own)).toBeNull();
    expect(startingStateUrl(PRODUCT, own)).toBeUndefined();
    expect(imageCdnOrigin(own.endpoint)).toBeNull();
  });

  it("uses each override as given", () => {
    const all: APIConfig = {
      ...own,
      telemetryEndpoint: "https://events.example.com/collect",
      locationEndpoint: "https://places.example.com/search",
      startingStateEndpoint: "https://search.example.com/v2/start",
    };
    expect(suggestEndpoint(all)).toBe("https://search.example.com/v2/complete");
    expect(telemetryEndpoint(all)).toBe("https://events.example.com/collect");
    expect(locationEndpointFor(all)).toBe("https://places.example.com/search");
    expect(startingStateUrl(PRODUCT, all, "zh-TW")).toBe(
      "https://search.example.com/v2/start/p-1/zh-TW",
    );
  });
});

describe("overrides on the hosted endpoint", () => {
  it("win over the derived siblings, and are never moved to the CDN", () => {
    const config: APIConfig = {
      telemetryEndpoint: "https://events.example.com/collect",
      startingStateEndpoint: "https://api.ai-autocomplete.com/api/starting-state",
    };
    expect(telemetryEndpoint(config)).toBe("https://events.example.com/collect");
    expect(startingStateUrl(PRODUCT, config)).toBe(
      "https://api.ai-autocomplete.com/api/starting-state/p-1",
    );
  });

  it("treat an empty string as unset", () => {
    const config: APIConfig = { telemetryEndpoint: "", startingStateEndpoint: "" };
    expect(telemetryEndpoint(config)).toBe("https://api.ai-autocomplete.com/api/telemetry/events");
    expect(startingStateUrl(PRODUCT, config)).toBe(
      "https://cdn.ai-autocomplete.com/api/starting-state/p-1",
    );
  });
});

describe("appendPath", () => {
  it("appends before any query or fragment, without doubling a slash", () => {
    expect(appendPath("https://x.example/a", "/p")).toBe("https://x.example/a/p");
    expect(appendPath("https://x.example/a/", "/p")).toBe("https://x.example/a/p");
    expect(appendPath("https://x.example/a?b=1", "/p")).toBe("https://x.example/a/p?b=1");
    expect(appendPath("/a#f", "/p")).toBe("/a/p#f");
  });
});
