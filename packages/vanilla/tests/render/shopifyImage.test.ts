import { describe, expect, it } from "vitest";
import { optionImageSources, optionImageSrc } from "../../src/render/optionDetails";
import {
  imageSources,
  OPTION_IMAGE_WIDTH,
  PRODUCT_IMAGE_WIDTH,
  productImageSources,
  productImageSrc,
  shopifyImageSrc,
} from "../../src/render/shopifyImage";

const CDN = "https://cdn.shopify.com/s/files/1/0000/0000/0001/files/product.png";
const STORE = "https://shop.example.com/cdn/shop/files/product.png";

describe("shopifyImageSrc", () => {
  it("asks cdn.shopify.com for the width as a progressive JPEG", () => {
    expect(shopifyImageSrc(CDN, 120)).toBe(`${CDN}?width=120&format=pjpg`);
  });

  it("does the same for a store's own /cdn/shop/ path", () => {
    expect(shopifyImageSrc(STORE, 360)).toBe(`${STORE}?width=360&format=pjpg`);
  });

  it("keeps the version parameter and replaces an existing width or format", () => {
    expect(shopifyImageSrc(`${STORE}?v=1779187460&width=1600&format=webp`, 120)).toBe(
      `${STORE}?v=1779187460&width=120&format=pjpg`,
    );
  });

  it("gives every caller the same URL, so they share one cached resize", () => {
    expect(shopifyImageSrc(`${CDN}?v=1`, 120)).toBe(shopifyImageSrc(`${CDN}?v=1`, 120));
  });

  it("matches the .png extension in any case", () => {
    const upper = CDN.replace(".png", ".PNG");
    expect(shopifyImageSrc(upper, 120)).toBe(`${upper}?width=120&format=pjpg`);
  });

  it("asks for a Shopify WebP at the width alone, with no format", () => {
    const webp = CDN.replace(".png", ".webp");
    expect(shopifyImageSrc(`${webp}?v=4`, 120)).toBe(`${webp}?v=4&width=120`);
    expect(shopifyImageSrc(STORE.replace(".png", ".WEBP"), 360)).toBe(
      `${STORE.replace(".png", ".WEBP")}?width=360`,
    );
  });

  it("replaces a WebP's width but keeps any format it already asks for", () => {
    const webp = STORE.replace(".png", ".webp");
    expect(shopifyImageSrc(`${webp}?width=1600&format=jpg`, 120)).toBe(
      `${webp}?width=120&format=jpg`,
    );
  });

  it("leaves every Shopify file that is not a PNG or WebP alone (JPEG, SVG, GIF)", () => {
    for (const ext of [".jpg", ".jpeg", ".JPG", ".svg", ".GIF", ".avif"]) {
      const cdn = `${CDN.replace(".png", ext)}?v=2`;
      const store = STORE.replace(".png", ext);
      expect(shopifyImageSrc(cdn, 120)).toBe(cdn);
      expect(shopifyImageSrc(store, 120)).toBe(store);
    }
  });

  it("leaves every other host alone", () => {
    for (const url of [
      "https://cdn.example/air_max_90.jpg",
      "https://images.example.com/cdn/shopify/a.png",
      "https://cdn.shopify.com/extensions/abc/assets/watermark.png",
      "https://cdn.shopify.com.evil.example/s/files/a.png",
    ]) {
      expect(shopifyImageSrc(url, 120)).toBe(url);
    }
  });

  it("sizes a root-relative /cdn/shop/ PNG and keeps it relative", () => {
    expect(shopifyImageSrc("/cdn/shop/files/a.png?v=2", 120)).toBe(
      "/cdn/shop/files/a.png?v=2&width=120&format=pjpg",
    );
    expect(productImageSources("/cdn/shop/files/a.png")).toEqual([
      `/cdn/shop/files/a.png?width=${PRODUCT_IMAGE_WIDTH}&format=pjpg`,
      "/cdn/shop/files/a.png",
    ]);
  });

  it("leaves other relative paths alone", () => {
    expect(shopifyImageSrc("/images/a.png", 120)).toBe("/images/a.png");
    expect(shopifyImageSrc("images/cdn/shop/a.png", 120)).toBe("images/cdn/shop/a.png");
  });
});

