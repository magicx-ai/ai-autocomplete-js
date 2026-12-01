import { afterEach, describe, expect, it, vi } from "vitest";
import { EDITOR_GROW_MS, watchEditorHeight } from "../../src/dom/editorHeight";

/**
 * jsdom has no layout, so the box's height is stubbed: `natural` is what the
 * content asks for while no inline height is set, and the inline height is
 * what the box reports once set.
 */
function stubbedEditor() {
  const editor = document.createElement("div");
  document.body.appendChild(editor);
  const box = { natural: 22 };
  vi.spyOn(editor, "getBoundingClientRect").mockImplementation(() => {
    const h = editor.style.height ? Number.parseFloat(editor.style.height) : box.natural;
    return { height: h, width: 300, top: 0, left: 0, right: 300, bottom: h, x: 0, y: 0 } as DOMRect;
  });
  return { editor, box };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("watchEditorHeight", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("pins the box to its content height on start", () => {
    const { editor } = stubbedEditor();
    const stop = watchEditorHeight(editor);
    expect(editor.style.height).toBe("22px");
    stop();
  });

  it("follows the content when a line is added, so the CSS transition can run", async () => {
    const { editor, box } = stubbedEditor();
    const stop = watchEditorHeight(editor);
    box.natural = 44;
    editor.appendChild(document.createTextNode("a second line"));
    await flush();
    expect(editor.style.height).toBe("44px");
    stop();
  });

  it("measures again once a chip has finished forming", async () => {
    vi.useFakeTimers();
    const { editor, box } = stubbedEditor();
    const stop = watchEditorHeight(editor);
    editor.appendChild(document.createTextNode("word"));
    await vi.advanceTimersByTimeAsync(0);
    // The chip widens over the grow time and pushes a word onto a new line.
    box.natural = 44;
    await vi.advanceTimersByTimeAsync(EDITOR_GROW_MS);
    expect(editor.style.height).toBe("44px");
    stop();
  });

  it("leaves the height to CSS when the box is not laid out", () => {
    const { editor, box } = stubbedEditor();
    box.natural = 0;
    const stop = watchEditorHeight(editor);
    expect(editor.style.height).toBe("");
    stop();
  });

  it("hands the height back to CSS when stopped", () => {
    const { editor } = stubbedEditor();
    const stop = watchEditorHeight(editor);
    stop();
    expect(editor.style.height).toBe("");
  });
  it("follows the content when it re-wraps with no mutation (a font swaps in)", () => {
    // Given a ResizeObserver that reports whichever element the test names
    let report: (target: Element) => void = () => {};
    const observed: Element[] = [];
    class FakeResizeObserver {
      constructor(cb: (entries: { target: Element }[]) => void) {
        report = (target) => cb([{ target }]);
      }
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const { editor, box } = stubbedEditor();
    const line = document.createElement("span");
    editor.appendChild(line);
    const stop = watchEditorHeight(editor);
    expect(observed).toContain(line);

    // When the text re-wraps onto a second line without any DOM change
    box.natural = 44;
    report(line);

    // Then the box follows
    expect(editor.style.height).toBe("44px");
    stop();
    vi.unstubAllGlobals();
  });
});
