import { describe, expect, it } from "vitest";
import { productPhotoFill } from "../../src";

describe("productPhotoFill", () => {
  it("is the share of the square tile a contained photo covers", () => {
    expect(productPhotoFill(300, 400)).toEqual({ x: 0.75, y: 1 });
    expect(productPhotoFill(400, 200)).toEqual({ x: 1, y: 0.5 });
    expect(productPhotoFill(500, 500)).toEqual({ x: 1, y: 1 });
  });

  it("rounds to three places", () => {
    expect(productPhotoFill(2, 3)).toEqual({ x: 0.667, y: 1 });
  });

  it("is null for a size that isn't known", () => {
    expect(productPhotoFill(0, 0)).toBeNull();
    expect(productPhotoFill(100, 0)).toBeNull();
    expect(productPhotoFill(Number.NaN, 10)).toBeNull();
  });
});
