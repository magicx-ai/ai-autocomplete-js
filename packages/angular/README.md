# @magicx-eng/ai-autocomplete-angular

Intent-1 for Angular: an input and dropdown for search boxes and other
text inputs. As the user types, it suggests the next detail to add and the
options for it. Built on `@magicx-eng/ai-autocomplete-vanilla`.

## Quick start

```bash
npm install @magicx-eng/ai-autocomplete-angular
```

Peer dependencies, if your app does not have them yet:

```bash
npm install @angular/common @angular/core @angular/forms rxjs
```

It is built for Angular 15 and later, with RxJS 7 or later. The package ships
ng-packagr's partial-Ivy (APF) output, which is forward-compatible with newer
Angular majors. CI builds an Angular 15 test app against the packed package;
later majors are not tested in CI.

```ts
import { Component } from "@angular/core";
import {
  AIAutocompleteComponent,
  type AutocompleteResult,
} from "@magicx-eng/ai-autocomplete-angular";

@Component({
  selector: "app-search",
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete [apiConfig]="apiConfig" (submitted)="onSubmit($event)"></ai-autocomplete>`,
})
export class SearchComponent {
  apiConfig = { apiKey: "pk_v1_your_public_key" };

  onSubmit(result: AutocompleteResult): void {
    console.log(result.query);
  }
}
```

Styles ship with the components, so there is no global stylesheet to import.
Not using standalone components? Import `AIAutocompleteModule` instead.

To get a key, create your product at https://ai-autocomplete.com/edit/logic (it sets what the box suggests), then create a public key at https://ai-autocomplete.com/account/keys. Public keys start with `pk_v1_` and are safe to ship in the browser.

- Docs: https://magicx.ai/intent-1/docs/angular/getting-started
- Install with an AI coding agent: https://ai-autocomplete.com/install/angular.md
- Product strip and datepicker guides: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), also shipped in the package
- On Shopify? Install [AI Search, by Intent-1](https://apps.shopify.com/ai-autocomplete) to set this up without code.

## Features

- **Three tiers:** the full `<ai-autocomplete>` component, `AIAutocompleteController` with `[aiaInput]` and `<ai-autocomplete-dropdown>` on an input you own, or the controller alone with your own dropdown.
- **Pills and options:** the details still to fill show as pills in the input, with their options in the dropdown. Typing an option's full text completes it at once, and tapping a completed detail lets the user change it.
- **Datepicker:** date and date-range parameters get a calendar instead of a list.
- **Time picker:** time parameters get a time wheel instead of a list.
- **Multiple selections:** a multi-select question gets checkbox options and a Done button.
- **Location search:** a location parameter sent without options gets a search field for any city or address.
- **Product strip:** a row of product cards under the options, from your catalog or from your own search.
- **Option overrides:** supply a parameter's options yourself, as a fixed list, a computed one, or results from your own endpoint.
- **Catalog report:** each response says which of the query's constraints the catalog applied, which it dropped, and how many items are left.
- **Motion:** the picked option presses in, new details shimmer, and the options fade out while a request is in flight.
- **Input handling:** keyboard navigation, the ARIA combobox 1.2 pattern, and IME-safe typing.
- **Auth:** a public key, or short-lived access tokens with automatic refresh and one retry on a 401.
- **Styling:** light and dark themes, CSS variables and stable `data-aia-*` selector hooks. It uses your page's font unless you set `--aia-font-family`.
- **Controlled or uncontrolled,** including Reactive Forms through `ControlValueAccessor`, with `focus()`, `blur()`, `reset()` and `setMode()` through `@ViewChild`.
- **TypeScript:** full type definitions.

## Three Tiers

| Tier | What you get | What you own | Use when |
|---|---|---|---|
| **Tier 1: Full** | `<ai-autocomplete>` — input, dropdown, pills, state | Nothing — drop in and go | You want a complete widget with zero setup |
| **Tier 2: Controller + dropdown** | `AIAutocompleteController` + `[aiaInput]` + `<ai-autocomplete-dropdown>` | The input element and its layout | You need a custom input but want our dropdown UI |
| **Tier 3: Headless** | `AIAutocompleteController` alone — observables + actions | Everything, including the dropdown | You need full control over every piece of the UI |

---

## Tier 1: Full Component

Drop-in component that owns the editor, pills, dropdown, and all state:

```ts
import { Component } from "@angular/core";
import {
  AIAutocompleteComponent,
  type AutocompleteResult,
} from "@magicx-eng/ai-autocomplete-angular";

@Component({
  standalone: true,
  selector: "app-search",
  imports: [AIAutocompleteComponent],
  template: `
    <ai-autocomplete
      [apiConfig]="apiConfig"
      class="my-autocomplete"
      (submitted)="handleSubmit($event)"
    ></ai-autocomplete>
  `,
})
export class SearchComponent {
  apiConfig = { apiKey: "your_api_key" };

  handleSubmit(result: AutocompleteResult): void {
    console.log(result.query);            // "Create a email"
    console.log(result.raw_query);        // "Create a {{TASK_1}}"
    console.log(result.completed_params); // [{ placeholder: "{{TASK_1}}", parameter: "task", ... }]
  }
}
```

### Controlled Mode

Use `[value]` / `[completedParams]` with their `Change` outputs, or hook into Reactive Forms.

**Two-way binding:**

```html
<ai-autocomplete
  [(value)]="text"
  [(completedParams)]="params"
  (submitted)="handleSubmit($event)"
></ai-autocomplete>
```

**Reactive Forms (`ControlValueAccessor`):**

```ts
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { AIAutocompleteComponent } from "@magicx-eng/ai-autocomplete-angular";

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent, ReactiveFormsModule],
  template: `
    <ai-autocomplete [apiConfig]="apiConfig" [formControl]="query"></ai-autocomplete>
  `,
})
export class SearchComponent {
  query = new FormControl("");
  apiConfig = { endpoint: "...", apiKey: "..." };
}
```

### Imperative Handle

The component's public methods `focus()`, `blur()`, `reset()`, and `setMode()` are reached through `@ViewChild`:

```ts
import { Component, ViewChild } from "@angular/core";
import { AIAutocompleteComponent } from "@magicx-eng/ai-autocomplete-angular";

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `
    <ai-autocomplete #ac [apiConfig]="apiConfig" (submitted)="onSubmit($event)"></ai-autocomplete>
    <button (click)="ac.focus()">Focus</button>
    <button (click)="ac.setMode('dark')">Dark mode</button>
  `,
})
export class SearchComponent {
  @ViewChild("ac") ac!: AIAutocompleteComponent;
  // ac.focus() / ac.blur() / ac.reset() / ac.setMode("dark" | "light" | "auto")
}
```

### Focus Control

The component auto-focuses the contentEditable editor on mount. To opt out, pass `[autoFocus]="false"`. Listen to focus changes with `(focused)` / `(blurred)`:

```html
<ai-autocomplete
  [autoFocus]="false"
  (focused)="onFocus()"
  (blurred)="onBlur()"
  (submitted)="handleSubmit($event)"
