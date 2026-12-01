import { describe, expect, it, vi } from "vitest";
import { ReEditManager } from "../../src/reEdit/ReEditManager";
import type { CompletedParamState, SuggestionOption } from "../../src/shared-types";
import { createStore, type Store } from "../../src/state";
import type { CoreState } from "../../src/types";

function freshState(overrides: Partial<CoreState> = {}): CoreState {
  return {
    text: "",
    completedParams: [],
    suggestions: [],
    activeDropdownIndex: -1,
    newParamId: null,
    isLoading: false,
    isReady: false,
    error: null,
    segments: [],
    actionableSuggestions: [],
    filteredOptions: [],
    placeholderText: "",
    isDropdownOpen: false,
    filterBase: 0,
    filterInProgress: false,
    pillTapped: false,
    skipNextFetch: false,
    lastRawQuery: "",
    isFocused: false,
    editingParam: null,
    editingAnchor: null,
    editingTail: null,
    caretOffset: null,
    inSelectionAnimation: false,
    ...overrides,
  };
}

function param(text: string, options: SuggestionOption[] = []): CompletedParamState {
  return {
    id: crypto.randomUUID(),
    placeholder: "",
    parameter: "type",
    text,
    kind: null,
    suggestionParameter: "type",
    suggestionPlaceholder: "type",
    options,
  };
}

function opt(text: string): SuggestionOption {
  return { text, kind: null, is_tappable: true };
}

function buildManager(initial?: Partial<CoreState>): {
  store: Store<CoreState>;
  manager: ReEditManager;
  deps: {
    scheduleSetCursor: ReturnType<typeof vi.fn>;
    schedulePickCursor: ReturnType<typeof vi.fn>;
    fireTelemetry: ReturnType<typeof vi.fn>;
    startSelectionAnimationTimer: ReturnType<typeof vi.fn>;
    fetchNow: ReturnType<typeof vi.fn>;
  };
} {
  const store = createStore<CoreState>(freshState(initial));
  const deps = {
    scheduleSetCursor: vi.fn(),
    schedulePickCursor: vi.fn(),
    fireTelemetry: vi.fn(),
    startSelectionAnimationTimer: vi.fn(),
    fetchNow: vi.fn(),
  };
  const manager = new ReEditManager({ store, ...deps });
  return { store, manager, deps };
}

describe("ReEditManager.start", () => {
  it("enters edit mode for the matching param", () => {
    const p = param("email", [opt("email"), opt("call")]);
    const { store, manager } = buildManager({
      text: "email user",
      completedParams: [p],
    });
    manager.start(p.id);
    const s = store.get();
    expect(s.editingParam?.id).toBe(p.id);
    expect(s.editingAnchor).toBe(0);
    expect(s.editingTail).toBe(5);
    expect(s.caretOffset).toBe(5);
  });

  it("is a no-op when already editing the same param", () => {
    const p = param("email", [opt("email")]);
    const { store, manager } = buildManager({
      text: "email",
      completedParams: [p],
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
      activeDropdownIndex: 2,
    });
    manager.start(p.id);
    expect(store.get().activeDropdownIndex).toBe(2); // untouched
  });

  it("is a no-op when paramId is unknown", () => {
    const { store, manager } = buildManager();
    manager.start("not-a-real-id");
    expect(store.get().editingParam).toBeNull();
  });
});

