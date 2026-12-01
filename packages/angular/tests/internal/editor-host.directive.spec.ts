import { Component, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { AIAutocompleteEditorHostDirective } from "../../src/lib/internal/editor-host/editor-host.directive";
import { installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

@Component({
  standalone: true,
  imports: [AIAutocompleteEditorHostDirective],
  template: `<div
    #editor
    [aiaEditorHost]="controller"
    [autoFocus]="false"
    [showChipIcons]="showChipIcons"
    [showChipImages]="showChipImages"
    [showChipRemove]="showChipRemove"
  ></div>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
  showChipIcons = true;
  showChipImages = true;
  showChipRemove = false;
  @ViewChild("editor") editor!: { nativeElement: HTMLDivElement };
}

/**
 * jsdom doesn't ship a real `InputEvent` subclass that exposes `inputType` and
 * `data`. Build a plain Event and assign the fields directly — mirrors the
 * trick the React tests use.
 */
function makeBeforeInputEvent(
  inputType: string,
  data: string | null = null,
): Event & { inputType: string; data: string | null } {
  const event = new Event("beforeinput", { bubbles: true, cancelable: true }) as Event & {
    inputType: string;
    data: string | null;
  };
  event.inputType = inputType;
  event.data = data;
  return event;
}

describe("AIAutocompleteEditorHostDirective", () => {
  let fixture: ComponentFixture<HostComponent>;
  let editor: HTMLDivElement;
  let controller: AIAutocompleteController;

  beforeEach(async () => {
    installFetchStub();
    controller = new AIAutocompleteController({
      apiConfig: {
        apiKey: "test_key",
        endpoint: "https://api.ai-autocomplete.com/api/suggest",
      },
    });
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = controller;
    fixture.detectChanges();
    editor = fixture.componentInstance.editor.nativeElement;
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    controller.destroy();
    jest.clearAllMocks();
  });

  describe("paste", () => {
    it("strips newlines from pasted text and pushes through handleTextChange", async () => {
      const handleTextChange = jest.spyOn(controller, "handleTextChange");

      // Place the caret inside the editor so the paste handler has somewhere
      // to insert into.
      editor.focus();
      const range = document.createRange();
      range.setStart(editor, 0);
      range.setEnd(editor, 0);
      const sel = document.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);

      const clipboardData = {
        getData: (_type: string) => "line one\nline two",
      } as unknown as DataTransfer;
      const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
      Object.defineProperty(event, "clipboardData", { value: clipboardData });
      editor.dispatchEvent(event);

      expect(handleTextChange).toHaveBeenCalled();
      const value = handleTextChange.mock.calls[0]?.[0] ?? "";
      expect(value).not.toContain("\n");
      // fireInput also capitalizes the first character ("Line one line two").
      expect(value.toLowerCase()).toContain("line one line two");
    });
  });

  describe("IME composition", () => {
    function composingInput(text: string): void {
      editor.textContent = text;
      const event = new Event("input", { bubbles: true }) as Event & { isComposing: boolean };
      event.isComposing = true;
      editor.dispatchEvent(event);
    }

    it("previews the composing text and sends the committed text at compositionend", () => {
      const handleCompositionText = jest.spyOn(controller, "handleCompositionText");
      const handleTextChange = jest.spyOn(controller, "handleTextChange");

      editor.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      composingInput("인");
      composingInput("읺");

      expect(handleCompositionText.mock.calls).toEqual([["인"], ["읺"]]);
      expect(handleTextChange).not.toHaveBeenCalled();

      editor.textContent = "읺";
      editor.dispatchEvent(new CompositionEvent("compositionend", { data: "읺", bubbles: true }));
      expect(handleTextChange.mock.calls).toEqual([["읺"]]);
      expect(handleCompositionText).toHaveBeenCalledTimes(2);
    });
  });

  describe("beforeinput", () => {
    it("cancels insertParagraph (no newlines allowed in the editor)", () => {
      const replaceSpy = jest.spyOn(controller, "replaceEditingRange");
      const event = makeBeforeInputEvent("insertParagraph");
      editor.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it("forwards insertText to replaceEditingRange and preventDefaults when handled", () => {
      jest.spyOn(controller, "replaceEditingRange").mockReturnValue(true);
      const event = makeBeforeInputEvent("insertText", "x");
      editor.dispatchEvent(event);
      expect(controller.replaceEditingRange).toHaveBeenCalledWith("x");
      expect(event.defaultPrevented).toBe(true);
    });

    it("forwards delete* to replaceEditingRange with empty string", () => {
      jest.spyOn(controller, "replaceEditingRange").mockReturnValue(true);
      const event = makeBeforeInputEvent("deleteContentBackward");
      editor.dispatchEvent(event);
      expect(controller.replaceEditingRange).toHaveBeenCalledWith("");
    });

    it("leaves the event uncancelled when replaceEditingRange returns false (not in re-edit mode)", () => {
      jest.spyOn(controller, "replaceEditingRange").mockReturnValue(false);
      const event = makeBeforeInputEvent("insertText", "y");
      editor.dispatchEvent(event);
      expect(controller.replaceEditingRange).toHaveBeenCalledWith("y");
      expect(event.defaultPrevented).toBe(false);
    });
  });

  /**
   * Regression: Cmd+A collapsed onto the first chip instead of selecting the
   * input. A select-all range anchors at its deepest start position — the text
   * node inside the leading `<strong>` when the input begins with a chip — so
   * the handler read it as "the caret landed in a chip", started re-edit, and
   * the re-edit caret park wiped the selection.
   */
  describe("chip icons", () => {
    it("hides the chip's icon when showChipIcons is false and restores it on toggle", async () => {
      controller.setCompletedParams([
        {
          id: "p1",
          placeholder: "",
          parameter: "goal",
          text: "Grow revenue",
          kind: null,
          suggestionParameter: "goal",
          suggestionPlaceholder: "goal",
          options: [],
          icon: "trending",
          icon_svg:
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M2 12h20" /></svg>',
        },
      ]);
      controller.setValue("Grow revenue next quarter");
      await settle();
      expect(editor.querySelector("strong .magicx-aia-segment-icon svg")).not.toBeNull();

      fixture.componentInstance.showChipIcons = false;
      fixture.detectChanges();
      expect(editor.querySelector("strong .magicx-aia-segment-icon")).toBeNull();
      expect(editor.querySelector("strong")?.textContent).toBe("Grow revenue");

      fixture.componentInstance.showChipIcons = true;
      fixture.detectChanges();
      expect(editor.querySelector("strong .magicx-aia-segment-icon svg")).not.toBeNull();
    });
  });

  describe("chip remove ×", () => {
    const chip = (id: string, text: string) => ({
      id,
      placeholder: "",
      parameter: "category",
      text,
      kind: null,
      suggestionParameter: "category",
      suggestionPlaceholder: "category",
      options: [],
    });
    const removes = () => editor.querySelectorAll<HTMLElement>("[data-aia-chip-remove]");

    beforeEach(async () => {
      controller.setCompletedParams([chip("p1", "dresses"), chip("p2", "black")]);
      controller.setValue("dresses in black");
      await settle();
    });

    it("draws a × on each chip only while showChipRemove is on", () => {
      expect(removes()).toHaveLength(0);

      fixture.componentInstance.showChipRemove = true;
      fixture.detectChanges();
      expect(removes()).toHaveLength(2);
      expect(removes()[0].getAttribute("aria-hidden")).toBe("true");
      expect(removes()[0].hasAttribute("role")).toBe(false);
      expect(removes()[0].getAttribute("contenteditable")).toBe("false");

      fixture.componentInstance.showChipRemove = false;
      fixture.detectChanges();
      expect(removes()).toHaveLength(0);
    });

    it("listens for the × only while showChipRemove is on", () => {
      // A stray "×" tells whether the editor's chip-remove listeners are there.
      const pressed = () => {
        const stray = document.createElement("span");
        stray.setAttribute("data-aia-chip-remove", "nobody");
        editor.appendChild(stray);
        const events = ["pointerdown", "touchstart", "mousedown", "click"].map(
          (type) => new MouseEvent(type, { bubbles: true, cancelable: true }),
        );
        for (const event of events) stray.dispatchEvent(event);
        stray.remove();
        return events.map((event) => event.defaultPrevented);
      };
      expect(pressed()).toEqual([false, false, false, false]);

      fixture.componentInstance.showChipRemove = true;
      fixture.detectChanges();
      expect(pressed()).toEqual([true, true, true, true]);

      fixture.componentInstance.showChipRemove = false;
      fixture.detectChanges();
      expect(pressed()).toEqual([false, false, false, false]);
    });

    it("removes the pressed chip and cancels the rest of the tap on its neighbour", async () => {
      fixture.componentInstance.showChipRemove = true;
      fixture.detectChanges();

      const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      removes()[0].dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      await settle();
      expect(controller.getState().completedParams.map((p) => p.id)).toEqual(["p2"]);
      expect(controller.getState().text).toBe("in black");
      expect(removes()).toHaveLength(1);

      const neighbour = editor.querySelector("strong") as HTMLElement;
      const touch = new Event("touchstart", { bubbles: true, cancelable: true });
      neighbour.dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
      neighbour.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      await settle();
      expect(controller.getState().editingParam).toBeNull();
    });

    it("draws a × on the chip that empties the search, with showChipRemove off, and its press removes the chip", async () => {
      // Given a report naming "black" as the chip whose removal finds 5 items
      const stub = installFetchStub();
      stub.setFetchResponse({
        ...MOCK_INITIAL_RESPONSE,
        data: {
          ...MOCK_INITIAL_RESPONSE.data,
          custom_fields: {
            applied_filters: [],
            dropped_filters: [],
            items: { total: 0, matched: [] },
            blocking_filters: [{ parameter: "category", value: "black", op: "eq", total: 5 }],
          },
        },
      });
      controller.setValue("dresses in black ");
      for (let i = 0; i < 20 && removes().length === 0; i++) {
        await new Promise((r) => setTimeout(r, 50));
        fixture.detectChanges();
      }

      // Then only that chip draws a ×, and a press on it removes the chip
      expect(removes()).toHaveLength(1);
      expect(removes()[0].getAttribute("data-aia-chip-remove")).toBe("p2");
      const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      removes()[0].dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      await settle();
      expect(controller.getState().completedParams.map((p) => p.id)).toEqual(["p1"]);
    });

    it("stops listening once destroyed", () => {
      fixture.componentInstance.showChipRemove = true;
      fixture.detectChanges();
      const remove = removes()[0];
      const el = editor;
      fixture.destroy();
      const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      el.appendChild(remove);
      remove.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(false);
    });
  });

  describe("chip pictures", () => {
    it("draws the picture in place of the icon, and the icon once showChipImages is false", async () => {
      controller.setCompletedParams([
        {
          id: "p1",
          placeholder: "",
          parameter: "category",
          text: "dresses",
          kind: null,
          suggestionParameter: "category",
          suggestionPlaceholder: "category",
          options: [],
          icon: "shirt",
          icon_svg:
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M2 12h20" /></svg>',
          image_url: "https://cdn.example/dress.jpg",
        },
      ]);
      controller.setValue("dresses in black");
      await settle();
      expect(
        editor
          .querySelector<HTMLElement>("strong .magicx-aia-segment-image")
          ?.style.getPropertyValue("--aia-chip-image"),
      ).toBe('url("https://cdn.example/dress.jpg")');
      expect(editor.querySelector("strong .magicx-aia-segment-icon")).toBeNull();
      expect(editor.querySelector("strong")?.textContent).toBe("dresses");

      fixture.componentInstance.showChipImages = false;
      fixture.detectChanges();
      expect(editor.querySelector("strong .magicx-aia-segment-image")).toBeNull();
      expect(editor.querySelector("strong .magicx-aia-segment-icon svg")).not.toBeNull();

      fixture.componentInstance.showChipImages = true;
      fixture.detectChanges();
      expect(editor.querySelector("strong .magicx-aia-segment-image")).not.toBeNull();
    });
  });

  describe("selectionchange", () => {
    let chipText: Node;

    beforeEach(() => {
      const strong = document.createElement("strong");
      strong.dataset["seg"] = "completed";
      strong.dataset["paramId"] = "p1";
      strong.textContent = "Grow revenue";
      editor.appendChild(strong);
      editor.appendChild(document.createTextNode(" next quarter"));
      chipText = strong.firstChild as Node;
    });

    it("does not start re-edit for a select-all range anchored in the leading chip", () => {
      const startSpy = jest.spyOn(controller, "startEditingParam");
      const sel = document.getSelection();
      sel?.removeAllRanges();
      sel?.setBaseAndExtent(chipText, 0, editor, editor.childNodes.length);
      document.dispatchEvent(new Event("selectionchange"));

      expect(startSpy).not.toHaveBeenCalled();
      expect(document.getSelection()?.isCollapsed).toBe(false);
    });

    it("still starts re-edit when a collapsed caret lands inside the chip", () => {
      const startSpy = jest.spyOn(controller, "startEditingParam");
      const sel = document.getSelection();
      sel?.removeAllRanges();
      const range = document.createRange();
      range.setStart(chipText, 2);
      range.collapse(true);
      sel?.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));

      expect(startSpy).toHaveBeenCalledWith("p1");
    });
  });
  /**
   * Regression: on mobile, tapping a completed param started re-edit on the
   * LAST param. iOS parks the focusing tap's caret at the end of the text —
   * inside the last chip when the input ends with one — and selectionchange
   * read that as "the caret entered the chip". Taps now go through a click
   * listener keyed on the element actually hit, which overrides the caret.
   */
  describe("tapping a completed param", () => {
    let first: HTMLElement;
    let last: HTMLElement;

    const chip = (id: string, text: string): HTMLElement => {
      const strong = document.createElement("strong");
      strong.dataset["seg"] = "completed";
      strong.dataset["paramId"] = id;
      strong.textContent = text;
      return strong;
    };

    const placeCaret = (node: Node, offset: number): void => {
      const sel = document.getSelection();
      sel?.removeAllRanges();
      const range = document.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      sel?.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    };

    beforeEach(() => {
      first = chip("p1", "Shoes");
      last = chip("p2", "trail running");
      editor.appendChild(first);
      editor.appendChild(document.createTextNode(" for "));
      editor.appendChild(last);
    });

    it("starts re-edit on the tapped chip, wherever the caret ended up", () => {
      const startSpy = jest.spyOn(controller, "startEditingParam");
      placeCaret(last.firstChild as Node, "trail running".length);
      startSpy.mockClear();
      first.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(startSpy).toHaveBeenCalledTimes(1);
      expect(startSpy).toHaveBeenCalledWith("p1");
    });

    it("ignores taps on plain text", () => {
      const startSpy = jest.spyOn(controller, "startEditingParam");
      editor.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(startSpy).not.toHaveBeenCalled();
    });

    it("ignores a drag-select that ends on a chip", () => {
      const startSpy = jest.spyOn(controller, "startEditingParam");
      document
        .getSelection()
        ?.setBaseAndExtent(first.firstChild as Node, 1, last.firstChild as Node, 3);
      startSpy.mockClear();
      last.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(startSpy).not.toHaveBeenCalled();
    });
  });
});