></ai-autocomplete>
```

### Backspace into a completed param

Pressing Backspace while the caret is inside or immediately after a bold completed param drops the param's "completed" status and removes one grapheme before the caret. The remaining text stays in the editor as plain (un-bold) text so the user can keep editing instead of losing the whole phrase.

### Re-edit a completed param

Tapping a bold completed param enters *re-edit mode*: the dropdown re-opens with the cached options the server originally returned for that param. From there:

- **Typing** atomically replaces the bold with what you type. If what you type exactly matches one of the cached options, it's re-promoted to a bold completed param immediately.
- **Clicking an option** replaces the bold with the new selection.
- **Arrow keys, Escape, or clicking outside the param** exit re-edit mode without changing anything.

After a completed param is added (by option click, exact-match typing, or re-edit), the caret always lands right after the trailing space following the bold so typing can continue immediately.

---

### Datepicker

When the next parameter is a date, the dropdown shows a calendar instead of a list of options, and a date-range parameter gets the same calendar answered in two clicks. Nothing is needed to switch it on. The date is committed the way a person writes it (`Tuesday`, `March 23`, `March 23 2027`), and `parseDate` reads it back as a `Date`. Keyboard use, dates the user types and date ranges are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Datepicker".

### Time picker

When the next parameter is a time, the dropdown shows a time wheel instead of a list of options. Nothing is needed to switch it on. The time is committed as `7:30 PM`, and the 24-hour value is on the parameter's `metadata` under `TIME_META_KEY`. Keyboard use and re-editing are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Time picker".

### Multiple selections

A suggestion with `type: { kind: "multi_select" }` shows checkbox options and a Done button. Each picked value gets its own `completed_params` entry, and the input shows one chip for the group. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Multiple selections".

### Location search

A location parameter the server sends without options gets a search field that looks up any city or address through the MagicX server. If `apiConfig.endpoint` points at a proxy with its own path, set `apiConfig.locationEndpoint` too. `locationSearch: false` takes typed text only, and an `optionOverrides` entry for the parameter replaces the search. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Location search".

## Tier 2: Controller + Dropdown

Drive state with the controller and render our dropdown; you own the input element and layout:

```ts
import { Component, OnDestroy, OnInit } from "@angular/core";
import {
  AIAutocompleteController,
  AIAutocompleteDropdownComponent,
  AIAutocompleteInputDirective,
  type AutocompleteResult,
} from "@magicx-eng/ai-autocomplete-angular";

@Component({
  standalone: true,
  selector: "app-search",
  imports: [AIAutocompleteDropdownComponent, AIAutocompleteInputDirective],
  template: `
    <textarea [aiaInput]="ac" placeholder="Ask anything..."></textarea>
    <!-- mode styles + themes the dropdown on its own — no .magicx-aia wrapper -->
    <ai-autocomplete-dropdown [controller]="ac" mode="auto"></ai-autocomplete-dropdown>
  `,
})
export class SearchComponent implements OnInit, OnDestroy {
  ac!: AIAutocompleteController;

  ngOnInit(): void {
    this.ac = new AIAutocompleteController({
      apiConfig: { apiKey: "..." },
      onSubmit: (result) => {
        this.handleSubmit(result);
        this.ac.reset(); // start a new session
      },
    });
  }

  ngOnDestroy(): void {
    this.ac.destroy(); // release resources
  }

