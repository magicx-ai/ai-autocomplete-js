import {
  PRODUCT_PATH_PREFIX,
  productFromMatchedItem,
  productsFromCustomFields,
} from "../src/public-api";

/**
 * The value re-exports go through local bindings so ng-packagr keeps them in
 * the flat bundle (see `public-api.ts`). This pins that the three product
 * strip helpers actually resolve through the package entry, not only that
 * their names appear in the `.d.ts`.
 */
describe("public-api — product strip helpers", () => {
  it("maps a server item the way the built-in strip does", () => {
    expect(PRODUCT_PATH_PREFIX).toBe("/products/");
    expect(productFromMatchedItem({ source_id: "a", title: "A", handle: "a-handle" })).toEqual({
      id: "a",
      title: "A",
      url: "/products/a-handle",
      imageUrl: null,
    });
    expect(
      productsFromCustomFields({
        applied_filters: [],
        dropped_filters: [],
        items: { total: 1, matched: [{ source_id: "b", title: "B" }] },
      }).map((p) => p.id),
    ).toEqual(["b"]);
    expect(productsFromCustomFields(null)).toEqual([]);
  });
});
