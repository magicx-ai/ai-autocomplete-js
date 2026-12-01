import "@testing-library/jest-dom/vitest";
import type { CompletedParamState, Segment } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useContentEditableEditor } from "../../src/hooks/useContentEditableEditor";

type Mocks = {
  handleTextChange: ReturnType<typeof vi.fn>;
  handleKeyDown: ReturnType<typeof vi.fn>;
  handleCaretAfterInput: ReturnType<typeof vi.fn>;
  handleCaretMove: ReturnType<typeof vi.fn>;
  startEditingParam: ReturnType<typeof vi.fn>;
  replaceEditingRange: ReturnType<typeof vi.fn>;
  setFocused: ReturnType<typeof vi.fn>;
};

function makeMocks(replaceReturn = false): Mocks {
  return {
    handleTextChange: vi.fn(),
    handleKeyDown: vi.fn(),
    handleCaretAfterInput: vi.fn(),
    handleCaretMove: vi.fn(),
    startEditingParam: vi.fn(),
    replaceEditingRange: vi.fn().mockReturnValue(replaceReturn),
    setFocused: vi.fn(),
  };
}

function Harness({
  mocks,
  autoFocus = false,
  segments = [],
}: {
  mocks: Mocks;
  autoFocus?: boolean;
  segments?: readonly Segment[];
}) {
  const { editorProps } = useContentEditableEditor({
    segments,
    newParamId: null,
    editingParam: null,
    editingAnchor: null,
    caretOffset: null,
    placeholderText: "",
    isFocused: false,
    isDropdownOpen: false,
    listboxId: "lb",
    activeDescendantId: undefined,
    autoFocus,
    handleTextChange: mocks.handleTextChange,
    handleKeyDown: mocks.handleKeyDown,
    handleCaretAfterInput: mocks.handleCaretAfterInput,
    handleCaretMove: mocks.handleCaretMove,
    startEditingParam: mocks.startEditingParam,
    replaceEditingRange: mocks.replaceEditingRange,
    setFocused: mocks.setFocused,
  });
  return <div {...editorProps} data-testid="editor" />;
}

describe("useContentEditableEditor — paste", () => {
  it("strips newlines from pasted text and pushes through handleTextChange", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} />);
    const editor = getByTestId("editor");
    editor.focus();
    // Set a non-collapsed selection range inside the editor so the paste handler
    // has something to insert into.
    const range = document.createRange();
    range.setStart(editor, 0);
    range.setEnd(editor, 0);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);

    fireEvent.paste(editor, {
      clipboardData: { getData: () => "line one\nline two" },
    });

    expect(mocks.handleTextChange).toHaveBeenCalledOnce();
    const value = mocks.handleTextChange.mock.calls[0][0] as string;
    expect(value).not.toContain("\n");
    // fireInput also capitalizes the first character ("Line one line two").
    expect(value.toLowerCase()).toContain("line one line two");
  });
});

describe("useContentEditableEditor — autoFocus", () => {
  it("focuses the empty editor and places a collapsed caret inside it", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} autoFocus />);
    const editor = getByTestId("editor");

    expect(document.activeElement).toBe(editor);
    const sel = document.getSelection();
    expect(sel?.rangeCount).toBe(1);
    expect(sel?.isCollapsed).toBe(true);
    // The caret must live inside the editor so it actually blinks there.
    expect(editor.contains(sel?.anchorNode ?? null)).toBe(true);
  });

  it("does not focus or place a caret when autoFocus is false", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} autoFocus={false} />);
    const editor = getByTestId("editor");
    expect(document.activeElement).not.toBe(editor);
  });
});

describe("useContentEditableEditor — selectionchange", () => {
  const param: CompletedParamState = {
    id: "p1",
    placeholder: "",
    parameter: "goal",
    text: "Grow revenue",
    kind: null,
    suggestionParameter: "goal",
    suggestionPlaceholder: "[goal]",
    options: [],
  };
  const leadingChipSegments: Segment[] = [
    { type: "completed", value: "Grow revenue", param },
    { type: "text", value: " next quarter" },
  ];

  function selectAll(editor: HTMLElement) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    const sel = document.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // Chrome anchors a select-all at the deepest start position, which is the
    // text node inside the leading `<strong>` — reproduce that, since the
    // anchor is what the handler inspects.
    const firstText = editor.firstChild?.firstChild;
    if (firstText) sel?.setBaseAndExtent(firstText, 0, editor, editor.childNodes.length);
    document.dispatchEvent(new Event("selectionchange"));
  }

  it("does not start re-edit when a select-all range begins inside a leading chip", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} segments={leadingChipSegments} />);
    const editor = getByTestId("editor");
    // Sanity: the leading segment really is the chip whose strong the handler
    // would otherwise match.
    expect(editor.firstElementChild?.getAttribute("data-param-id")).toBe("p1");

    selectAll(editor);

    expect(mocks.startEditingParam).not.toHaveBeenCalled();
    // The selection is left alone — Cmd+A still selects the whole input.
    expect(document.getSelection()?.isCollapsed).toBe(false);
  });

  it("still starts re-edit when a collapsed caret lands inside a chip", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} segments={leadingChipSegments} />);
    const editor = getByTestId("editor");
    const chipText = editor.firstChild?.firstChild;

    const sel = document.getSelection();
    sel?.removeAllRanges();
    if (chipText) {
      const range = document.createRange();
      range.setStart(chipText, 2);
      range.collapse(true);
      sel?.addRange(range);
    }
    document.dispatchEvent(new Event("selectionchange"));

    expect(mocks.startEditingParam).toHaveBeenCalledWith("p1");
  });
});