describe("optionImageSrc on Shopify", () => {
  it("draws a Shopify option picture at the thumbnail width", () => {
    expect(optionImageSrc(CDN)).toBe(`${CDN}?width=${OPTION_IMAGE_WIDTH}&format=pjpg`);
  });

  it("sizes a root-relative /cdn/shop/ path once it is resolved against the store", () => {
    expect(optionImageSrc("/cdn/shop/files/a.png")).toBe(
      `${new URL("/cdn/shop/files/a.png", document.baseURI).href}?width=${OPTION_IMAGE_WIDTH}&format=pjpg`,
    );
  });
});

describe("productImageSrc", () => {
  it("trims, and sizes a Shopify picture for the product card", () => {
    expect(productImageSrc(`  ${CDN}  `)).toBe(`${CDN}?width=${PRODUCT_IMAGE_WIDTH}&format=pjpg`);
  });

  it("leaves a Shopify JPEG at its original size, in cards and option rows", () => {
    const jpg = "https://cdn.shopify.com/s/files/1/0000/0000/0002/files/product.jpg?v=3";
    expect(productImageSrc(jpg)).toBe(jpg);
    expect(optionImageSrc(jpg)).toBe(jpg);
  });

  it("passes any other URL through trimmed", () => {
    expect(productImageSrc(" https://cdn.example/a.jpg ")).toBe("https://cdn.example/a.jpg");
    expect(productImageSrc("/images/a.jpg")).toBe("/images/a.jpg");
  });

  it("is undefined for an absent or blank URL", () => {
    expect(productImageSrc(undefined)).toBeUndefined();
    expect(productImageSrc(null)).toBeUndefined();
    expect(productImageSrc("  ")).toBeUndefined();
  });
});

describe("image sources (thumbnail, then the original as a fallback)", () => {
  it("lists the thumbnail first and the original second for a Shopify PNG", () => {
    expect(imageSources(`${CDN}?v=1`, 120)).toEqual([
      `${CDN}?v=1&width=120&format=pjpg`,
      `${CDN}?v=1`,
    ]);
    expect(optionImageSources(CDN)).toEqual([
      `${CDN}?width=${OPTION_IMAGE_WIDTH}&format=pjpg`,
      CDN,
    ]);
    expect(productImageSources(` ${CDN} `)).toEqual([
      `${CDN}?width=${PRODUCT_IMAGE_WIDTH}&format=pjpg`,
      CDN,
    ]);
  });

  it("falls back from a WebP thumbnail to the original as well", () => {
    const webp = CDN.replace(".png", ".webp");
    expect(optionImageSources(webp)).toEqual([`${webp}?width=${OPTION_IMAGE_WIDTH}`, webp]);
    expect(productImageSources(webp)).toEqual([`${webp}?width=${PRODUCT_IMAGE_WIDTH}`, webp]);
  });

  it("lists one source when the URL is left as it is", () => {
    const jpg = "https://cdn.shopify.com/s/files/1/files/a.jpg";
    expect(imageSources(jpg, 120)).toEqual([jpg]);
    expect(optionImageSources("https://cdn.example/a.png")).toEqual(["https://cdn.example/a.png"]);
    expect(productImageSources("/images/a.jpg")).toEqual(["/images/a.jpg"]);
  });

  it("lists nothing for a URL that must not be loaded, or none at all", () => {
    expect(optionImageSources("javascript:alert(1)")).toEqual([]);
    expect(optionImageSources(undefined)).toEqual([]);
    expect(productImageSources(" ")).toEqual([]);
    expect(productImageSources(null)).toEqual([]);
  });
});