  private handleSubmit(_result: AutocompleteResult) { /* ... */ }
}
```

> **Always call `reset()` after handling submit.** It clears the input and rotates the per-session `session_id`. This applies whether the submit was triggered by Enter, a custom button, or any other mechanism.

> **Always call `destroy()` in `ngOnDestroy`.** The controller owns RxJS subscriptions and a vanilla-core instance; failing to dispose leaks them.

The `[aiaInput]` directive implements `ControlValueAccessor`, so it works with Reactive Forms out of the box:

```html
<textarea [aiaInput]="ac" [formControl]="myControl"></textarea>
<ai-autocomplete-dropdown [controller]="ac" mode="auto"></ai-autocomplete-dropdown>
```

### Color mode & position

Pass **`[mode]`** (`"light" | "dark" | "auto"`) to a standalone `<ai-autocomplete-dropdown>` and it self-scopes the SDK's design tokens to its own root — no `.magicx-aia` wrapper needed (`"auto"` follows `prefers-color-scheme`). To open the dropdown above the input, set `optionsPosition: "above"` in the controller options — the dropdown reads it from the controller automatically (via `dropdown$`), and arrow-key direction matches. Leave `mode` unset inside Tier 1, which themes for you.

### Custom / rich-text inputs

`[aiaInput]` is for a `<textarea>`/`<input>`. For a contentEditable or rich-text editor, skip the directive and call the controller directly: `handleTextChange(text)` on every edit, `setFocused(bool)` on focus/blur, `handleKeyDown(event)` for Arrow/Enter/Tab/Escape while the dropdown is open, and `handleCaretMove(offset)` so arrow keys can move into the dropdown.

---

## Tier 3: Headless

Skip `<ai-autocomplete-dropdown>` and render the suggestions UI yourself. Subscribe to the controller's `dropdown$` (or the individual observables) for the data and call `selectOption()` / `setActiveDropdownIndex()` for the actions:

```ts
@Component({
  standalone: true,
  selector: "app-search",
  imports: [CommonModule, AIAutocompleteInputDirective],
  template: `
    <textarea [aiaInput]="ac" placeholder="Ask anything..."></textarea>
    <ng-container *ngIf="ac.dropdown$ | async as dd">
      <ul class="my-dropdown" role="listbox" *ngIf="dd.isOpen">
        <li
          *ngFor="let option of dd.suggestions[0]?.options ?? []; let i = index"
          role="option"
          [attr.aria-selected]="i === dd.activeIndex"
          (mouseenter)="ac.setActiveDropdownIndex(i)"
          (mousedown)="$event.preventDefault(); ac.selectOption(option)"
        >
          {{ option.text }}
        </li>
      </ul>
    </ng-container>
  `,
})
export class SearchComponent implements OnInit, OnDestroy {
  ac!: AIAutocompleteController;
  ngOnInit() { this.ac = new AIAutocompleteController({ apiConfig: { apiKey: "..." } }); }
  ngOnDestroy() { this.ac.destroy(); }
}
```

---


> **Datepicker in a custom UI.** For a date parameter, `dd.formatType` is `"date"` and `dd.suggestions[0].options` holds that month's day cells. Each cell's `text` is the date it commits (`"March 23"`, or `"Tuesday"` inside the next week), so the list above already works — `selectOption(cell)` behaves exactly as it does for an option. To draw an actual calendar, read `dd.dateView` for the month on show, `cellDay(cell)` for the number to paint, and call `ac.showPreviousMonth()` / `ac.showNextMonth()` to page. Cells that pad the start and end of the month have `is_tappable: false`. For a **range** parameter `dd.formatType` is `"date-range"` and the same `selectOption(cell)` is called twice: the first records the start (`dd.dateRangeStart` holds it, and nothing is committed yet), the second commits the span. `dateCellMarks` and `visibleDateRange` are exported to paint the two ends and the band between them the way `<ai-autocomplete-dropdown>` does. A `"date"` question can also ask the end of a range whose start is already known. Then `dd.dateRangeStart` holds that start: mark it, dim the days before it, and note that picking one of them does nothing.

> **Time picker in a custom UI.** For a time parameter, `dd.formatType` is `"time"`, `dd.suggestions[0].options` is empty, and `dd.timeView` holds `{ minutes, touched }` — the time on show, as minutes since midnight. Draw it however you like (`formatTime(minutes)` gives `"7:30 PM"`), call `ac.setTime(minutes)` to move it (snapped to 5 minutes) and `ac.commitTime()` to answer with it. The input's ↑ / ↓ / Enter keys already drive it.

> **Location search in a custom UI.** For a location pill, `dd.formatType` is `"location"`, `dd.suggestions[0].options` is empty, and `dd.locationView` holds `{ query, places, status, highlighted }`. Call `ac.setLocationQuery(text)` as the user types (the SDK debounces and cancels the searches), `ac.moveLocationHighlight(±1)` for the arrow keys and `ac.commitLocation(index?)` to answer. Call `ac.setLocationFieldFocused(true)` *before* moving focus into your field (and `false` when it leaves), so the input's blur doesn't close the panel.

> **Option icons.** An option may carry an icon: `icon_svg` is inline SVG markup and `icon` its name. The built-in dropdown draws the SVG before the option's text, in the text color. When rendering options yourself, pass `icon_svg` through the exported `sanitizeOptionIconSvg` before inserting it — it reduces the markup to plain vector drawing and returns `null` for anything else — and use `optionLabel(option)` for the text — it is the option's `text` alone; `icon` is the icon's name and is never shown as text, even when `icon_svg` is missing or fails to draw. A picked option's `icon` / `icon_svg` are copied onto its completed parameter, and the chip in the input draws the glyph before its text. Both surfaces can be switched off: `showOptionIcons: false` renders option rows as text only and `showChipIcons: false` renders chips as text only; either way the icon element is omitted rather than hidden.

> **Option pictures and counts.** An option may also carry `image_url` — a picture of the best-matching catalog item offering it — and `item_count`, how many items offer it (each is present only when the server includes it; when it includes counts, the options also arrive ordered by them, most items first; a starting state carries pictures but no counts). The built-in dropdown draws the picture as a square thumbnail before the option's text (in place of its `icon_svg`, so a row never leads with two visuals) and the count as a muted label at the row's trailing edge (`"12 items"`). Icons and pictures are all-or-nothing per list: if any tappable option would draw neither, no row draws one, so a list never mixes rows with and without a leading visual (non-tappable rows don't count). A custom dropdown can apply the same rule with the exported `optionsShowLeadingVisuals(options, showIcons, showImages)`. The unit word after the number is a token: set `--aia-option-count-unit: "sneakers"` to name what is being counted, `--aia-option-count-unit-one: "sneaker"` for a count of 1 (it falls back to the plural token), or `--aia-option-count-unit: ""` for the number alone. When rendering options yourself, pass `image_url` through the exported `optionImageSrc` before using it as an `<img src>` — it returns the URL only when it is `http(s)` and `null` otherwise — and `formatOptionCount(option.item_count)` gives the number the built-in rows print (`null` when there is no count); `optionCountLabel(count, unit?)` appends a unit for a dropdown that prints the word itself (`"item"` / `"items"` by default; one word, a `{ one, other }` pair, or `""` for none). Both surfaces can be switched off: `showOptionImages: false` renders rows without pictures (an option's icon then draws instead) and `showOptionCounts: false` hides the counts. A picked option's `image_url` is copied onto its completed parameter too, and the chip in the input draws it as a small rounded tile before its text, in place of the icon; `showChipImages: false` renders chips without pictures (the icon then draws instead). Its size and colour tokens are in REFERENCE.md, under "Option pictures and counts".

## Convenience NgModule

For codebases that prefer the older NgModule pattern, an `AIAutocompleteModule` re-exports every public component and directive:

```ts
import { NgModule } from "@angular/core";
import { AIAutocompleteModule } from "@magicx-eng/ai-autocomplete-angular";