/**
 * Regression: on mobile, tapping a completed param started re-edit on the LAST
 * param. iOS parks the focusing tap's caret at the end of the text — inside the
 * last chip when the input ends with one — and selectionchange read that as
 * "the caret entered the chip". Taps now go through a click listener keyed on
 * the element actually hit, which overrides whatever the caret did.
 */
describe("useContentEditableEditor — tapping a completed param", () => {
  const p1: CompletedParamState = {
    id: "p1",
    placeholder: "",
    parameter: "type",
    text: "Shoes",
    kind: null,
    suggestionParameter: "type",
    suggestionPlaceholder: "[type]",
    options: [],
  };
  const p2: CompletedParamState = { ...p1, id: "p2", text: "trail running" };
  const trailingChipSegments: Segment[] = [
    { type: "completed", value: "Shoes", param: p1 },
    { type: "text", value: " for " },
    { type: "completed", value: "trail running", param: p2 },
  ];

  function setup() {
    const mocks = makeMocks();
    const { getByTestId, unmount } = render(
      <Harness mocks={mocks} segments={trailingChipSegments} />,
    );
    const editor = getByTestId("editor");
    const chips = editor.querySelectorAll<HTMLElement>('strong[data-seg="completed"]');
    return { mocks, editor, first: chips[0], last: chips[1], unmount };
  }

  function placeCaret(node: Node, offset: number) {
    const sel = document.getSelection();
    sel?.removeAllRanges();
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    sel?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  }

  it("starts re-edit on the tapped chip, wherever the caret ended up", () => {
    const { mocks, first, last } = setup();
    placeCaret(last.firstChild as Node, "trail running".length);
    mocks.startEditingParam.mockClear();
    fireEvent.click(first);
    expect(mocks.startEditingParam).toHaveBeenCalledTimes(1);
    expect(mocks.startEditingParam).toHaveBeenCalledWith("p1");
  });

  it("ignores taps on plain text", () => {
    const { mocks, editor } = setup();
    fireEvent.click(editor);
    expect(mocks.startEditingParam).not.toHaveBeenCalled();
  });

  it("ignores a drag-select that ends on a chip", () => {
    const { mocks, first, last } = setup();
    document
      .getSelection()
      ?.setBaseAndExtent(first.firstChild as Node, 1, last.firstChild as Node, 3);
    mocks.startEditingParam.mockClear();
    fireEvent.click(last);
    expect(mocks.startEditingParam).not.toHaveBeenCalled();
  });

  it("removes the tap listener on unmount", () => {
    const { mocks, first, unmount } = setup();
    unmount();
    first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(mocks.startEditingParam).not.toHaveBeenCalled();
  });
});

describe("useContentEditableEditor — beforeinput", () => {
  it("cancels insertParagraph (no newlines allowed in the editor)", () => {
    const mocks = makeMocks();
    const { getByTestId } = render(<Harness mocks={mocks} />);
    const editor = getByTestId("editor");

    const event = new (class extends Event {
      // jsdom doesn't ship InputEvent with inputType/data; subclass to fake it.
      inputType = "insertParagraph";
      data: string | null = null;
    })("beforeinput", { bubbles: true, cancelable: true });
    editor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(mocks.replaceEditingRange).not.toHaveBeenCalled();
  });

  it("forwards insertText to replaceEditingRange and preventDefaults when handled", () => {
    const mocks = makeMocks(true); // replaceEditingRange returns true
    const { getByTestId } = render(<Harness mocks={mocks} />);
    const editor = getByTestId("editor");

    const event = new (class extends Event {
      inputType = "insertText";
      data: string | null = "x";
    })("beforeinput", { bubbles: true, cancelable: true });
    editor.dispatchEvent(event);

    expect(mocks.replaceEditingRange).toHaveBeenCalledWith("x");
    expect(event.defaultPrevented).toBe(true);
  });

  it("forwards delete* to replaceEditingRange with empty string", () => {
    const mocks = makeMocks(true);
    const { getByTestId } = render(<Harness mocks={mocks} />);
    const editor = getByTestId("editor");

    const event = new (class extends Event {
      inputType = "deleteContentBackward";
      data: string | null = null;
    })("beforeinput", { bubbles: true, cancelable: true });
    editor.dispatchEvent(event);

    expect(mocks.replaceEditingRange).toHaveBeenCalledWith("");
  });

  it("leaves the event uncancelled when replaceEditingRange returns false (not in re-edit mode)", () => {
    const mocks = makeMocks(false); // replaceEditingRange returns false
    const { getByTestId } = render(<Harness mocks={mocks} />);
    const editor = getByTestId("editor");

    const event = new (class extends Event {
      inputType = "insertText";
      data: string | null = "y";
    })("beforeinput", { bubbles: true, cancelable: true });
    editor.dispatchEvent(event);

    expect(mocks.replaceEditingRange).toHaveBeenCalledWith("y");
    expect(event.defaultPrevented).toBe(false);
  });
});
