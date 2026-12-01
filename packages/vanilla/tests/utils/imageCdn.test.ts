import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { imageCdnOrigin, preconnectImageCdn } from "../../src/utils/imageCdn";
import { server } from "../mocks/server";

function hints(): HTMLLinkElement[] {
  return [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="preconnect"]')];
}

afterEach(() => {
  for (const link of hints()) link.remove();
});

describe("imageCdnOrigin", () => {
  it.each([
    [undefined, "https://cdn.ai-autocomplete.com"],
    ["https://api.ai-autocomplete.com/api/suggest", "https://cdn.ai-autocomplete.com"],
    ["https://dev-api.ai-autocomplete.com/api/suggest", "https://dev-cdn.ai-autocomplete.com"],
    ["http://localhost:8080/api/suggest", null],
    ["https://shop.example.com/apps/ai-search/suggest", null],
    ["/api/suggest", null],
  ])("maps the suggest endpoint %s to %s", (endpoint, origin) => {
    expect(imageCdnOrigin(endpoint)).toBe(origin);
  });
});

describe("preconnectImageCdn", () => {
  it("adds one preconnect hint for the endpoint's CDN, without crossorigin", () => {
    preconnectImageCdn(document, "https://dev-api.ai-autocomplete.com/api/suggest");

    const [link] = hints();
    expect(hints()).toHaveLength(1);
    expect(link.href).toBe("https://dev-cdn.ai-autocomplete.com/");
    expect(link.hasAttribute("crossorigin")).toBe(false);
  });

  it("re-inserts the same hint rather than adding another on each request", () => {
    preconnectImageCdn(document, undefined);
    const first = hints()[0];
    preconnectImageCdn(document, undefined);

    expect(hints()).toEqual([first]);
    expect(document.head.lastElementChild).toBe(first);
  });

  it("adds a second hint when the endpoint moves to another environment", () => {
    preconnectImageCdn(document, undefined);
    preconnectImageCdn(document, "https://dev-api.ai-autocomplete.com/api/suggest");

    expect(hints().map((link) => link.href)).toEqual([
      "https://cdn.ai-autocomplete.com/",
      "https://dev-cdn.ai-autocomplete.com/",
    ]);
  });

  it("hints the widget's own document, not the top one", () => {
    const frameDoc = document.implementation.createHTMLDocument("frame");

    preconnectImageCdn(frameDoc, undefined);

    expect(frameDoc.head.querySelectorAll('link[rel="preconnect"]')).toHaveLength(1);
    expect(hints()).toHaveLength(0);
  });

  it("adds nothing for an endpoint with no known CDN", () => {
    preconnectImageCdn(document, "http://localhost:8080/api/suggest");

    expect(hints()).toHaveLength(0);
  });
});

describe("AIAutocomplete", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
  afterAll(() => server.close());

  it("preconnects to the image CDN as its first request goes out, headless too", () => {
    const core = new AIAutocomplete(document.createElement("div"), {
      renderMode: "headless",
      apiConfig: { apiKey: "test" },
    });

    expect(hints().map((link) => link.href)).toEqual(["https://cdn.ai-autocomplete.com/"]);
    core.destroy();
  });
});
