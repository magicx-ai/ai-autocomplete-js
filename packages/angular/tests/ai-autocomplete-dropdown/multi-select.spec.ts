import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { Suggestion } from "@magicx-eng/ai-autocomplete-vanilla";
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

describe("AIAutocompleteDropdownComponent multi_select", () => {
  let fixture: ComponentFixture<HostComponent>;
  afterEach(() => fixture?.destroy());

  it("shows checkbox picks, toggles rows, and calls commitMultiSelect only with Done", () => {
    const fake = makeFakeController();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const list = host.querySelector('[role="listbox"]');
    expect(list?.getAttribute("aria-multiselectable")).toBe("true");
    const rows = Array.from(list?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    expect(rows).toHaveLength(4);
    rows.forEach((row, index) => {
      expect(row.getAttribute("aria-selected")).toBe(index === 0 ? "true" : "false");
      const checkbox = row.querySelector(
        '[role="checkbox"], input[type="checkbox"], [class*="checkbox"]',
      );
      expect(checkbox).not.toBeNull();
      expect(checkbox?.closest("[hidden]")).toBeNull();
      if (checkbox) {
        expect(getComputedStyle(checkbox).display).not.toBe("none");
        expect(getComputedStyle(checkbox).visibility).not.toBe("hidden");
      }
    });
    rows[0].click();
    expect(fake.toggleMultiSelectOption).toHaveBeenCalledWith(suggestion.options[0]);
    expect(fake.commitMultiSelect).not.toHaveBeenCalled();
    fake.dropdown$.next(state([]));
    fixture.detectChanges();
    expect(host.querySelector('[role="option"]')?.getAttribute("aria-selected")).toBe("false");
    const done = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Done",
    );
    expect(done).toBeDefined();
    expect(done?.disabled).toBe(false);
    done?.parentElement?.click();
    expect(fake.commitMultiSelect).not.toHaveBeenCalled();
    done?.click();
    expect(fake.commitMultiSelect).toHaveBeenCalledTimes(1);
  });

  it("keeps Done mounted and disabled while the next step loads", () => {
    const fake = makeFakeController();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const find = () => host.querySelector<HTMLButtonElement>("[data-aia-multi-done]");
    const done = find();
    expect(done?.disabled).toBe(false);

    fake.dropdown$.next({ ...state(["Pool"]), isLoading: true });
    fixture.detectChanges();
    expect(find()).toBe(done);
    expect(done?.disabled).toBe(true);
    done?.click();
    expect(fake.commitMultiSelect).not.toHaveBeenCalled();

    fake.dropdown$.next(state(["Pool"]));
    fixture.detectChanges();
    expect(find()).toBe(done);
    expect(done?.disabled).toBe(false);
  });

  it("draws no checkbox on a row that cannot be picked", () => {
    const fake = makeFakeController();
    fake.dropdown$.next(
      state([], {
        ...suggestion,
        options: [
          ...suggestion.options,
          { text: "or type something else...", is_tappable: false, kind: null },
        ],
      }),
    );
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const rows = Array.from(host.querySelectorAll<HTMLElement>("[data-aia-option]"));
    expect(rows).toHaveLength(5);
    for (const row of rows.slice(0, 4)) {
      expect(row.querySelector(".aia-checkbox")).not.toBeNull();
    }
    expect(rows[4].textContent).toContain("or type something else");
    expect(rows[4].querySelector(".aia-checkbox")).toBeNull();
    expect(rows[4].getAttribute("aria-selected")).toBe("false");
  });

  it("tells a tap on the checkbox from a tap on the rest of the row", () => {
    const fake = makeFakeController();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    // jsdom lays nothing out, so give the row and its checkbox real boxes.
    const rect = (left: number, right: number) =>
      ({ left, right, top: 0, bottom: 40, width: right - left, height: 40 }) as DOMRect;
    const row = host.querySelectorAll<HTMLElement>('[role="option"]')[1];
    row.getBoundingClientRect = () => rect(0, 400);
    const checkbox = row.querySelector<HTMLElement>(".aia-checkbox");
    expect(checkbox).not.toBeNull();
    if (checkbox) checkbox.getBoundingClientRect = () => rect(16, 34);

    row.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 25, detail: 1 }));
    expect(fake.toggleMultiSelectOption).toHaveBeenLastCalledWith(suggestion.options[1]);
    row.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 200, detail: 1 }));
    expect(fake.toggleMultiSelectOption).toHaveBeenLastCalledWith(suggestion.options[1], {
      commit: true,
    });
  });
});
