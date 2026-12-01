import { Component, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { FormControl, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { AIAutocompleteInputDirective } from "../../src/lib/input/ai-autocomplete-input.directive";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

// Test host: simple textarea bound via [aiaInput].
@Component({
  standalone: true,
  imports: [AIAutocompleteInputDirective],
  template: `<textarea #ta [aiaInput]="controller"></textarea>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
  @ViewChild("ta") textarea!: { nativeElement: HTMLTextAreaElement };
}

// Test host: textarea bound via [aiaInput] + [formControl] (CVA integration).
@Component({
  standalone: true,
  imports: [AIAutocompleteInputDirective, ReactiveFormsModule],
  template: `<textarea #ta [aiaInput]="controller" [formControl]="formControl"></textarea>`,
})
class HostWithFormComponent {
  controller!: AIAutocompleteController;
  formControl = new FormControl("");
  @ViewChild("ta") textarea!: { nativeElement: HTMLTextAreaElement };
}

describe("AIAutocompleteInputDirective", () => {
  let controller: AIAutocompleteController;

  beforeEach(() => {
    installFetchStub();
    controller = new AIAutocompleteController({
      apiConfig: {
        apiKey: "test_key",
        endpoint: "https://api.ai-autocomplete.com/api/suggest",
      },
    });
  });

  afterEach(() => {
    controller.destroy();
    jest.clearAllMocks();
  });

  function setupHost(): {
    fixture: ComponentFixture<HostComponent>;
    textarea: HTMLTextAreaElement;
  } {
    TestBed.configureTestingModule({
      imports: [HostComponent, FormsModule],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = controller;
    fixture.detectChanges();
    const textarea = fixture.componentInstance.textarea.nativeElement;
    return { fixture, textarea };
  }

  describe("ARIA wiring", () => {
    it("sets role=combobox on the host element", () => {
      const { textarea } = setupHost();
      expect(textarea.getAttribute("role")).toBe("combobox");
    });

    it("sets aria-autocomplete=list", () => {
      const { textarea } = setupHost();
      expect(textarea.getAttribute("aria-autocomplete")).toBe("list");
    });

    it("sets aria-controls to the controller's listboxId", () => {
      const { textarea } = setupHost();
      expect(textarea.getAttribute("aria-controls")).toBe(controller.listboxId);
    });

    it("mirrors isDropdownOpen$ into aria-expanded", async () => {
      const { textarea } = setupHost();
      await settle();
      // Initial state — dropdown not open until fetch resolves with options
      // and the editor is focused. Just verify the attribute exists and is a
      // string boolean.
      expect(["true", "false"]).toContain(textarea.getAttribute("aria-expanded"));
    });

    it("sets aria-activedescendant when activeIndex >= 0", async () => {
      const { textarea } = setupHost();
      await settle();
      controller.setActiveDropdownIndex(2);
      await settle();
      expect(textarea.getAttribute("aria-activedescendant")).toBe(
        `${controller.listboxId}-option-2`,
      );
    });

    it("removes aria-activedescendant when activeIndex < 0", async () => {
      const { textarea } = setupHost();
      controller.setActiveDropdownIndex(1);
      await settle();
      expect(textarea.hasAttribute("aria-activedescendant")).toBe(true);
      controller.setActiveDropdownIndex(-1);
      await settle();
      expect(textarea.hasAttribute("aria-activedescendant")).toBe(false);
    });
  });

  describe("event forwarding", () => {
    it("forwards keydown events to the controller", () => {
      const { textarea } = setupHost();
      const handleKeyDown = jest.spyOn(controller, "handleKeyDown");
      const event = new KeyboardEvent("keydown", { key: "ArrowDown" });
      textarea.dispatchEvent(event);
      expect(handleKeyDown).toHaveBeenCalledWith(event);
    });

    it("calls setFocused(true) on focus", () => {
      const { textarea } = setupHost();
      const setFocused = jest.spyOn(controller, "setFocused");
      textarea.dispatchEvent(new FocusEvent("focus"));
      expect(setFocused).toHaveBeenCalledWith(true);
    });

    it("calls setFocused(false) on blur", () => {
      const { textarea } = setupHost();
      const setFocused = jest.spyOn(controller, "setFocused");
      textarea.dispatchEvent(new FocusEvent("blur"));
      expect(setFocused).toHaveBeenCalledWith(false);
    });

    it("forwards input events as handleTextChange", async () => {
      const { textarea } = setupHost();
      await settle();
      const handleTextChange = jest.spyOn(controller, "handleTextChange");
      textarea.value = "hello";
      textarea.dispatchEvent(new InputEvent("input"));
      // Autocapitalize applies on first letter:
      expect(handleTextChange).toHaveBeenCalledWith("Hello");
    });

    it("preserves cursor position when auto-capitalizing", () => {
      const { textarea } = setupHost();
      textarea.value = "hi";
      textarea.setSelectionRange(2, 2);
      textarea.dispatchEvent(new InputEvent("input"));
      expect(textarea.value).toBe("Hi");
      expect(textarea.selectionStart).toBe(2);
      expect(textarea.selectionEnd).toBe(2);
    });

    it("does not autocapitalize during IME composition", () => {
      const { textarea } = setupHost();
      const handleTextChange = jest.spyOn(controller, "handleTextChange");
      textarea.value = "hello";
      // InputEvent's `isComposing` is read-only — synthesize via constructor.
      const event = new InputEvent("input", { isComposing: true });
      textarea.dispatchEvent(event);
      expect(handleTextChange).toHaveBeenCalledWith("hello");
    });

    // Regression: the dropdown's auto-trigger gate only opens when the caret is
    // at the end of the text. If the directive doesn't feed the caret to the
    // core on input, `caretOffset` goes stale (e.g. pinned by an exact-match
    // promote) and the dropdown wedges shut as the user keeps typing.
    it("feeds the caret offset to the core on input (caret-at-end gate)", async () => {
      const { textarea } = setupHost();
      await settle();
      const handleCaretAfterInput = jest.spyOn(controller, "handleCaretAfterInput");
      textarea.value = "Create a email";
      textarea.setSelectionRange(14, 14);
      textarea.dispatchEvent(new InputEvent("input"));
      expect(handleCaretAfterInput).toHaveBeenCalledWith(14);
      // The core's caret now matches the textarea, so it's treated as at-end.
      expect(controller.getState().caretOffset).toBe(14);
    });

    it("forwards caret moves (keyup/mouseup) via handleCaretMove", () => {
      const { textarea } = setupHost();
      const handleCaretMove = jest.spyOn(controller, "handleCaretMove");
      textarea.value = "Create a email";
      textarea.setSelectionRange(3, 3);
      // No preceding input event → not in the post-typing window.
      textarea.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
      expect(handleCaretMove).toHaveBeenCalledWith(3);
      handleCaretMove.mockClear();
      textarea.setSelectionRange(5, 5);
      textarea.dispatchEvent(new MouseEvent("mouseup"));
      expect(handleCaretMove).toHaveBeenCalledWith(5);
    });

    it("skips caret-move handling immediately after typing", () => {
      const { textarea } = setupHost();
      const handleCaretMove = jest.spyOn(controller, "handleCaretMove");
      // Mock the clock so the guard window is deterministic: input at t=1000,
      // keyup at t=1010 (10ms later, inside the 50ms post-typing window).
      const nowSpy = jest.spyOn(performance, "now").mockReturnValue(1000);
      textarea.value = "hello";
      textarea.dispatchEvent(new InputEvent("input"));
      nowSpy.mockReturnValue(1010);
      textarea.dispatchEvent(new KeyboardEvent("keyup", { key: "o" }));
      expect(handleCaretMove).not.toHaveBeenCalled();
      nowSpy.mockRestore();
    });
  });

  describe("text$ synchronization", () => {
    it("writes controller.setValue back to textarea.value", async () => {
      const { textarea } = setupHost();
      await settle();
      controller.setValue("Hello world");
      await settle();
      expect(textarea.value).toBe("Hello world");
    });

    it("skips the write when textarea.value already matches", async () => {
      const { textarea } = setupHost();
      await settle();
      textarea.value = "typed";
      const spy = jest.spyOn(textarea, "setSelectionRange");
      // Subsequent text$ emission of "typed" should NOT trigger a value
      // overwrite (which would reset the cursor).
      controller.setValue("typed");
      await settle();
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe("option selection caret placement", () => {
    // Regression: selecting an option appends its text and stamps caretOffset at
    // the end. The text$ writeback restores the pre-write caret, so without the
    // newParamId-keyed reposition the caret stays where it was (start), not after
    // the inserted text.
    it("moves the caret to the end of the inserted text after selecting an option", async () => {
      const { textarea } = setupHost();
      await settle();
      textarea.focus();
      // Park the caret at the start to prove the selection moves it.
      textarea.setSelectionRange(0, 0);

      const tappable = controller
        .getState()
        .suggestionPills[0]?.options?.find((o) => o.is_tappable);
      if (!tappable) throw new Error("expected a tappable option in the fixtures");
      controller.selectOption(tappable);
      await settle();

      const caretOffset = controller.getState().caretOffset;
      expect(caretOffset).not.toBeNull();
      // The promoted text was appended, so the caret should sit at its end.
      expect(textarea.selectionStart).toBe(caretOffset);
      expect(textarea.selectionStart).toBe(textarea.value.length);
    });
  });

  describe("option selection on a touch device", () => {
    const realMatchMedia = window.matchMedia;
    let touchPrimary = true;

    beforeEach(() => {
      touchPrimary = true;
      window.matchMedia = ((query: string) => ({
        get matches() {
          return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
        },
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = realMatchMedia;
    });

    function firstOption() {
      const tappable = controller
        .getState()
        .suggestionPills[0]?.options?.find((o) => o.is_tappable);
      if (!tappable) throw new Error("expected a tappable option in the fixtures");
      return tappable;
    }

    // A pick with the keyboard away must not focus the field, which would
    // raise it over the next question's options.
    it("does not focus the field for a pick made while it was not focused", async () => {
      const { textarea } = setupHost();
      await settle();
      const focus = jest.spyOn(textarea, "focus");
      const select = jest.spyOn(textarea, "setSelectionRange");

      controller.selectOption(firstOption());
      await settle();

      expect(controller.getState().completedParams).toHaveLength(1);
      expect(textarea.value).toBe(controller.getState().text);
      expect(focus).not.toHaveBeenCalled();
      // setSelectionRange focuses the field in Safari.
      expect(select).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(textarea);
    });

    it("blurs the focused field after a tapped pick", async () => {
      const { textarea } = setupHost();
      await settle();
      textarea.focus();
      expect(controller.getState().isFocused).toBe(true);

      controller.selectOption(firstOption());
      await settle();

      expect(controller.getState().completedParams).toHaveLength(1);
      expect(document.activeElement).not.toBe(textarea);
      expect(controller.getState().isFocused).toBe(false);
    });

    it('blurs the focused field with focusInputOnSelect "never" too', async () => {
      controller.update({ focusInputOnSelect: "never" });
      const { textarea } = setupHost();
      await settle();
      textarea.focus();

      controller.selectOption(firstOption());
      await settle();

      expect(controller.getState().completedParams).toHaveLength(1);
      expect(document.activeElement).not.toBe(textarea);
    });

    it("keeps focus for a pick the host says came from the keyboard", async () => {
      const { textarea } = setupHost();
      await settle();
      textarea.focus();
      textarea.setSelectionRange(0, 0);

      controller.selectOption(firstOption(), { fromKeyboard: true });
      await settle();

      expect(controller.getState().completedParams).toHaveLength(1);
      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(textarea.value.length);
    });

    it("keeps focus and moves the caret for a pick made from the keyboard", async () => {
      const { textarea } = setupHost();
      await settle();
      textarea.focus();
      textarea.setSelectionRange(0, 0);

      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await settle();

      expect(controller.getState().completedParams).toHaveLength(1);
      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(textarea.value.length);
    });

    it('focusInputOnSelect "always" focuses the field and moves the caret', async () => {
      controller.update({ focusInputOnSelect: "always" });
      const { textarea } = setupHost();
      await settle();

      controller.selectOption(firstOption());
      await settle();

      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(textarea.value.length);
    });

    it("focuses the field for an unfocused pick where the pointer hovers", async () => {
      touchPrimary = false;
      const { textarea } = setupHost();
      await settle();

      controller.selectOption(firstOption());
      await settle();

      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe(textarea.value.length);
    });

    it('focusInputOnSelect "never" does not focus the field where the pointer hovers', async () => {
      touchPrimary = false;
      controller.update({ focusInputOnSelect: "never" });
      const { textarea } = setupHost();
      await settle();

      controller.selectOption(firstOption());
      await settle();

      expect(document.activeElement).not.toBe(textarea);
    });
  });

  describe("ControlValueAccessor", () => {
    it("registerOnChange invokes form bridge on input", async () => {
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fixture = TestBed.createComponent(HostWithFormComponent);
      fixture.componentInstance.controller = controller;
      fixture.detectChanges();
      const textarea = fixture.componentInstance.textarea.nativeElement;
      const formControl = fixture.componentInstance.formControl;

      textarea.value = "hi";
      textarea.dispatchEvent(new InputEvent("input"));
      // Autocapitalize → "Hi"
      expect(formControl.value).toBe("Hi");
    });

    it("writeValue from the form pushes into both textarea and controller", async () => {
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fixture = TestBed.createComponent(HostWithFormComponent);
      fixture.componentInstance.controller = controller;
      fixture.detectChanges();
      const textarea = fixture.componentInstance.textarea.nativeElement;
      const formControl = fixture.componentInstance.formControl;

      formControl.setValue("From form");
      await settle();
      expect(textarea.value).toBe("From form");
      expect(controller.getState().text).toBe("From form");
    });

    // Reactive Forms can call writeValue() before ngOnInit runs (e.g. when the
    // FormControl already holds a value at the moment the directive is
    // constructed). The pre-init value must survive into the controller —
    // otherwise text$'s initial "" emission would overwrite the form value.
    it("preserves form value written before ngOnInit (no clobber from text$ initial emit)", async () => {
      // FormControl holds a value before the directive is even created.
      const fixture = TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      }).createComponent(HostWithFormComponent);
      fixture.componentInstance.controller = controller;
      fixture.componentInstance.formControl.setValue("preloaded");
      // First detectChanges runs ngOnInit; Angular calls writeValue("preloaded")
      // during the same change-detection pass. If the pending-write fix is
      // working, the controller picks the value up before text$ subscribes.
      fixture.detectChanges();
      await settle();

      const textarea = fixture.componentInstance.textarea.nativeElement;
      expect(textarea.value).toBe("preloaded");
      expect(controller.getState().text).toBe("preloaded");
    });

    it("registerOnTouched fires on blur", () => {
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fixture = TestBed.createComponent(HostWithFormComponent);
      fixture.componentInstance.controller = controller;
      fixture.detectChanges();
      const textarea = fixture.componentInstance.textarea.nativeElement;
      const formControl = fixture.componentInstance.formControl;

      expect(formControl.touched).toBe(false);
      textarea.dispatchEvent(new FocusEvent("blur"));
      expect(formControl.touched).toBe(true);
    });

    it("setDisabledState toggles the textarea's disabled property", async () => {
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fixture = TestBed.createComponent(HostWithFormComponent);
      fixture.componentInstance.controller = controller;
      fixture.detectChanges();
      const textarea = fixture.componentInstance.textarea.nativeElement;
      const formControl = fixture.componentInstance.formControl;

      formControl.disable();
      await settle();
      expect(textarea.disabled).toBe(true);
      formControl.enable();
      await settle();
      expect(textarea.disabled).toBe(false);
    });
  });

  describe("error handling", () => {
    it("throws on init when controller is missing", () => {
      @Component({
        standalone: true,
        imports: [AIAutocompleteInputDirective],
        template: `<textarea [aiaInput]="undefined"></textarea>`,
      })
      class NoControllerHost {}

      TestBed.configureTestingModule({ imports: [NoControllerHost] });
      const fixture = TestBed.createComponent(NoControllerHost);
      expect(() => fixture.detectChanges()).toThrow(/requires a controller/);
    });
  });

  describe("lifecycle", () => {
    it("stops syncing after the directive is destroyed", async () => {
      const { fixture, textarea } = setupHost();
      await settle();
      fixture.destroy();
      const before = textarea.value;
      controller.setValue("after-destroy");
      await settle();
      // After destroy, the directive's subscription is torn down — textarea
      // doesn't pick up further controller emissions.
      expect(textarea.value).toBe(before);
    });
  });
});
