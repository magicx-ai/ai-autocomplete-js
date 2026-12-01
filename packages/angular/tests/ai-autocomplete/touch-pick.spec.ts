import { Component, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
  type AutocompleteResponse,
  getCursorOffset,
  plainTextLength,
  type Suggestion,
  setCursorOffset,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

/**
 * Tier 1 on a touch-primary device: a tapped pick puts the keyboard away and
 * keeps it away (the editor is blurred if it was focused, left unfocused if
 * it was not) and the panel stays open on the next question. A pick made from
 * the keyboard keeps focus. `focusInputOnSelect` changes the rule; on desktop
 * the default still focuses the editor.
 *
 * jsdom has no keyboard: "up" is read as "the editor holds focus".
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

const ask = (parameter: string, options: string[]): Suggestion => ({
  parameter,
  text: parameter,
  required: true,
  options: options.map((text) => ({ text, is_tappable: true, kind: null })),
});
const QUESTIONS = [
  ask("colour", ["black", "white"]),
  ask("size", ["small", "large"]),
  ask("fit", ["slim", "loose"]),
  ask("material", ["cotton", "linen"]),
];

function respond(body: unknown): AutocompleteResponse {
  const data = (body as { data: { raw_query: string; completed_params: unknown[] } }).data;
  const next = QUESTIONS[data.completed_params.length];
  return {
    data: { raw_query: data.raw_query, input: [], suggestions: next ? [next] : [] },
    meta: { request_id: "r", request_at: "2026-11-27T00:00:00Z" },
  };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [closeDropdownOnBlur]="closeDropdownOnBlur"
    [focusInputOnSelect]="focusInputOnSelect"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
  closeDropdownOnBlur: boolean | undefined;
  focusInputOnSelect: "auto" | "always" | "never" | undefined;
  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;
}

describe("<ai-autocomplete> — a pick on a touch device", () => {
  let fixture: ComponentFixture<HostComponent>;
  let hostEl: HTMLElement;
  let editor: HTMLElement;
  let touchPrimary = true;
  const realMatchMedia = window.matchMedia;

  const state = () => fixture.componentInstance.ac.controller.getState();

  async function mount(configure?: (host: HostComponent) => void): Promise<void> {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    configure?.(fixture.componentInstance);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    hostEl = fixture.nativeElement as HTMLElement;
    editor = hostEl.querySelector<HTMLElement>('[role="combobox"]') as HTMLElement;
    editor.focus();
    await settle();
    fixture.detectChanges();
    expect(state().isDropdownOpen).toBe(true);
  }

  async function tapOption(text: string): Promise<void> {
    // The rows take no tap while the previous answer's press animation plays.
    await new Promise((r) => setTimeout(r, 200));
    await settle();
    fixture.detectChanges();
    const row = Array.from(hostEl.querySelectorAll<HTMLElement>("[data-aia-option]")).find(
      (el) => el.textContent?.trim() === text,
    );
    if (!row) throw new Error(`no option "${text}"`);
    // A finger's or a mouse's click carries a click count; one with none
    // comes from the keyboard or assistive activation.
    row.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    await settle();
    fixture.detectChanges();
  }

  const answers = () => state().completedParams.map((p) => p.text.toLowerCase());
  const question = () => state().suggestionPills[0]?.parameter;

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
    installFetchStub().setFetchHandler(respond);
  });

  afterEach(() => {
    fixture.destroy();
    window.matchMedia = realMatchMedia;
  });

  it("does not focus the editor across three picks made with the keyboard away", async () => {
    await mount();
    editor.blur();
    await settle();
    expect(state().isDropdownOpen).toBe(true);
    const focus = jest.spyOn(editor, "focus");

    await tapOption("black");
    expect(question()).toBe("size");
    expect(focus).not.toHaveBeenCalled();
    await tapOption("large");
    expect(question()).toBe("fit");
    await tapOption("slim");
    expect(question()).toBe("material");

    expect(answers()).toEqual(["black", "large", "slim"]);
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(editor);
    expect(state().isDropdownOpen).toBe(true);
  });

  it("blurs the editor when the option is tapped with the keyboard up, and keeps the panel", async () => {
    await mount();
    expect(document.activeElement).toBe(editor);

    await tapOption("black");

    expect(question()).toBe("size");
    expect(document.activeElement).not.toBe(editor);
    expect(state().isFocused).toBe(false);
    expect(state().isDropdownOpen).toBe(true);

    const focus = jest.spyOn(editor, "focus");
    await tapOption("large");
    expect(question()).toBe("fit");
    expect(focus).not.toHaveBeenCalled();
    expect(state().isDropdownOpen).toBe(true);
  });

  it("keeps focus and the caret for a pick made from the keyboard (Enter on an option)", async () => {
    await mount();

    // ArrowDown reaches the options only with the caret at the end.
    setCursorOffset(editor, plainTextLength(editor));
    for (const key of ["ArrowDown", "Enter"]) {
      editor.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    await settle();
    fixture.detectChanges();

    expect(answers()).toHaveLength(1);
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
  });

  it("keeps focus for a row activated without a pointer (assistive activation, Enter on the row)", async () => {
    await mount();
    const row = Array.from(hostEl.querySelectorAll<HTMLElement>("[data-aia-option]")).find(
      (el) => el.textContent?.trim() === "black",
    );

    row?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
    await settle();
    fixture.detectChanges();

    expect(answers()).toEqual(["black"]);
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
  });

  it("focuses on the next tap on the field, caret at the end", async () => {
    await mount();
    editor.blur();
    await settle();
    await tapOption("black");
    expect(document.activeElement).not.toBe(editor);

    hostEl.querySelector<HTMLElement>("[data-aia-input-wrapper]")?.click();
    await settle();

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
    expect(state().isDropdownOpen).toBe(true);
  });

  it("still focuses to re-edit a tapped chip", async () => {
    await mount();
    editor.blur();
    await settle();
    await tapOption("black");

    editor.querySelector<HTMLElement>("strong[data-param-id]")?.click();
    await settle();

    expect(document.activeElement).toBe(editor);
    expect(state().editingParam?.text.toLowerCase()).toBe("black");
  });

  it('focusInputOnSelect "always" focuses the editor after a pick, keyboard away or up', async () => {
    await mount((host) => {
      host.focusInputOnSelect = "always";
    });
    editor.blur();
    await settle();

    await tapOption("black");
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);

    await tapOption("large");
    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
  });

  it('focusInputOnSelect "never" on a touch device still puts the keyboard away', async () => {
    await mount((host) => {
      host.focusInputOnSelect = "never";
    });
    expect(document.activeElement).toBe(editor);

    await tapOption("black");

    expect(question()).toBe("size");
    expect(document.activeElement).not.toBe(editor);
    expect(state().isDropdownOpen).toBe(true);

    const focus = jest.spyOn(editor, "focus");
    await tapOption("large");
    expect(question()).toBe("fit");
    expect(focus).not.toHaveBeenCalled();
  });

  it("is unchanged where the pointer hovers: an unfocused pick focuses the editor", async () => {
    touchPrimary = false;
    await mount((host) => {
      host.closeDropdownOnBlur = false;
    });
    editor.blur();
    await settle();

    await tapOption("black");

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
  });

  it("is unchanged where the pointer hovers: a focused pick keeps focus", async () => {
    touchPrimary = false;
    await mount();

    await tapOption("black");

    expect(document.activeElement).toBe(editor);
    expect(getCursorOffset(editor)).toBe(state().text.length);
  });

  it('focusInputOnSelect "never" on a desktop does not focus the editor after an unfocused pick', async () => {
    touchPrimary = false;
    await mount((host) => {
      host.closeDropdownOnBlur = false;
      host.focusInputOnSelect = "never";
    });
    editor.blur();
    await settle();
    const focus = jest.spyOn(editor, "focus");

    await tapOption("black");

    expect(question()).toBe("size");
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(editor);
  });
});
