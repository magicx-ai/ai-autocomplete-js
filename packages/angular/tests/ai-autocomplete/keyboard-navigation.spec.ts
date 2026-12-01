import { Component, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
  type AutocompleteResponse,
  plainTextLength,
  setCursorOffset,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/**
 * Fixture response with three tappable options stacked in a single-column
 * grid so the navigation logic is fully deterministic in jsdom (no container
 * queries, no flex/grid layout to coerce columns).
 */
const TASK_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
          { text: "insight", is_tappable: true, kind: "insight" },
        ],
      },
    ],
  },
  meta: { request_id: "kbd-test", request_at: "2026-05-27T00:00:00Z" },
};

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [columns]="1"
    [optionsPosition]="optionsPosition"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = {
    apiKey: "test_key",
    endpoint: "https://api.ai-autocomplete.com/api/suggest",
  };
  optionsPosition: "above" | "below" = "below";
  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;
}

describe("Tier 1 keyboard navigation", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let editor: HTMLDivElement;

  /**
   * Place the caret at the END of the editor's plain-text content and focus
   * it. ArrowDown from the input only opens the dropdown when the caret is
   * at the end (the same gating React uses).
   */
  function focusAtEnd(): void {
    editor.focus();
    setCursorOffset(editor, plainTextLength(editor));
  }

  function press(key: string, opts: KeyboardEventInit = {}): void {
    editor.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opts }),
    );
  }

  beforeEach(async () => {
    const stub = installFetchStub();
    stub.setFetchResponse(TASK_RESPONSE);
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const found = fixture.nativeElement.querySelector("[data-aia-input]") as HTMLDivElement | null;
    if (!found) throw new Error("editor element not mounted");
    editor = found;
  });

  afterEach(() => {
    fixture.destroy();
    jest.clearAllMocks();
  });

  describe("ArrowDown (dropdown below)", () => {
    it("opens the dropdown highlighting the first option when caret is at end", () => {
      focusAtEnd();
      press("ArrowDown");
      expect(host.ac.controller.getState().activeIndex).toBe(0);
    });

    it("does NOT open the dropdown when the caret is not at the end", () => {
      // Type some text so the caret is at the end, then move it to the start.
      host.ac.controller.setValue("hello");
      editor.focus();
      setCursorOffset(editor, 0);
      press("ArrowDown");
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });

    it("advances the highlight by one when an option is already highlighted", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowDown"); // index 1
      expect(host.ac.controller.getState().activeIndex).toBe(1);
    });

    it("exits the dropdown back to the input from the last row", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowDown"); // index 1
      press("ArrowDown"); // index 2 (last)
      press("ArrowDown"); // exits
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });
  });

  describe("ArrowUp (dropdown below)", () => {
    it("does NOT open the dropdown from the input (ArrowUp is for dropdown-above)", () => {
      focusAtEnd();
      press("ArrowUp");
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });

    it("moves the highlight up by one when an option is highlighted", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowDown"); // index 1
      press("ArrowDown"); // index 2
      press("ArrowUp"); // index 1
      expect(host.ac.controller.getState().activeIndex).toBe(1);
    });

    it("exits the dropdown back to the input from the top row", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowUp"); // exits
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });
  });

  describe("ArrowUp (dropdown above)", () => {
    beforeEach(async () => {
      host.optionsPosition = "above";
      fixture.detectChanges();
      await settle();
    });

    it("opens the dropdown when caret is at end (ArrowUp owns opening here)", () => {
      focusAtEnd();
      press("ArrowUp");
      // Lands on the option closest to the input — the bottom row's first
      // tappable. With a 1-column grid that's the last index (2).
      expect(host.ac.controller.getState().activeIndex).toBe(2);
    });

    it("ArrowDown from input does NOT open when options sit above", () => {
      focusAtEnd();
      press("ArrowDown");
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });
  });

  describe("modifier + arrow defers to native text navigation", () => {
    for (const modifier of [
      { shiftKey: true, label: "Shift" },
      { metaKey: true, label: "Cmd" },
      { ctrlKey: true, label: "Ctrl" },
      { altKey: true, label: "Alt" },
    ] as const) {
      it(`${modifier.label}+ArrowDown does not change activeIndex`, () => {
        focusAtEnd();
        press("ArrowDown", modifier);
        expect(host.ac.controller.getState().activeIndex).toBe(-1);
      });

      it(`${modifier.label}+ArrowUp does not change activeIndex`, () => {
        focusAtEnd();
        press("ArrowDown"); // open dropdown to index 0
        press("ArrowUp", modifier);
        expect(host.ac.controller.getState().activeIndex).toBe(0);
      });
    }
  });

  describe("Escape", () => {
    it("clears the active dropdown highlight", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("Escape");
      expect(host.ac.controller.getState().activeIndex).toBe(-1);
    });
  });

  describe("Enter", () => {
    it("selects the highlighted option", async () => {
      const selectOption = jest.spyOn(host.ac.controller, "selectOption");
      focusAtEnd();
      press("ArrowDown"); // highlight email (index 0)
      press("Enter");
      await settle();
      expect(selectOption).toHaveBeenCalled();
    });
  });

  describe("Tab", () => {
    it("picks the first option when nothing is highlighted", () => {
      const selectOption = jest.spyOn(host.ac.controller, "selectOption");
      focusAtEnd();
      press("Tab");
      expect(selectOption.mock.calls[0]?.[0]).toMatchObject({ text: "email" });
    });

    it("picks the option highlighted with the arrow keys", () => {
      const selectOption = jest.spyOn(host.ac.controller, "selectOption");
      focusAtEnd();
      press("ArrowDown"); // 0
      press("ArrowDown"); // 1
      press("Tab");
      expect(selectOption.mock.calls[0]?.[0]).toMatchObject({ text: "automation" });
    });

    it("Shift+Tab retreats the highlight without picking", () => {
      const selectOption = jest.spyOn(host.ac.controller, "selectOption");
      focusAtEnd();
      press("ArrowDown"); // 0
      press("ArrowDown"); // 1
      press("Tab", { shiftKey: true }); // back to 0
      expect(host.ac.controller.getState().activeIndex).toBe(0);
      expect(selectOption).not.toHaveBeenCalled();
    });
  });

  describe("ArrowLeft / ArrowRight when an option is highlighted (single column)", () => {
    it("ArrowRight at any index does not move highlight (only one column)", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowRight");
      expect(host.ac.controller.getState().activeIndex).toBe(0);
    });

    it("ArrowLeft at any index does not move highlight (only one column)", () => {
      focusAtEnd();
      press("ArrowDown"); // index 0
      press("ArrowLeft");
      expect(host.ac.controller.getState().activeIndex).toBe(0);
    });

    it("ArrowRight with highlighted option calls preventDefault (no caret move)", () => {
      focusAtEnd();
      press("ArrowDown");
      const event = new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });

    it("ArrowLeft with highlighted option calls preventDefault (no caret move)", () => {
      focusAtEnd();
      press("ArrowDown");
      const event = new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });
  });
});

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="false"
    [columns]="2"
  ></ai-autocomplete>`,
})
class TwoColHostComponent {
  apiConfig = {
    apiKey: "test_key",
    endpoint: "https://api.ai-autocomplete.com/api/suggest",
  };
  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;
}

// Six options so the grid renders two columns: the web layout only splits into
// two columns for exactly five or six options (four or fewer stay one column).
// Row-major fill puts alpha/beta on row 0, gamma/delta on row 1, epsilon/zeta
// on row 2.
const SIX_OPTIONS_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "alpha", is_tappable: true, kind: null },
          { text: "beta", is_tappable: true, kind: null },
          { text: "gamma", is_tappable: true, kind: null },
          { text: "delta", is_tappable: true, kind: null },
          { text: "epsilon", is_tappable: true, kind: null },
          { text: "zeta", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "kbd-2col", request_at: "2026-05-27T00:00:00Z" },
};

describe("Tier 1 keyboard navigation — 2-column grid", () => {
  let fixture: ComponentFixture<TwoColHostComponent>;
  let host: TwoColHostComponent;
  let editor: HTMLDivElement;

  function focusAtEnd(): void {
    editor.focus();
    setCursorOffset(editor, plainTextLength(editor));
  }
  function press(key: string, opts: KeyboardEventInit = {}): void {
    editor.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opts }),
    );
  }

  beforeEach(async () => {
    const stub = installFetchStub();
    stub.setFetchResponse(SIX_OPTIONS_RESPONSE);
    TestBed.configureTestingModule({ imports: [TwoColHostComponent] });
    fixture = TestBed.createComponent(TwoColHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const found = fixture.nativeElement.querySelector("[data-aia-input]") as HTMLDivElement | null;
    if (!found) throw new Error("editor element not mounted");
    editor = found;
    // The two-column layout is a measured upgrade (planOptionsGrid proves the
    // rows fit on one line), and jsdom measures every row at 0 — so apply the
    // upgrade's template by hand. The keyboard controller reads the real track
    // count off the computed style either way, which is what's under test.
    const grid = fixture.nativeElement.querySelector(".aia-grid") as HTMLElement | null;
    if (!grid) throw new Error("options grid not rendered");
    grid.style.gridTemplateColumns = "minmax(0,1fr) minmax(0,1fr)";
  });

  afterEach(() => {
    fixture.destroy();
    jest.clearAllMocks();
  });

  it("ArrowRight from column 0 moves to column 1 in the same row", () => {
    focusAtEnd();
    press("ArrowDown"); // open dropdown, highlight index 0 (col 0, row 0)
    expect(host.ac.controller.getState().activeIndex).toBe(0);
    press("ArrowRight");
    expect(host.ac.controller.getState().activeIndex).toBe(1);
  });

  it("ArrowRight from the rightmost column stays put", () => {
    focusAtEnd();
    press("ArrowDown");
    press("ArrowRight"); // 0 → 1 (rightmost)
    press("ArrowRight"); // no-op
    expect(host.ac.controller.getState().activeIndex).toBe(1);
  });

  it("ArrowLeft from column 1 moves to column 0 in the same row", () => {
    focusAtEnd();
    press("ArrowDown");
    press("ArrowRight"); // 0 → 1
    press("ArrowLeft"); // 1 → 0
    expect(host.ac.controller.getState().activeIndex).toBe(0);
  });

  it("ArrowLeft from the leftmost column stays put", () => {
    focusAtEnd();
    press("ArrowDown"); // index 0 (col 0)
    press("ArrowLeft"); // no-op
    expect(host.ac.controller.getState().activeIndex).toBe(0);
  });
});
