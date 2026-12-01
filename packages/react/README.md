# @magicx-eng/ai-autocomplete-react

Intent-1 for React: an input and dropdown for search boxes and other
text inputs. As the user types, it suggests the next detail to add and the
options for it. Built on `@magicx-eng/ai-autocomplete-vanilla`.

## Quick start

```bash
npm install @magicx-eng/ai-autocomplete-react
```

React 17 or later is a peer dependency (`npm install react react-dom` if your
app does not have it yet).

```tsx
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-react";

export function Search() {
  return (
    <AIAutocomplete
      apiConfig={{ apiKey: "pk_v1_your_public_key" }}
      onSubmit={(result) => console.log(result.query)}
    />
  );
}
```

Styles are injected at runtime, so there is no CSS file to import. In the
Next.js App Router, mark the file that renders it `"use client"`.

To get a key, create your product at https://ai-autocomplete.com/edit/logic (it sets what the box suggests), then create a public key at https://ai-autocomplete.com/account/keys. Public keys start with `pk_v1_` and are safe to ship in the browser.

- Docs: https://magicx.ai/intent-1/docs/react/getting-started
- Install with an AI coding agent: https://ai-autocomplete.com/install/react.md
- Product strip and datepicker guides: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), also shipped in the package
- On Shopify? Install [AI Search, by Intent-1](https://apps.shopify.com/ai-autocomplete) to set this up without code.

## Features

- **Three tiers:** the full `<AIAutocomplete />` component, `useAIAutocomplete()` with `<AIAutocompleteDropdown />` on an input you own, or the hook alone with your own dropdown.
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
- **Controlled or uncontrolled,** with `focus()`, `blur()`, `reset()` and `setMode()` on a ref.
- **TypeScript:** full type definitions.

## Three Tiers

| Tier | What you get | What you own | Use when |
|---|---|---|---|
| **Tier 1: Full** | `<AIAutocomplete />` — input, dropdown, pills, state | Nothing — drop in and go | You want a complete widget with zero setup |
| **Tier 2: Hook + dropdown** | `useAIAutocomplete()` + `<AIAutocompleteDropdown />` | The input element and layout | You need a custom input but want our dropdown UI |
| **Tier 3: Headless** | `useAIAutocomplete()` alone — state, actions, `dropdownProps` data | Everything, including the dropdown | You need full control over every piece of the UI |

---

## Tier 1: Full Component

Drop-in component that owns the input, pills, dropdown, and all state:

```tsx
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-react";

function App() {
  return (
    <AIAutocomplete
      apiConfig={{ apiKey: "your_api_key" }}
      onSubmit={(result) => {
        console.log(result.query);            // "Create a email"
        console.log(result.raw_query);        // "Create a {{TASK_1}}"
        console.log(result.completed_params); // [{ placeholder: "{{TASK_1}}", parameter: "task", ... }]
      }}
      className="my-autocomplete"
    />
  );
}
```

### Controlled Mode

```tsx
const [text, setText] = useState("");
const [params, setParams] = useState([]);

<AIAutocomplete
  value={text}
  onChange={setText}
  completedParams={params}
  onParamsChange={setParams}
  onSubmit={(result) => console.log(result)}
/>
```

### Imperative Handle

```tsx
import { useRef } from "react";
import { AIAutocomplete, type AIAutocompleteHandle } from "@magicx-eng/ai-autocomplete-react";

const ref = useRef<AIAutocompleteHandle>(null);
// ref.current?.focus()
// ref.current?.blur()
// ref.current?.reset()
// ref.current?.setMode("dark")

<AIAutocomplete ref={ref} onSubmit={handleSubmit} />
```

### Focus Control

The component auto-focuses the contentEditable editor on mount. To opt out, pass `autoFocus={false}`. Listen to focus changes with `onFocus` / `onBlur`:

```tsx
<AIAutocomplete
  autoFocus={false}
  onFocus={() => setIsActive(true)}
  onBlur={() => setIsActive(false)}
  onSubmit={handleSubmit}
/>
```

### Backspace into a completed param

Pressing Backspace while the caret is inside or immediately after a bold completed param drops the param's "completed" status and removes one grapheme before the caret. The remaining text stays in the editor as plain (un-bold) text so the user can keep editing instead of losing the whole phrase.

### Re-edit a completed param

Tapping a bold completed param enters *re-edit mode* — the dropdown re-opens with the cached options the server originally returned for that param. From there:

- **Typing** atomically replaces the bold with what you type. If what you type exactly matches one of the cached options, it's re-promoted to a bold completed param immediately.
- **Clicking an option** replaces the bold with the new selection.
- **Arrow keys, Escape, or clicking outside the param** exit re-edit mode without changing anything.

After a completed param is added (by any means — option click, exact-match typing, or re-edit), the caret always lands right after the trailing space following the bold so typing can continue immediately. A space is inserted if one wasn't already there.

---

### Datepicker

When the next parameter is a date, the dropdown shows a calendar instead of a list of options, and a date-range parameter gets the same calendar answered in two clicks. Nothing is needed to switch it on. The date is committed the way a person writes it (`Tuesday`, `March 23`, `March 23 2027`), and `parseDate` reads it back as a `Date`. Keyboard use, dates the user types and date ranges are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Datepicker".

### Time picker

When the next parameter is a time, the dropdown shows a time wheel instead of a list of options. Nothing is needed to switch it on. The time is committed as `7:30 PM`, and the 24-hour value is on the parameter's `metadata` under `TIME_META_KEY`. Keyboard use and re-editing are covered in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Time picker".

### Multiple selections

A suggestion with `type: { kind: "multi_select" }` shows checkbox options and a Done button. Each picked value gets its own `completed_params` entry, and the input shows one chip for the group. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Multiple selections".

### Location search

A location parameter the server sends without options gets a search field that looks up any city or address through the MagicX server. If `apiConfig.endpoint` points at a proxy with its own path, set `apiConfig.locationEndpoint` too. `locationSearch: false` takes typed text only, and an `optionOverrides` entry for the parameter replaces the search. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Location search".

## Tier 2: Hook + Dropdown

Use the hook to drive state and render our dropdown; you own the input element and layout:

```tsx
import { useAIAutocomplete, AIAutocompleteDropdown } from "@magicx-eng/ai-autocomplete-react";

function App() {
  const {
    completedParams,
    suggestionPills,
    segments,
    inputProps,
    dropdownProps,
    isLoading,
    error,
    reset,
  } = useAIAutocomplete({
    onSubmit: (result) => {
      handleMySubmit(result);
      reset(); // start a new session
    },
    apiConfig: { apiKey: "your_api_key" },
  });

  return (
    <div style={{ position: "relative" }}>
      <textarea {...inputProps} />
      {/* `mode` styles + themes the dropdown on its own — no wrapper needed */}
      <AIAutocompleteDropdown {...dropdownProps} mode="auto" />
    </div>
  );
}
```

> **Always call `reset()` after handling submit.** It clears the input and rotates the per-session `session_id`. This applies whether the submit was triggered by Enter, a custom button, or any other mechanism.

### Standalone dropdown styling (`mode`)

`<AIAutocompleteDropdown />` reads its design tokens + color mode from a `.magicx-aia` ancestor. When you render it on its own (Tier 2/3), pass **`mode`** (`"light" | "dark" | "auto"`) and it self-scopes those tokens to its own root — no `.magicx-aia` wrapper required. `"auto"` follows `prefers-color-scheme`. Leave `mode` unset only when the dropdown is already inside a `.magicx-aia` element (e.g. Tier 1). `optionsPosition` flows through `dropdownProps`, so above/below placement works with no extra CSS.

### Custom / rich-text inputs

`inputProps` is shaped for a `<textarea>`. For a contentEditable or rich-text editor (Tiptap, ProseMirror, Lexical…), don't spread `inputProps` — call the actions directly: `handleTextChange(text)` on every edit, `setFocused(bool)` on focus/blur, `handleKeyDown(event)` for Arrow/Enter/Tab/Escape while the dropdown is open, and `handleCaretMove(offset)` so arrow keys can move into the dropdown.

---

## Tier 3: Headless

Skip `<AIAutocompleteDropdown />` and render the suggestions UI yourself. `dropdownProps` carries the data + actions — the active suggestion's options, the highlighted index, `isOpen`, and `onSelect` / `onHighlight`:

> **Datepicker in a custom UI.** For a date parameter, `dropdownProps.formatType` is `"date"` and `suggestions[0].options` holds that month's day cells. Each cell's `text` is the date it commits (`"March 23"`, or `"Tuesday"` inside the next week), so rendering them as a plain list already works — `onSelect` behaves exactly as it does for an option. To draw an actual calendar, read `dateView` for the month on show, `cellDay(option)` for the number to paint, and call `onPreviousMonth` / `onNextMonth` to page. Cells that pad the start and end of the month have `is_tappable: false`. For a **range** parameter `formatType` is `"date-range"` and the same `onSelect` fires twice: the first records the start (`dropdownProps.dateRangeStart` holds it, and nothing is committed yet), the second commits the span. `dateCellMarks` and `visibleDateRange` are exported to paint the two ends and the band between them the way the built-in calendar does. A `"date"` question can also ask the end of a range whose start is already known. Then `dropdownProps.dateRangeStart` holds that start: mark it, dim the days before it, and note that picking one of them does nothing.

> **Time picker in a custom UI.** For a time parameter, `dropdownProps.formatType` is `"time"`, `suggestions[0].options` is empty, and `dropdownProps.timeView` holds `{ minutes, touched }` — the time on show, as minutes since midnight. Draw it however you like (`formatTime(minutes)` gives `"7:30 PM"`), call `onTimeChange(minutes)` to move it (snapped to 5 minutes) and `onTimeCommit()` to answer with it. The input's ↑ / ↓ / Enter keys already drive it through `inputProps`.

> **Location search in a custom UI.** For a location pill, `dropdownProps.formatType` is `"location"`, `suggestions[0].options` is empty, and `dropdownProps.locationView` holds `{ query, places, status, highlighted }`. Call `onLocationQuery(text)` as the user types (the SDK debounces and cancels the searches), `onLocationMove(±1)` for the arrow keys and `onLocationCommit(index?)` to answer. Call `onLocationFocusChange(true)` *before* moving focus into your field (and `false` when it leaves), so the input's blur doesn't close the panel.

> **Option icons.** An option may carry an icon: `icon_svg` is inline SVG markup and `icon` its name. The built-in dropdown draws the SVG before the option's text, in the text color. When rendering options yourself, pass `icon_svg` through the exported `sanitizeOptionIconSvg` before inserting it — it reduces the markup to plain vector drawing and returns `null` for anything else — and use `optionLabel(option)` for the text — it is the option's `text` alone; `icon` is the icon's name and is never shown as text, even when `icon_svg` is missing or fails to draw. A picked option's `icon` / `icon_svg` are copied onto its completed parameter, and the chip in the input draws the glyph before its text. Both surfaces can be switched off: `showOptionIcons: false` renders option rows as text only and `showChipIcons: false` renders chips as text only; either way the icon element is omitted rather than hidden.

> **Option pictures and counts.** An option may also carry `image_url` — a picture of the best-matching catalog item offering it — and `item_count`, how many items offer it (each is present only when the server includes it; when it includes counts, the options also arrive ordered by them, most items first; a starting state carries pictures but no counts). The built-in dropdown draws the picture as a square thumbnail before the option's text (in place of its `icon_svg`, so a row never leads with two visuals) and the count as a muted label at the row's trailing edge (`"12 items"`). Icons and pictures are all-or-nothing per list: if any tappable option would draw neither, no row draws one, so a list never mixes rows with and without a leading visual (non-tappable rows don't count). A custom dropdown can apply the same rule with the exported `optionsShowLeadingVisuals(options, showIcons, showImages)`. The unit word after the number is a token: set `--aia-option-count-unit: "sneakers"` to name what is being counted, `--aia-option-count-unit-one: "sneaker"` for a count of 1 (it falls back to the plural token), or `--aia-option-count-unit: ""` for the number alone. When rendering options yourself, pass `image_url` through the exported `optionImageSrc` before using it as an `<img src>` — it returns the URL only when it is `http(s)` and `null` otherwise — and `formatOptionCount(option.item_count)` gives the number the built-in rows print (`null` when there is no count); `optionCountLabel(count, unit?)` appends a unit for a dropdown that prints the word itself (`"item"` / `"items"` by default; one word, a `{ one, other }` pair, or `""` for none). Both surfaces can be switched off: `showOptionImages: false` renders rows without pictures (an option's icon then draws instead) and `showOptionCounts: false` hides the counts. A picked option's `image_url` is copied onto its completed parameter too, and the chip in the input draws it as a small rounded tile before its text, in place of the icon; `showChipImages: false` renders chips without pictures (the icon then draws instead). The tile is sized by `--aia-option-image-size` (40px), rounded by `--aia-option-image-radius` (12px), spaced by `--aia-option-image-gap` (12px) and filled by `--aia-option-image-bg` (default: `--aia-skeleton-bg`) as a placeholder until its picture loads (or if the picture fails); a loaded picture is scaled to fit rather than cropped and sits on the dropdown's background, and one narrower than the tile is rounded on its own corners by `--aia-option-picture-radius` (6px); in a grid with pictures, an icon row draws its glyph at `--aia-option-tile-icon-size` (1.5em) so it holds the picture column; the count reads `--aia-option-count-font-size` (12px), `--aia-option-count-color` and `--aia-option-count-opacity` (0.6); the chip's tile reads `--aia-chip-image-size` (1.25em of the chip's font), `--aia-chip-image-radius` (4px) and `--aia-chip-image-bg` (default: `--aia-skeleton-bg`), the placeholder fill shown until the picture loads; a loaded picture narrower than the tile narrows it to the picture's own width, so the radius rounds the picture.

