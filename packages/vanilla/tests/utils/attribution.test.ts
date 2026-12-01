import { describe, expect, it } from "vitest";
import { ATTRIBUTION_URL, buildAttributionUrl } from "../../src/utils/attribution";

describe("attribution", () => {
  it("exposes the bare base URL as ATTRIBUTION_URL", () => {
    expect(ATTRIBUTION_URL).toBe("https://magicx.ai/intent-1");
  });

  it("appends utm_source derived from the page hostname (jsdom)", () => {
    expect(buildAttributionUrl()).toBe(
      `https://magicx.ai/intent-1?utm_source=${window.location.hostname}`,
    );
  });

  it("sets utm_source equal to the current hostname", () => {
    const url = new URL(buildAttributionUrl());
    expect(url.searchParams.get("utm_source")).toBe(window.location.hostname);
  });

  it("preserves a custom base origin/path and still appends utm_source", () => {
    const result = buildAttributionUrl("https://example.com/x");
    expect(result.startsWith("https://example.com/x")).toBe(true);
    expect(result).toContain("utm_source=");
    expect(new URL(result).searchParams.get("utm_source")).toBe(window.location.hostname);
  });
});