@NgModule({ imports: [AIAutocompleteModule], /* ... */ })
export class AppModule {}
```

Standalone-first apps don't need this: import the components/directive directly.

---

## API Reference

### `<ai-autocomplete>`

| Input | Type | Default | Description |
|---|---|---|---|
| `apiConfig` | `APIConfig` | — | Runtime API configuration (see below). |
| `visitorId` | `string \| (() => string \| undefined)` | — | Stable UUID v4 for this visitor, kept across page loads, or a function returning it. See [Visitor id and submits](#visitor-id-and-submits). |
| `additionalContext` | `Record<string, unknown>` | — | Optional user context. Include whatever you know about the user (a profile, preferences, workspace, anything) to personalize suggested parameters and options to them. |
| `language` | `string` | browser language | BCP 47 language tag of the shopper (e.g. `"es"`), sent with every suggestion request. Default: the browser language (`navigator.language`), else `"en-US"`. |
| `productId` | `string` | — | Your product id. When set, what the dropdown offers before anything is typed is read from a cacheable URL for your product, with no credential, instead of a suggestion request; it falls back to a suggestion request when it cannot be read. |
| `optionOverrides` | `OptionOverrides` | — | Supply the options for a parameter yourself, per suggestion type — fixed, computed, or fetched as the user types. See [Option Overrides](#option-overrides). |
| `maskCompletedText` | `boolean` | `false` | When `true`, omits completed params' literal text from API requests (for masking PII/sensitive values from the server). |
| `columns` | `number` | `2` | Number of columns in the dropdown grid. |
| `pillPlacement` | `"inline" \| "dropdown" \| "hidden"` | `"dropdown"` | Where to render unfilled pills. `"hidden"` hides pills entirely. |
| `mode` | `"light" \| "dark" \| "auto"` | `"auto"` | Color mode. `"auto"` follows `prefers-color-scheme`. |
| `optionsPosition` | `"above" \| "below"` | `"below"` | Where the dropdown opens relative to the input. |
| `animations` | `boolean` | `true` | All SDK animations: press, shimmer, typed placeholder, staggered options, scroll arrow. `prefers-reduced-motion` stops the last three. |
| `optionsStyle` | `"floating" \| "classic"` | `"floating"` | `"classic"`: the old stroke, size and motion. |
| `dropdownTrigger` | `"auto" \| "manual" \| "hidden"` | `"auto"` | When the dropdown appears. `"auto"`: when options are available. `"manual"`: only on pill tap, closes after selection. `"hidden"`: never. |
| `closeDropdownOnBlur` | `boolean` | `true` | The dropdown closes when the input loses focus. `false`: it stays open whenever options are available, regardless of focus. |
| `focusInputOnSelect` | `"auto" \| "always" \| "never"` | `"auto"` | Whether a pick focuses the input. `"auto"`: not on a touch device, where a tapped pick puts the keyboard away. See "On phones" in REFERENCE.md. |
| `startingState` | `boolean` | `true` | `false`: nothing until the shopper types (REFERENCE.md). |
| `prependPlaceholder` | `boolean` | `true` | `false`: hint only. |
| `showNonTappableOptions` | `boolean` | `true` | Non-tappable options are drawn beside tappable ones in the dropdown. `false`: hide them. |
| `locationSearch` | `boolean` | `true` | A location parameter without options searches places as the user types in its field. `false`: typed text only. See [Location search](#location-search). |
| `showSkipButton` | `boolean` | `true` | The dropdown's pill bar ends in a small "skip" button that dismisses the active pill, as <kbd>→</kbd> at the end of the input does. It sits at the header's trailing edge, across from the label, once the input has text. `false`: hidden. |
| `showOptionIcons` | `boolean` | `true` | An option with an `icon_svg` draws it before its text in the dropdown. `false`: text only. |
| `showChipIcons` | `boolean` | `true` | A completed chip draws the icon of the option that answered it. `false`: text only. |
| `showChipImages` | `boolean` | `true` | A completed chip in the input draws the picture (`image_url`) of the option that answered it, in place of its icon. `false`: no pictures. |
| `showChipRemove` | `boolean` | `false` | `true`: every chip (picked, or identified in typed text) ends in a faint × that removes it in one tap. Opacity: `--aia-chip-remove-opacity`, `--aia-chip-remove-opacity-hover`. |
| `showOptionImages` | `boolean` | `true` | An option that carries an `image_url` draws it as a square thumbnail before its text in the dropdown, in place of its icon. `false`: no pictures. |
| `showOptionCounts` | `boolean` | `true` | An option that carries an `item_count` shows it as a muted label at the row's trailing edge (`"12 items"`). `false`: no counts. |
| `autoFocus` | `boolean` | `true` | Focus the input on mount. Set to `false` to leave focus to the consumer. |
| `value` | `string` | — | Controlled text value. Pair with `(valueChange)` or use `[(value)]`. |
| `completedParams` | `CompletedParamState[]` | — | Controlled completed params. Pair with `(completedParamsChange)` or use `[(completedParams)]`. |
| `showProducts` | `boolean` | `true` | Render the product strip below the options whenever there are products to show; see [Product strip](#product-strip). `false` renders no strip. |
| `productsLayout` | `"row" \| "list"` | `"row"` | How the strip lays its cards out: a horizontally scrolling row, or the same cards stacked as full-width rows; see [Product strip](#product-strip). |
| `productImageFallback` | `"image" \| "initial"` | `"image"` | Fallback for a missing or blank product image URL, or an image load error. `"image"` shows the placeholder pictogram; `"initial"` shows the title initial. A working image still takes priority. See [Product strip](#product-strip). |
| `showProductVendor` | `boolean` | `true` | `false` leaves the `vendor` line off product cards, for titles that already name the brand. |
| `products` | `ProductsConfig` | — | Custom source for the product strip; see [Your own product search](#your-own-product-search-products). Bind a stable reference (a component field, not an inline object literal). Omit it and the strip shows the items the `/suggest` response reports. |
| `onProductAddToCart` | `(product: Product) => void \| PromiseLike<unknown>` | — | When bound, every card that isn't sold out shows an add-to-cart button; pressing it calls this instead of emitting `(productSelect)`. Return a promise to show progress. An input rather than an output because its result drives the button. See [Product strip](#product-strip). |
| `resetOnSubmit` | `boolean` | `true` | Clear the editor and start a new session after `(submitted)` emits. Set `false` to keep the query in place (e.g. when the handler navigates away) and call `reset()` yourself. |
| `submitButton` | `TemplateRef<unknown> \| null` | — | Custom submit button: a `<ng-template>` replaces the default arrow button, `null` renders none. Clicks bubble up and trigger submit, so your button needs no wiring. |

| Output | Payload | Description |
|---|---|---|
| `submitted` | `AutocompleteResult` | Fires on Enter or submit-button click. |
| `resultChange` | `AutocompleteResult` | Fires after every successful round-trip with the structured query as it now stands; see [Reading the query as it's built](#reading-the-query-as-its-built). |
| `errored` | `Error` | Fires when a fetch fails. |
| `valueChange` | `string` | Two-way binding partner for `[value]`. |
| `completedParamsChange` | `CompletedParamState[]` | Two-way binding partner for `[completedParams]`. |
| `focused` | `void` | The input gained focus. |
| `blurred` | `void` | The input lost focus. |
| `productSelect` | `Product` | A product card was activated. The SDK never navigates. |

**Imperative methods** (via `@ViewChild`):

| Method | Description |
|---|---|
| `focus()` | Focus the editor. |
| `blur()` | Blur the editor. |
| `reset()` | Clear all state, re-fetch, and start a new session (rotates `session_id`). |
| `setMode(mode)` | Switch color mode at runtime. |

#### Product strip

The dropdown shows a row of product cards under the options whenever there are products to show. By default they are the items the `/suggest` response reports as matching the query. When a card is picked, `(productSelect)` emits; the SDK never navigates. `[showProducts]="false"` turns the strip off, `[productsLayout]="'list'"` stacks the cards as rows, and `productImageFallback` sets what a card shows when it has no image. The full guide, with the `Product` shape, sold-out badges and accessibility, is in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Product strip".

#### The catalog report (`customFields$`)

Each response that read the catalog says which of the query's constraints it applied (`applied_filters`), which it dropped (`dropped_filters`) and how many items are left (`items.total`). Read it from `customFields$` on the controller, or from `custom_fields` on `AutocompleteResult`. `null` means no catalog was read for that response. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "The catalog report".

When the search finds no item, `blocking_filters` names each condition whose removal finds items, with the count. The SDK greys out those chips and gives each a "×" that removes it, even with `showChipRemove` off. The chips are `blockingChips` on the controller state; the opacity is the `--aia-blocking-chip-opacity` token (default `0.5`).

#### Change product cards before display

`mapProducts(products, items)` changes the cards before they show (to put in the shopper's own prices, say), and `refreshProducts()` maps them again when your data arrives. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Change product cards before display".

#### Your own product search (`products`)

Bind `[products]` to fill the cards from your own search. You write a `fetch` that honours the abort signal and a `transform` that maps the response to `Product` objects; the SDK keeps the UI, the timing and the order of responses. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Your own product search".

#### Custom submit button

```html
<ng-template #goBtn>
  <button class="my-button">Go</button>
