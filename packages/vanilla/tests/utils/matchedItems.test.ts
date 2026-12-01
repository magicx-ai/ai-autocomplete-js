import { describe, expect, it } from "vitest";
import type { CustomFieldsReport } from "../../src/shared-types";
import { productFromMatchedItem, productsFromCustomFields } from "../../src/utils/matchedItems";

describe("productFromMatchedItem", () => {
  it("maps every field the strip renders, linking the card to a relative product path", () => {
    expect(
      productFromMatchedItem({
        source_id: "3f2a",
        origin_id: "gid://shopify/Product/12345",
        title: "Classic Cotton T-Shirt",
        price: "131.00",
        vendor: "ghostwrite",
        handle: "classic-cotton-t-shirt",
        image_url: "https://cdn.shopify.com/s/files/1/tee.jpg",
      }),
    ).toEqual({
      id: "3f2a",
      title: "Classic Cotton T-Shirt",
      url: "/products/classic-cotton-t-shirt",
      imageUrl: "https://cdn.shopify.com/s/files/1/tee.jpg",
      price: "131.00",
      vendor: "ghostwrite",
    });
  });

  it("links a product path to the variant the server chose", () => {
    expect(
      productFromMatchedItem({ source_id: "x", title: "Tee", handle: "tee", variant_id: "4401" })
        .url,
    ).toBe("/products/tee?variant=4401");
  });

  it("leaves a merchant-named item_url as it is, even with a variant", () => {
    expect(
      productFromMatchedItem({
        source_id: "x",
        title: "Pizza",
        item_url: "https://www.example.com/menu/pizza",
        variant_id: "4401",
      }).url,
    ).toBe("https://www.example.com/menu/pizza");
  });

  it.each([
    [false, { available: false }],
    [true, { available: true }],
  ])("carries available: %s", (available, expected) => {
    expect(productFromMatchedItem({ source_id: "x", title: "Tee", available })).toMatchObject(
      expected,
    );
  });

  it("leaves availability out when the server does not know it", () => {
    expect("available" in productFromMatchedItem({ source_id: "x", title: "Tee" })).toBe(false);
  });

  it("leaves out what the item does not carry, and gives a handle-less item no url", () => {
    const product = productFromMatchedItem({ source_id: "x", title: "House Blend" });
    expect(product).toEqual({ id: "x", title: "House Blend", imageUrl: null });
    expect("url" in product).toBe(false);
  });

  it("treats empty strings like absent fields", () => {
    expect(
      productFromMatchedItem({
        source_id: "x",
        title: "T",
        price: "",
        vendor: "",
        handle: "",
        image_url: "",
      }),
    ).toEqual({ id: "x", title: "T", imageUrl: null });
  });

  it("links to the item's own item_url over the handle path", () => {
    expect(
      productFromMatchedItem({
        source_id: "x",
        title: "Pizza",
        handle: "pizza",
        item_url: "https://www.example.com/menu/pizza",
      }).url,
    ).toBe("https://www.example.com/menu/pizza");
    expect(
      productFromMatchedItem({ source_id: "x", title: "Pizza", item_url: "/menu/pizza" }).url,
    ).toBe("/menu/pizza");
  });

  it("drops an item_url that is not a web address and falls back to the handle", () => {
    // The value is merchant-authored and lands on href verbatim, so anything
    // that is not http(s) or a root-relative path never reaches the card. The
    // last three read as a single leading slash but parse protocol-relative:
    // a backslash is a slash in http URLs, and tabs/newlines are stripped
    // before parsing.
    for (const bad of [
      "javascript:alert(1)",
      "//evil.example/x",
      "ftp://x",
      "menu/pizza",
      "",
      "/\\evil.example/x",
      "/\t/evil.example/x",
      "/\n/evil.example/x",
    ]) {
      expect(
        productFromMatchedItem({ source_id: "x", title: "T", handle: "t", item_url: bad }).url,
      ).toBe("/products/t");
      expect("url" in productFromMatchedItem({ source_id: "x", title: "T", item_url: bad })).toBe(
        false,
      );
    }
  });

  it("escapes a handle that is not already a clean path segment", () => {
    expect(productFromMatchedItem({ source_id: "x", title: "T", handle: "a b/c?d" }).url).toBe(
      "/products/a%20b%2Fc%3Fd",
    );
  });
});