> **Parameter names under options.** An option that completes the word being typed (the server's `traditional_autocomplete` suggestion) can read the same as an option of another parameter, so the built-in dropdown draws the name of the parameter it answers under its text, muted and smaller (`Flavor`, `Subcategory`); the SDK sets it as `parameterLabel` from the option's `parameter_label` when the server sends one (the name the merchant gave the parameter, such as `Brand` for `vendor`), else from its `parameter`. It reads `--aia-option-parameter-font-size` (12px), `--aia-option-parameter-color` and `--aia-option-parameter-opacity` (0.6).

```tsx
import { useAIAutocomplete } from "@magicx-eng/ai-autocomplete-react";

function App() {
  const { inputProps, dropdownProps, reset } = useAIAutocomplete({
    apiConfig: { apiKey: "your_api_key" },
  });
  const { suggestions, activeIndex, isOpen, onSelect, onHighlight } = dropdownProps;
  const options = suggestions[0]?.options ?? [];

  return (
    <div style={{ position: "relative" }}>
      <textarea {...inputProps} />
      {isOpen && (
        <ul className="my-dropdown" role="listbox">
          {options.map((option, i) => (
            <li
              key={option.text}
              role="option"
              aria-selected={i === activeIndex}
              onMouseEnter={() => onHighlight(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                onSelect(option);
              }}
            >
              {option.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

---

## API Reference

### `<AIAutocomplete />`

| Prop | Type | Default | Description |
|---|---|---|---|
| `onSubmit` | `(result: AutocompleteResult) => void \| PromiseLike<unknown>` | **required** | Called on Enter or submit button. Until the page it opens takes over, the submit is in progress: see [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "While your page loads". |
| `onResult?` | `(result: AutocompleteResult) => void` | — | Called after every successful round-trip with the structured query as it now stands — see [Reading the query as it's built](#reading-the-query-as-its-built). |
| `onError?` | `(error: Error) => void` | — | Called when a fetch fails. |
| `apiConfig?` | `APIConfig` | — | Runtime API configuration (see below). |
| `visitorId?` | `string \| (() => string \| undefined)` | — | Stable UUID v4 for this visitor, kept across page loads, or a function returning it. See [Visitor id and submits](#visitor-id-and-submits). |
| `additionalContext?` | `Record<string, unknown>` | — | Optional user context. Include whatever you know about the user (a profile, preferences, workspace, anything) to personalize suggested parameters and options to them. |
| `language?` | `string` | browser language | BCP 47 language tag of the shopper (e.g. `"es"`), sent with every suggestion request. Default: the browser language (`navigator.language`), else `"en-US"`. |
| `productId?` | `string` | — | Your product id. When set, what the dropdown offers before anything is typed is read from a cacheable URL for your product, with no credential, instead of a suggestion request; it falls back to a suggestion request when it cannot be read. |
| `optionOverrides?` | `OptionOverrides` | — | Supply the options for a parameter yourself, per suggestion type — fixed, computed, or fetched as the user types. See [Option Overrides](#option-overrides). |
| `maskCompletedText?` | `boolean` | `false` | When `true`, omits completed params' literal text from API requests (for masking PII/sensitive values from the server). |
| `className?` | `string` | — | CSS class applied to the container. |
| `columns?` | `number` | `2` | Number of columns in the dropdown grid. |
| `pillPlacement?` | `"inline" \| "dropdown" \| "hidden"` | `"dropdown"` | Where to render unfilled pills. `"hidden"` hides pills entirely. |
| `mode?` | `"light" \| "dark" \| "auto"` | `"auto"` | Color mode. `"auto"` follows `prefers-color-scheme`. |
| `optionsPosition?` | `"above" \| "below"` | `"below"` | Where the dropdown opens relative to the input. |
| `animations?` | `boolean` | `true` | Enable/disable all SDK animations (press + shimmer, the typed-in starting-state placeholder, the option rows' staggered entrance, and the "more below" arrow's slide). `prefers-reduced-motion` also switches the last three off. |
| `optionsStyle?` | `"floating" \| "classic"` | `"floating"` | The options box's look and motion. `"floating"`: no stroke, sized to the text, and it dissolves in where it sits and glides between questions. `"classic"` brings back the earlier stroke, size and motion: it unfolds out of the input with a stroke, at full size. A standalone `AIAutocompleteDropdown` opts in with `data-aia-options-style="classic"` on its `.magicx-aia` element or an ancestor of that element: any ancestor when `mode` is set, otherwise your `.magicx-aia` wrapper or above. |
| `dropdownTrigger?` | `"auto" \| "manual" \| "hidden"` | `"auto"` | When the dropdown appears. `"auto"` = when options available. `"manual"` = only on pill tap, closes after selection. `"hidden"` = never shows. |
| `closeDropdownOnBlur?` | `boolean` | `true` | When `true`, the dropdown closes if the input loses focus. Set to `false` to keep it open whenever options are available, regardless of focus. |
| `focusInputOnSelect?` | `"auto" \| "always" \| "never"` | `"auto"` | Whether a pick focuses the input. `"auto"`: on a desktop yes; on a touch device a tapped pick puts the keyboard away. `"always"` restores focusing on every device. See "On phones: the keyboard after a pick" in REFERENCE.md. |
| `startingState?` | `boolean` | `true` | `false`: request and show nothing while the input is empty; suggestions start with the first typed character. See "Starting state" in REFERENCE.md. |
| `prependPlaceholder?` | `boolean` | `true` | Set to `false` to show the starting state's lead-in text as a hint only: a picked option is not written after it. |
| `showNonTappableOptions?` | `boolean` | `true` | When `true`, non-tappable options are rendered alongside tappable ones in the dropdown. Set to `false` to hide non-tappable options entirely. |
| `allOption?` | `boolean` | `false` | Lead a plain question of two or more options with an **All** row (labelled in the UI language) that skips the question, keeping every option. Its tile shows up to four of the options' pictures. Never on the starting state, the Smart Suggestion, a price question, pickers or multi-select questions. |
| `locationSearch?` | `boolean` | `true` | When `true`, a location parameter without options searches places as the user types in its field. Set to `false` to take typed text only. See [Location search](#location-search). |
| `showSkipButton?` | `boolean` | `true` | When `true`, the dropdown's pill bar ends in a small "skip" button that dismisses the active pill — same action as pressing <kbd>→</kbd> at the end of the input. It sits at the header's trailing edge, across from the label, once the input has text. Set to `false` to hide it. |
| `showOptionIcons?` | `boolean` | `true` | When `true`, an option that carries an `icon_svg` draws its icon before its text in the dropdown. Set to `false` to render option rows as text only. |
| `showChipIcons?` | `boolean` | `true` | When `true`, a completed chip in the input draws the icon of the option that answered it. Set to `false` to render chips as text only. |
| `showChipImages?` | `boolean` | `true` | When `true`, a completed chip in the input draws the picture (`image_url`) of the option that answered it, in place of its icon. Set to `false` to render chips without pictures. |
| `showChipRemove?` | `boolean` | `false` | When `true`, every chip in the input ends in a small, faint "×" that removes that chip in one tap or click, the same result as Backspace at the chip's trailing edge. Chips the server identified in typed text get one too. The × reads `--aia-chip-remove-opacity` (0.32) and `--aia-chip-remove-opacity-hover` (0.7). |
| `showOptionImages?` | `boolean` | `true` | When `true`, an option that carries an `image_url` draws it as a square thumbnail before its text in the dropdown, in place of its icon. Set to `false` to render option rows without pictures. |
| `showOptionCounts?` | `boolean` | `true` | When `true`, an option that carries an `item_count` shows it as a muted label at the row's trailing edge (`"12 items"`). Set to `false` to hide the counts. |
| `autoFocus?` | `boolean` | `true` | Focus the input on mount. Set to `false` to leave focus to the consumer. |
| `onFocus?` | `() => void` | — | Called when the input gains focus. |
| `onBlur?` | `() => void` | — | Called when the input loses focus. |
| `value?` | `string` | — | Controlled text value. |
| `completedParams?` | `CompletedParamState[]` | — | Controlled completed params. |
| `onChange?` | `(value: string) => void` | — | Called when text changes (controlled mode). |
| `onParamsChange?` | `(params: CompletedParamState[]) => void` | — | Called when params change (controlled mode). |
| `showProducts?` | `boolean` | `true` | Render the product strip below the options whenever there are products to show — see [Product strip](#product-strip). Set to `false` to render no strip. |
| `productsLayout?` | `"row" \| "list"` | `"row"` | How the strip lays its cards out: a horizontally scrolling row, or the same cards stacked as full-width rows — see [Product strip](#product-strip). |
| `productImageFallback?` | `"image" \| "initial"` | `"image"` | Fallback for a missing or blank product image URL, or an image load error. `"image"` shows the placeholder pictogram; `"initial"` shows the title initial. A working image still takes priority. See [Product strip](#product-strip). |
| `showProductVendor?` | `boolean` | `true` | Whether product cards draw the product's `vendor` as a line above the title. Set to `false` when your product titles already name the brand, so a card does not show it twice. See [Product strip](#product-strip). |
| `products?` | `ProductsConfig` | — | Custom source for the product strip — see [Your own product search](#your-own-product-search-products). Omit it and the strip shows the items the `/suggest` response reports. |
| `onProductSelect?` | `(product: Product) => void \| PromiseLike<unknown>` | — | Called when a product card is activated. The SDK never navigates. The card shows a spinner until your page takes over. |
| `onProductAddToCart?` | `(product: Product) => void \| PromiseLike<unknown>` | — | When set, every card that isn't sold out shows an add-to-cart button; pressing it calls this instead of `onProductSelect`. Return a promise to show progress. See [Product strip](#product-strip). |
| `resetOnSubmit?` | `boolean` | `true` | Clear the input and start a new session after `onSubmit` runs. Set to `false` to keep the query in place — e.g. when `onSubmit` navigates away — and call the handle's `reset()` yourself. |
| `seeAllResults?` | `boolean` | `false` | End the dropdown in a "See all results" button that submits like Enter (`onSubmit`, then `resetOnSubmit`), shown while there is typed text. The dropdown then keeps its full width at every step. Style it with the `--aia-see-all-*` tokens. While the submit it starts is in progress the button shows a spinner and ignores further taps. |
| `submitProgress?` | `boolean` | `true` | Show a spinner and ignore repeats on a submit or product tap while your page loads. `false` turns it off. See "While your page loads" in REFERENCE.md. |
| `awaitAnswerOnSubmit?` | `boolean` | `false` | A submit waits for the answer to its own query, so its `custom_fields` match it. See "The filters a submit carries" in REFERENCE.md. |
| `submitButton?` | `ReactNode` | — | Custom submit button. Pass any `ReactNode` to replace the default arrow button. Pass `null` to render no button. Clicks bubble up and trigger submit, so consumer-supplied buttons work without re-wiring `onClick`. |
| `ref?` | `Ref<AIAutocompleteHandle>` | — | Imperative handle with `focus()`, `blur()`, `reset()`, and `setMode()`. |

#### Product strip

The dropdown shows a row of product cards under the options whenever there are products to show. By default they are the items the `/suggest` response reports as matching the query. When a card is picked, `onProductSelect` fires; the SDK never navigates. `showProducts={false}` turns the strip off, `productsLayout="list"` stacks the cards as rows, and `productImageFallback` sets what a card shows when it has no image. The full guide, with the `Product` shape, sold-out badges and accessibility, is in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Product strip".

#### The catalog report (`customFields`)

Each response that read the catalog says which of the query's constraints it applied (`applied_filters`), which it dropped (`dropped_filters`) and how many items are left (`items.total`). Read it from `customFields` from the hook, or from `custom_fields` on `AutocompleteResult`. `null` means no catalog was read for that response. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "The catalog report".

When the search finds no item, `blocking_filters` names each condition whose removal finds items, with the count. The SDK greys out those chips and gives each a "×" that removes it, even with `showChipRemove` off. The chips are `blockingChips` from the hook; the opacity is the `--aia-blocking-chip-opacity` token (default `0.5`).

#### Change product cards before display

`mapProducts(products, items)` changes the cards before they show (to put in the shopper's own prices, say), and `refreshProducts()` maps them again when your data arrives. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Change product cards before display".

#### Your own product search (`products`)

Pass `products` to fill the cards from your own search. You write a `fetch` that honours the abort signal and a `transform` that maps the response to `Product` objects; the SDK keeps the UI, the timing and the order of responses. Details: [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "Your own product search".

#### Custom submit button

```tsx
<AIAutocomplete
  onSubmit={handleSubmit}
  submitButton={<button className="my-button">Go</button>}
/>

// Or hide the button entirely:
<AIAutocomplete onSubmit={handleSubmit} submitButton={null} />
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

```tsx
<AIAutocomplete
  apiConfig={{
    type: "accessToken",
    getAccessToken: async () => {
      const res = await fetch("/api/ac-token");
      const { access_token, expires_at } = await res.json();
      // expires_at is Unix seconds; the SDK's expiresAt is Unix milliseconds.
      return { accessToken: access_token, expiresAt: expires_at * 1000 };
    },
  }}
  onSubmit={handleSubmit}
/>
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

### `useAIAutocomplete(options)`

The headless hook for Tier 2 and Tier 3. Accepts the same options as `<AIAutocomplete />` except for the component-only rendering props: `className`, `ref`, `pillPlacement`, `mode`, `animations`, `optionsStyle`, and `autoFocus` (those belong to the wrapping component — the hook doesn't own the input element). `productImageFallback` and `showProductVendor` are also accepted and forwarded through `dropdownProps`. `optionsPosition` **is** accepted: it sets the arrow-key direction and flows through `dropdownProps` to the dropdown. `onFocus` and `onBlur` are forwarded and fire whenever the consumer-owned textarea's focus changes (they're driven by `inputProps.onFocus` / `inputProps.onBlur`). `onResult` is accepted too and fires after every successful round-trip — see [Reading the query as it's built](#reading-the-query-as-its-built).

#### Return Value

**State**

| Field | Type | Description |
|---|---|---|
| `completedParams` | `CompletedParamState[]` | Filled parameters. |
| `skippedParams` | `SkippedParamState[]` | Suggestions the user dismissed with <kbd>→</kbd>. Nothing renders them — pass them to `buildSubmitResult` for a hand-rolled submit. |
| `identifiedParams` | `IdentifiedParamState[]` | Parameters the server recognised in the user's own words. Already rendered through `segments`; pass them to `buildSubmitResult` for a hand-rolled submit so it reports the same `identified_params` the SDK's own results do. |
| `suggestionPills` | `Suggestion[]` | Unfilled suggestions (pills). First item is the active pill. |
| `segments` | `Segment[]` | Input text split into typed text vs completed params — completed segments render as bold `<strong>` runs inside the editor. |
| `newParamId` | `string \| null` | ID of the most recently added param (for shimmer animation). |
| `suggestions` | `Suggestion[]` | All suggestions from server (including placeholder type). |
| `activeIndex` | `number` | Highlighted option index. `-1` = none. |
| `isLoading` | `boolean` | True when the dropdown should render its loading state — a fetch is in flight, no option-selection animation is playing, and the user is not in re-edit mode (where cached options stay visible). |
| `isReady` | `boolean` | Server indicates query is complete. |
| `isSubmitting` | `boolean` | A submit is in progress: `onSubmit` ran and the page it opens has not taken over yet. |
| `selectingProductId` | `string \| null` | The `id` of the product whose selection is in progress, else `null`. |
| `isDropdownOpen` | `boolean` | Whether the dropdown should be visible. Drive your own dropdown's visibility with this in Tier 3. |
| `placeholderText` | `string` | Suggested placeholder text for the current step. |
| `error` | `Error \| null` | Last fetch error. |
| `products` | `Product[]` | What the product strip shows: the items the latest response reported as matching the query, or the results of a custom `products` search. Already spread into `dropdownProps` — read it directly only if you render your own strip. |
| `customFields` | `CustomFieldsReport \| null` | The catalog report the latest response carried — applied and dropped filters, and the matching items' count and list — or `null` when it carried none. See [The catalog report](#the-catalog-report-customfields). |

**Actions**

| Field | Type | Description |
|---|---|---|
| `setActivePill` | `(index: number) => void` | Move pill at `index` to front (active). |
| `skipActivePill` | `() => void` | Skip the active pill — same action as → / the dropdown's skip button. Records it in `skippedParams`; no-ops during re-edit and the post-selection window. Already wired into `dropdownProps.onSkip`; call it directly for a custom skip affordance (e.g. with `showSkipButton: false`). Also exposed on the Tier 1 imperative handle. |
| `removeLastParam` | `() => void` | Remove the last completed param from state. The text stays in the input as plain text. |
| `removeParam` | `(paramId: string) => boolean` | Remove the chip with that id (completed or identified), the same result as Backspace at the chip's trailing edge; the chip's × (`showChipRemove`) calls it. Any value's id of one multi-select answer removes its joined chip. Returns `false`, changing nothing, when no chip has that id. |
| `clearNewParamId` | `() => void` | Clear shimmer animation state. |
| `reset` | `() => void` | Clear all state, re-fetch, and start a new session (rotates `session_id`). Call this after handling submit. |
| `recordSubmit` | `(result: AutocompleteResult) => void` | Record a submit from a button you render. Enter is recorded for you; call this once per button submit. |
| `holdSubmit` | `(returned?: unknown) => void` | Mark a submit you ran from your own button as in progress. Call it right after your handler, with what the handler returned. Enter is marked for you. |
| `selectProduct` | `(product: Product) => void` | Announce a product selection (fires `onProductSelect`). The built-in dropdown calls this for you; hand-rolled strips call it themselves. Never navigates. |
| `addProductToCart` | `(product: Product) => Promise<void>` | Add a product through `onProductAddToCart`. The built-in dropdown's cart buttons call this for you; hand-rolled strips call it themselves. Resolves when the handler's promise settles and rejects with its error; does nothing without a handler. |

**Input forwarding (custom inputs)** — call these instead of spreading `inputProps` when your input isn't a `<textarea>` (contentEditable / rich-text editors):

| Field | Type | Description |
|---|---|---|
| `handleTextChange` | `(text: string) => void` | Forward the input's current plain text on every edit. |
| `handleKeyDown` | `(e: KeyboardEvent) => void` | Forward a key event so the dropdown can handle Arrow/Enter/Tab/Escape while open. Check `event.defaultPrevented` to see if it was consumed. |
| `setFocused` | `(focused: boolean) => void` | Notify the engine the input gained or lost focus. |
| `handleCaretMove` | `(offset: number) => void` | Report the caret position (plain-text offset) so arrow keys can move into the dropdown. |

**Spread Props**

| Field | Type | Description |
|---|---|---|
| `inputProps` | `object` | Spread onto a `<textarea>`. Includes `value`, `placeholder`, `onChange`, `onKeyDown`, and ARIA attributes. |
| `dropdownProps` | `AIAutocompleteDropdownProps` | Spread onto `<AIAutocompleteDropdown />`. Carries the options, `activeIndex`, `onSelect` / `onHighlight`, pills, open state, `optionsPosition`, and the product strip's `products` / `productImageFallback` / `showProductVendor` / `onProductSelect` / `onProductAddToCart` (only when the hook has one) / `onProductFocusChange` — read these directly to render your own dropdown in Tier 3. |

### `<AIAutocompleteDropdown />`

The dropdown component for Tier 2. Spread `dropdownProps` from the hook (and add `mode` when rendering standalone).

| Prop | Type | Description |
|---|---|---|
| `suggestions` | `Suggestion[]` | Suggestions to display. |
| `activeIndex` | `number` | Highlighted option index. |
| `onSelect` | `(option: SuggestionOption) => void` | Called when an option is selected. |
| `onHighlight` | `(index: number) => void` | Called on mouse hover. |
| `isOpen` | `boolean` | Whether the dropdown is visible. |
| `id` | `string` | Listbox ID for ARIA. |
| `mode?` | `"light" \| "dark" \| "auto"` | Color mode for a **standalone** dropdown — self-scopes the SDK tokens so no `.magicx-aia` wrapper is needed. Leave unset when nested inside a `.magicx-aia` ancestor (e.g. Tier 1). |
| `optionsPosition?` | `"above" \| "below"` | Where the dropdown opens. Provided via `dropdownProps`; `"above"` reverses the internal layout. Default: `"below"`. |
| `className?` | `string` | CSS class applied to the dropdown. |
| `pills?` | `Suggestion[]` | Pills to render inside the dropdown. |
| `onPillClick?` | `(index: number) => void` | Called when a pill is clicked. |
| `showPills?` | `boolean` | Whether to render pills. Default: `true`. |
| `products?` | `Product[]` | Product cards to render below the options grid. Empty renders no strip. |
| `productImageFallback?` | `"image" \| "initial"` | Default: `"image"`. Fallback for a missing or blank product image URL, or an image load error. `"image"` shows the placeholder pictogram; `"initial"` shows the title initial. A working image still takes priority. See [Product strip](#product-strip). Forwarded by the hook in `dropdownProps`. |
| `showProductVendor?` | `boolean` | Default: `true`. Whether product cards draw the product's `vendor` as a line above the title. Set to `false` when your product titles already name the brand, so a card does not show it twice. See [Product strip](#product-strip). Forwarded by the hook in `dropdownProps`. |
| `onProductSelect?` | `(product: Product) => void \| PromiseLike<unknown>` | Called when a card is activated. |
| `busyProductId?` | `string \| null` | The product whose selection is in progress: its card shows a spinner. Provided by `dropdownProps`. |
| `seeAllBusy?` | `boolean` | A submit is in progress: "See all results" shows a spinner and ignores a press. Provided by `dropdownProps`. |
| `onProductAddToCart?` | `(product: Product) => void \| PromiseLike<unknown>` | When set, every card that isn't sold out draws an add-to-cart button whose press calls this. See [Product strip](#product-strip). |
| `onProductFocusChange?` | `(focused: boolean) => void` | Called when focus enters/leaves the strip. Wired to `setFocused` by `dropdownProps` so a tabbed-to card doesn't close the panel. |
| `isLoading?` | `boolean` | When `true`, the dropdown fades its cached pills + options out over 160ms, keeping their space (an empty placeholder holds it when nothing is cached). |

### `AutocompleteResult`

The structured query as the SDK currently understands it. The same object is passed to `onSubmit` when the user submits and to `onResult` after every successful round-trip:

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

You don't have to wait for submit. `onResult` fires after **every** successful round-trip with the result as it now stands, so you can mirror the structured query live — a preview panel, a draft saved as the user goes, analytics on how far they got. It works on both tiers:

```tsx
<AIAutocomplete
  onResult={(result) => setPreview(result)}
  onSubmit={(result) => run(result)}
/>

// Tier 2 / 3
const ac = useAIAutocomplete({
  onResult: (result) => saveDraft(result),
  onSubmit: (result) => run(result),
});
```

What "every successful round-trip" means in practice:

- It fires once per response the SDK applied — including the very first request on mount (an empty result) and after a response that promoted text the user had already typed into a completed param.
- It does **not** fire for a request that failed (`onError` does), was cancelled, or was superseded by a newer one before it returned.
- Keystrokes that haven't been sent yet don't fire it. Typing is debounced and only reaches the server once at least two new characters have been added, so `onResult` lags the input by a beat.
- An inline arrow function is fine — the latest one you passed is always the one called.
- A submit is the last result you saw plus whatever the user typed since. Both are built by the same exported `buildSubmitResult`, so the shapes never drift.

#### Skipped parameters

Pressing <kbd>→</kbd> at the end of the input dismisses the active pill. The dismissal is reported to the server — and included in `completed_params` here — as an entry with no placeholder and the sentinel text `"skipped"`:

```ts
{ placeholder: "", parameter: "goal", text: "skipped", kind: null }
```

Tier 2 consumers who build their own submit payload get the raw skips from the hook as `skippedParams`, and can fold them in the same way with the exported `buildSubmitResult(text, completedParams, skippedParams, { identifiedParams, isReady })` — the last argument carries the hook's `identifiedParams` and `isReady` so a hand-rolled submit reports the same `identified_params` and `is_ready` the SDK's own results do. Call `prepareSubmit()` first, then pass `getState().identifiedParams` and `getState().isReady` (not the hook's render-time values): a typed value with no pill yet joins `identifiedParams` only in that call.

> **Reading `skippedParams` directly:** the array lasts until `reset()` or a cleared search. The "drop a skip whose parameter got filled" rule is applied when the payload is built, not by pruning the array — so if the user skips `goal` and later fills one, the raw array still holds the `goal` entry. That's deliberate: the filter self-heals if they then delete that param's text, where pruning would discard the signal for good. `buildSubmitResult` applies the rule for you; to apply it elsewhere (say, a "you skipped X" badge), use the exported `withSkippedParams(completedParams, skippedParams)`.

---

## CSS Customization

Styles are auto-injected at runtime — no CSS import needed. Built-in light and dark defaults apply automatically based on `mode`.

Every class name the package emits is namespaced — `aia-*` for its own (hashed CSS-module) classes and the layout primitives, `magicx-aia-*` for the classes it shares with the vanilla core — so nothing it renders can match a `.container`, `.pill` or `.dropdown` rule in your own stylesheet, and none of its rules can reach your elements. Use the `--aia-*` variables and `data-aia-*` selector hooks below for overrides.

**Page CSS stops at the widget's edge.** Everything inside the input wrapper (`[data-aia-input-wrapper]`) and the dropdown (`[data-aia-dropdown]`) is reset to browser defaults before the SDK's own styles apply, so element and universal rules — `button { … }`, `a { … }`, `* { … }`, a CSS reset, a framework's preflight — never reach it, and inherited typography adjustments (line-height, letter-spacing, text-transform, text-align, …) are pinned at those two roots. Font family, size, weight and text colour still inherit from your page, and a submit button you provide is left to your own stylesheet. The reset sits at specificity (0,0,5), below any rule that names a class, attribute, id or pseudo-class: your `data-aia-*` overrides win, and so does a page rule like `.sidebar button { … }`: scope those to your own markup. A page-wide `:focus-visible` ring still reaches the widget's buttons but never its editor; to show focus on the field, set `--aia-focus-ring`.

### CSS Variables

Override on the container (via `className`). The variables are declared with `:where()` (zero specificity), so a value you set on the container always wins.

Every variable, with its default, is listed in [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md), under "CSS variables".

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

When the open dropdown would run past the edge of the visible screen — most often a phone with its on-screen keyboard up, or a short browser window — it shrinks to the space that is left and scrolls as one: the options and the product strip move together, so scrolling down past the last option brings the products into view. The pill bar scrolls with them. Each time the dropdown opens it checks again, and while it is open it follows the keyboard opening and closing and the page scrolling.

While fitted, the dropdown root carries `data-aia-fit`, and the height it is capped at is in its `--aia-dropdown-fit-height` property. Every option shows in that one scroll, so the option list's usual limit of visible rows does not apply.

### Dismissing the keyboard

On a phone or tablet, the shopper can put the keyboard away to see the whole dropdown: a tap on the page, or the keyboard's own done / hide key, closes the keyboard and leaves the dropdown open. The next tap outside the search box and dropdown closes it. Scrolling the page doesn't, and neither does tapping inside the dropdown. A tap on a link, button or other field outside it is treated as moving on, and closes the dropdown straight away as before. With a mouse, a click outside closes the dropdown at once, as it always has. While the dropdown is held open this way, `isDropdownOpen` stays `true` and `isFocused` is `false`.

### Selector Hooks

For styling beyond the CSS variables, target these stable `data-aia-*` attributes (CSS-module class hashes are not part of the public API):

| Attribute | Element |
|---|---|
| `[data-aia-input-wrapper]` | Wrapper around the editor area and the submit button — one of the two roots the SDK isolates from page CSS (the dropdown is the other) |
| `[data-aia-editor]` | Editor area wrapping the contentEditable + inline pill list |
| `[data-aia-input]` | The Tier 1 contentEditable `<div>` that owns typed text and bold completed params. (Replaces the previous `[data-aia-textarea]` selector.) |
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

- **Tier 1 `<AIAutocomplete />`** does this automatically — it calls `reset()` for you after `onSubmit` returns, for both Enter-key and built-in-button submits.
- **Tier 2 & 3 `useAIAutocomplete()`** — you own the submit flow, so call `reset()` from your `onSubmit` handler (see the example above) or from your custom button after firing `onSubmit`.

The id is a plain UUID. Log it next to your own request logs if you want to
correlate a user's report with the query that produced it.

### Visitor id and submits

Pass `visitorId` to tie searches to what the same visitor does later: a UUID v4 you keep across page loads, or a function that returns one, called only when the id is needed. Or pass `analyticsConsent` and let the SDK keep one: see [REFERENCE.md](https://unpkg.com/@magicx-eng/ai-autocomplete-react/REFERENCE.md).

Submits from Enter and from Tier 1's built-in button are recorded for you. If you render your own submit button (Tier 2 or 3), call `recordSubmit(result)` from it, once per submit, with the result you pass to your own submit handler.

## Option Overrides

Supply the options for a parameter yourself instead of taking the server's. Each entry is keyed by the suggestion `parameter` and is a function of the phrase the user has typed for that parameter — return an array for a fixed or computed list, or a promise for one that lives behind a request (the dropdown shows its loading state until it settles):

```tsx
import type { OptionOverrides } from "@magicx-eng/ai-autocomplete-react";

// Inline is fine: the functions are read live on each call, so a fresh object
// per render is not a swap. Only the set of overridden types has to change
// for the core to be told.
const overrides: OptionOverrides = {
  account: () => [
    { text: "Savings", is_tappable: true, kind: null },
    { text: "Checking", is_tappable: true, kind: null },
  ],
  location: async (query, signal) => {
    const res = await fetch(`/api/locations?q=${encodeURIComponent(query)}`, { signal });
    const places = await res.json();
    return places.map((p) => ({ text: p.name, is_tappable: true, kind: null }));
  },
};

<AIAutocomplete optionOverrides={overrides} onSubmit={handleSubmit} />;
```

How it behaves:

- **Called** once the moment the parameter becomes active, with whatever the user has already typed for it (usually `""`, the request for the default list), and again on the SDK's typing debounce with each new phrase — so you can search or page a larger list. Return the same list again if the phrase is already covered.
- **Shown as-is.** The answer is not filtered again by the phrase it was produced for, so a fuzzy match survives. Between two calls the previous answer is filtered locally by what the user types. Typing an option's full text completes the parameter, as it does for a server option.
- **Icons.** When the server has an icon saved for the parameter it sends it on the suggestion (`icon` / `icon_svg`), and each option you return that has no `icon_svg` or `image_url` of its own is drawn with it. Give an option its own `icon_svg` or `image_url` to show that instead.
- **The server steps back.** Its own options for an overridden type are never shown, and it is not asked for suggestions while an override owns the active parameter — it is asked again when the parameter is answered or skipped. Return an empty list for a typed phrase and the SDK falls back to the server for that phrase (once), the way it does for a parameter with no matching options. An empty list for `""` leaves the parameter on screen with no options.
- **Honour `signal`** — it is aborted when a newer phrase supersedes the call, when the parameter stops being active, and on unmount. A throw or a rejection is logged once and treated as an empty answer, never as a fetch error.

The hook's `isLoading` is true while an answer is pending, the same flag it raises for a suggest request.

## License

MIT.
