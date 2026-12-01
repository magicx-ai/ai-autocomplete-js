import { beforeEach, describe, expect, it, vi } from "vitest";
import { reconcileList } from "../../src/render/reconcileList";

interface Item {
  id: string;
  label: string;
}

function getKeys(parent: Element): string[] {
  return Array.from(parent.children).map((c) => c.getAttribute("data-aia-key") ?? "");
}

function getLabels(parent: Element): string[] {
  return Array.from(parent.children).map((c) => c.textContent ?? "");
}

describe("reconcileList", () => {
  let parent: HTMLElement;

  beforeEach(() => {
    parent = document.createElement("div");
    document.body.appendChild(parent);
  });

  it("creates elements for an empty parent", () => {
    const items: Item[] = [
      { id: "a", label: "Apple" },
      { id: "b", label: "Banana" },
    ];
    reconcileList(parent, items, {
      keyOf: (item) => item.id,
      create: (item) => {
        const el = document.createElement("span");
        el.textContent = item.label;
        return el;
      },
    });
    expect(getKeys(parent)).toEqual(["a", "b"]);
    expect(getLabels(parent)).toEqual(["Apple", "Banana"]);
  });

  it("reuses existing keyed elements and calls update on them", () => {
    const create = vi.fn((item: Item) => {
      const el = document.createElement("span");
      el.textContent = item.label;
      return el;
    });
    const update = vi.fn();

    reconcileList(parent, [{ id: "a", label: "Apple" }], { keyOf: (i) => i.id, create, update });
    const firstEl = parent.children[0];

    reconcileList(parent, [{ id: "a", label: "Apricot" }], { keyOf: (i) => i.id, create, update });

    expect(parent.children[0]).toBe(firstEl);
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("inserts a new item in the middle", () => {
    reconcileList(
      parent,
      [
        { id: "a", label: "A" },
        { id: "c", label: "C" },
      ],
      {
        keyOf: (i) => i.id,
        create: (i) => {
          const el = document.createElement("span");
          el.textContent = i.label;
          return el;
        },
      },
    );

    reconcileList(
      parent,
      [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ],
      {
        keyOf: (i) => i.id,
        create: (i) => {
          const el = document.createElement("span");
          el.textContent = i.label;
          return el;
        },
      },
    );

    expect(getKeys(parent)).toEqual(["a", "b", "c"]);
    expect(getLabels(parent)).toEqual(["A", "B", "C"]);
  });

  it("removes the first item", () => {
    const items: Item[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
      { id: "c", label: "C" },
    ];
    const create = (i: Item) => {
      const el = document.createElement("span");
      el.textContent = i.label;
      return el;
    };
    reconcileList(parent, items, { keyOf: (i) => i.id, create });

    reconcileList(parent, items.slice(1), { keyOf: (i) => i.id, create });

    expect(getKeys(parent)).toEqual(["b", "c"]);
  });

  it("reorders existing elements while preserving identity", () => {
    const items: Item[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
      { id: "c", label: "C" },
    ];
    const create = (i: Item) => {
      const el = document.createElement("span");
      el.textContent = i.label;
      return el;
    };
    reconcileList(parent, items, { keyOf: (i) => i.id, create });
    const elA = parent.children[0];
    const elB = parent.children[1];
    const elC = parent.children[2];

    reconcileList(
      parent,
      [
        { id: "c", label: "C" },
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      { keyOf: (i) => i.id, create },
    );

    expect(parent.children[0]).toBe(elC);
    expect(parent.children[1]).toBe(elA);
    expect(parent.children[2]).toBe(elB);
  });

  it("is a no-op when items are unchanged", () => {
    const items: Item[] = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ];
    const create = vi.fn((i: Item) => {
      const el = document.createElement("span");
      el.textContent = i.label;
      return el;
    });
    reconcileList(parent, items, { keyOf: (i) => i.id, create });
    expect(create).toHaveBeenCalledTimes(2);

    reconcileList(parent, items, { keyOf: (i) => i.id, create });
    expect(create).toHaveBeenCalledTimes(2);
    expect(getKeys(parent)).toEqual(["a", "b"]);
  });

  it("leaves children without data-aia-key untouched", () => {
    const orphan = document.createElement("div");
    orphan.textContent = "orphan";
    parent.appendChild(orphan);

    reconcileList(parent, [{ id: "a", label: "A" }], {
      keyOf: (i) => i.id,
      create: (i) => {
        const el = document.createElement("span");
        el.textContent = i.label;
        return el;
      },
    });

    expect(parent.contains(orphan)).toBe(true);
  });
});
