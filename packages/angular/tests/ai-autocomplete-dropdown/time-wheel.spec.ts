import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { TIME_WHEEL_ROW_HEIGHT } from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteDropdownComponent } from "../../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../../src/lib/shared/types";

const at = (h: number, m = 0) => h * 60 + m;

/**
 * As the controller hands it over: the time suggestion's own options are
 * already gone (the core empties them), and the wheel is drawn from `timeView`.
 */
function state(overrides: Partial<AIAutocompleteDropdownState> = {}): AIAutocompleteDropdownState {
  return {
    suggestions: [{ parameter: "pickup_time", text: "pickup time", required: true, options: [] }],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    formatType: "time",
    timeView: { minutes: at(19, 30), touched: false },
    ...overrides,
  };
}

function makeFakeController(initial: AIAutocompleteDropdownState) {
  const dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(initial);
  const setTime = jest.fn();
  const commitTime = jest.fn();
  const controller = {
    listboxId: "fake-listbox",
    dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    setTime,
    commitTime,
  } as unknown as AIAutocompleteController;
  return { controller, dropdown$, setTime, commitTime };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller"></ai-autocomplete-dropdown>`,
})
class HostComponent {
  controller!: AIAutocompleteController;
}

describe("AIAutocompleteDropdownComponent — time wheel", () => {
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
    return fake;
  }

  const column = (name: string) =>
    host.querySelector(
      `[data-aia-time-column="${name}"].magicx-aia-time-wheel-column`,
    ) as HTMLElement;
  const selected = (name: string) =>
    column(name).querySelector(".magicx-aia-time-wheel-row--selected")?.textContent?.trim();

  afterEach(() => jest.useRealTimers());

  it("renders the wheel instead of the options grid, and stays up with no options", () => {
    render(state());
    expect(host.querySelector("[data-aia-time-wheel]")).not.toBeNull();
    expect(host.querySelector("aia-suggestion-item")).toBeNull();
    // A time pill has no options by design; the wheel alone keeps the panel up.
    expect(host.querySelector(".magicx-aia-dropdown-visible")).not.toBeNull();
    expect(host.querySelector("[data-aia-time-value]")?.textContent?.trim()).toBe("7:30 PM");
    expect(selected("hour")).toBe("7");
    expect(selected("minute")).toBe("30");
    expect(selected("period")).toBe("PM");
    expect(host.querySelector("[data-aia-time-done]")?.textContent?.trim()).toBe("Done");
  });

  it("scrolls each wheel so its chosen row is on top", () => {
    render(state());
    expect(column("hour").scrollTop).toBe(7 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("minute").scrollTop).toBe(6 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("period").scrollTop).toBe(TIME_WHEEL_ROW_HEIGHT);
  });

  it("turns a wheel to a tapped row, and answers only with Done", () => {
    render(state());
    (column("period").querySelectorAll("[data-aia-time-row]")[0] as HTMLElement).click();
    expect(fake.setTime).toHaveBeenCalledWith(at(7, 30));
    expect(fake.commitTime).not.toHaveBeenCalled();

    (host.querySelector("[data-aia-time-done]") as HTMLElement).click();
    expect(fake.commitTime).toHaveBeenCalledTimes(1);
  });

  it("reports the row a scrolled wheel settles on", () => {
    jest.useFakeTimers();
    render(state());
    const hour = column("hour");
    hour.scrollTop = 9 * TIME_WHEEL_ROW_HEIGHT + 3;
    hour.dispatchEvent(new Event("scroll"));
    expect(fake.setTime).not.toHaveBeenCalled();
    jest.advanceTimersByTime(200);
    expect(fake.setTime).toHaveBeenCalledWith(at(21, 30));
  });

  it("follows a time moved from elsewhere without echoing it back", () => {
    jest.useFakeTimers();
    render(state());
    fake.dropdown$.next(state({ timeView: { minutes: at(19, 50), touched: true } }));
    fixture.detectChanges();
    expect(selected("minute")).toBe("50");
    expect(column("minute").scrollTop).toBe(10 * TIME_WHEEL_ROW_HEIGHT);
    column("minute").dispatchEvent(new Event("scroll"));
    jest.advanceTimersByTime(200);
    expect(fake.setTime).not.toHaveBeenCalled();
  });

  it("takes no answer during the press window", () => {
    render(state({ inSelectionAnimation: true }));
    (host.querySelector("[data-aia-time-done]") as HTMLElement).click();
    expect(fake.commitTime).not.toHaveBeenCalled();
  });

  it("holds the wheel back while loading and shows the fallback skeleton instead", () => {
    render(state({ isLoading: true }));
    expect(host.querySelector("[data-aia-time-wheel]")).toBeNull();
    expect(host.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("does not render a wheel for an ordinary suggestion", () => {
    render(state({ formatType: "options", timeView: null }));
    expect(host.querySelector("[data-aia-time-wheel]")).toBeNull();
  });
});
