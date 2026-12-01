import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { fitMultiSelectDone, type Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

const suggestion: Suggestion & { options: NonNullable<Suggestion["options"]> } = {
  parameter: "amenity",
  text: "amenities",
  required: true,
  type: { kind: "multi_select" },
  options: ["Pool", "Spa", "Gym", "Hot tub"].map((text) => ({
    text,
    is_tappable: true,
    kind: null,
  })),
};
function state(picked: string[], served: Suggestion = suggestion): AIAutocompleteDropdownState {
  return {
    suggestions: [served],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    formatType: "options",
    multiSelectView: { picked },
  };
}
function makeFakeController() {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(state(["Pool"]));
  const toggleMultiSelectOption = jest.fn();
  const commitMultiSelect = jest.fn();
  const controller = {
    listboxId: "multi-list",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: toggleMultiSelectOption,
    toggleMultiSelectOption,
    commitMultiSelect,
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
  } as unknown as AIAutocompleteController;
  return { controller, dropdown$, toggleMultiSelectOption, commitMultiSelect };
}
@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller"></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
}

jest.mock("@magicx-eng/ai-autocomplete-vanilla", () => ({
  ...jest.requireActual("@magicx-eng/ai-autocomplete-vanilla"),
  fitMultiSelectDone: jest.fn(),
}));

describe("AIAutocompleteDropdownComponent multi_select Done width", () => {
  let fixture: ComponentFixture<HostComponent>;
  afterEach(() => fixture?.destroy());

  it("fits the Done button to the options it renders", () => {
    const fake = makeFakeController();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const done = host.querySelector("[data-aia-multi-done]");
    expect(done).not.toBeNull();
    const fit = fitMultiSelectDone as jest.MockedFunction<typeof fitMultiSelectDone>;
    expect(fit).toHaveBeenCalled();
    const [root, button] = fit.mock.calls[fit.mock.calls.length - 1];
    expect(button).toBe(done);
    expect((root as Element).contains(done)).toBe(true);
  });
});