</ng-template>
<ai-autocomplete
  [submitButton]="goBtn"
  (submitted)="handleSubmit($event)"
></ai-autocomplete>

<!-- Or hide the button entirely: -->
<ai-autocomplete [submitButton]="null" (submitted)="handleSubmit($event)"></ai-autocomplete>
```

### `APIConfig`

A discriminated union: `APIKeyConfig | AccessTokenConfig`.

#### API Key Mode (default)

```ts
{ apiKey: "your_api_key", authScheme: "Bearer", endpoint: "/ac/suggest" }
```

| Field | Type | Description |
|---|---|---|
| `type?` | `"apiKey"` | Optional discriminator. Default when omitted. |
| `apiKey?` | `string` | API key for Authorization header. |
| `authScheme?` | `"Bearer" \| "Basic"` | Auth header scheme. Default: `"Bearer"`. |
| `endpoint?` | `string` | Full URL for the suggest endpoint. Default: `"https://api.ai-autocomplete.com/api/suggest"`. |
| `appIdentifier?` | `string` | Value for the `X-App-Identifier` header. |
| `headers?` | `Record<string, string>` | Additional headers merged into every request. |

#### Access Token Mode

```ts
<ai-autocomplete
  [apiConfig]="apiConfig"
  (submitted)="handleSubmit($event)"
