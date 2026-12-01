import { describe, expect, it } from "vitest";
import { indexOfParamText } from "../../src/utils/locateParamText";

describe("indexOfParamText", () => {
  it("skips an occurrence inside a longer word for a whole-word one", () => {
    expect(indexOfParamText("Women's shoes in m mesh", "m")).toBe(17);
  });

  it("returns the first whole-word occurrence at or after `from`", () => {
    expect(indexOfParamText("m and m", "m", 1)).toBe(6);
  });

  it("falls back to the first occurrence when none is a whole word", () => {
    // No word breaks at all: the answer sits glued to the text around it.
    expect(indexOfParamText("红色M码的鞋", "M")).toBe(2);
    expect(indexOfParamText("Shoes mx", "m")).toBe(6);
  });

  it("treats punctuation and spaces as boundaries", () => {
    expect(indexOfParamText("sizes (m), mesh", "m")).toBe(7);
    expect(indexOfParamText("shoes, m.", "m")).toBe(7);
  });

  it("treats an apostrophe or hyphen between letters as part of the word", () => {
    expect(indexOfParamText("Women's shoes in s", "s")).toBe(17);
    expect(indexOfParamText("Women\u2019s shoes in s", "s")).toBe(17);
    expect(indexOfParamText("Men's t-shirts in shirt", "shirt")).toBe(18);
    // No whole-word "t" anywhere: falls back to the first occurrence.
    expect(indexOfParamText("a t-shirt", "t")).toBe(2);
  });

  it("still breaks on an apostrophe or hyphen with nothing after it", () => {
    expect(indexOfParamText("the 'm' size", "m")).toBe(5);
    expect(indexOfParamText("size m- ish", "m")).toBe(5);
  });

  it("imposes nothing at an edge that is itself punctuation", () => {
    expect(indexOfParamText("under$50 shoes", "$50")).toBe(5);
    expect(indexOfParamText("t-shirt", "-shirt")).toBe(1);
  });

  it("matches digits as word characters", () => {
    expect(indexOfParamText("size 10 x 1", "1")).toBe(10);
  });

  it("matches case-sensitively, like the search it replaces", () => {
    expect(indexOfParamText("Mesh m", "m")).toBe(5);
    expect(indexOfParamText("Mesh", "m")).toBe(-1);
  });

  it("skips occurrences `accept` rejects, whole-word or not", () => {
    const text = "m m mesh";
    expect(indexOfParamText(text, "m", 0, (at) => at !== 0)).toBe(2);
    expect(indexOfParamText(text, "m", 0, (at) => at > 2)).toBe(4);
    expect(indexOfParamText(text, "m", 0, () => false)).toBe(-1);
  });

  it("returns -1 when the text is absent", () => {
    expect(indexOfParamText("shoes", "mesh")).toBe(-1);
  });

  it("keeps indexOf's result for an empty needle", () => {
    expect(indexOfParamText("abc", "", 2)).toBe(2);
  });
});
