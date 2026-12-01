import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
  buildDateOptions,
  type Product,
  type Suggestion,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject } from "rxjs";
import { AIAutocompleteComponent } from "../src/lib/ai-autocomplete/ai-autocomplete.component";
import { AIAutocompleteDropdownComponent } from "../src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import type { AIAutocompleteController } from "../src/lib/controller/ai-autocomplete.controller";
import type { AIAutocompleteDropdownState } from "../src/lib/shared/types";
import { installFetchStub } from "./mocks/fetch";

/**
 * Every class on every element the Angular package renders is namespaced —
 * `magicx-aia` / `magicx-aia-*` (shared with vanilla, since the components use
 * `ViewEncapsulation.None`) or `aia-*` (the package's own component classes and
 * the layout primitives) — so a consumer's own `.container`, `.pill` or
 * `.dropdown` rule never reaches the widget.
 */
const NAMESPACED = /^(?:magicx-aia(?:-|$)|aia-)/;

const TASK: Suggestion = {
  parameter: "task",
  text: "type",
  required: true,
  options: [
    { text: "email", is_tappable: true, kind: "email" },
    { text: "automation", is_tappable: true, kind: "automation" },
  ],
};
const PRODUCT: Product = { id: "p1", title: "Merino Runner", url: "https://shop.test/p1" };
const VIEW = { year: new Date().getFullYear() + 1, month: 2 };

function classesUnder(root: Element): string[] {
  const out: string[] = [];
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    out.push(...(el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean));
  }
  return out;
}

function expectNamespaced(root: Element, ...sentinels: string[]): void {
  const classes = classesUnder(root);
  expect(classes.filter((c) => !NAMESPACED.test(c))).toEqual([]);
  for (const s of sentinels) expect(classes).toContain(s);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete [apiConfig]="apiConfig" [autoFocus]="false" pillPlacement="inline"></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" };
}

function dropdownState(
  overrides: Partial<AIAutocompleteDropdownState> = {},
): AIAutocompleteDropdownState {
  return {
    suggestions: [TASK],
    activeIndex: -1,
    isOpen: true,
    pills: [],
    isActivePillSelected: false,
    isLoading: false,
    isInputEmpty: false,
    products: [],
    isEditing: false,
    optionsPosition: "below",
    ...overrides,
  };
}

@Component({
  standalone: true,
  imports: [AIAutocompleteDropdownComponent],
  template: `<ai-autocomplete-dropdown [controller]="controller" mode="dark"></ai-autocomplete-dropdown>`,
})
class DropdownHostComponent {
  dropdown$ = new BehaviorSubject<AIAutocompleteDropdownState>(dropdownState());
  controller = {
    listboxId: "fake-listbox",
    dropdown$: this.dropdown$,
    setActivePill: jest.fn(),
    selectOption: jest.fn(),
    setActiveDropdownIndex: jest.fn(),
    selectProduct: jest.fn(),
    setFocused: jest.fn(),
    showPreviousMonth: jest.fn(),
    showNextMonth: jest.fn(),
    skipActivePill: jest.fn(),
  } as unknown as AIAutocompleteController;
}

describe("every rendered class name is namespaced", () => {
  afterEach(() => jest.clearAllMocks());

  it("Tier 1 — container, editor, inline pills, options grid, footer", async () => {
    installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLElement>("[data-aia-input]")?.dispatchEvent(new Event("focus"));
    fixture.detectChanges();
    expect(host.querySelectorAll("[data-aia-option]").length).toBeGreaterThan(0);

    expectNamespaced(
      host,
      "magicx-aia",
      "magicx-aia-container",
      "magicx-aia-input",
      "magicx-aia-dropdown",
      "aia-grid",
      "aia-suggestion-item",
    );
    fixture.destroy();
  });

  it("Tier 2 dropdown — options, pills, product strip, skeleton state, calendar", () => {
    TestBed.configureTestingModule({ imports: [DropdownHostComponent] });
    const fixture = TestBed.createComponent(DropdownHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    const push = (s: Partial<AIAutocompleteDropdownState>) => {
      fixture.componentInstance.dropdown$.next(dropdownState(s));
      fixture.detectChanges();
    };

    push({ products: [PRODUCT], pills: [TASK] });
    expectNamespaced(host, "magicx-aia-dropdown", "aia-product", "aia-pill", "aia-suggestion-item");

    push({ suggestions: [], isLoading: true });
    expectNamespaced(host, "magicx-aia-dropdown-skeleton-bar");

    push({
      suggestions: [
        {
          parameter: "end_date",
          text: "end date",
          required: true,
          options: buildDateOptions(VIEW),
        },
      ],
      formatType: "date",
      dateView: VIEW,
    });
    expectNamespaced(host, "magicx-aia-datepicker", "magicx-aia-date-cell");
    fixture.destroy();
  });
});
