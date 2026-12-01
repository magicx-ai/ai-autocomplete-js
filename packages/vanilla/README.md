# @magicx-eng/ai-autocomplete-vanilla

Intent-1 for any web page: an input and dropdown for search boxes and
other text inputs. As the user types, it suggests the next detail to add and
the options for it. It is plain TypeScript with no dependencies, so it works
with any stack: plain HTML, Vue, Svelte, React or Angular. React and Angular
also have wrappers, `@magicx-eng/ai-autocomplete-react` and
`@magicx-eng/ai-autocomplete-angular`.

## Quick start

```bash
npm install @magicx-eng/ai-autocomplete-vanilla
```

```html
<div id="autocomplete-root"></div>
```

```ts
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";

new AIAutocomplete(document.getElementById("autocomplete-root")!, {
  apiConfig: { apiKey: "pk_v1_your_public_key" },
  onSubmit: (result) => console.log(result.query),
});
```

Pass an empty container element, such as a `div`. The widget builds its own input inside it. Styles are injected at runtime, so there is no CSS file to import.

To get a key, create your product at https://ai-autocomplete.com/edit/logic (it sets what the box suggests), then create a public key at https://ai-autocomplete.com/account/keys. Public keys start with `pk_v1_` and are safe to ship in the browser.

- Docs: https://magicx.ai/intent-1/docs/vanilla/getting-started
- Install with an AI coding agent: https://ai-autocomplete.com/install/vanilla.md
- Product strip and datepicker guides: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), also shipped in the package
- On Shopify? Install [AI Search, by Intent-1](https://apps.shopify.com/ai-autocomplete) to set this up without code.

## Features

- **Three tiers:** the full component, the dropdown on an input you own, or headless state for your own UI.
- **No dependencies:** no framework and no virtual DOM. The ESM entry, styles included, is about 90 KB gzipped.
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
- **Styling:** light and dark themes, CSS variables, stable `data-aia-*` selector hooks, and shadow DOM support.
- **Controlled or uncontrolled:** works on its own or with your own state.
- **TypeScript:** full type definitions, and safe to import during server-side rendering.

## Three Tiers

| Tier | What you get | What you own | Use when |
|---|---|---|---|
| **Tier 1: Full** | Input + dropdown + pills + keyboard + state | Nothing — drop in and go | You want a complete widget with zero setup |
| **Tier 2: Dropdown** | Dropdown + pills + keyboard + state | The input element | You need a custom input (e.g. rich text, search bar) |
| **Tier 3: Headless** | State + controllers + derived data | All DOM | You're building a framework wrapper (React, Vue, Svelte) or need full rendering control |

---

## Tier 1: Full Component

Drop-in. The library creates and owns the input, dropdown, pills, and all DOM.

```ts
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";

const ac = new AIAutocomplete(document.getElementById("root"), {
  apiConfig: { apiKey: "your_api_key" },
  onSubmit: (result) => {
    console.log(result.query);            // "Create a email"
    console.log(result.raw_query);        // "Create a {{TASK_1}}"
    console.log(result.completed_params); // [{ placeholder: "{{TASK_1}}", parameter: "task", ... }]
  },
});
```

No CSS import needed — styles are auto-injected on first instantiation.

### Options

```ts
const ac = new AIAutocomplete(container, {
  // Tier: "full" (default) | "dropdown" | "headless"
  renderMode: "full",

  // API
  apiConfig: { apiKey: "...", authScheme: "Bearer", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
  optionOverrides: { location: async (query, signal) => [...] }, // see "Option Overrides"
  columns: 2,
  maskCompletedText: false, // when true, omits completed params' text from API requests (PII masking)
  commitOnWordEnd: false,   // true = a typed word becomes a chip only once a space, Enter or Tab ends it (exact matches and server identified params). Picking an option is unchanged.
  additionalContext: { tier: "gold" }, // optional user context, to personalize suggestions and options
  language: "es",           // BCP 47 tag sent with every suggestion request and telemetry event. Default: navigator.language, else "en-US"
  productId: "...",         // your product id: the starting state is read from a cacheable URL with no credential; falls back to a suggestion request

  // Appearance
  mode: "auto",               // "light" | "dark" | "auto"
  optionsPosition: "below",   // "above" | "below"
  animations: true,            // press, shimmer, typed placeholder, staggered options, scroll arrow
  optionsStyle: "floating",    // "classic" = the old stroke, size and motion
  pillPlacement: "dropdown",   // "inline" | "dropdown" | "hidden"
  dropdownTrigger: "auto",   // "auto" | "manual" | "hidden"
  closeDropdownOnBlur: true, // false = stay open when the input loses focus
  startingState: true, // false = nothing until the shopper types
  prependPlaceholder: true, // false = show the starting state's lead-in text as a hint only; a picked option is not written after it
  showNonTappableOptions: true, // false = hide non-tappable options from the dropdown
  allOption: false, // true = lead a plain question with an All row that skips it
  locationSearch: true, // false = a location field takes typed text only, no lookups
  showSkipButton: true,     // false = hide the pill bar's "skip" button (trailing edge)
  showOptionIcons: true,    // false = option rows as text only (no icons)
  showChipIcons: true,      // false = completed chips as text only (no icons)
  showChipImages: true,      // false = no option picture on its completed chip
  showChipRemove: false,     // true = each chip ends in a small faint × that removes it in one tap
  showOptionImages: true,    // false = never draw an option's image_url thumbnail
  showOptionCounts: true,    // false = hide an option's item_count

  // Focus
  autoFocus: true,           // focus the input on mount (Tier 1 only)
  focusInputOnSelect: "auto", // a pick focuses the input, except on touch devices, where a tapped pick puts the keyboard away. "always" | "never": see REFERENCE.md

  // Where the stylesheet is injected. Default: the container's own root (the
  // document, or the shadow root the widget is mounted in), so this is only
  // for sending the styles somewhere else. See "Shadow DOM".
  styleRoot: undefined,

  // Product strip. Shown by default from the items the /suggest response
  // reports; false renders no strip.
  showProducts: true,
  // How the strip lays out its cards: a scrolling row, or "list" (the same
  // cards stacked as full-width rows).
  productsLayout: "row",
  // Missing/blank URL or load error: "image" (default) or the title initial.
  productImageFallback: "image",
  // The vendor line above each card's title; false leaves it off.
  showProductVendor: true,
  // Custom source for the strip. Omit it and the server's items are shown.
  products: {
    fetch: (query, signal) => myPlatform.search(query, { signal }),
    transform: (raw) => mapToProducts(raw),
    limit: 8,
  },

  // Custom submit button (Tier 1 only)
  // - undefined (default): renders the built-in arrow button
  // - null: no submit button at all
  // - HTMLElement: replaces the default button. Click events bubble up and trigger submit.
  submitButton: undefined,

  // Clear the input and start a new session after onSubmit (Tier 1 only).
  // false keeps the query in place — e.g. when onSubmit navigates away.
  resetOnSubmit: true,

  // Events
  onSubmit: (result) => { ... },
  onResult: (result) => { ... },           // after every successful round-trip — see "Reading the query as it's built"
  onError: (error) => { ... },
  onChange: (text) => { ... },
  onParamsChange: (params) => { ... },
  onFocus: () => { ... },
  onBlur: () => { ... },
  onProductSelect: (product) => { ... },   // see "Product strip"
  onProductAddToCart: (product) => { ... },  // see "Add to cart"

  // Controlled mode
  value: "initial text",
  completedParams: [],
});
```

Product display options apply to both `renderMode: "full"` and
`renderMode: "dropdown"`, at construction and through `update()`:

| Option | Type | Default | Description |
|---|---|---|---|
| `showProducts?` | `boolean` | `true` | Show product cards whenever there are products to display. |
| `productsLayout?` | `"row" \| "list"` | `"row"` | Lay out cards as a scrolling row or a vertical list. |
| `seeAllResults?` | `boolean` | `false` | Tier 1 only (React's `<AIAutocomplete>` has it too). End the dropdown in a "See all results" button that submits like Enter, shown while there is typed text. The dropdown then keeps its full width at every step. It shows a spinner while its submit is in progress. |
| `submitProgress?` | `boolean` | `true` | Show a spinner and ignore repeats on a submit or product tap while your page loads. `false` turns it off. See "While your page loads" in REFERENCE.md. |
| `awaitAnswerOnSubmit?` | `boolean` | `false` | A submit waits for the answer to its own query. See "The filters a submit carries" in REFERENCE.md. |
| `productImageFallback?` | `"image" \| "initial"` | `"image"` | Fallback for a missing or blank product image URL, or an image load error. `"image"` shows the placeholder pictogram; `"initial"` shows the title initial. A working image still takes priority. See [Product strip](#product-strip). |
| `showProductVendor?` | `boolean` | `true` | Whether product cards draw the product's `vendor` as a line above the title. Set to `false` when your product titles already name the brand, so a card does not show it twice. See [Product strip](#product-strip). |

### Methods

```ts
ac.focus();                    // Focus the input
ac.blur();                     // Blur the input
ac.reset();                    // Clear everything, re-fetch, and start a new session
ac.destroy();                  // Remove DOM, listeners, timers
ac.setMode("dark");            // Switch color mode
ac.update({ animations: false, optionsPosition: "above" });
ac.selectProduct(product);     // Emit onProductSelect (Tier 3 / custom strips)
ac.addProductToCart(product);  // Call onProductAddToCart (Tier 3 / custom strips)
ac.prepareSubmit();            // Prepare the typed word before your own button builds a result
ac.getResult();                // The AutocompleteResult as it stands right now
ac.awaitSubmitResult();        // Async: the result to submit, with its answer
ac.getRequestId();             // The latest applied /suggest request ID, or null
```

`ac.getRequestId()` returns the `meta.request_id` of the latest applied `/suggest` request. Use this ID to join your own events to the suggestion response that was on screen. It returns `null` before a response applies and after `reset()`, until a new response applies. While a request is pending, it keeps the previous applied ID. Superseded responses do not change it.

> **Tier 1 auto-resets** after both Enter key and built-in submit-button clicks — your `onSubmit` runs, then the SDK clears the input and starts a new session. You don't need to call `ac.reset()` yourself in Tier 1. Pass `resetOnSubmit: false` to keep the query in place instead — useful when `onSubmit` navigates to a results page, where a cleared field would flash empty until the next page paints — and call `ac.reset()` yourself when you want a fresh session.

> `autoFocus`, `focus()`, and `blur()` only operate on the contentEditable editor the library owns (Tier 1 / `renderMode: "full"`). In Tier 2/3, the consumer owns the input and calls `.focus()` / `.blur()` on their own element; the `onFocus` / `onBlur` callbacks still fire whenever `setFocused()` is called.

> **Backspace into a completed param** — pressing Backspace while the caret is inside (or immediately after) a bold completed param drops the param's "completed" status and removes one grapheme before the caret. The remaining text stays in the editor as plain (un-bold) text so the user can keep editing instead of losing the whole phrase.

> **Re-edit a completed param** — tapping a bold completed param enters *re-edit mode*. The dropdown re-opens with the cached options the server originally returned for that param. Typing atomically replaces the bold (and re-promotes it to bold if what you type exactly matches one of the cached options); clicking an option replaces it with the new selection; pressing Escape or moving the caret out exits without changes.

> **Caret placement after a completion** — whenever a completed param is added (by any means — option click, exact-match typing, or re-edit), the caret lands right after the trailing space following the bold so typing can continue immediately. A space is inserted if one wasn't already there.

### While your page loads

A submit (Enter, the arrow, "See all results") and a product card tap show a spinner and ignore repeats until your page takes over. Details, `isSubmitting` and `holdSubmit()`: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "While your page loads".

### Product strip

The dropdown shows a row of product cards under the options whenever there are products to show. By default they are the items the `/suggest` response reports as matching the query. When a card is picked, `onProductSelect` fires; the SDK never navigates. `showProducts: false` turns the strip off, `productsLayout: "list"` stacks the cards as rows, and `productImageFallback` sets what a card shows when it has no image. The full guide, with the `Product` shape, sold-out badges and accessibility, is in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Product strip".

#### Add to cart

Pass `onProductAddToCart` and every card that isn't sold out gets a cart button; pressing it calls your handler, and the SDK never touches a cart. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Add to cart".

#### The catalog report (`customFields`)

Each response that read the catalog says which of the query's constraints it applied (`applied_filters`), which it dropped (`dropped_filters`) and how many items are left (`items.total`). Read it from `customFields` on state, or from `custom_fields` on `AutocompleteResult`. `null` means no catalog was read for that response. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "The catalog report".

When the search finds no item, `blocking_filters` names each condition whose removal finds items, with the count. The SDK greys out those chips and gives each a "×" that removes it, even with `showChipRemove` off. The chips are on state as `blockingChips`; the opacity is the `--aia-blocking-chip-opacity` token (default `0.5`).

#### Change product cards before display

`mapProducts(products, items)` changes the cards before they show (to put in the shopper's own prices, say), and `refreshProducts()` maps them again when your data arrives. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Change product cards before display".

#### Your own product search (`products`)

Set `products` to fill the cards from your own search. You write a `fetch` that honours the abort signal and a `transform` that maps the response to `Product` objects; the SDK keeps the UI, the timing and the order of responses. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Your own product search".

#### Custom submit button

```ts
const myButton = document.createElement("button");
myButton.className = "my-button";
myButton.textContent = "Go";

new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },
  onSubmit: (result) => { ... },
  submitButton: myButton, // replaces the default; clicks trigger submit
});

// Or hide the button entirely:
new AIAutocomplete(container, { ..., submitButton: null });
```

### Datepicker

When the next parameter is a date, the dropdown shows a calendar instead of a list of options, and a date-range parameter gets the same calendar answered in two clicks. Nothing is needed to switch it on. The date is committed the way a person writes it (`Tuesday`, `March 23`, `March 23 2027`), and `parseDate` reads it back as a `Date`. Keyboard use, dates the user types and date ranges are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Datepicker".

### Time picker

When the next parameter is a time, the dropdown shows a time wheel instead of a list of options. Nothing is needed to switch it on. The time is committed as `7:30 PM`, and the 24-hour value is on the parameter's `metadata` under `TIME_META_KEY`. Keyboard use and re-editing are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Time picker".

### Multiple selections

A suggestion with `type: { kind: "multi_select" }` shows checkbox options and a Done button. Each picked value gets its own `completed_params` entry, and the input shows one chip for the group. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Multiple selections".

### Location search

A location parameter the server sends without options gets a search field that looks up any city or address through the MagicX server. If `apiConfig.endpoint` points at a proxy with its own path, set `apiConfig.locationEndpoint` too. `locationSearch: false` takes typed text only, and an `optionOverrides` entry for the parameter replaces the search. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "Location search".

## Tier 2: Dropdown Only

You own the input. The library renders the dropdown with pills inside a container you provide.

```ts
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";

const input = document.getElementById("my-input");
const dropdownContainer = document.getElementById("my-dropdown");

const ac = new AIAutocomplete(dropdownContainer, {
  renderMode: "dropdown",
  apiConfig: { apiKey: "your_api_key" },
  onChange: (text) => {
    // Keep your input in sync when the library updates text (e.g. option selected)
    if (input.value !== text) input.value = text;
  },
  onSubmit: (result) => console.log(result),
});

// Wire your input → library
input.addEventListener("input", () => ac.handleTextChange(input.value));
input.addEventListener("keydown", (e) => ac.handleKeyDown(e));
input.addEventListener("focus", () => ac.setFocused(true));
input.addEventListener("blur", () => ac.setFocused(false));
```

Pills always render inside the dropdown in this mode. The library creates the dropdown DOM inside your container — you just provide the element and wire up your input's events.

The [product strip](#product-strip) works here too: it renders inside the dropdown the library owns, from the server's items by default, and `products` / `showProducts` / `productImageFallback` / `showProductVendor` / `onProductSelect` behave exactly as in Tier 1.

> Focus/blur wiring is required when `dropdownTrigger` is `"auto"` (the default) — the dropdown only opens while the input is focused. Without `setFocused()`, the dropdown will never open.

If your input is a scrollable `contenteditable` rather than the `<input>` above, see [Keeping the caret visible](#keeping-the-caret-visible) — placing the caret is yours to do in this mode, and so is scrolling to it.

---

## Tier 3: Headless

No DOM at all. You get state, controllers, and derived data. You render everything yourself.

This is what framework wrappers (React, Vue, Svelte) use under the hood.

```ts
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";

const ac = new AIAutocomplete(document.createElement("div"), {
  renderMode: "headless",
  apiConfig: { apiKey: "your_api_key" },
  onSubmit: (result) => console.log(result),
});

// Read state
const state = ac.getState();
// state.text, state.completedParams, state.suggestions,
// state.segments, state.filteredOptions, state.actionableSuggestions,
// state.placeholderText, state.isDropdownOpen, state.activeDropdownIndex,
// state.newParamId, state.isLoading, state.isReady, state.error

// Subscribe to state changes. The listener receives the full state shape
// (raw inputs + derived fields like `segments`, `actionableSuggestions`,
// `filteredOptions`, `placeholderText`, `isDropdownOpen`).
const unsub = ac.subscribe((state) => {
  renderMyInput(state.text, state.placeholderText);
  renderMyPills(state.actionableSuggestions);
  renderMyDropdown(state.filteredOptions, state.activeDropdownIndex, state.isDropdownOpen);
  renderMySegments(state.segments, state.newParamId);
});

// Forward user actions → library
myInput.addEventListener("input", () => ac.handleTextChange(myInput.value));
myInput.addEventListener("keydown", (e) => ac.handleKeyDown(e));
myInput.addEventListener("focus", () => ac.setFocused(true));
myInput.addEventListener("blur", () => ac.setFocused(false));
myOptionEl.addEventListener("click", () => ac.selectOption(option));
myPillEl.addEventListener("click", () => ac.setActivePill(index));

// Cleanup
ac.destroy();
unsub();
```

> **Custom (rich-text) editors:** the wiring above assumes `myInput` is a `<textarea>`/`<input>`, whose caret the library reads directly. If you're driving a contentEditable or rich-text editor instead, also call `ac.handleCaretMove(offset)` on selection changes (with the caret as a plain-text offset) so arrow keys can move from the input into the dropdown.


> **Datepicker in a custom UI.** For a date parameter, `state.activeFormatType` is `"date"` and `state.filteredOptions` holds that month's day cells. Each cell's `text` is the date it commits (`"March 23"`, or `"Tuesday"` inside the next week), so rendering them as a plain list already works — `selectOption(cell)` behaves exactly as it does for an option. To draw an actual calendar, read `state.dateView` for the month on show, `cellDay(cell)` for the number to paint, and call `showPreviousMonth()` / `showNextMonth()` to page. Cells that pad the start and end of the month have `is_tappable: false`. For a **range** parameter `activeFormatType` is `"date-range"` and the same `selectOption(cell)` is called twice: the first records the start (`state.dateRangeStart` holds it, and nothing is committed yet), the second commits the span. `dateCellMarks` and `visibleDateRange` are exported to paint the two ends and the band between them the way the built-in calendars do. A `"date"` question can also ask the end of a range whose start is already known. Then `state.dateFloor` holds that start: mark it, dim the days before it (`isDimmedDay` and `dateFloorFor` are exported for this), and note that picking one of them does nothing.

> **Option icons.** An option may carry an icon: `icon_svg` is inline SVG markup and `icon` its name. The built-in dropdown draws the SVG before the option's text, in the text color. When rendering options yourself, pass `icon_svg` through the exported `sanitizeOptionIconSvg` before inserting it — it reduces the markup to plain vector drawing and returns `null` for anything else — and use `optionLabel(option)` for the text — it is the option's `text` alone; `icon` is the icon's name and is never shown as text, even when `icon_svg` is missing or fails to draw. A picked option's `icon` / `icon_svg` are copied onto its completed parameter, and the chip in the input draws the glyph before its text. Both surfaces can be switched off: `showOptionIcons: false` renders option rows as text only and `showChipIcons: false` renders chips as text only; either way the icon element is omitted rather than hidden.

> **Option pictures and counts.** An option may also carry `image_url` — a picture of the best-matching catalog item offering it — and `item_count`, how many items offer it (each is present only when the server includes it; when it includes counts, the options also arrive ordered by them, most items first; a starting state carries pictures but no counts). The built-in dropdown draws the picture as a square thumbnail before the option's text (in place of its `icon_svg`, so a row never leads with two visuals) and the count as a muted label at the row's trailing edge (`"12 items"`). Icons and pictures are all-or-nothing per list: if any tappable option would draw neither, no row draws one, so a list never mixes rows with and without a leading visual (non-tappable rows don't count). A custom dropdown can apply the same rule with the exported `optionsShowLeadingVisuals(options, showIcons, showImages)`. The unit word after the number is a token: set `--aia-option-count-unit: "sneakers"` to name what is being counted, `--aia-option-count-unit-one: "sneaker"` for a count of 1 (it falls back to the plural token), or `--aia-option-count-unit: ""` for the number alone. When rendering options yourself, pass `image_url` through the exported `optionImageSrc` before using it as an `<img src>` — it returns the URL only when it is `http(s)` and `null` otherwise — and `formatOptionCount(option.item_count)` gives the number the built-in rows print (`null` when there is no count); `optionCountLabel(count, unit?)` appends a unit for a dropdown that prints the word itself (`"item"` / `"items"` by default; one word, a `{ one, other }` pair, or `""` for none). Both surfaces can be switched off: `showOptionImages: false` renders rows without pictures (an option's icon then draws instead) and `showOptionCounts: false` hides the counts. A picked option's `image_url` is copied onto its completed parameter too, and the chip in the input draws it as a small rounded tile before its text, in place of the icon; `showChipImages: false` renders chips without pictures (the icon then draws instead). Its size and colour tokens are in REFERENCE.md, under "Option pictures and counts".

> **Removing a chip.** With `showChipRemove: true`, every chip in the input ends in a small, faint "×"; one tap or click on it removes that chip, the same result as Backspace at the chip's trailing edge (`removeParam(id)` does the same from code). Chips the server identified in typed text get one too. The × reads `--aia-chip-remove-opacity` (0.32) and `--aia-chip-remove-opacity-hover` (0.7).

> **Parameter names under options.** An option that completes the word being typed (the server's `traditional_autocomplete` suggestion) can read the same as an option of another parameter, so the built-in dropdown draws the name of the parameter it answers under its text, muted and smaller (`Flavor`, `Subcategory`); the SDK sets it as `parameterLabel` from the option's `parameter_label` when the server sends one (the name the merchant gave the parameter, such as `Brand` for `vendor`), else from its `parameter`. It reads `--aia-option-parameter-font-size` (12px), `--aia-option-parameter-color` and `--aia-option-parameter-opacity` (0.6).

### State shape (`CoreState`)

| Field | Type | Description |
|---|---|---|
| `text` | `string` | Current input text |
| `completedParams` | `CompletedParamState[]` | Filled parameters |
| `suggestions` | `Suggestion[]` | All suggestions from server (including placeholder type) |
| `actionableSuggestions` | `Suggestion[]` | Non-placeholder suggestions (the pills) |
| `filteredOptions` | `SuggestionOption[]` | Options for the active suggestion, filtered by current query. For a date parameter these are the visible month's day cells instead — each cell's `text` is the date it commits (`"March 23"`, or `"Tuesday"` inside the next week), and cells padding the start/end of the month have `is_tappable: false`. |
| `activeFormatType` | `"options" \| "date" \| "date-range"` | How the active parameter is answered: pick an option, pick a date, or pick a span of dates. Both date formats show a calendar instead of the option list; `"date-range"` takes two clicks, a start and an end. Typing does not filter it — the text is treated as a new query. |
| `dateView` | `DateMonthView \| null` | The month the calendar is showing (`{ year, month }`, 0-based month). Null unless `activeFormatType` is a calendar one. |
| `dateRangeStart` | `string \| null` | While a range is half-picked, the start already chosen, as `YYYY-MM-DD`. Null at every other moment, including for every non-range parameter. |
| `dateFloor` | `string \| null` | The earliest day the active date question takes, as `YYYY-MM-DD`. Set while a single-date question asks the end of a date range whose start is already known: the built-in calendar marks that start, dims the days before it, and no earlier day can be picked. Null at every other moment. |
| `segments` | `Segment[]` | Input text split into typed text vs completed params — completed segments render as bold `<strong>` runs inside the editor |
| `placeholderText` | `string` | Placeholder text from server suggestions (joined `placeholder`-type suggestion texts) |
| `activeDropdownIndex` | `number` | Highlighted option index (-1 = none) |
| `isDropdownOpen` | `boolean` | Whether the dropdown should be visible |
| `newParamId` | `string \| null` | ID of the most recently added param (for shimmer animation) |
| `isLoading` | `boolean` | Fetch in progress. The Tier 1 / Tier 2 renderers gate the loading state additionally on `!inSelectionAnimation` and `!editingParam`. |
| `optionQuery` | `string` | The phrase the active parameter's options are filtered by — what the user has typed for it, trimmed — or the replacement typed so far during a re-edit. This is what an [option override](#option-overrides) is asked with. |
| `isSearchingOptions` | `boolean` | True while an [option override](#option-overrides) for the parameter on screen has been asked and hasn't answered. Render the same loading state you render for `isLoading`; the built-in dropdowns do. |
| `inSelectionAnimation` | `boolean` | True for the 170 ms after a user-initiated option tap so the press animation can finish before the dropdown switches to the loading state. |
| `editingParam` | `CompletedParamState \| null` | When non-null, the user is re-editing a bold completed param; cached options remain visible and the loading state is suppressed. |
| `products` | `Product[]` | What the product strip shows: the items the latest response reported as matching the query, or the results of a custom `products` search. See [Product strip](#product-strip) — Tier 3 consumers render their own cards and call `selectProduct(product)` to emit `onProductSelect`. |
| `customFields` | `CustomFieldsReport \| null` | The catalog report the latest response carried — applied and dropped filters, and the matching items' count and list — or `null` when it carried none. See [The catalog report](#the-catalog-report-customfields). |
| `isReady` | `boolean` | Server indicates query is complete |
| `error` | `Error \| null` | Last fetch error |

### Actions

| Method | Description |
|---|---|
| `handleTextChange(value)` | Call when user types. Handles capitalization, param reconciliation, filter updates. |
| `showPreviousMonth()` / `showNextMonth()` | Page the calendar a month at a time; paging never commits anything. Tier 1 and Tier 2 wire the built-in month arrows to these, so you only need them for a hand-rolled calendar. No-ops unless the active parameter is a date. Moving on to a different parameter resets the calendar to the current month. |
| `handleKeyDown(event)` | Forward keyboard events. Handles arrow nav, Enter, Tab, Escape. |
| `setFocused(focused)` | Notify the library that the input has focus. Required for `dropdownTrigger: "auto"` in Tier 2/3 — the dropdown only opens while focused. |
| `handleCaretMove(offset)` | Report the caret position (plain-text offset). For a **custom editor** that isn't a `<textarea>`/`<input>` (e.g. contentEditable / rich-text), this is what lets arrow keys move into the dropdown. The library reads a `<textarea>`/`<input>`'s caret directly, so you only need this for custom editors. |
| `selectOption(option)` | Select a dropdown option. Updates text, creates completed param, triggers shimmer. |
| `setActiveDropdownIndex(index)` | Set the highlighted option (for mouse hover). |
| `setActivePill(index)` | Reorder pills — moves pill at `index` to front (active). |
| `skipActivePill()` | Skip the active pill — same action as → / the dropdown's skip button. Records it in `skippedParams`; no-ops during re-edit and the post-selection window. Use it to drive a custom skip affordance (e.g. with `showSkipButton: false`). |
| `removeLastParam()` | Remove the last completed param from state. The text stays in the input as plain text. |
| `removeParam(paramId)` | Remove the chip with that id (completed or identified), the same result as Backspace at the chip's trailing edge; the chip's × (`showChipRemove`) calls it. Any value's id of one multi-select answer removes its joined chip. Returns `false`, changing nothing, when no chip has that id. |
| `clearNewParamId()` | Clear shimmer animation state. |
| `reset()` | Clear all state, re-fetch initial suggestions, and start a new session (rotates `session_id`). Call this after handling submit. |
| `prepareSubmit()` | Call before building a submit result from your own button: a typed word equal to exactly one completion candidate becomes a completed param, as on Enter, and a typed value returned with no pill yet (`state: "need_confirmation"`) joins `identifiedParams` if the text is unchanged since. Then read `getState()`, or use `awaitSubmitResult()`. |
| `recordSubmit(result)` | Record a submit from a button you render. Enter and the built-in button are recorded for you; call this once per submit from your own button. |
| `setValue(text)` | Set text (controlled mode). Text set this way is not reported as the user starting a search. |
| `prefillText(text)` | Fill the field with text the user did not type — e.g. a query carried over from the previous page — and handle it like typing: suggestions are fetched and the text is recognized. Not reported as the user starting a search. |
| `setCompletedParams(params)` | Set completed params (controlled mode). |
| `setMode(mode)` | Switch color mode at runtime. |
| `update(opts)` | Update multiple options at once (e.g. `animations`, `pillPlacement`, `dropdownTrigger`, `optionsPosition`). |
| `getState()` | Get a snapshot of the current state. Useful for initial read before subscribing. |
| `subscribe(listener)` | Subscribe to state changes. The listener receives the full state (raw inputs + derived fields). Returns unsubscribe function. |
| `destroy()` | Cleanup — abort fetches, clear timers, remove listeners. |

### Building a framework wrapper

The pattern for any framework:

1. Create a headless instance on mount
2. Subscribe to state → map to framework reactivity (`useState`, `ref()`, `writable()`)
3. Render your own components using the state
4. Forward user events (input, keydown, click) → core actions
5. Destroy on unmount

### Keeping the caret visible

Tier 1 handles this for you. In Tiers 2 and 3 you own the editor, so if you
render your own `contenteditable` that can scroll — held to one line with
`overflow-x`, or capped in height — call `scrollCaretIntoView` after you move
the caret yourself:

```ts
import { scrollCaretIntoView } from "@magicx-eng/ai-autocomplete-vanilla";

// ...right after placing the caret
scrollCaretIntoView(editorElement);
```

A browser scrolls an editor to the caret while the user types, but not when the
caret is moved by script — so answering a parameter can otherwise leave the
caret, and everything typed next, outside the visible box.

It scrolls only the nearest scrollable box around the element you pass, and
never the page. It is a no-op when nothing overflows, when the caret is already
visible, and when the caret is not inside the element you pass — which includes
a plain `<input>` or `<textarea>`, whose caret the document selection cannot
reach. Those are the browser's to scroll, not this helper's.

---

## API Reference

### `APIConfig`

A discriminated union: `APIKeyConfig | AccessTokenConfig`.

#### API Key Mode (default)

```ts
{
  apiKey: "your_api_key",
  authScheme: "Bearer",         // or "Basic"
  endpoint: "https://api.ai-autocomplete.com/api/suggest", // optional, this is the default
  appIdentifier: "my-app",      // optional
  headers: { "X-Custom": "v" }, // optional
}
```

#### Access Token Mode

```ts
{
  type: "accessToken",
  getAccessToken: async () => {
    const res = await fetch("/api/ac-token");
    const { access_token, expires_at } = await res.json();
    // expires_at is Unix seconds; the SDK's expiresAt is Unix milliseconds.
    return { accessToken: access_token, expiresAt: expires_at * 1000 };
  },
  endpoint: "https://api.ai-autocomplete.com/api/suggest", // optional, this is the default
}
```

The SDK handles token refresh transparently: if a request returns 401, it calls `getAccessToken` once, retries, and only surfaces an error if the retry also fails. Concurrent 401s share a single refresh call. Tokens are refreshed proactively 30 seconds before `expiresAt` (Unix milliseconds).

### `AutocompleteResult`

The structured query as the SDK currently understands it. The same object is passed to `onSubmit` when the user submits, to `onResult` after every successful round-trip, and returned by `ac.getResult()` on demand:

| Field | Type | Description |
|---|---|---|
| `query` | `string` | Plain text as the user sees it, trimmed. |
| `raw_query` | `string` | `query` with each completed param replaced by its placeholder token (e.g. `"Create a {{TASK_1}}"`). |
| `completed_params` | `CompletedParam[]` | Filled parameter values in query order, followed by any the user skipped (see below). |
| `identified_params` | `IdentifiedParam[]` | Parameters the server recognised in the user's own words, as `{ parameter, text }` — e.g. `{ parameter: "due_date", text: "Friday" }` when the user typed "by Friday" instead of picking a date. They are not tokenized in `raw_query`, and they are tentative: each response replaces the set, and an entry drops out as soon as its text is edited away. |
| `is_ready` | `boolean` | Whether the server considers the query complete enough to act on. |
| `custom_fields?` | `CustomFieldsReport` | The catalog report of the latest applied response (`applied_filters`, `dropped_filters`, `items`) — see [Product strip](#product-strip). Absent (no key) when the response carried none. |
| `custom_fields_stale?` | `true` | Set when `custom_fields` does not answer this query. See "The filters a submit carries" in REFERENCE.md. |

#### Reading the query as it's built

You don't have to wait for submit. `onResult` fires after **every** successful round-trip with the result as it now stands, so you can mirror the structured query live — a preview panel, a draft saved as the user goes, analytics on how far they got:

```ts
const ac = new AIAutocomplete(el, {
  onResult: (result) => {
    preview.textContent = result.raw_query;
    if (result.is_ready) enableRunButton();
  },
  onSubmit: (result) => run(result),
});

// Or subscribe later / more than once:
const off = ac.on("result", (result) => save(result));

// Or read it on demand, from a place that has no event handy:
const draft = ac.getResult();
```

What "every successful round-trip" means in practice:

- It fires once per response the SDK applied — including the very first request on mount (an empty result) and after a response that promoted text the user had already typed into a completed param.
- It does **not** fire for a request that failed (`onError` does), was cancelled, or was superseded by a newer one before it returned.
- Keystrokes that haven't been sent yet don't fire it. Typing is debounced and only reaches the server once at least two new characters have been added, so `onResult` lags the input by a beat; `ac.getResult()` always reflects the input as it is right now.
- A submit is the last result you saw plus whatever the user typed since. Both are built by the same exported `buildSubmitResult`, so the shapes never drift.

#### Skipped parameters

Pressing <kbd>→</kbd> at the end of the input dismisses the active pill. The dismissal is reported to the server — and included in `completed_params` here — as an entry with no placeholder and the sentinel text `"skipped"`:

```ts
{ placeholder: "", parameter: "goal", text: "skipped", kind: null }
```

Skipped entries are appended after the filled params (they have no position in the query) and are deduped by parameter. A skip is dropped if a param of the same parameter ends up filled anyway. Skipping the last available pill triggers an immediate request so the server can suggest something else; earlier skips ride along on the next request. `reset()` clears them, as does clearing the search back to the starting state.

> **Reading `state.skippedParams` directly:** the array lasts until `reset()` or a cleared search. The "drop a skip whose parameter got filled" rule is applied when the payload is built, not by pruning the array — so if the user skips `goal` and later fills one, the raw array still holds the `goal` entry. That's deliberate: the filter self-heals if they then delete that param's text, where pruning would discard the signal for good. Apply the same rule yourself with the exported `withSkippedParams(completedParams, skippedParams)`.

### Event Subscription

```ts
const off = ac.on("submit", (result) => { ... });
off(); // unsubscribe

// Multiple listeners on the same event are supported — each `on()` call adds
// a listener; the returned function removes only the listener it registered.
const offA = ac.on("change", logToAnalytics);
const offB = ac.on("change", syncToStore);
```

Events: `submit`, `result`, `error`, `change`, `paramsChange`, `stateChange`, `focus`, `blur`, `productSelect`.

`result` carries an `AutocompleteResult` after every successful round-trip — see [Reading the query as it's built](#reading-the-query-as-its-built). Prefer it over `stateChange` when what you want is the structured query: `stateChange` fires on every internal update (focus, highlight, keystroke) and hands you raw state you would have to assemble yourself.

**Errors in your callbacks are contained.** A listener that throws is logged to the console (once per event per instance) and the remaining listeners still run — the SDK's own state is unaffected, so a bug in one handler can't stall the widget. The same holds for `subscribe()` listeners and `optionOverrides` functions; an override that throws or rejects is logged once per instance and treated as an empty answer, never as a fetch error. One exception is deliberate: if an `onSubmit` handler throws, Tier 1 skips its auto-reset so the user's typed query isn't cleared out from under a failed submit.

Constructor callbacks (`onSubmit`, `onChange`, etc.) are registered once at construction as the initial listener for that event. Use `on()` for any additional or replacement listeners. **`update()` does not swap event listeners** — use `on()` for dynamic listener management.

**`subscribe()` vs `on()`:** Use `on()` for specific events (submit, error, text change). Use `subscribe()` (Tier 3) for full state updates — every `subscribe` callback receives the merged input + derived state, ready to read.

---

## CSS Customization

Styles are auto-injected at runtime (Tier 1 and Tier 2). No CSS import needed. The component ships built-in light and dark defaults.

Every class name the core emits is namespaced — `magicx-aia-*` (plus the bare `magicx-aia` root) and `aia-*` for the layout primitives — so nothing it renders can match a `.container`, `.pill` or `.dropdown` rule in your own stylesheet, and none of its rules can reach your elements.

**Page CSS stops at the widget's edge.** Everything inside the input wrapper (`[data-aia-input-wrapper]`) and the dropdown (`[data-aia-dropdown]`) is reset to browser defaults before the SDK's own styles apply, so element and universal rules — `button { … }`, `a { … }`, `* { … }`, a CSS reset, a framework's preflight — never reach it, and inherited typography adjustments (line-height, letter-spacing, text-transform, text-align, …) are pinned at those two roots. Font family, size, weight and text colour still inherit from your page, and a submit button you provide is left to your own stylesheet. The SDK's inline icons are covered too: a page's `svg { display: block; max-width: 100%; margin: … }` or `svg { width: 100%; fill: currentColor }` leaves the submit arrow, the scroll chevron and the option icons as drawn. The reset sits at specificity (0,0,5), below any rule that names a class, attribute, id or pseudo-class: your `data-aia-*` overrides win, and so does a page rule like `.sidebar button { … }`: scope those to your own markup. A page-wide `:focus-visible` ring still reaches the widget's buttons but never its editor; to show focus on the field, set `--aia-focus-ring`. For complete isolation, including class-scoped page rules, mount the widget in a shadow root — see [Shadow DOM](#shadow-dom).

### Shadow DOM

Mount the container inside a shadow root and the widget works there — the stylesheet is injected into that root rather than `document.head`, and the caret is read from the root that owns the editor:

```js
const host = document.querySelector("#autocomplete-host");
const root = host.attachShadow({ mode: "open" });
const container = document.createElement("div");
root.appendChild(container);

const ac = new AIAutocomplete(container, { apiConfig: { apiKey: "..." } });
```

Nothing to configure: the root is derived from the container. Light-DOM mounts are unaffected, and a page can hold both — each root gets the stylesheet.

This is the way to embed the widget in a page whose CSS you don't control. In the light DOM every page rule reaches the widget, and the ones that reach it by element (`footer`, `kbd`, `a`) or with `!important` win over the SDK's own classes. A shadow root ends that: page rules stop at the boundary. Note that the same boundary stops **your** page CSS too, so the [selector hooks](#selector-hooks) below have to be applied from inside the shadow root (or through the `--aia-*` variables, which inherit across it — set them on the host).

`styleRoot` overrides where the styles land, for the rare mount whose container root isn't where they should go. It's applied once, at construction.

### CSS Variables

Override these on the container element. The variables are declared with `:where()` (zero specificity), so a value you set on the container always wins without `!important`.

Every variable, with its default, is listed in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md), under "CSS variables".

### Per-mode Overrides

```css
#my-autocomplete[data-mode="light"] {
  --aia-pill-bg: #e2e8f0;
}
#my-autocomplete[data-mode="dark"] {
  --aia-pill-bg: #334155;
}
```

### Live Preview

```ts
document.getElementById("my-autocomplete")
  .style.setProperty("--aia-pill-bg", newColor);
```

### Short screens

When the open dropdown would run past the edge of the visible screen (most often a phone with its on-screen keyboard up, or a short browser window), it shrinks to the space left and scrolls as one: the options, the product strip and the pill bar move together, so scrolling past the last option brings the products into view. It checks again each time it opens, and while open it follows the keyboard opening and closing and the page scrolling.

While fitted, the dropdown root carries `data-aia-fit`, and its capped height is in its `--aia-dropdown-fit-height` property. Every option shows in that one scroll, so the option list's usual limit of visible rows does not apply.

### Dismissing the keyboard

On a phone or tablet, the shopper can put the keyboard away to see the whole dropdown: a tap on the page, or the keyboard's own done / hide key, closes the keyboard and leaves the dropdown open. The next tap outside the search box and dropdown closes it; scrolling the page or tapping inside the dropdown does not. A tap on a link, button or other field outside it counts as moving on and closes the dropdown at once, as before. With a mouse, a click outside closes it at once, as always. While held open this way, `isDropdownOpen` stays `true` and `isFocused` is `false`.

### Selector Hooks

For styling beyond the CSS variables, target these stable `data-aia-*` attributes:

| Attribute | Element |
|---|---|
| `[data-aia-input-wrapper]` | Wrapper around the editor area and the submit button — one of the two roots the SDK isolates from page CSS (the dropdown is the other) |
| `[data-aia-editor]` | Editor area wrapping the contentEditable + inline pill list |
| `[data-aia-input]` | The contentEditable `<div>` that owns typed text and bold completed params. Replaces the previous `[data-aia-textarea]` selector. |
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

Completed params render as inline `<strong>` elements inside the editor. Override their weight with `[data-aia-input] strong { font-weight: 700; }` — a selector that names the editor wins without `!important`, while a bare `strong { … }` page rule is kept out by the isolation reset.

The vanilla core also exposes stable BEM class names (`magicx-aia-*`); both can be used.

```css
/* Solid (non-glass) dropdown */
#my-autocomplete [data-aia-dropdown] {
  background: #fff;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
  backdrop-filter: none;
}
```

---

## Sessions

Every `/api/suggest` request carries a `meta.session_id` UUID. A session runs from instance construction (or the last `reset()`) until the next `reset()`. All requests in one session share the same `session_id`; calling `reset()` starts a new one.

- **Tier 1 (`renderMode: "full"`)** — the SDK auto-resets after both Enter key and built-in submit-button clicks. Your `onSubmit` runs first, then the SDK clears the input and starts a new session. With `resetOnSubmit: false` it doesn't, and the session continues until you call `reset()`.
- **Tier 2/3 (`renderMode: "dropdown" | "headless"`)** — you own the input and submit flow, so you must call `ac.reset()` yourself from your `onSubmit` handler (or from your custom submit button after firing `onSubmit`).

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

The id is a plain UUID. Log it next to your own request logs if you want to
correlate a user's report with the query that produced it.

```ts
// Tier 2/3 — call reset() yourself
const ac = new AIAutocomplete(container, {
  renderMode: "dropdown",
  apiConfig: { apiKey: "..." },
  onSubmit: (result) => {
    sendToBackend(result);
    ac.reset(); // start the next session
  },
});
```

### Visitor id and submits

Pass `visitorId` to tie searches to what the same visitor does later: a UUID v4 you keep across page loads (for example a first-party cookie), or a function that returns one. A function is called only when the id is needed, so it is safe to create the id lazily inside it.

Or pass `analyticsConsent` and let the SDK keep one: see [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md).

Submits from Enter and from the built-in submit button are recorded for you. If you render your own submit button (Tier 2 or 3), call `recordSubmit(result)` from it, once per submit, with the result you pass to your own submit handler.

## Option Overrides

Each suggestion request sends the current `optionOverrides` keys in `data.client_option_parameters` (or `[]` when absent), so the server skips client-supplied parameters that are not listed.

Supply the options for a parameter yourself instead of taking the server's. Each entry is keyed by the suggestion `parameter` and is a function of the phrase the user has typed for that parameter:

```ts
new AIAutocomplete(el, {
  optionOverrides: {
    // A fixed list — a plain array is applied at once, no loading state.
    account: () => [
      { text: "Savings", is_tappable: true, kind: null },
      { text: "Checking", is_tappable: true, kind: null },
    ],
    // A list that lives behind a request — return a promise. The dropdown
    // shows its loading state until it settles.
    location: async (query, signal) => {
      const res = await fetch(`/api/locations?q=${encodeURIComponent(query)}`, { signal });
      const places = await res.json();
      return places.map((p) => ({ text: p.name, is_tappable: true, kind: null }));
    },
  },
});
```

**When it's called.** Once the moment the parameter becomes active — a response suggests it, a skip or a selection moves it to the front, or the user taps a completed value of that parameter to change it — with whatever they have already typed for it (usually `""`, the request for the default list). Then again on the SDK's typing debounce with each new phrase, so you can run a search or page through a larger list. If a phrase is already covered by what you last returned, return that list again. The third argument is the `Suggestion` being answered, for the rare override that serves more than one parameter.

**What's shown.** Your answer, as-is: it is not filtered again by the phrase it was produced for, so a fuzzy or synonym match survives. Between two calls the previous answer is filtered locally by what the user types, so the list reacts to every keystroke. Typing the full text of an option in the answer completes the parameter, exactly as it does for a server option.

**Icons.** When the server has an icon saved for the parameter it sends it on the suggestion (`icon` / `icon_svg`), and each option you return that has no `icon_svg` or `image_url` of its own is drawn with it. Give an option its own `icon_svg` or `image_url` to show that instead.

**The server's role.** The server's own options for an overridden parameter are never shown. While an override owns the active parameter the server is not asked for suggestions; it is asked again when the parameter is answered or skipped. Return an empty list for a typed phrase and the SDK falls back to the server for that phrase — the typed text goes out the way it does for a parameter with no matching options — and won't ask you the same phrase twice. An empty list for `""` leaves the parameter on screen with no options.

**Cancellation and errors.** Honour `signal`: it is aborted when a newer phrase supersedes the call, when the parameter stops being active, and on `destroy()`. A throw or a rejection is logged once per instance and treated as an empty answer, never as a fetch error.

Tier 3 exposes the pieces: `state.optionQuery` is the phrase, and `state.isSearchingOptions` is true while an answer is pending.

## License

MIT.