></ai-autocomplete>
```

```ts
apiConfig: AccessTokenConfig = {
  type: "accessToken",
  getAccessToken: async () => {
    const res = await fetch("/api/ac-token");
    const { access_token, expires_at } = await res.json();
    // expires_at is Unix seconds; the SDK's expiresAt is Unix milliseconds.
    return { accessToken: access_token, expiresAt: expires_at * 1000 };
  },
};
```

| Field | Type | Description |
|---|---|---|
| `type` | `"accessToken"` | **Required** discriminator. |
| `getAccessToken` | `() => Promise<AccessTokenResult>` | **Required.** Called when the SDK needs a token. |
| `accessToken?` | `string` | Initial token. Avoids one round-trip on mount. |
| `endpoint?` | `string` | Suggest endpoint URL. Default: `"https://api.ai-autocomplete.com/api/suggest"`. |
| `appIdentifier?` | `string` | Value for the `X-App-Identifier` header. |
| `headers?` | `Record<string, string>` | Additional headers merged into every request. |

The SDK handles token refresh transparently: 401 → `getAccessToken` → retry (once). Concurrent 401s share a single refresh. Tokens refresh proactively 30s before `expiresAt` (Unix milliseconds).

### `AIAutocompleteController` (Tier 2)

The headless logic surface for Tier 2: the Angular equivalent of React's `useAIAutocomplete()` hook.

```ts
const ac = new AIAutocompleteController({
  apiConfig: { ... },
  onSubmit: (result) => { ... },
});
// ... wire up [aiaInput] and <ai-autocomplete-dropdown> in your template ...
// On teardown:
ac.destroy();
```

#### Constructor options

Accepts the same shape as `<ai-autocomplete>`'s inputs (`apiConfig`, `additionalContext`, `language`, `productId`, `visitorId`, `optionOverrides`, `columns`, `dropdownTrigger`, `optionsPosition`, `closeDropdownOnBlur`, `focusInputOnSelect`, `showNonTappableOptions`, `allOption`, `locationSearch`, `showProducts`, `products`), plus event callbacks (`onSubmit`, `onResult`, `onError`, `onChange`, `onParamsChange`, `onFocus`, `onBlur`, `onProductSelect`), the add-to-cart handler (`onProductAddToCart`, which `update()` can also set, swap or remove) and controlled-mode initial values (`value`, `completedParams`). `onResult` fires after each successful round-trip; see [Reading the query as it's built](#reading-the-query-as-its-built).

#### State observables

| Observable | Type | Description |
|---|---|---|
| `text$` | `Observable<string>` | Editor's plain-text content. |
| `completedParams$` | `Observable<CompletedParamState[]>` | Bold completed params currently in the editor. |
| `skippedParams$` | `Observable<SkippedParamState[]>` | Suggestions the user dismissed with <kbd>→</kbd>. Nothing renders them: pass them to `buildSubmitResult` for a hand-rolled submit. |
| `identifiedParams$` | `Observable<IdentifiedParamState[]>` | Parameters the server recognised in the user's own words. Already rendered through `segments$`; pass them to `buildSubmitResult` for a hand-rolled submit so it reports the same `identified_params` the SDK's own results do. |
| `suggestionPills$` | `Observable<Suggestion[]>` | Actionable suggestion pills (first item is the active pill). |
| `segments$` | `Observable<Segment[]>` | Text + completed-param segments for rendering the editor body. |
| `newParamId$` | `Observable<string \| null>` | ID of the most-recently-promoted param (drives shimmer animation). |
| `suggestions$` | `Observable<Suggestion[]>` | All suggestions from the server (including non-actionable ones). |
| `products$` | `Observable<Product[]>` | What the product strip shows: the items the latest response reported as matching the query, or the results of a custom `products` search; see [Product strip](#product-strip). |
| `customFields$` | `Observable<CustomFieldsReport \| null>` | The catalog report the latest response carried — applied and dropped filters, and the matching items' count and list — or `null` when it carried none. See [The catalog report](#the-catalog-report-customfields). |
| `activeIndex$` | `Observable<number>` | Currently highlighted dropdown option index. `-1` = none. |
| `isLoading$` | `Observable<boolean>` | UI-visible loading flag (suppressed during selection animation and re-edit). |
| `isReady$` | `Observable<boolean>` | Server-reported "query is complete" flag. |
| `isFocused$` | `Observable<boolean>` | Whether the editor currently has focus. |
| `isDropdownOpen$` | `Observable<boolean>` | Whether the dropdown should currently be visible. |
| `placeholderText$` | `Observable<string>` | Server-suggested placeholder text for the editor. |
| `error$` | `Observable<Error \| null>` | Last fetch error, or null. |
| `editingParam$` | `Observable<CompletedParamState \| null>` | Param currently being re-edited, or null. |
| `editingAnchor$` | `Observable<number \| null>` | Plain-text offset where the edit region starts. |
| `caretOffset$` | `Observable<number \| null>` | Live caret offset within the editor. |
| `state$` | `Observable<AIAutocompleteControllerState>` | Composite snapshot of every public field. |
| `dropdown$` | `Observable<AIAutocompleteDropdownState>` | Composite snapshot for the dropdown (suggestions, `activeIndex`, `isOpen`, pills, `optionsPosition`, `formatType`, `dateView`, …). Bound to `<ai-autocomplete-dropdown>`, or subscribe directly to render your own dropdown in Tier 3. For a date parameter, `formatType` is `"date"` (or `"date-range"` for a span, answered in two clicks) and `suggestions[0].options` holds that month's day cells — each cell's `text` is the date it commits, and cells padding the start/end of the month have `is_tappable: false`. See [Datepicker](#datepicker). |

Every observable is gated by `distinctUntilChanged` + `shareReplay({ bufferSize: 1, refCount: true })`, so multiple `async`-pipe subscriptions share one upstream subscription and dedupe identical emissions.

#### Action methods

| Method | Description |
|---|---|
| `reset()` | Clear all state, rotate `session_id`, and re-fetch. Call after submit. |
| `recordSubmit(result)` | Record a submit from a button you render. Enter is recorded for you; call this once per button submit. |
| `selectOption(option)` | Pick a dropdown option (or replace the re-edited param if in re-edit mode). |
| `selectProduct(product)` | Announce a product selection (fires `onProductSelect`). `<ai-autocomplete-dropdown>` calls it; hand-rolled strips call it themselves. Never navigates. |
| `addProductToCart(product)` | Add a product through `onProductAddToCart`; returns a `Promise<void>` that settles with the handler's promise (rejecting with its error). `<ai-autocomplete-dropdown>`'s cart buttons call it; hand-rolled strips call it themselves. Does nothing without a handler. |
| `hasProductAddToCart()` | Whether an `onProductAddToCart` handler is set, i.e. whether cards draw a cart button. Also on `dropdown$` as `hasProductAddToCart`. |
| `setActivePill(index)` | Promote the pill at `index` to active. |
| `showPreviousMonth()` / `showNextMonth()` | Page the calendar by a month; paging commits nothing. `<ai-autocomplete-dropdown>`'s month arrows call these, so they are only for a hand-rolled calendar. No-ops unless the active parameter is a date. |
| `skipActivePill()` | Skip the active pill, as → or the dropdown's skip button does. Records it in `skippedParams$`; no-ops during re-edit and the post-selection window. Drives a custom skip control (e.g. with `[showSkipButton]="false"`). Also a Tier 1 component method. |
| `removeLastParam()` | Drop the last completed param's "completed" status. |
| `removeParam(paramId)` | Remove the chip with that id, completed or identified (any value's id of one multi-select answer removes its joined chip), as Backspace at the chip's trailing edge or its × (`showChipRemove`) does. Returns `false`, changing nothing, when no chip has that id. |
| `clearNewParamId()` | Clear the shimmer-animation state. |
| `setValue(text)` | Controlled-mode setter for editor text. |
| `setCompletedParams(params)` | Controlled-mode setter for completed params. |
| `handleTextChange(value)` | Forward plain-text input from your `<textarea>` (`[aiaInput]` does this). |
| `handleKeyDown(event)` | Forward keyboard events (also handled by `[aiaInput]`). |
| `setFocused(focused)` | Notify the controller of focus state (custom inputs only; `[aiaInput]` does this). |
| `handleCaretMove(offset)` | Report the caret position (plain-text offset) so arrow keys can move into the dropdown (custom inputs only). |
| `setActiveDropdownIndex(index)` | Set the highlighted option index (typically driven by hover). |
| `update(opts)` | Apply runtime changes to a subset of options (everything except event callbacks; `onProductAddToCart` can be set, swapped or removed). |
| `destroy()` | Release all resources. **Must be called in `ngOnDestroy`.** |

#### Getters

| Field | Type | Description |
|---|---|---|
| `listboxId` | `string` | Stable ARIA listbox ID. |
| `destroyed` | `boolean` | Whether `destroy()` has been called. |
| `getState()` | `AIAutocompleteControllerState` | Synchronous snapshot of the current state. |
| `getResult()` | `AutocompleteResult` | The structured query as it stands right now: the same object `onResult` delivers after each response. |

### `[aiaInput]` directive

Wires a `<textarea>` (or `<input>`) to an `AIAutocompleteController`:

```html
<textarea [aiaInput]="controller" placeholder="..."></textarea>
```

The directive automatically:

- Sets `role="combobox"`, `aria-autocomplete="list"`, `aria-controls`, `aria-expanded`, `aria-activedescendant` for the WAI-ARIA combobox 1.2 pattern.
- Forwards `input` / `keydown` / `focus` / `blur` to the controller.
- Auto-capitalizes the first character of the user's first keystroke (matching the SDK's UX). Skipped during IME composition.
- Mirrors the controller's `text$` back into the textarea (so programmatic `controller.setValue(...)` updates the DOM), preserving the cursor position when possible.
- Implements `ControlValueAccessor`: use `[formControl]` or `[(ngModel)]` directly.

### `<ai-autocomplete-dropdown>`

The dropdown component for Tier 2:

```html
<ai-autocomplete-dropdown [controller]="ac" mode="auto"></ai-autocomplete-dropdown>
```

| Input | Type | Default | Description |
|---|---|---|---|
| `controller` | `AIAutocompleteController` | — | The shared controller. |
| `showPills` | `boolean` | `true` | Whether to render pills above the options grid. |
| `mode` | `"light" \| "dark" \| "auto"` | — | Color mode for a **standalone** dropdown — self-scopes the SDK tokens so no `.magicx-aia` wrapper is needed. `"auto"` follows `prefers-color-scheme`. Leave unset when nested inside a `.magicx-aia` ancestor (e.g. Tier 1). |
| `productImageFallback` | `"image" \| "initial"` | `"image"` | Same as the `<ai-autocomplete>` input. |
| `showProductVendor` | `boolean` | `true` | Same as the `<ai-autocomplete>` input. |
| `className` | `string` | — | Extra CSS class applied to the dropdown root. |

Placement (`optionsPosition`) is read from the controller's options via `dropdown$` — set it once on the controller, not on the dropdown. The [product strip](#product-strip) comes from there too: the dropdown renders the server's items by default, or the cards of a `products` config set on the controller. All actions (option selection, hover, pill clicks, product activation) are forwarded to the controller — no outputs to wire.

### `AutocompleteResult`

The structured query as the SDK currently understands it. The same object is emitted by `(submitted)` / `onSubmit` when the user submits, by `(resultChange)` / `onResult` after every successful round-trip, and returned by `controller.getResult()` on demand:

| Field | Type | Description |
|---|---|---|
| `query` | `string` | Plain text as the user sees it, trimmed. |
| `raw_query` | `string` | `query` with each completed param replaced by its placeholder token (e.g. `"Create a {{TASK_1}}"`). |
| `completed_params` | `CompletedParam[]` | Filled parameter values in query order, followed by any the user skipped (see below). |
| `identified_params` | `IdentifiedParam[]` | Parameters the server recognised in the user's own words, as `{ parameter, text }` — e.g. `{ parameter: "due_date", text: "Friday" }` when the user typed "by Friday" instead of picking a date. They are not tokenized in `raw_query`, and they are tentative: each response replaces the set, and an entry drops out as soon as its text is edited away. |
| `is_ready` | `boolean` | Whether the server considers the query complete enough to act on. |
| `custom_fields?` | `CustomFieldsReport` | The catalog report of the latest applied response (`applied_filters`, `dropped_filters`, `items`); see [Product strip](#product-strip). Absent (no key) when the response carried none. |
| `custom_fields_stale?` | `true` | Set when `custom_fields` does not answer this query. See "The filters a submit carries" in REFERENCE.md. |

#### Reading the query as it's built

You don't have to wait for submit. `(resultChange)` on the Tier 1 component — `onResult` on the Tier 2 controller — fires after **every** successful round-trip with the result as it now stands, so you can mirror the structured query live: a preview panel, a draft saved as the user goes, analytics on how far they got.

```html
<ai-autocomplete
  (resultChange)="preview = $event"
  (submitted)="run($event)"