describe("ReEditManager.exit", () => {
  it("clears edit state", () => {
    const p = param("email");
    const { store, manager } = buildManager({
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.exit();
    const s = store.get();
    expect(s.editingParam).toBeNull();
    expect(s.editingAnchor).toBeNull();
    expect(s.editingTail).toBeNull();
    expect(s.activeDropdownIndex).toBe(-1);
  });

  it("is a no-op when not editing", () => {
    const { manager, store } = buildManager({ activeDropdownIndex: 3 });
    manager.exit();
    expect(store.get().activeDropdownIndex).toBe(3);
  });
});

describe("ReEditManager.replaceRange", () => {
  it("atomically replaces the range and schedules the cursor", () => {
    const p = param("email", [opt("email"), opt("call")]);
    const { store, manager, deps } = buildManager({
      text: "email",
      completedParams: [p],
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    const ok = manager.replaceRange("c");
    expect(ok).toBe(true);
    const s = store.get();
    expect(s.text).toBe("c");
    expect(s.completedParams).toEqual([]);
    expect(s.editingTail).toBe(1);
    expect(s.caretOffset).toBe(1);
    expect(deps.scheduleSetCursor).toHaveBeenCalledWith(1);
  });

  it("returns false when not editing", () => {
    const { manager } = buildManager();
    expect(manager.replaceRange("x")).toBe(false);
  });

  it("returns false when the editing param has already been removed (no double-handle)", () => {
    const p = param("email", [opt("email")]);
    const { manager } = buildManager({
      text: "e",
      // The param is in editingParam (snapshot) but no longer in completedParams.
      completedParams: [],
      editingParam: p,
      editingAnchor: 0,
      editingTail: 1,
    });
    expect(manager.replaceRange("x")).toBe(false);
  });

  it("promotes back to bold when the replaced range exact-matches a cached option", () => {
    const p = param("email", [opt("email"), opt("call")]);
    const { store, manager, deps } = buildManager({
      text: "email",
      completedParams: [p],
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.replaceRange("call");
    const s = store.get();
    expect(s.completedParams).toHaveLength(1);
    expect(s.completedParams[0].text).toBe("call");
    expect(s.editingParam).toBeNull();
    // scheduleSetCursor called twice — once by replaceRange, once by promote.
    expect(deps.scheduleSetCursor).toHaveBeenCalledTimes(2);
  });
});

describe("ReEditManager.caretAfterInput", () => {
  it("extends editingTail when caret moves past it", () => {
    const p = param("email", [opt("email")]);
    const { store, manager } = buildManager({
      text: "emailx",
      completedParams: [],
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.caretAfterInput(6);
    const s = store.get();
    expect(s.editingTail).toBe(6);
  });

  it("exits edit mode when caret moves before anchor (backspaced past start)", () => {
    const p = param("email", [opt("email")]);
    const { store, manager } = buildManager({
      text: "",
      completedParams: [],
      editingParam: p,
      editingAnchor: 2,
      editingTail: 5,
    });
    manager.caretAfterInput(1);
    const s = store.get();
    expect(s.editingParam).toBeNull();
    expect(s.editingAnchor).toBeNull();
    expect(s.editingTail).toBeNull();
  });
});

describe("ReEditManager.caretMove", () => {
  it("exits edit mode when caret moves outside [anchor, tail]", () => {
    const p = param("email", [opt("email")]);
    const { store, manager } = buildManager({
      text: "email user",
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.caretMove(8);
    const s = store.get();
    expect(s.editingParam).toBeNull();
    expect(s.caretOffset).toBe(8);
  });

  it("preserves edit state when caret stays inside the region", () => {
    const p = param("email", [opt("email")]);
    const { store, manager } = buildManager({
      text: "email",
      editingParam: p,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.caretMove(3);
    const s = store.get();
    expect(s.editingParam?.id).toBe(p.id);
    expect(s.caretOffset).toBe(3);
  });

  it("just records caret offset when not editing", () => {
    const { store, manager } = buildManager();
    manager.caretMove(2);
    expect(store.get().caretOffset).toBe(2);
  });
});

describe("ReEditManager.selectOption", () => {
  it("replaces the edit range with the chosen option and fires telemetry", () => {
    const editingOptions = [opt("email"), opt("call"), opt("text")];
    const editing = param("email", editingOptions);
    const { store, manager, deps } = buildManager({
      text: "email",
      completedParams: [editing],
      editingParam: editing,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.selectOption(opt("call"));
    const s = store.get();
    expect(s.text).toBe("Call ");
    expect(s.completedParams).toHaveLength(1);
    expect(s.completedParams[0].text).toBe("Call");
    expect(s.editingParam).toBeNull();
    expect(s.inSelectionAnimation).toBe(true);
    expect(deps.fireTelemetry).toHaveBeenCalledWith(
      "option",
      expect.objectContaining({ selected_option: "call", chip_origin: "tap" }),
    );
    expect(deps.startSelectionAnimationTimer).toHaveBeenCalledOnce();
    // A pick parks the caret through the pick route, which leaves the field
    // unfocused where a pick must not raise the keyboard.
    expect(deps.schedulePickCursor).toHaveBeenCalled();
    expect(deps.scheduleSetCursor).not.toHaveBeenCalled();
  });

  // Replacing an answer in the middle of the text must not strand the caret
  // there: the dropdown only opens with the caret at the end of the input, so
  // a mid-text caret would close the options box right as the follow-up
  // suggestions arrive.
  it("parks the caret at the end of the text when the replaced param is mid-text", () => {
    const editingOptions = [opt("Paris"), opt("Rome")];
    const editing = param("Paris", editingOptions);
    const { store, manager, deps } = buildManager({
      text: "Fly to Paris next week",
      completedParams: [editing],
      editingParam: editing,
      editingAnchor: 7,
      editingTail: 12,
    });
    manager.selectOption(opt("Rome"));
    const s = store.get();
    expect(s.text).toBe("Fly to Rome next week");
    expect(s.caretOffset).toBe(s.text.length);
    expect(s.filterBase).toBe(s.text.length);
    expect(deps.schedulePickCursor).toHaveBeenCalledWith(s.text.length);
  });

  // Changing an answer is answering: everything suggested after this param was
  // conditioned on the value just replaced. Re-edit used to be the one answer
  // path that sent nothing until the user typed again or submitted.
  it("fetches after the replacement is committed, and stands the scheduler down", () => {
    const editingOptions = [opt("email"), opt("call")];
    const editing = param("email", editingOptions);
    const { store, manager, deps } = buildManager({
      text: "email",
      completedParams: [editing],
      editingParam: editing,
      editingAnchor: 0,
      editingTail: 5,
    });
    manager.selectOption(opt("call"));

    expect(deps.fetchNow).toHaveBeenCalledOnce();
    // The debounced path is suppressed, so the fetchNow above is the only
    // request — not one of two.
    expect(store.get().skipNextFetch).toBe(true);
  });

  it("is a no-op when not editing", () => {
    const { manager, deps } = buildManager();
    manager.selectOption(opt("call"));
    expect(deps.fireTelemetry).not.toHaveBeenCalled();
    expect(deps.scheduleSetCursor).not.toHaveBeenCalled();
    expect(deps.schedulePickCursor).not.toHaveBeenCalled();
    expect(deps.fetchNow).not.toHaveBeenCalled();
  });
});