describe("productsFromCustomFields", () => {
  const report: CustomFieldsReport = {
    applied_filters: [],
    dropped_filters: [],
    items: {
      total: 2,
      matched: [
        { source_id: "a", title: "A", handle: "a" },
        { source_id: "b", title: "B" },
      ],
    },
  };

  it("maps the matched list in order", () => {
    expect(productsFromCustomFields(report).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("is empty for a missing block, so the strip never keeps an older query's items", () => {
    expect(productsFromCustomFields(null)).toEqual([]);
    expect(productsFromCustomFields(undefined)).toEqual([]);
  });
});

/** Intl puts a no-break space between the number and the symbol. */
const spaced = (text: string | undefined) => text?.replace(/ /g, " ");

describe("productFromMatchedItem with a currency", () => {
  it("formats the price for a Spanish shopper", () => {
    const product = productFromMatchedItem(
      { source_id: "x", title: "Chaqueta", price: "250.00", currency: "USD" },
      "es",
    );
    expect(spaced(product.price)).toBe("250,00 US$");
  });

  it("formats the price for an English shopper", () => {
    const product = productFromMatchedItem(
      { source_id: "x", title: "Jacket", price: "250.00", currency: "USD" },
      "en-US",
    );
    expect(product.price).toBe("$250.00");
  });

  it("formats the price before a markdown like the price", () => {
    const product = productFromMatchedItem(
      {
        source_id: "x",
        title: "Jacket",
        price: "250.00",
        compare_at_price: "320.00",
        currency: "USD",
      },
      "en-US",
    );
    expect(product.price).toBe("$250.00");
    expect(product.compareAtPrice).toBe("$320.00");
  });

  it.each([
    ["none was sent", undefined, "250.00"],
    ["it equals the price", "250.00", "250.00"],
    ["it is below the price", "200.00", "250.00"],
    ["it is not a number", "was 320", "250.00"],
    ["the item has no price", "320.00", undefined],
  ])("leaves the price before a markdown out when %s", (_name, compare_at_price, price) => {
    const product = productFromMatchedItem(
      { source_id: "x", title: "Jacket", price, compare_at_price, currency: "USD" },
      "en-US",
    );
    expect(product).not.toHaveProperty("compareAtPrice");
  });

  it("shows the price as the server sent it without a currency", () => {
    expect(
      productFromMatchedItem({ source_id: "x", title: "Jacket", price: "250.00" }, "es").price,
    ).toBe("250.00");
  });

  it.each([
    ["a price that is not a number", "from 250", "USD"],
    ["a currency Intl does not know", "250.00", "U$"],
  ])("shows %s as the server sent it", (_name, price, currency) => {
    expect(
      productFromMatchedItem({ source_id: "x", title: "Jacket", price, currency }, "es").price,
    ).toBe(price);
  });

  it("shows the price as the server sent it when no language is given", () => {
    // The Shopify results page maps items with this and formats prices itself.
    expect(
      productFromMatchedItem({ source_id: "x", title: "Jacket", price: "250.00", currency: "USD" })
        .price,
    ).toBe("250.00");
  });

  it("formats every item of a report in the given language", () => {
    const report: CustomFieldsReport = {
      applied_filters: [],
      dropped_filters: [],
      items: {
        total: 1,
        matched: [{ source_id: "x", title: "Chaqueta", price: "60.00", currency: "USD" }],
      },
    };
    expect(spaced(productsFromCustomFields(report, "es")[0]?.price)).toBe("60,00 US$");
  });
});