></ai-autocomplete>
```

```ts
// Tier 2
const ac = new AIAutocompleteController({
  onResult: (result) => this.saveDraft(result),
  onSubmit: (result) => this.run(result),
});

// Or read it on demand, from a place that has no event handy:
const draft = ac.getResult();
```

What "every successful round-trip" means in practice:

- It fires once per response the SDK applied — including the very first request on init (an empty result) and after a response that promoted text the user had already typed into a completed param.
- It does **not** fire for a request that failed (`(errored)` / `onError` does), was cancelled, or was superseded by a newer one before it returned.
- Keystrokes that haven't been sent yet don't fire it. Typing is debounced and only reaches the server once at least two new characters have been added, so it lags the input by a beat; `getResult()` always reflects the input as it is right now.
- A submit is the last result you saw plus whatever the user typed since. Both are built by the same exported `buildSubmitResult`, so the shapes never drift.

#### Skipped parameters

Pressing <kbd>→</kbd> at the end of the input dismisses the active pill. The dismissal is reported to the server — and included in `completed_params` here — as an entry with no placeholder and the sentinel text `"skipped"`:

```ts
{ placeholder: "", parameter: "goal", text: "skipped", kind: null }
```

Tier 2 consumers who build their own submit payload get the raw skips from the controller (`skippedParams$`, or `getState().skippedParams`) and can fold them in the same way with the exported `buildSubmitResult(text, completedParams, skippedParams, { identifiedParams, isReady })` — the last argument carries `identifiedParams$` / `isReady$` (or their `getState()` fields) so a hand-rolled submit reports the same `identified_params` and `is_ready` the SDK's own results do. Call `controller.prepareSubmit()` first, then pass `controller.getState().identifiedParams` and `controller.getState().isReady`: a typed value with no pill yet joins `identifiedParams` only in that call.

> **Reading `skippedParams$` directly:** the array lasts until `reset()` or a cleared search. The "drop a skip whose parameter got filled" rule is applied when the payload is built, not by pruning the array — so if the user skips `goal` and later fills one, the raw array still holds the `goal` entry. That's deliberate: the filter self-heals if they then delete that param's text, where pruning would discard the signal for good. `buildSubmitResult` applies the rule for you; to apply it elsewhere (say, a "you skipped X" badge), use the exported `withSkippedParams(completedParams, skippedParams)`.

---

## CSS Customization

Styles are bundled with the package; the published library wires its CSS up automatically. Built-in light and dark defaults apply based on `[mode]`.

Every class name the package emits is namespaced — `magicx-aia-*` for the classes it shares with the vanilla core, `aia-*` for its own — so nothing it renders can match a `.container`, `.pill` or `.dropdown` rule in your own stylesheet, and none of its rules can reach your elements. Use the `--aia-*` variables and `data-aia-*` selector hooks below for overrides.

**Page CSS stops at the widget's edge.** Everything inside the input wrapper (`[data-aia-input-wrapper]`) and the dropdown (`[data-aia-dropdown]`) is reset to browser defaults before the SDK's own styles apply, so element and universal rules — `button { … }`, `a { … }`, `* { … }`, a CSS reset, a framework's preflight — never reach it, and inherited typography adjustments (line-height, letter-spacing, text-transform, text-align, …) are pinned at those two roots. Font family, size, weight and text colour still inherit from your page, and a submit button you provide is left to your own stylesheet. The reset sits at specificity (0,0,5), below any rule that names a class, attribute, id or pseudo-class: your `data-aia-*` overrides win, and so does a page rule like `.sidebar button { … }`: scope those to your own markup. A page-wide `:focus-visible` ring still reaches the widget's buttons but never its editor; to show focus on the field, set `--aia-focus-ring`.

### CSS Variables

Override on the host element (via `class`). The variables are declared with `:where()` (zero specificity), so a value you set on the host always wins.

Every variable, with its default, is listed in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "CSS variables".

### Per-mode Overrides

```css
.my-autocomplete[data-mode="light"] {
  --aia-pill-bg: #e2e8f0;
}
.my-autocomplete[data-mode="dark"] {
  --aia-pill-bg: #334155;
}
```

### Short screens

When the open dropdown would run past the edge of the visible screen (most often a phone with its on-screen keyboard up, or a short browser window), it shrinks to the space left and scrolls as one: the options, the product strip and the pill bar move together, so scrolling past the last option brings the products into view. It checks again each time it opens, and while open it follows the keyboard opening and closing and the page scrolling.

While fitted, the dropdown root carries `data-aia-fit`, and its capped height is in its `--aia-dropdown-fit-height` property. Every option shows in that one scroll, so the option list's usual limit of visible rows does not apply.

### Dismissing the keyboard

On a phone or tablet, the shopper can put the keyboard away to see the whole dropdown: a tap on the page, or the keyboard's own done / hide key, closes the keyboard and leaves the dropdown open. The next tap outside the search box and dropdown closes it; scrolling the page or tapping inside the dropdown does not. A tap on a link, button or other field outside it counts as moving on and closes the dropdown at once, as before. With a mouse, a click outside closes it at once, as always. While held open this way, `isDropdownOpen` stays `true` and `isFocused` is `false`.

### Selector Hooks

For styling beyond the CSS variables, target these stable `data-aia-*` attributes (component-internal class names are not part of the public API):

| Attribute | Element |
|---|---|
| `[data-aia-input-wrapper]` | Wrapper around the editor area and the submit button — one of the two roots the SDK isolates from page CSS (the dropdown is the other) |
| `[data-aia-editor]` | Editor area wrapping the contentEditable + inline pill list |
| `[data-aia-input]` | The Tier 1 contentEditable `<div>` that owns typed text and bold completed params |
| `[data-aia-pill-list-container]` | Inline sibling of the editor that holds unfilled-suggestion pills |
| `[data-aia-submit]` | Submit button |
| `[data-aia-pill]` | Each unfilled-suggestion pill |
| `[data-aia-pillbar]` | Pill bar container inside the dropdown |
| `[data-aia-pill-scroll]` | Scrollable pill region inside the bar — carries the horizontal scroll and right-edge fade mask |
| `[data-aia-skip]` | The pill bar's "skip" button: at the header's trailing edge, or alone at the end of a skip-only row. Tune via `--aia-skip-font-size` / `--aia-skip-color` / `--aia-skip-color-hover` / `--aia-skip-hover-bg` |
| `[data-aia-hint-el]` | The empty box's hint: the lead-in and the first starting options, one at a time. Tune via `--aia-hint-color` / `--aia-hint-font-weight` / `--aia-hint-icon-opacity` |
| `[data-aia-option]` | Each suggestion option |
| `[data-aia-scroll-arrow]` | The "more below" arrow on the dropdown — carries `data-aia-visible` while shown |
| `[data-aia-dropdown]` | The dropdown root (listbox). Carries `data-aia-has-products` while the product strip has cards, and `data-aia-fit` while it is fitted to a short screen (see [Short screens](#short-screens)). |
| `[data-aia-datepicker]` | The calendar, rendered in place of the option list for a date parameter |
| `[data-aia-time-wheel]` | The time wheel, rendered in place of the option list for a time parameter |
| `[data-aia-location]` | The location search, rendered in place of the option list for a location parameter without options (`[data-aia-location-input]` is its field, `[data-aia-location-row]` each place) |
| `[data-aia-date-month]` | The "March 2026" header label |
| `[data-aia-date-prev]` / `[data-aia-date-next]` | The month arrows |
| `[data-aia-date-grid]` | The 7-column grid of day cells |
| `[data-aia-date-cell]` | Each day cell. Also carries `[data-aia-option]`, so option-level styling applies to both bodies |
| `[data-aia-products]` | Product strip section (label + row) |
| `[data-aia-products-row]` | The horizontally scrolling row of cards |
| `[data-aia-product]` | Each product card |
| `[data-aia-product-placeholder]` | Media tile showing the placeholder pictogram (`productImageFallback: "image"`) after a missing/blank URL or load error. The existing hook is unchanged. |
| `[data-aia-product-initial]` | The media tile itself when it shows the title initial (`productImageFallback: "initial"`). Decorative (`aria-hidden="true"`); target it to style the background, color, font size and border radius. |

Completed params render as inline `<strong>` elements inside the editor. Override their weight with `[data-aia-input] strong { font-weight: 700; }`.

```css
/* Solid (non-glass) dropdown */
.my-autocomplete [data-aia-dropdown] {
  background: #fff;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
  backdrop-filter: none;
}
```

---

## Sessions

Every `/api/suggest` request carries a `meta.session_id` UUID. A session runs from mount (or the last `reset()`) until the next `reset()`. All requests in one session share the same `session_id`; calling `reset()` starts a new one.

The contract is simple: **after the user submits the query, call `reset()`**. That clears the input and rotates `session_id` so the next session begins clean.

> **Why it matters:** suggestions get sharper as a query develops. Each one
> takes account of what the user has already answered, so the parameters offered
> late in a query are shaped by the choices made early in it — that is what makes
> the experience feel guided rather than like a static list. `session_id` is what
> ties those requests together into one query.
>
> So `reset()` is not bookkeeping: it is how you say "that query is finished".
> Skip it and the next query is treated as a continuation of the last one, and
> its suggestions keep being shaped by answers the user has already moved on
> from — the failure is quiet, and shows up as steadily less relevant options
> rather than as an error.

- **Tier 1 `<ai-autocomplete>`** does this automatically — it calls `reset()` for you after `submitted` fires, for both Enter-key and built-in-button submits.
- **Tier 2 `AIAutocompleteController`** — you own the submit flow, so call `controller.reset()` from your `onSubmit` handler (see the Tier 2 example above) or from your custom button after firing your submit handler.

The id is a plain UUID. Log it next to your own request logs if you want to
correlate a user's report with the query that produced it.

### Visitor id and submits

Pass `visitorId` to tie searches to what the same visitor does later: a UUID v4 kept across page loads, or a function returning one, called only when needed. Or let the SDK keep one with `analyticsConsent` ([REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md)).

Submits from Enter and from `<ai-autocomplete>`'s built-in button are recorded for you. If you render your own submit button (Tier 2), call `controller.recordSubmit(result)` from it, once per submit, with the result you pass to your own submit handler.

## Option Overrides

Supply the options for a parameter yourself instead of taking the server's. Each entry is keyed by the suggestion `parameter` and is a function of the phrase the user has typed for that parameter — return an array for a fixed or computed list, or a promise for one that lives behind a request (the dropdown shows its loading state until it settles). Bind a component field, not an inline literal: the input is forwarded on reference change.

```ts
import type { OptionOverrides } from "@magicx-eng/ai-autocomplete-angular";

