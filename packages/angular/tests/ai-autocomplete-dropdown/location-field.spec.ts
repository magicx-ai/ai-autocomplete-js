import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { LocationView } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

const PLACES = [
  { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
  { id: "p-seaside", name: "Seaside", secondary: "OR, USA" },
];
const idle: LocationView = { query: "", places: [], status: "idle", highlighted: -1 };

/**
 * As the controller hands it over: the location suggestion has no options,
 * and the field is drawn from `locationView`.
 */
function state(overrides: Partial<AIAutocompleteDropdownState> = {}): AIAutocompleteDropdownState {
  return {
    suggestions: [{ parameter: "destination", text: "destination", required: true, options: [] }],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    formatType: "location",
    locationView: idle,
    isFocused: false,
    ...overrides,
  };
}

function makeFakeController(initial: AIAutocompleteDropdownState) {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(initial);
  const fns = {
    setLocationQuery: jest.fn(),
    moveLocationHighlight: jest.fn(),
    commitLocation: jest.fn(),
    setLocationFieldFocused: jest.fn(),
  };
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    ...fns,
  } as unknown as AIAutocompleteController;
  return { controller, dropdown$, ...fns };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller"></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
}

describe("AIAutocompleteDropdownComponent — location field", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;
  let fake: ReturnType<typeof makeFakeController>;

  function render(initial: AIAutocompleteDropdownState) {
    fake = makeFakeController(initial);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.controller = fake.controller;
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    return fake;
  }

  const field = () => host.querySelector("[data-aia-location-input]") as HTMLInputElement;
  const key = (k: string) =>
    field().dispatchEvent(
      new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
    );

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders the search field instead of the options grid, and stays up with no options", () => {
    render(state());
    expect(field()).not.toBeNull();
    expect(field().getAttribute("placeholder")).toBe("Say a location");
    expect(host.querySelector("aia-suggestion-item")).toBeNull();
    expect(host.querySelector(".magicx-aia-dropdown-visible")).not.toBeNull();
  });

  it("reports typing, lists the places found, and answers with Enter or a tap", () => {
    render(state());
    field().value = "sea";
    field().dispatchEvent(new Event("input"));
    expect(fake.setLocationQuery).toHaveBeenCalledWith("sea");

    fake.dropdown$.next(
      state({ locationView: { query: "sea", places: PLACES, status: "done", highlighted: 0 } }),
    );
    fixture.detectChanges();
    const rows = host.querySelectorAll("[data-aia-location-row]");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Seattle");
    expect(rows[0].classList.contains("magicx-aia-location-row--highlighted")).toBe(true);
    expect(field().getAttribute("aria-activedescendant")).toBe(rows[0].id);

    key("ArrowDown");
    expect(fake.moveLocationHighlight).toHaveBeenCalledWith(1);
    key("Enter");
    expect(fake.commitLocation).toHaveBeenCalledWith(undefined);

    (rows[1] as HTMLElement).click();
    expect(fake.commitLocation).toHaveBeenCalledWith(1);
  });

  it("says Enter will use the typed text when nothing was found", () => {
    render(state({ locationView: { query: "zzz", places: [], status: "done", highlighted: -1 } }));
    const note = host.querySelector("[data-aia-location-note]");
    expect(note?.textContent).toContain("No places found");
    expect(note?.textContent).toContain("Press Enter to use what you typed");
  });

  it("leaves the caret in the input when it opens, until the user clicks into it", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(input);
    expect(fake.setLocationFieldFocused).not.toHaveBeenCalled();
  });

  it("takes focus on a re-edit, and hands it back on Escape", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
    expect(fake.setLocationFieldFocused).toHaveBeenCalledWith(true);

    key("Escape");
    expect(document.activeElement).toBe(input);
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(false);
  });

  it("hands focus back on Escape after the field was reached by Tab, not a click", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true }));
    await Promise.resolve();
    // Tab: focus moves with no mousedown first.
    field().focus();
    expect(document.activeElement).toBe(field());
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(true);

    key("Escape");
    expect(document.activeElement).toBe(input);
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(false);
  });

  it("takes focus on a re-edit that starts after the field was declined", async () => {
    // Regression: with two location questions in a row the field never goes
    // away, so an Escape on the first one left it declined, and tapping the
    // answer to edit it again did not move focus into the field.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true }));
    await Promise.resolve();
    field().focus();
    key("Escape");
    expect(document.activeElement).toBe(input);

    fake.dropdown$.next(state({ isFocused: true, isReediting: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
  });

  it("keeps focus in the input after an answer, through the press window", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const done: LocationView = { query: "sea", places: PLACES, status: "done", highlighted: 0 };
    render(state({ isFocused: true, isReediting: true, locationView: done }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());

    key("Enter");
    expect(document.activeElement).toBe(input);
    // The answered field is still drawn during the press window; it must not
    // take focus back (regression: it did, then vanished with it).
    fake.dropdown$.next(
      state({ isFocused: true, isReediting: true, locationView: done, inSelectionAnimation: true }),
    );
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement).toBe(input);
  });

  it("doesn't take focus while the widget doesn't have it", async () => {
    render(state({ isFocused: false }));
    await Promise.resolve();
    expect(document.activeElement).not.toBe(field());
  });

  it("takes no answer during the press window", () => {
    render(
      state({
        inSelectionAnimation: true,
        locationView: { query: "sea", places: PLACES, status: "done", highlighted: 0 },
      }),
    );
    key("Enter");
    expect(fake.commitLocation).not.toHaveBeenCalled();
  });

  it("holds the field back while loading and shows the fallback skeleton instead", () => {
    render(state({ isLoading: true }));
    expect(field()).toBeNull();
    expect(host.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("leaves Tab to the browser, so the keyboard can move on past the field", async () => {
    // Regression: Tab was cancelled and sent focus back to the input, whose
    // next tab stop is the field again — a keyboard trap.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    field().dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
  });

  it("hands focus back and releases its claim when it goes away while focused", async () => {
    // Regression: withheld while loading (a skip that fetches, say), the
    // field was destroyed with focus in it — focus fell to the body while the
    // core still counted the widget as focused.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
    fake.dropdown$.next(state({ isFocused: true, isReediting: true, isLoading: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(false);
  });

  it("claims the widget's focus for a press on the field's icon, not only its input", () => {
    render(state());
    const icon = host.querySelector("[data-aia-location] label svg") as SVGElement;
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    icon.dispatchEvent(press);
    expect(fake.setLocationFieldFocused).toHaveBeenCalledWith(true);
    expect(press.defaultPrevented).toBe(false);
  });

  it("releases its focus claim, and stops retrying, when focus() is refused", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const spy = jest.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(() => {});
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(false);
    const calls = fake.setLocationFieldFocused.mock.calls.length;
    fake.dropdown$.next(state({ isFocused: true, isReediting: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(fake.setLocationFieldFocused.mock.calls.length).toBe(calls);
    spy.mockRestore();
  });

  it("hands focus back when the panel closes with focus still in the field", async () => {
    // Regression: skipping the location pill closed the panel, which keeps
    // drawing its last content to fade out — focus stayed in a field nobody
    // could see, and typing went into it.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
    fake.dropdown$.next(state({ isFocused: false, isOpen: false }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(input);
    expect(fake.setLocationFieldFocused).toHaveBeenLastCalledWith(false);
  });

  it("lets the user click back into the input without the field taking focus back", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    render(state({ isFocused: true, isReediting: true }));
    await Promise.resolve();
    expect(document.activeElement).toBe(field());
    input.focus();
    fake.dropdown$.next(state({ isFocused: false }));
    fixture.detectChanges();
    fake.dropdown$.next(state({ isFocused: true, isReediting: true }));
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 10));
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement).toBe(input);
  });

  it("does not render a field for an ordinary suggestion", () => {
    render(state({ formatType: "options", locationView: null }));
    expect(field()).toBeNull();
  });
});
