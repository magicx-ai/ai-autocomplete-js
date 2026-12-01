import { describe, expect, it } from "vitest";
import { locationEndpointFor } from "../../src/location/location";

describe("locationEndpointFor", () => {
  it("is the suggest endpoint's sibling", () => {
    expect(locationEndpointFor({ endpoint: "https://api.example.com/api/suggest" })).toBe(
      "https://api.example.com/api/locations/autocomplete",
    );
  });

  it("keeps the whole query string, even one with a second '?'", () => {
    // Regression: split("?", 2) dropped everything after a second "?".
    expect(locationEndpointFor({ endpoint: "https://x.test/api/suggest?a=1&next=/p?q=2" })).toBe(
      "https://x.test/api/locations/autocomplete?a=1&next=/p?q=2",
    );
  });

  it("prefers an explicit locationEndpoint", () => {
    expect(
      locationEndpointFor({
        endpoint: "https://x.test/proxy",
        locationEndpoint: "https://x.test/loc",
      }),
    ).toBe("https://x.test/loc");
  });

  it("is null for a proxy path that doesn't end in /suggest", () => {
    expect(locationEndpointFor({ endpoint: "https://x.test/proxy" })).toBeNull();
  });
});
