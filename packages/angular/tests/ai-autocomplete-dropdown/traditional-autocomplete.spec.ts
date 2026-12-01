import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

// The Angular dropdown labels the traditional autocomplete suggestion and gates its skip
// button itself, so it needs its own test beside vanilla's and React's.

const TRADITIONAL_AUTOCOMPLETE: Suggestion = {
  parameter: "",
  text: "",
  required: false,
  type: { kind: "traditional_autocomplete" },
  options: [{ text: "chocolate", parameter: "flavor", is_tappable: true, kind: null }],
};
const COLOR: Suggestion = {
  parameter: "color",
  text: "color",
  required: true,
  options: [{ text: "negro", is_tappable: true, kind: null }],
};

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown
    [controller]="controller"
    [language]="language"
  ></ai-autocomplete-dropdown>`,
})
class DropdownHost {
  controller!: AIAutocompleteController;
  language: string | undefined;
}

function renderDropdown(suggestion: Suggestion, language?: string): HTMLElement {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>({
    suggestions: [suggestion],
    activeIndex: -1,
    isOpen: true,
    pills: [suggestion],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
  });
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    skipActivePill: jest.fn(),
  } as unknown as AIAutocompleteController;
  TestBed.configureTestingModule({ imports: [DropdownHost] });
  const fixture: ComponentFixture<DropdownHost> = TestBed.createComponent(DropdownHost);
  fixture.componentInstance.controller = controller;
  fixture.componentInstance.language = language;
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const headerText = (root: HTMLElement) =>
  root.querySelector("[data-aia-pill]")?.textContent?.trim();

describe("<ai-autocomplete-dropdown> — traditional autocomplete suggestion header", () => {
  it("heads traditional autocomplete options with 'Keep typing' and offers no skip", () => {
    const root = renderDropdown(TRADITIONAL_AUTOCOMPLETE);
    expect(headerText(root)).toBe("Keep typing");
    const header = root.querySelector("[data-aia-pill]");
    expect(header?.getAttribute("data-aia-smart-suggestion")).toBe("header");
    expect(header?.querySelector(".aia-smart-suggestion-sparkle svg")).not.toBeNull();
    expect(root.querySelector("[data-aia-skip]")).toBeNull();
  });

  it("still offers skip for an ordinary pill in the same state", () => {
    const root = renderDropdown(COLOR);
    expect(headerText(root)).toBe("color");
    expect(root.querySelector("[data-aia-pill]")?.hasAttribute("data-aia-smart-suggestion")).toBe(
      false,
    );
    expect(root.querySelector("[data-aia-skip]")).not.toBeNull();
  });

  it("draws a question the server marks with the Smart Suggestion look, still skippable", () => {
    const root = renderDropdown({ ...COLOR, text: "Smart Suggestion", smart_suggestion: true });
    const pill = root.querySelector("[data-aia-pill]");
    expect(pill?.getAttribute("data-aia-smart-suggestion")).toBe("");
    expect(pill?.querySelector(".aia-smart-suggestion-text")?.textContent).toBe("Smart Suggestion");
    expect(pill?.querySelector(".aia-smart-suggestion-sparkle svg")).not.toBeNull();
    expect(root.querySelector("[data-aia-skip]")).not.toBeNull();
  });

  it("translates the header with the language input", () => {
    expect(headerText(renderDropdown(TRADITIONAL_AUTOCOMPLETE, "es"))).toBe("Sigue escribiendo");
  });

  it("shows the server's header text when it sends one", () => {
    expect(headerText(renderDropdown({ ...TRADITIONAL_AUTOCOMPLETE, text: "Did you mean" }))).toBe(
      "Did you mean",
    );
  });
});
