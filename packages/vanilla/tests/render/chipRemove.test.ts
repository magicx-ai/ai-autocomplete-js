import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";
import { attachChipRemove } from "../../src/dom/chipRemove";
import {
  chipIdFromTap,
  extractPlainText,
  getCursorOffset,
  plainTextLength,
  setCursorOffset,
} from "../../src/dom/cursorUtils";
import { renderEditableContent } from "../../src/render/renderEditable";
import type { CompletedParamState } from "../../src/shared-types";
import type { Segment } from "../../src/types";

/**
 * `showChipRemove`: every chip ends in a small "×" that removes it
 * in one press — the same result as Backspace at the chip's trailing edge.
 */
const RESPONSE = { data: { input: [], suggestions: [], is_ready: false } };

const param = (id: string, text: string): CompletedParamState => ({
  id,
  placeholder: "",
  parameter: "goal",
  text,
  kind: null,
  suggestionParameter: "goal",
  suggestionPlaceholder: "[goal]",
  options: [],
});

const press = (target: EventTarget, type: string, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe("renderEditableContent — showChipRemove", () => {
  let input: HTMLElement;
  const segments: Segment[] = [
    { type: "text", value: "Find " },
    { type: "completed", value: "dresses", param: param("p1", "dresses") },
    { type: "text", value: " in " },
    {
      type: "identified",
      value: "red",
      param: { id: "i1", parameter: "color", text: "red", start: 16, end: 19 },
    } as Segment,
  ];
  const render = (showChipRemove?: boolean) =>
    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
      showChipRemove,
    });

  beforeEach(() => {
    input = document.createElement("div");
    input.contentEditable = "true";
    document.body.appendChild(input);
  });
  afterEach(() => input.remove());

  it("draws no × by default", () => {
    render();
    expect(input.querySelector("[data-aia-chip-remove]")).toBeNull();
  });

  it("ends each chip, completed or identified, in a ×", () => {
    render(true);
    const removes = input.querySelectorAll<HTMLElement>("[data-aia-chip-remove]");
    expect(removes).toHaveLength(2);
    const remove = removes[0];
    expect(remove.parentElement?.dataset.seg).toBe("completed");
    expect(remove.parentElement?.lastElementChild).toBe(remove);
    expect(remove.dataset.aiaChipRemove).toBe("p1");
    expect(remove.className).toBe("magicx-aia-segment-remove");
    expect(remove.getAttribute("contenteditable")).toBe("false");
    // Not announced as a button nothing can activate: Backspace is the keyboard path.
    expect(remove.getAttribute("aria-hidden")).toBe("true");
    expect(remove.hasAttribute("role")).toBe(false);
    expect(remove.hasAttribute("aria-label")).toBe(false);
    // Words the server recognised look the same as a picked option, so they get the same ×.
    const identified = removes[1];
    expect(identified.parentElement?.dataset.seg).toBe("identified");
    expect(identified.parentElement?.lastElementChild).toBe(identified);
    expect(identified.dataset.aiaChipRemove).toBe("i1");
    expect(identified.getAttribute("contenteditable")).toBe("false");
    expect(identified.getAttribute("aria-hidden")).toBe("true");
    expect(extractPlainText(input)).toBe("Find dresses in red");
  });

  it("rebuilds the chips when the flag flips", () => {
    render(false);
    const before = input.querySelector("strong");
    render(true);
    expect(input.querySelector("strong")).not.toBe(before);
    expect(input.querySelector("[data-aia-chip-remove]")).not.toBeNull();
    render(false);
    expect(input.querySelector("[data-aia-chip-remove]")).toBeNull();
  });

  it("adds and drops the × on an identified chip when the flag flips", () => {
    const only: Segment[] = [segments[3]];
    const draw = (flag: boolean) =>
      renderEditableContent({
        input,
        segments: only,
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        isFocused: false,
        showChipRemove: flag,
      });
    draw(false);
    expect(input.querySelector("[data-aia-chip-remove]")).toBeNull();
    draw(true);
    expect(input.querySelector<HTMLElement>("[data-aia-chip-remove]")?.dataset.aiaChipRemove).toBe(
      "i1",
    );
    draw(false);
    expect(input.querySelector("[data-aia-chip-remove]")).toBeNull();
  });

  it("redraws an identified chip's × when the same words get a new id", () => {
    const draw = (seg: Segment) =>
      renderEditableContent({
        input,
        segments: [seg],
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        isFocused: false,
        showChipRemove: true,
      });
    const first = segments[3];
    if (first.type !== "identified") throw new Error("segments[3] must be identified");
    draw(first);
    draw({ ...first, param: { ...first.param, id: "i2" } });
    expect(input.querySelector<HTMLElement>("[data-aia-chip-remove]")?.dataset.aiaChipRemove).toBe(
      "i2",
    );
  });

  it("redraws an identified chip's id with the × off when the same words get a new id", () => {
    const draw = (seg: Segment) =>
      renderEditableContent({
        input,
        segments: [seg],
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        isFocused: false,
        showChipRemove: false,
      });
    const first = segments[3];
    if (first.type !== "identified") throw new Error("segments[3] must be identified");
    draw(first);
    draw({ ...first, param: { ...first.param, id: "i2" } });
    expect(input.querySelector<HTMLElement>("[data-param-id]")?.dataset.paramId).toBe("i2");
  });

  it("adds no characters to the text read back or to caret offsets", () => {
    render(false);
    const text = extractPlainText(input);
    const length = plainTextLength(input);
    render(true);
    expect(extractPlainText(input)).toBe(text);
    expect(plainTextLength(input)).toBe(length);
    for (const offset of [0, 5, 9, 12, 16, length]) {
      setCursorOffset(input, offset);
      expect(getCursorOffset(input)).toBe(offset);
    }
  });

  it("is not read as a tap on its chip", () => {
    render(true);
    const remove = input.querySelector("[data-aia-chip-remove]") as HTMLElement;
    expect(chipIdFromTap(input, remove)).toBeNull();
    expect(chipIdFromTap(input, remove.querySelector("path"))).toBeNull();
    expect(chipIdFromTap(input, remove.parentElement)).toBe("p1");
  });
});