@Component({
  template: `
    <ai-autocomplete
      [apiConfig]="apiConfig"
      [optionOverrides]="overrides"
      (submitted)="handleSubmit($event)"
    ></ai-autocomplete>
  `,
})
export class SearchComponent {
  overrides: OptionOverrides = {
    account: () => [
      { text: "Savings", is_tappable: true, kind: null },
      { text: "Checking", is_tappable: true, kind: null },
    ],
    location: async (query, signal) => {
      const res = await fetch(`/api/locations?q=${encodeURIComponent(query)}`, { signal });
      const places = await res.json();
      return places.map((p: { name: string }) => ({ text: p.name, is_tappable: true, kind: null }));
    },
  };
}
```

How it behaves:

- **Called** once the moment the parameter becomes active, with whatever the user has already typed for it (usually `""`, the request for the default list), and again on the SDK's typing debounce with each new phrase — so you can search or page a larger list. Return the same list again if the phrase is already covered.
- **Shown as-is.** The answer is not filtered again by the phrase it was produced for, so a fuzzy match survives. Between two calls the previous answer is filtered locally by what the user types. Typing an option's full text completes the parameter, as it does for a server option.
- **Icons.** When the server sends an icon for the parameter (`icon` / `icon_svg` on the suggestion), each option you return without an `icon_svg` or `image_url` of its own is drawn with it.
- **The server steps back.** Its own options for an overridden type are never shown, and it is not asked for suggestions while an override owns the active parameter — it is asked again when the parameter is answered or skipped. Return an empty list for a typed phrase and the SDK falls back to the server for that phrase (once), the way it does for a parameter with no matching options. An empty list for `""` leaves the parameter on screen with no options.
- **Honour `signal`** — it is aborted when a newer phrase supersedes the call, when the parameter stops being active, and on `destroy()`. A throw or a rejection is logged once and treated as an empty answer, never as a fetch error.

`isLoading$` (and the dropdown's `isLoading`) is true while an answer is pending, the same flag it raises for a suggest request.

## Server-side rendering

The Tier 1 component renders a static shell during SSR and mounts on the client. Tier 2 needs an `isPlatformBrowser` guard: see [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-angular/REFERENCE.md), under "Server-side rendering".

## License

MIT.