describe("attachChipRemove", () => {
  let editable: HTMLElement;
  let removeParam: ReturnType<typeof vi.fn>;
  let detach: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    editable = document.createElement("div");
    editable.innerHTML =
      '<strong data-param-id="p1">Shoes<span data-aia-chip-remove="p1"><svg><path/></svg></span></strong> for <strong data-param-id="p2">trail<span data-aia-chip-remove="p2"></span></strong>';
    document.body.appendChild(editable);
    // Stands in for the core: removing a chip re-renders it away.
    removeParam = vi.fn((id: string) => {
      editable.querySelector(`[data-param-id="${id}"]`)?.remove();
    });
    detach = attachChipRemove(editable, removeParam);
  });
  afterEach(() => {
    detach();
    editable.remove();
    vi.useRealTimers();
  });

  const remove = (id: string) =>
    editable.querySelector(`[data-aia-chip-remove="${id}"]`) as HTMLElement;
  const chip = (id: string) => editable.querySelector(`[data-param-id="${id}"]`) as HTMLElement;

  it("removes the chip on pointerdown and cancels it, so focus and caret stay put", () => {
    const event = press(remove("p1").querySelector("path") as Element, "pointerdown");
    expect(removeParam).toHaveBeenCalledTimes(1);
    expect(removeParam).toHaveBeenCalledWith("p1");
    expect(event.defaultPrevented).toBe(true);
  });

  it("ignores presses elsewhere in the editor, and non-primary buttons", () => {
    expect(press(chip("p1"), "pointerdown").defaultPrevented).toBe(false);
    expect(press(remove("p1"), "pointerdown", { button: 2 }).defaultPrevented).toBe(false);
    expect(press(chip("p1"), "touchstart").defaultPrevented).toBe(false);
    expect(press(chip("p1"), "mousedown").defaultPrevented).toBe(false);
    expect(removeParam).not.toHaveBeenCalled();
  });

  // The touch sequence. The pointerdown re-renders the chip away, so the
  // touchstart, mousedown and click that follow land on whatever now sits
  // under the finger — the neighbouring chip here. Uncancelled, iOS would
  // place a caret there and the click would open re-edit on it.
  it("cancels the rest of the same tap even though it now targets the neighbouring chip", () => {
    const onClick = vi.fn();
    editable.addEventListener("click", onClick);
    press(remove("p1"), "pointerdown");
    expect(chip("p1")).toBeNull();

    expect(press(chip("p2"), "touchstart").defaultPrevented).toBe(true);
    expect(press(chip("p2"), "mousedown").defaultPrevented).toBe(true);
    expect(press(chip("p2"), "click").defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    expect(removeParam).toHaveBeenCalledTimes(1);

    // The click ends the tap: the next one is an ordinary tap again.
    expect(press(chip("p2"), "touchstart").defaultPrevented).toBe(false);
    press(chip("p2"), "click");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("guards only the removing press: a new press right after it is left alone", () => {
    const onClick = vi.fn();
    editable.addEventListener("click", onClick);
    press(remove("p1"), "pointerdown");
    const text = editable.childNodes[0];
    expect(text.nodeType).toBe(Node.TEXT_NODE);

    // No time has passed. The next pointerdown is a new press, in the text.
    expect(press(text, "pointerdown").defaultPrevented).toBe(false);
    expect(press(text, "mousedown").defaultPrevented).toBe(false);
    expect(press(text, "click").defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(removeParam).toHaveBeenCalledTimes(1);
  });

  it("keeps guarding the removing press however long it is held", () => {
    press(remove("p1"), "pointerdown");
    vi.advanceTimersByTime(5000);
    expect(press(chip("p2"), "mousedown").defaultPrevented).toBe(true);
    expect(press(chip("p2"), "click").defaultPrevented).toBe(true);
    expect(press(chip("p2"), "mousedown").defaultPrevented).toBe(false);
  });

  describe("touch and pen", () => {
    const touch = (
      target: EventTarget,
      type: string,
      at: { x: number; y: number } = { x: 100, y: 20 },
      pointerType = "touch",
    ) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: at.x,
        clientY: at.y,
      });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      target.dispatchEvent(event);
      return event;
    };

    it("removes on pointerup, not on pointerdown", () => {
      const down = touch(remove("p1"), "pointerdown");
      expect(down.defaultPrevented).toBe(true);
      expect(removeParam).not.toHaveBeenCalled();
      // iOS places the caret from the touch itself.
      expect(press(remove("p1"), "touchstart").defaultPrevented).toBe(true);

      touch(remove("p1"), "pointerup", { x: 103, y: 22 });
      expect(removeParam).toHaveBeenCalledTimes(1);
      expect(removeParam).toHaveBeenCalledWith("p1");

      // The rest of the tap lands on the neighbour and is cancelled.
      expect(press(chip("p2"), "mousedown").defaultPrevented).toBe(true);
      expect(press(chip("p2"), "click").defaultPrevented).toBe(true);
      expect(removeParam).toHaveBeenCalledTimes(1);
    });

    it("works the same for a pen", () => {
      touch(remove("p1"), "pointerdown", undefined, "pen");
      expect(removeParam).not.toHaveBeenCalled();
      touch(remove("p1"), "pointerup", undefined, "pen");
      expect(removeParam).toHaveBeenCalledWith("p1");
    });

    it("removes nothing when the finger travelled more than the slop", () => {
      touch(remove("p1"), "pointerdown", { x: 100, y: 20 });
      touch(remove("p1"), "pointerup", { x: 100, y: 31 });
      expect(removeParam).not.toHaveBeenCalled();
    });

    it("removes nothing when the finger lifts off the ×", () => {
      touch(remove("p1"), "pointerdown");
      touch(chip("p2"), "pointerup");
      expect(removeParam).not.toHaveBeenCalled();
      // A captured touch reports the × as target; the point says otherwise.
      const doc = document as Document & { elementFromPoint?: unknown };
      doc.elementFromPoint = () => chip("p2");
      try {
        touch(remove("p1"), "pointerdown");
        touch(remove("p1"), "pointerup");
        expect(removeParam).not.toHaveBeenCalled();
        doc.elementFromPoint = () => remove("p2");
        touch(remove("p1"), "pointerdown");
        touch(remove("p1"), "pointerup");
        expect(removeParam).not.toHaveBeenCalled();
        doc.elementFromPoint = () => remove("p1");
        touch(remove("p1"), "pointerdown");
        touch(remove("p1"), "pointerup");
        expect(removeParam).toHaveBeenCalledWith("p1");
      } finally {
        Reflect.deleteProperty(doc, "elementFromPoint");
      }
    });

    it("removes nothing when the touch is cancelled (a scroll took it)", () => {
      touch(remove("p1"), "pointerdown");
      touch(remove("p1"), "pointercancel");
      touch(remove("p1"), "pointerup");
      expect(removeParam).not.toHaveBeenCalled();
    });

    it("a pointerup with no press on a × removes nothing", () => {
      touch(remove("p1"), "pointerup");
      touch(chip("p1"), "pointerdown");
      touch(remove("p1"), "pointerup");
      expect(removeParam).not.toHaveBeenCalled();
    });
  });

  it("swallows a click on a × that outlived its pointerdown", () => {
    removeParam.mockImplementation(() => {});
    const onClick = vi.fn();
    editable.addEventListener("click", onClick);
    vi.advanceTimersByTime(5000);
    expect(press(remove("p2"), "click").defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("stops listening once detached", () => {
    detach();
    expect(press(remove("p1"), "pointerdown").defaultPrevented).toBe(false);
    expect(press(remove("p1"), "touchstart").defaultPrevented).toBe(false);
    expect(press(remove("p1"), "click").defaultPrevented).toBe(false);
    expect(removeParam).not.toHaveBeenCalled();
  });
});

describe("AIAutocomplete — showChipRemove", () => {
  let container: HTMLElement;
  let instance: AIAutocomplete;

  const mount = (opts: { showChipRemove?: boolean } = { showChipRemove: true }) => {
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "Shoes for trail running in red",
      completedParams: [param("p1", "Shoes"), param("p2", "trail running"), param("p3", "red")],
      ...opts,
    });
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(RESPONSE),
        } as unknown as Response),
      ),
    );
  });
  afterEach(() => {
    instance.destroy();
    container.remove();
    vi.unstubAllGlobals();
  });

  const input = () => container.querySelector("[data-aia-input]") as HTMLElement;
  const removes = () => input().querySelectorAll<HTMLElement>("[data-aia-chip-remove]");
  const ids = () => instance.getState().completedParams.map((p) => p.id);

  it("draws a × per chip only when the option is on, and follows update()", async () => {
    mount({});
    expect(removes()).toHaveLength(0);
    instance.update({ showChipRemove: true });
    await vi.waitFor(() => expect(removes()).toHaveLength(3));
    instance.update({ showChipRemove: false });
    await vi.waitFor(() => expect(removes()).toHaveLength(0));
  });

  it("draws a × on the chip that empties the search and removes it, with the option off", async () => {
    // Given a report naming "red" as the chip whose removal finds 5 items
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () =>
            Promise.resolve({
              data: {
                ...RESPONSE.data,
                custom_fields: {
                  applied_filters: [],
                  dropped_filters: [],
                  items: { total: 0, matched: [] },
                  blocking_filters: [{ parameter: "goal", value: "red", op: "eq", total: 5 }],
                },
              },
            }),
        } as unknown as Response),
      ),
    );
    mount({});

    // Then only that chip draws a ×, and a press on it removes the chip
    await vi.waitFor(() => expect(removes()).toHaveLength(1));
    expect(removes()[0].getAttribute("data-aia-chip-remove")).toBe("p3");
    expect(press(removes()[0], "pointerdown").defaultPrevented).toBe(true);
    expect(ids()).toEqual(["p1", "p2"]);

    // And the rest of that press is still cancelled after the render that drops the last blocking chip
    await new Promise((resolve) => setTimeout(resolve, 0));
    const neighbour = input().querySelectorAll("strong")[1];
    expect(press(neighbour, "mousedown").defaultPrevented).toBe(true);
    expect(press(neighbour, "click").defaultPrevented).toBe(true);
    expect(instance.getState().editingParam).toBeNull();

    // Then the next press is the editor's own again
    const next = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    neighbour.dispatchEvent(next);
    expect(press(neighbour, "mousedown").defaultPrevented).toBe(false);
  });

  it("removeParam takes out the first chip and its separating space", () => {
    mount();
    expect(instance.removeParam("p1")).toBe(true);
    expect(instance.getState().text).toBe("for trail running in red");
    expect(ids()).toEqual(["p2", "p3"]);
  });

  it("removeParam takes out a middle chip without double-spacing", () => {
    mount();
    expect(instance.removeParam("p2")).toBe(true);
    expect(instance.getState().text).toBe("Shoes for in red");
    expect(ids()).toEqual(["p1", "p3"]);
  });

  it("removeParam takes out the last chip", () => {
    mount();
    expect(instance.removeParam("p3")).toBe(true);
    expect(instance.getState().text).toBe("Shoes for trail running in ");
    expect(ids()).toEqual(["p1", "p2"]);
  });

  it("removeParam matches Backspace at the chip's trailing edge", () => {
    mount();
    instance.removeParam("p2");
    const viaX = instance.getState().text;
    instance.destroy();
    mount();
    instance.removeParamAtCaret("Shoes for trail running".length);
    expect(instance.getState().text).toBe(viaX);
  });

  it("removeParam takes out a chip the server identified in the typed words", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () =>
            Promise.resolve({
              data: {
                raw_query: "boots in red please",
                input: [
                  { parameter: "text", text: "boots in ", state: "completed" },
                  { parameter: "color", text: "red", state: "completed", source: "identified" },
                  { parameter: "text", text: " please", state: "completed" },
                ],
                suggestions: [],
                is_ready: false,
              },
            }),
        } as unknown as Response),
      ),
    );
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      showChipRemove: true,
    });
    instance.setFocused(true);
    instance.handleTextChange("boots in red please");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    const id = instance.getState().identifiedParams[0].id;
    await vi.waitFor(() => expect(removes()).toHaveLength(1));
    expect(removes()[0].dataset.aiaChipRemove).toBe(id);

    expect(instance.removeParam(id)).toBe(true);
    expect(instance.getState().identifiedParams).toEqual([]);
    expect(instance.getState().text).toBe("boots in please");
    expect(instance.removeParam(id)).toBe(false);
  });

  it("a press on an identified date chip's × while its calendar is open removes it and closes the calendar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () =>
            Promise.resolve({
              data: {
                raw_query: "dinner on 12/12/2026 please",
                input: [
                  { parameter: "text", text: "dinner on ", state: "completed" },
                  {
                    parameter: "date",
                    text: "12/12/2026",
                    state: "completed",
                    source: "identified",
                    type: { kind: "date", date_format: "DD/MM/YYYY" },
                  },
                  { parameter: "text", text: " please", state: "completed" },
                ],
                suggestions: [],
                is_ready: false,
              },
            }),
        } as unknown as Response),
      ),
    );
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      showChipRemove: true,
    });
    instance.setFocused(true);
    instance.handleTextChange("dinner on 12/12/2026 please");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(1));
    const id = instance.getState().identifiedParams[0].id;
    expect(instance.startEditingIdentified(id)).toBe(true);
    expect(instance.getState().editingIdentified?.id).toBe(id);
    await vi.waitFor(() => expect(removes()).toHaveLength(1));

    press(removes()[0], "pointerdown");
    expect(instance.getState().editingIdentified).toBeNull();
    expect(instance.getState().identifiedParams).toEqual([]);
    expect(instance.getState().text).toBe("dinner on please");
  });

  it("removes the first of two identified chips with the same words when its × is pressed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () =>
            Promise.resolve({
              data: {
                raw_query: "red shoes and red socks",
                input: [
                  { parameter: "color", text: "red", state: "completed", source: "identified" },
                  { parameter: "text", text: " shoes and ", state: "completed" },
                  { parameter: "color", text: "red", state: "completed", source: "identified" },
                  { parameter: "text", text: " socks", state: "completed" },
                ],
                suggestions: [],
                is_ready: false,
              },
            }),
        } as unknown as Response),
      ),
    );
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      showChipRemove: true,
    });
    instance.setFocused(true);
    instance.handleTextChange("red shoes and red socks");
    await vi.waitFor(() => expect(instance.getState().identifiedParams).toHaveLength(2));
    const [first, second] = instance.getState().identifiedParams.map((p) => p.id);
    await vi.waitFor(() => expect(removes()).toHaveLength(2));
    expect([...removes()].map((x) => x.dataset.aiaChipRemove)).toEqual([first, second]);

    press(removes()[0], "pointerdown");
    expect(instance.getState().identifiedParams.map((p) => p.id)).toEqual([second]);
    expect(instance.getState().text).toBe("shoes and red socks");
  });

  it("removeParam ignores an unknown id", () => {
    mount();
    expect(instance.removeParam("nope")).toBe(false);
    expect(instance.getState().text).toBe("Shoes for trail running in red");
    expect(ids()).toEqual(["p1", "p2", "p3"]);
  });

  it("removeParam closes a re-edit open on another chip, or on the chip itself", () => {
    mount();
    instance.startEditingParam("p1");
    expect(instance.getState().editingParam?.id).toBe("p1");
    expect(instance.removeParam("p3")).toBe(true);
    expect(instance.getState().editingParam).toBeNull();
    expect(ids()).toEqual(["p1", "p2"]);

    instance.startEditingParam("p2");
    expect(instance.removeParam("p2")).toBe(true);
    expect(instance.getState().editingParam).toBeNull();
    expect(instance.getState().text).toBe("Shoes for in ");
    expect(ids()).toEqual(["p1"]);
  });

  it("removeParam locates the chip after the re-edit closed, even when its text was edited", () => {
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "Shoes for trail running in red",
      completedParams: [
        { ...param("p1", "Shoes"), options: [{ text: "Sandals", is_tappable: true, kind: null }] },
        param("p2", "trail running"),
        param("p3", "red"),
      ],
      showChipRemove: true,
    });
    instance.startEditingParam("p1");
    expect(instance.replaceEditingRange("San")).toBe(true);
    // The edit turned p1 into plain text, moved every later chip, and is still open.
    expect(instance.getState().text).toBe("San for trail running in red");
    expect(ids()).toEqual(["p2", "p3"]);
    expect(instance.getState().editingParam?.id).toBe("p1");

    expect(instance.removeParam("p1")).toBe(false);
    expect(instance.getState().editingParam?.id).toBe("p1");
    expect(instance.removeParam("p3")).toBe(true);
    expect(instance.getState().editingParam).toBeNull();
    expect(instance.getState().text).toBe("San for trail running in ");
    expect(ids()).toEqual(["p2"]);
    expect(instance.removeParam("p2")).toBe(true);
    expect(instance.getState().text).toBe("San for in ");
  });

  // One multi_select answer: its values share a group and one joined chip.
  const mountGrouped = () => {
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "Shoes in red, blue for running",
      completedParams: [
        param("p1", "Shoes"),
        { ...param("g1", "red"), group: "g" },
        { ...param("g2", "blue"), group: "g" },
        param("p4", "running"),
      ],
      showChipRemove: true,
    });
  };

  it("removeParam takes any member's id of a joined chip and removes the whole chip", () => {
    mountGrouped();
    instance.startEditingParam("p1");
    expect(instance.removeParam("g2")).toBe(true);
    expect(instance.getState().editingParam).toBeNull();
    expect(instance.getState().text).toBe("Shoes in for running");
    expect(ids()).toEqual(["p1", "p4"]);

    mountGrouped();
    expect(instance.removeParam("g1")).toBe(true);
    expect(ids()).toEqual(["p1", "p4"]);
  });

  it("removeParam that returns false changes nothing: an open re-edit stays open", () => {
    mountGrouped();
    instance.startEditingParam("p1");
    expect(instance.removeParam("nope")).toBe(false);
    expect(instance.getState().editingParam?.id).toBe("p1");

    // A completed param whose text is no longer in the input has no chip.
    const core = instance as unknown as {
      store: { set: (p: { completedParams: CompletedParamState[] }) => void };
    };
    core.store.set({
      completedParams: [...instance.getState().completedParams, param("ghost", "sandals")],
    });
    expect(instance.removeParam("ghost")).toBe(false);
    expect(instance.getState().editingParam?.id).toBe("p1");
    expect(instance.getState().text).toBe("Shoes in red, blue for running");
  });

  it("removeParam shifts filterBase exactly as Backspace at the chip's edge does", () => {
    const run = (removeIt: () => void, filterBase: number) => {
      mount();
      const core = instance as unknown as {
        store: { set: (p: { filterBase: number }) => void; get: () => { filterBase: number } };
      };
      core.store.set({ filterBase });
      removeIt();
      const result = { text: instance.getState().text, filterBase: core.store.get().filterBase };
      instance.destroy();
      return result;
    };
    const edge = "Shoes for trail running".length;
    // Before the chip, inside it, just after it, and at the end of the text.
    for (const base of [3, 12, edge + 1, "Shoes for trail running in red".length]) {
      const viaX = run(() => instance.removeParam("p2"), base);
      const viaBackspace = run(() => instance.removeParamAtCaret(edge), base);
      expect(viaX).toEqual(viaBackspace);
    }
    expect(run(() => instance.removeParam("p2"), edge + 4).filterBase).toBe("Shoes for in ".length);
    mount();
  });

  it("removes the right one of two chips with the same value, by id", () => {
    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "red shoes and red socks",
      completedParams: [param("a", "red"), param("b", "red")],
      showChipRemove: true,
    });
    expect(removes()).toHaveLength(2);
    press(removes()[1], "pointerdown");
    expect(ids()).toEqual(["a"]);
    expect(instance.getState().text).toBe("red shoes and socks");
    instance.destroy();

    instance = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      value: "red shoes and red socks",
      completedParams: [param("a", "red"), param("b", "red")],
      showChipRemove: true,
    });
    expect(instance.removeParam("a")).toBe(true);
    expect(ids()).toEqual(["b"]);
    expect(instance.getState().text).toBe("shoes and red socks");
  });

  it("registers no chip-remove listeners unless the option is on, and follows update()", async () => {
    const add = vi.spyOn(EventTarget.prototype, "addEventListener");
    const drop = vi.spyOn(EventTarget.prototype, "removeEventListener");
    const nonPassiveTouchstart = (spy: typeof add) =>
      spy.mock.calls.filter(
        ([type, , o]) =>
          type === "touchstart" && typeof o === "object" && o !== null && o.passive === false,
      ).length;
    const strayRemove = () => {
      const stray = document.createElement("span");
      stray.setAttribute("data-aia-chip-remove", "p1");
      input().appendChild(stray);
      return stray;
    };
    try {
      mount({});
      expect(nonPassiveTouchstart(add)).toBe(0);
      // With the option off the editor treats a × like any other node.
      const stray = strayRemove();
      expect(press(stray, "pointerdown").defaultPrevented).toBe(false);
      expect(press(stray, "touchstart").defaultPrevented).toBe(false);
      expect(press(stray, "click").defaultPrevented).toBe(false);
      expect(ids()).toEqual(["p1", "p2", "p3"]);
      stray.remove();

      instance.update({ showChipRemove: true });
      await vi.waitFor(() => expect(removes()).toHaveLength(3));
      expect(nonPassiveTouchstart(add)).toBe(1);
      expect(nonPassiveTouchstart(drop)).toBe(0);
      // Re-rendering with the option still on attaches nothing more.
      instance.update({ showChipRemove: true });
      await vi.waitFor(() => expect(removes()).toHaveLength(3));
      expect(nonPassiveTouchstart(add)).toBe(1);

      instance.update({ showChipRemove: false });
      await vi.waitFor(() => expect(removes()).toHaveLength(0));
      expect(nonPassiveTouchstart(drop)).toBe(1);
      const after = strayRemove();
      expect(press(after, "pointerdown").defaultPrevented).toBe(false);
      expect(press(after, "click").defaultPrevented).toBe(false);
      expect(ids()).toEqual(["p1", "p2", "p3"]);
    } finally {
      add.mockRestore();
      drop.mockRestore();
    }
  });

  it("a press on the × removes that chip and never starts re-editing", async () => {
    mount();
    const event = press(removes()[1], "pointerdown");
    expect(event.defaultPrevented).toBe(true);
    expect(ids()).toEqual(["p1", "p3"]);
    await vi.waitFor(() => expect(removes()).toHaveLength(2));
    expect(extractPlainText(input())).toBe("Shoes for in red");
    // The rest of the tap lands on the chip that slid under the finger.
    const neighbour = input().querySelectorAll("strong")[1];
    expect(press(neighbour, "touchstart").defaultPrevented).toBe(true);
    press(neighbour, "click");
    expect(instance.getState().editingParam).toBeNull();
    expect(ids()).toEqual(["p1", "p3"]);
  });

  it("a press on the × while another chip is being re-edited removes it and ends the re-edit", () => {
    mount();
    instance.startEditingParam("p1");
    press(removes()[2], "pointerdown");
    expect(ids()).toEqual(["p1", "p2"]);
    expect(instance.getState().editingParam).toBeNull();
  });
});
