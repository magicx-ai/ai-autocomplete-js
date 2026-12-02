# @magicx-eng/ai-autocomplete-vanilla reference

Longer guides that do not fit in the [README](https://unpkg.com/@magicx-eng/ai-autocomplete-vanilla/README.md) on the npm page. This file ships in the package, at `node_modules/@magicx-eng/ai-autocomplete-vanilla/REFERENCE.md`.

- [Starting state](#starting-state)
- [Product strip](#product-strip)
- [While your page loads](#while-your-page-loads)
- [The filters a submit carries](#the-filters-a-submit-carries)
- [Datepicker](#datepicker)
- [Time picker](#time-picker)
- [Multiple selections](#multiple-selections)
- [Location search](#location-search)
- [On phones: the keyboard after a pick](#on-phones-the-keyboard-after-a-pick)
- [CSS variables](#css-variables)
- [Visitor id kept by the SDK](#visitor-id-kept-by-the-sdk)
- [Search id](#search-id)

## Starting state

By default the SDK asks for your product's starting state when it mounts and whenever the input is empty again, and shows it while the input has focus: the opening question with its options, the lead-in text and rotating hint inside the box, and any items. Set `startingState` to `false` when shoppers should type first, for example when most of them start with a brand name and the opening question would lead them through several steps.

```js
const ac = new AIAutocomplete(document.querySelector("#search"), {
  startingState: false,
});
```

With it off, while nothing is typed and nothing is picked (spaces alone count as nothing):

- No request is made: not on mount, not when the text is deleted or the last chip removed, not after `reset()`. That covers both the cacheable starting-state URL (`productId`) and the empty suggestion request, so no impression of a starting state is sent either.
- The dropdown stays closed whatever the focus, `closeDropdownOnBlur` and `dropdownTrigger`: no options, no loading skeleton, no product strip, no "See all results" row.
- The SDK writes nothing in the box: no lead-in text, no typed placeholder, no rotating hint. An answer to typed text does not bring a lead-in back, so `prependPlaceholder` has nothing to act on.
- State reads as nothing to show: `isDropdownOpen` is `false`, `suggestions`, the options, `products` and `placeholderText` are empty, and `isLoading` is `false`.

From the first typed character everything works as it does by default: the request goes out after the usual debounce (two or more new characters after 100ms, a single character after 300ms), and the dropdown opens with its answer. No starting question is on screen, so typed text never filters one: "Ki" is sent like any other text instead of narrowing a "Kids" option. When the box is cleared, the dropdown closes and the last answer is dropped in the same update; a request still on its way is ignored.

With `awaitAnswerOnSubmit` (or `awaitSubmitResult()`), a submit of typed text waits for its answer as usual. A submit of the empty input has no answer to wait for: it goes out at once, with no `custom_fields`.

`update({ startingState })` switches it at runtime: turned off over an empty input, the starting state on screen is cleared at once; turned on, it is requested as on mount.

How it differs from the options it is confused with:

- `autoFocus` only decides whether the input takes focus on mount. With `autoFocus: false` the starting state is still requested, and it opens as soon as the shopper taps the input.
- `dropdownTrigger: "manual"` and `"hidden"` close the dropdown for typed text too, and the starting state is still requested. `startingState: false` hides only the starting state.
- `prependPlaceholder: false` keeps the starting state and only stops its lead-in from being written before a pick.

## Product strip

The dropdown renders a horizontal row of product cards below the options grid
whenever it has products to show. By default those are the items the
`/suggest` response itself reports as matching the query. No configuration,
no extra request: the cards land in the same state write as the suggestions,
so what the strip shows and what the pills offer always describe the same
narrowing.

```ts
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";

new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },
  // Selection emits an event. The SDK never navigates.
  onProductSelect: (product) => {
    if (product.url) window.location.assign(product.url);   // …or add to cart, or fill the input
  },
});
```

Each server item becomes a `Product` with `id` (the item's stable id), `title`,
`price` (the item's lowest price, verbatim as the catalog spells it; the
currency is yours to add), `compareAtPrice` (the price before a markdown, on a
discounted item only, struck through beside the price), `vendor`, `imageUrl`, and a `url`: the item's own
`item_url` when the uploaded catalog named one (absolute or root-relative;
anything else is ignored), else a **relative** `/products/{handle}` (the right
link for a Shopify widget running on the storefront itself), opened on the
variant the query chose (`?variant=…`, e.g. the blue one for "blue shoes") when
there is one, whose price and image the card then shows. `available` is carried
over when the server reports it. An item with
neither gets no `url`: its card is still activatable and still emits
`onProductSelect`, it just has nothing for cmd-click to open. `productFromMatchedItem` / `productsFromCustomFields` are
exported for a hand-rolled strip that wants the same mapping.

Set `showProducts: false` to render no strip at all. The catalog report
(below) stays readable either way.

`productsLayout: "list"` stacks the same cards as full-width rows (thumbnail
on the left, title, vendor and price on the right) for results that read as
a list (courses, listings, documents) rather than products on a shelf. The
column scrolls vertically inside `--aia-product-list-max-height` (320px by
default); `--aia-product-list-media-size` (44px) sizes the thumbnail and
`--aia-product-list-gap` (2px) the space between rows. `"row"`, the default,
is the horizontal strip. `update({ productsLayout })` re-lays the strip out at
once.

**Vendor line.** A product with a `vendor` shows it as a line above the
title. Set `showProductVendor: false` to leave that line off every card, for a
catalog whose titles already start with the brand. The card's other lines are
unchanged, and so is a product without a `vendor`. `update({ showProductVendor })`
applies to the cards on screen at once, in both rendered tiers.

**Product image fallback.** A product's image takes priority when its
`imageUrl` loads successfully. A missing or blank URL, or an image load error,
uses `productImageFallback`: `"image"` (the default) shows the existing
placeholder pictogram; `"initial"` shows the first character of the trimmed,
uppercased title. This is a Unicode grapheme (so a combined character or emoji
stays together), with a Unicode code point fallback in older browsers. An
empty or whitespace-only title shows `?`. The fallback works in both row and
list layouts. Initial tiles are decorative (`aria-hidden="true"`); the card's
visible title supplies its text.

**Sold out.** A product with `available: false` shows a "Sold out" badge over
the top-left of its image (in the list layout, a smaller banner across the
bottom of the thumbnail) and its image is desaturated; the card stays
selectable and keeps its link. Absent or `true` shows no
badge, so leave `available` out when you don't know. The badge is part of the
card's text, so screen readers announce it. Theme it with
`--aia-product-badge-bg`, `--aia-product-badge-color`,
`--aia-product-badge-font-size` and `--aia-product-badge-inset`, and the list
banner with `--aia-product-badge-list-bg`, `--aia-product-badge-list-color` and
`--aia-product-badge-list-font-size`.

Set the option at construction or change it through `update()`. Both
rendered tiers (`"full"` and `"dropdown"`) apply it to the visible cards:

```ts
const ac = new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },
  productImageFallback: "initial",
});

// Switch existing fallback tiles back to the placeholder pictogram.
ac.update({ productImageFallback: "image" });
```

Style the initial tile itself with `[data-aia-product-initial]`. For
example, wrap the widget in an element with `id="catalog-search"` and add this
rule to your stylesheet. The existing `--aia-product-media-bg` variable sets
the background; `color`, `font-size` and `border-radius` style the initial
without additional SDK options.

```css
#catalog-search [data-aia-product-initial] {
  --aia-product-media-bg: #eef2ff;
  color: #4338ca;
  font-size: 22px;
  border-radius: 12px;
}
```

### Add to cart

Pass `onProductAddToCart` and every card that isn't sold out gets a round
add-to-cart button in the bottom right corner of its image. Sold-out cards
(`available: false`) get none. Pressing it calls your handler, not
`onProductSelect`. The card doesn't open, and the panel stays open. The SDK
never touches a cart; your handler does the adding:

```ts
new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },
  onProductAddToCart: async (product) => {
    const res = await fetch("/cart/add", { method: "POST", body: JSON.stringify({ id: product.id }) });
    if (!res.ok) throw new Error(`cart ${res.status}`);
  },
});
```

Return a promise to have the button show progress. It carries
`data-aia-cart-state="adding"` while the promise is pending, then `"added"`
(the cart glyph turns into a check) once it resolves. The check stays until the
card's product changes (a price-only change keeps it); pressing it again adds
another unit, going back through `"adding"` to `"added"`. A rejection returns
it to rest. Style it with
`--aia-product-cart-size` (28px), `--aia-product-cart-bg` and
`--aia-product-cart-color`, or `[data-aia-product-cart]`. In the list layout
the button sits at the row's right end. Headless consumers rendering
their own cards call `addProductToCart(product)`, which resolves or rejects
with the handler.

### The catalog report (`customFields`)

Every response that read the catalog also says what it did with the query, and
the SDK exposes that as `customFields` on state (and as `custom_fields` on
`AutocompleteResult`, so `onResult` / `getResult()` carry it too):

```ts
ac.subscribe((state) => {
  const report = state.customFields;
  if (!report) return;                         // no catalog was read for this response
  count.textContent = `${report.items.total} results`;
  if (report.dropped_filters.length > 0) {
    // e.g. { parameter: "Color", value: "Chartreuse", op: "eq" }: the shopper asked
    // for a colour no item carries, so the results ignore it. Say so.
    note.textContent = `No match for ${report.dropped_filters.map((f) => f.value).join(", ")}`;
  }
});
```

- `applied_filters` / `dropped_filters`: the constraints the server read out
  of the query as `{ parameter, value, op }` (`op` is one of `eq`, `ne`, `lt`,
  `lte`, `gt`, `gte`), split into the ones the catalog answered and the ones it
  could not (a parameter it does not have, a bound that is not a number, a
  value no item carries). The items answer the applied set, so the dropped
  list is what tells "87 black t-shirts" from "no black item, so here are
  t-shirts". Both are always arrays.
- `items.total`: how many items the applied filters left standing. It also
  moves with the query's own words, so it drops as a typed word starts
  matching a title. `items.matched` is the list the strip renders, capped by
  the server; it is empty (with a non-zero `total`) when nothing narrowed the
  catalog, where listing arbitrary items as matches would mislead.
- `null` means the response carried no report: no catalog was read for it
  (a product with no catalog, the starting state, a response with no
  option-bearing parameter to offer). That is "no news", not an empty
  catalog. The strip clears on such a response rather than keeping an older
  query's items.

### Change product cards before display

- `mapProducts(products, items)` synchronously returns the cards to show.
- The SDK calls it once per response with its default cards and their matched items in the same order.
- The returned array becomes the product state and the displayed strip.
- A thrown error or a non-array result keeps the default cards. A thrown error warns once per instance.
- `refreshProducts()` maps the current items again without a request. Call it when your own data arrives.
- Both APIs leave a custom `products` integration unchanged.

```ts
const autocomplete = new AIAutocomplete(container, {
  mapProducts: (products, items) =>
    products.map((product, index) => ({
      ...product,
      price: shopperPrices[items[index].source_id] ?? "",
    })),
});

// After updating shopperPrices:
autocomplete.refreshProducts();
```

- `update({ mapProducts })` immediately maps the current items with the new mapper.
- Price changes add, update, or remove price text on the same cards. Selection reports the updated product.

### Your own product search (`products`)

To source the cards from your own search instead (a platform with its own
endpoint and response shape), set `products`. The SDK owns the UI; you own
only the fetching and the mapping. The server's items are then not rendered
(they stay readable on `customFields`).

```ts
import { AIAutocomplete, type Product } from "@magicx-eng/ai-autocomplete-vanilla";

new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },

  products: {
    // You own the request entirely: auth headers, GraphQL body, locale
    // prefixes, whatever the platform needs. Honour the signal: the SDK aborts
    // it as soon as a newer query supersedes this one.
    fetch: (query, signal) =>
      fetch("/api/2024-10/graphql.json", {
        method: "POST",
        headers: { "X-Shopify-Storefront-Access-Token": token },
        body: JSON.stringify({ query: SEARCH_QUERY, variables: { q: query } }),
        signal,
      }).then((r) => r.json()),

    // Pure mapping, kept out of `fetch` so you can unit-test it without a
    // network. Fold it into `fetch` and return the array if you prefer.
    transform: (raw) =>
      raw.data.products.nodes.map((node) => ({
        id: node.id,
        title: node.title,
        url: node.onlineStoreUrl,
        imageUrl: node.featuredImage?.url ?? null,
        price: formatMoney(node.priceRange.minVariantPrice),  // you know the currency
        vendor: node.vendor,
      })),

    limit: 8,   // applied by the SDK, after transform
  },

  onProductSelect: (product) => {
    if (product.url) window.location.assign(product.url);
  },
});
```

`Product` is exactly seven fields; only `id` and `title` are required:

```ts
type Product = {
  id: string;
  title: string;
  url?: string;               // absent = a card with no link (still activatable)
  imageUrl?: string | null;   // null uses the configured productImageFallback
  price?: string;             // pre-formatted by you
  compareAtPrice?: string;    // the price before a markdown; struck through beside price
  vendor?: string;
  available?: boolean;        // false shows a "Sold out" badge
};
```

**What the SDK guarantees**

- **One fetch cadence.** The product search rides the same debounce, the same
  `AbortController` and the same version guard as `/suggest`, so there is no
  second timer to drift out of step. A query that never triggers a suggestions
  request (e.g. one still narrowing the current option list) doesn't trigger a
  product search either.
- **Empty queries never reach you.** On mount and after `reset()` the strip
  simply clears.
- **Out-of-order responses are dropped.** A slow response for an older query is
  never rendered over a newer one.
- **Failure is silent.** A rejected `fetch` or a throwing `transform` clears the
  strip, logs once, and leaves the suggestions half untouched: no `error`
  state, no `onError`, no effect on `isLoading`.
- **The two halves are independent.** The panel opens if *either* has content,
  so products keep it open when option filtering empties the list, and
  suggestions render normally when there are no products. `dropdownTrigger`
  (`manual` / `hidden`) still gates the panel as before; products don't
  overrule an explicit opt-out of an auto-opening panel.

**Selection and links.** Cards are real `<a href>` elements, so cmd/ctrl-click,
middle-click and "copy link address" behave natively. A plain left click is
intercepted (`preventDefault`) and emits `onProductSelect` instead. The SDK
never navigates on your behalf.

`product.url` is used verbatim: the SDK trusts your `transform` output and
does not sanitise it, so validate the URL there if the platform response isn't
fully under your control. (Angular additionally runs its own `href`
sanitiser, so unrecognised schemes like `myapp://…` are rewritten to
`unsafe:…` in that package only.)

**Accessibility.** The strip is a `role="group"` labelled "Items" (in English; other languages keep their own words); each card
is a `role="option"` in the tab order, activated with Enter or Space, with a
visible focus ring. Tabbing into the strip does not close the panel. The row
scrolls horizontally by trackpad, wheel, touch and keyboard; the page never
scrolls sideways and the scrollbar chrome is hidden in all engines.

`update({ products })` swaps the integration and clears the current cards; the
strip repopulates on the *next* `/suggest` request, since the product search
rides that one scheduler and changing the config doesn't itself change the
query. `update({ products: undefined })` hands the strip back to the server's
items at once, and `update({ showProducts })` empties or restores it at once.

## While your page loads

A submit and a tap on a product card usually hand the shopper off to a page of your own, which can take a few seconds to load, on a phone especially. Until it does, the control that was pressed shows that the tap took, and a repeat of the same tap is ignored. This is on by default (`submitProgress`).

**What shows**

- **A submit**, by Enter (or the keyboard's Go), the arrow button, or "See all results": the arrow button shows a spinner in place of the arrow, and "See all results" shows one beside its label. Both keep their size, stay enabled and carry `aria-busy="true"`. `getState().isSubmitting` is `true` meanwhile, in every tier.
- **A product card**: the tapped card shows a spinner over its picture and carries `aria-busy="true"`. With no `onProductSelect` (and no `productSelect` listener) a card tap marks nothing. `getState().selectingProductId` holds its `id`.

**What is ignored meanwhile**

Only a repeat of the same thing, so one tap is one `onSubmit` or `onProductSelect` call:

- while a submit is in progress, another submit by any route (Enter (or the keyboard's Go), the arrow button, or "See all results");
- while a product selection is in progress, another tap (or Enter / Space) on that same card.

Nothing else is held back. A tap on a different product card goes through at once and that card becomes the busy one. A cmd/ctrl-click or middle-click on a card still opens the link in a new tab and marks nothing. The add-to-cart button keeps its own spinner, and picking an option is unaffected.

**Every way it ends**, whichever comes first:

- **a promise your handler returned settles**, resolved or rejected. Return one from `onSubmit` / `onProductSelect` when the work stays on the page (inline results, a quick view), so the spinner lasts exactly as long as the work. A rejection is still reported to the page as an unhandled rejection unless you catch it;
- **the input changes**: typed text, a chip added or removed, `reset()`. A product selection also ends when the products change. With `resetOnSubmit` on (the Tier 1 default) the field clears right after `onSubmit`, so a submit is never marked and no spinner is drawn;
- **the shopper interacts with something else**: a press (`pointerdown`) or a key anywhere on the page outside the busy control. Once they are doing something else the page did not leave, so the spinner is stale: a quick view your handler opened clears the card's spinner at the first tap inside it, and inline results clear the submit's at the first tap or key elsewhere. Keys in the widget's own input do not count (typing there already ends it by the rule above);
- **you end it**: `ac.endSubmitProgress()`, for when the work your handler started is done;
- **the page is shown again from the back/forward cache**, so a shopper who presses Back never finds a spinner still turning;
- **8 seconds pass**, for a handler that neither navigates nor does any of the above.

The spinner turns slower under `prefers-reduced-motion`.

Four things to know about those rules:

- Touch counts as interacting. A finger put down to scroll the page is a `pointerdown` like any other, so scrolling ends the wait.
- The repeat guard needs to see where a press landed. Inside a closed shadow root it cannot (an open one is fine), so there a repeat press ends the wait and goes through as a new one.
- A repeat Enter on an unchanged query is ignored while a submit is in progress, like a repeat press on the arrow.
- If you both return a promise and catch its rejection yourself, the page sees one extra `unhandledrejection` for it: return the caught promise instead (`return work.catch(report)`).

**Custom submit buttons**

A `submitButton` element you pass in is marked the same way as the built-in arrow: it carries `data-aia-submit-state="busy"` and `aria-busy="true"` while a submit is in progress (it already carries `data-aia-submit` and `data-aia-submit-slot`), and a press on it is ignored meanwhile. The SDK draws nothing on it; style the state yourself, for example `[data-aia-submit-slot][data-aia-submit-state="busy"] { opacity: 0.6; }`. A button you render outside the widget (Tier 2 or 3) is yours entirely: read `getState().isSubmitting` (or subscribe) to show the state.

If you render your own submit button (Tier 2 or 3): skip the submit while `getState().isSubmitting` is `true`, call `ac.holdSubmit(returned)` right after your handler with what it returned, and put `data-aia-submit` on the button so a press on it counts as the repeat rather than as the shopper moving on. Your own product cards likewise: `data-aia-product`, and `data-aia-product-state="busy"` on the one whose `id` is `selectingProductId`.

| | |
|---|---|
| `getState().isSubmitting` | `boolean`. A submit is in progress. |
| `getState().selectingProductId` | `string \| null`. The `id` of the product whose selection is in progress, else `null`. |
| `ac.holdSubmit(returned?)` | Mark a submit you ran from your own button as in progress. Enter and the built-in buttons are marked for you. Calling it from inside `onSubmit` with a promise of your own also works, for a handler that cannot return one. |
| `ac.endSubmitProgress()` | End whatever is in progress, a submit or a product selection, now. |

### Turning it off

`submitProgress: false` turns all of it off for that instance, together: nothing is marked busy, no `aria-busy` is set, and every press calls your handler again. `isSubmitting` stays `false`, `selectingProductId` stays `null` and `holdSubmit()` does nothing. `ac.update({ submitProgress })` switches it at any time; turning it off ends whatever was in progress.

If your page shows its results inline, leave it on and return a promise from `onSubmit` (and from `onProductSelect`) that settles when the results are on screen: the spinner then lasts exactly as long as the work, with no 8 second wait.

### Styling the spinner

Each control carries a state attribute while it is busy, plus `aria-busy="true"`. The attributes are the stable styling hooks, the same in the vanilla, React and Angular packages; class names are not. The spinner is a pseudo-element:

| Place | Busy selector | Spinner |
|---|---|---|
| The arrow button | `[data-aia-submit][data-aia-submit-state="busy"]` | its `::after`; the arrow is its `svg`, hidden meanwhile |
| "See all results" | `[data-aia-see-all] [data-aia-see-all-state="busy"]` | its `::after` |
| The tapped product card | `[data-aia-product][data-aia-product-state="busy"]` | `[data-aia-product-media]::before` inside it |

These variables restyle it; today's look is each one's fallback. Set them on the widget's container or any ancestor.

| Variable | Default | What it sets |
|---|---|---|
| `--aia-spinner-size` | `16px` | The spinner's diameter, in every place. |
| `--aia-spinner-width` | `2px` | Its stroke width, in every place. |
| `--aia-submit-spinner-color` | `currentColor` (the arrow's colour) | The spinner on the arrow button. |
| `--aia-see-all-spinner-color` | `currentColor` (the label's colour) | The spinner beside "See all results". |
| `--aia-product-spinner-color` | `--aia-product-cart-color`, then `#1f2328` | The arc on a product card. |
| `--aia-product-spinner-bg` | `--aia-product-cart-bg`, then `rgba(255, 255, 255, 0.94)` | The disc behind that arc. |

To hide the spinner and keep the behaviour (repeats still ignored, `aria-busy` still set), use CSS alone. The SDK's own rules add no specificity for the busy state, so these win whatever order the stylesheets load in:

```css
[data-aia-submit][data-aia-submit-state="busy"]::after,
[data-aia-see-all] [data-aia-see-all-state="busy"]::after,
[data-aia-product][data-aia-product-state="busy"] [data-aia-product-media]::before {
  display: none;
}
/* Keep the arrow on show in place of its spinner. */
[data-aia-submit][data-aia-submit-state="busy"] svg {
  display: block;
}
```

The same selectors take any other rule, for a look of your own: a dimmed card (`[data-aia-product][data-aia-product-state="busy"] { opacity: 0.6; }`), a different animation, a label change.

## The filters a submit carries

`custom_fields` on a result is the catalog report of the last response the SDK applied. On a submit that response is often not an answer to the query being submitted:

- the dropdown was showing completions of the word being typed. Their block reads no filters from the query (`applied_filters: []`), and Enter then turns the typed word into a completed param the block knows nothing about;
- the request for the latest text has not come back yet, so the block answers an earlier text.

A shopper who types `jackets men` and presses Enter at once is in the first case; one who types a space and waits is in neither, which is why this is easy to miss in testing. A results page built from such a block loses the filters the query expressed.

**By default** the submit is handed over at once, as before, and such a block is marked: the result carries `custom_fields_stale: true` beside it. Read `applied_filters` and `items` only when the mark is absent, and treat a marked block as "no filters known".

**With `awaitAnswerOnSubmit: true`** a submit (Enter, the arrow button, "See all results") whose stored block does not answer the submitted query first gets the full answer for it, then calls `onSubmit` with that answer's `custom_fields`, `identified_params` and `is_ready`:

```ts
const ac = new AIAutocomplete(container, {
  apiConfig: { apiKey: "..." },
  awaitAnswerOnSubmit: true,   // wait for the answer to the submitted query
  submitAnswerTimeoutMs: 2500, // the default
  onSubmit: (result) => openResults(result.query, result.custom_fields?.applied_filters ?? []),
});
```

- A request already on the wire for the same query is waited for; otherwise one goes out at once, past the typing debounce. It asks for the whole answer, not for completions.
- That request is an ordinary `/suggest` call, billed like any other. It is sent only with the option on or through `ac.awaitSubmitResult()`, and only when the stored answer is not the submitted query's; with the option off a submit sends nothing.
- While it waits the submit is in progress: `getState().isSubmitting` is `true`, the submit controls show their spinner, and a second submit is ignored. See "While your page loads" above.
- Typing, picking an option or a product, or a press elsewhere on the page cancels the wait, and `onSubmit` is not called.
- Escape in the widget's own input does not cancel the wait: the submit still goes out when its answer arrives. Change the text to call it off.
- The wait lasts at most `submitAnswerTimeoutMs` (2500 ms by default). When no answer came in time, or the request failed (network error, 4xx, 5xx), `onSubmit` is called once with **no `custom_fields` key**, never with the earlier block. Treat a missing block as "no filters known" and fall back to a text search on `query`.
- When the stored block already answers the query, nothing waits and `onSubmit` is called at once.

With the option on, a submit never carries `custom_fields_stale`: the block answers the submitted query or is left out.

**Your own submit button (Tier 2 or 3).** `getState()` and `getResult()` read the same stored block, so after `prepareSubmit()` they have the same staleness. `ac.awaitSubmitResult()` prepares the submit and resolves to the result with the answer to it, whatever `awaitAnswerOnSubmit` is set to:

```ts
button.addEventListener("click", async () => {
  if (ac.getState().isSubmitting) return;
  const result = await ac.awaitSubmitResult(); // no custom_fields key when no answer came in time
  if (!result) return;                         // the shopper changed the input, or a submit is in progress
  ac.recordSubmit(result);
  ac.holdSubmit(openResults(result));
});
```

`null` from `ac.awaitSubmitResult()` is not an error. It means there is nothing to submit now: the shopper changed the input, picked a product or pressed elsewhere while it waited, or a submit is already in progress (a repeat press, or Enter's own submit still waiting). Return quietly; do not report it or fall back to another submit.

| | |
|---|---|
| `awaitAnswerOnSubmit?` | `boolean`, default `false`. A submit waits for the answer to its own query before `onSubmit`. `ac.update({ awaitAnswerOnSubmit })` switches it. |
| `submitAnswerTimeoutMs?` | `number`, default `2500`. The longest that wait lasts, also for `awaitSubmitResult()`. |
| `ac.awaitSubmitResult()` | `Promise<AutocompleteResult \| null>`. The result to submit from your own button; `null` when there is nothing to submit. |
| `result.custom_fields_stale` | `true` when `custom_fields` does not answer the result's query; absent otherwise. |

## Datepicker

When the next parameter is a date, the dropdown shows a calendar instead of a
list of options. Which parameters are dates is the server's call: one whose
`type` is `date` gets a calendar, and one without a date type keeps its option
list, however date-like its name or options look.

Nothing is required to switch it on: a date parameter renders this way
automatically, and every other parameter is unaffected. Tier 1 and Tier 2 render
the calendar for you; in Tier 3 the same data reaches your own renderer (see
[Tier 3](README.md#tier-3-headless)).

**What the user can do**

| Input | Result |
|---|---|
| Click a day | Commits that date |
| <kbd>↓</kbd> | Moves into the calendar, starting on today |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / next day, crossing week boundaries |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Previous / next week. Past either end of the month, focus returns to the input |
| <kbd>Enter</kbd> | Commits the highlighted day |
| Month arrows | Page the calendar. Paging never commits anything |
| <kbd>→</kbd> at the end of the input | Skips the parameter, same as any other pill |

**The committed value** is written the way a person would write it, always in
English regardless of the visitor's locale, so the value you receive has one
vocabulary everywhere:

- a date inside the next week (today included) commits as its weekday name:
  `Tuesday`. Like the sentence it sits in, that name is relative: read later,
  it means the next such day;
- one further out in the current year as `MONTH DAY`: `March 23`;
- one in another year as `MONTH DAY YEAR`: `March 23 2027`.

It arrives as an ordinary completed parameter: bold in the input,
and present in `completed_params` on submit like any other answer.

**Re-editing** a committed date re-opens the calendar on the month the committed
text names, with that day marked, so changing an answer takes one click. For a
weekday name that reading is relative, so once the day it named has gone by,
re-editing marks the next such day rather than the one originally picked: the
calendar shows what the sentence says today, which is also what gets submitted.

**Reading the value back.** The date arrives as text, so if you need a `Date`
object, `parseDate` is exported for it:

```ts
import { parseDate } from "@magicx-eng/ai-autocomplete-vanilla";

// Reads all three committed shapes: a weekday name is the one date it can
// mean in the next seven days, and a yearless month-day is the current year.
const due = parseDate("March 23"); // Date, or null if the text isn't one of ours
```

`parseLooseDate` is exported too, for the looser shapes a person types into a
query: it reads `september 5th`, `5th September`, `Sept 5` and `2026-09-05`,
and answers `null` for anything ambiguous rather than guessing.

**Dates the user writes themselves.** When someone types a date into their query
("fly to vegas on september 5th"), the parameter it answers is recognised in
place and the date becomes tappable. Tapping it opens the calendar on that
month with the day already marked, so confirming or changing it takes one tap,
and the picked date replaces their words with the canonical form.

The written date is read where it can be: `september 5th`, `5th September`,
`Sept 5`, `September 5, 2026` and `2026-09-05` all resolve, in any of those
orders and with or without the year (a date with no year means its next
occurrence). Two cases deliberately don't pre-select: a numeric date like
`09/05`, which is September 5th in the US and May 9th elsewhere with nothing to
say which, and phrases like `next friday`. Those still open the calendar, just
on the current month with nothing marked, so the user picks rather than being
shown a guess that might be wrong.

**Date ranges.** A parameter whose `type` is `date_range` is answered by the
same calendar in two clicks: the first sets the start, the second the end, and the pair
commits as one answer. The days between them band as the user moves across the
calendar, so the span being chosen is visible before it is committed. Paging the
month between the two clicks is expected (that is how a span crosses months),
and <kbd>Esc</kbd> drops the start and lets them begin again. Clicking the end
before the start is fine; the two are ordered on the way in.

It commits as one parameter, written as a span,
`September 11 - October 13`, with the year on whichever end needs it, and both
ends are also recorded on the completed parameter's `metadata` as `YYYY-MM-DD`,
under the `DATE_RANGE_META_START` / `DATE_RANGE_META_END` keys this package
exports (`aiaDateRangeStart` / `aiaDateRangeEnd`), so you never have to parse
the prose. Re-editing one re-opens the calendar with both ends marked.

**Typing** while the calendar is open does not filter it. The text is treated as
a new query, so suggestions refresh as the user types, which helps when someone
would rather describe what they want than pick a day.

## Time picker

When the next parameter is a time, the dropdown shows a time wheel instead of a
list of options. As with dates, which parameters are times is the server's call:
one whose `type` is `time` gets the wheel, and one without it keeps its option
list, however time-like its options look.

Nothing is required to switch it on. The options the server still sends for a
time parameter are never shown, but they choose where the wheel opens: on the
middle of the times suggested (`6 PM`, `7 PM`, `8 PM` opens on 7:00 PM), or on
the next whole hour when there are none.

**What the user can do**

| Input | Result |
|---|---|
| Scroll or tap a wheel | Turns that wheel; the time on the top rows is the time. Commits nothing |
| <kbd>↓</kbd> / <kbd>↑</kbd> in the input | Moves the time 5 minutes later / earlier |
| <kbd>Enter</kbd> | Commits the time — once the wheel has been moved. Until then it is only a suggestion, and Enter submits as usual |
| Done | Commits the time |
| <kbd>Esc</kbd> | Puts a moved wheel back on its suggested time |
| <kbd>→</kbd> at the end of the input | Skips the parameter, same as any other pill |

**The committed value** is written the way a person would write it, always in
English: `7:30 PM`, `12:05 AM`. It arrives as an ordinary completed parameter
(bold in the input, in `completed_params` on submit) with the server's lead-in
before it when there is one (`at 7:30 PM`). The exact time is also recorded on
the parameter's `metadata` as 24-hour `HH:MM` under the `TIME_META_KEY` key
(`aiaTime`), so you never have to parse the prose:

```ts
import { parseTime, TIME_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";

const time = param.metadata?.[TIME_META_KEY]; // "19:30"
const minutes = parseTime(param.text); // 1170 — minutes since midnight, or null
```

**Re-editing** a committed time re-opens the wheel on it.

**Typing** while the wheel is open does not filter anything. As with the
calendar, the text is treated as a new query.

## Multiple selections

- A suggestion with `type: { kind: "multi_select" }` shows checkbox options and a Done button.
- The option list shows three rows and scrolls the rest, on every screen size, so Done is always in view right under it.
- A click or tap on a row's checkbox (or just beside it) ticks the row and waits for Done. A click or tap anywhere else on the row (its text, or the space after it) answers right away with that option, together with anything already ticked. Space and Enter always tick. In code: `selectOption(option, { commit: true })`.
- Select rows to toggle values. Typing filters the options and keeps the current picks.
- Done joins the picks in selection order with the UI language's word for "and".
- Each value has its own `completed_params` entry. The input shows one chip for the group.
- Tap the group chip to change the answer: the checkbox list opens again with the chip's values ticked, and Done replaces the chip and sends one request. Done with every value unticked removes the chip. Leaving the list without Done keeps the answer as it was.
- Done without picks skips the question. Typing a phrase with no matching options closes the question and keeps that phrase.
- Space toggles the highlighted row when nothing is typed for the question. Enter commits the picks, or selects the highlighted row when no values are picked.
- Headless integrations can call `toggleMultiSelectOption(option)` and `commitMultiSelect()`.
- `multiSelectView.picked` contains the selected option texts. The view is null outside a multi_select question.

## Location search

A location parameter is answered one of two ways, depending on whether the
server sends options for it. As with dates, which parameters are
locations is the server's call: it marks them `type: { kind: "location" }`.

- **With options** (a catalog with a `city` field, say), it is an ordinary
  option list. Nothing changes.
- **Without options**, the dropdown shows a search field instead. Typing in it
  searches places through the location search endpoint and
  lists what it finds; any city, address or landmark can be picked.
  What the user types in the main input is searched there too, cut to its
  place-name end ("going to paris" searches "paris"; "to san fran" searches
  "san fran"). Typing in the field itself takes over until it loses focus, and
  an input that holds no place name never clears the field.

Nothing is required to switch it on. The field searches
`…/locations/autocomplete`, next to your `/suggest` endpoint
(`/api/suggest` → `/api/locations/autocomplete`). If `apiConfig.endpoint`
points at a proxy with its own path, set `apiConfig.locationEndpoint` too.
The SDK calls that route directly; `/suggest` doesn't need to say anything
about it. If the route answers 404 (a server without it), the field takes
typed text for the rest of the session. Any other failure (401, 429, a
timeout) only costs that one search: Enter commits the typed text, and the
next phrase tries again.

**Turning the search off.** Set `locationSearch: false` to keep the field but take typed text
only — nothing the user types is sent for a lookup.

**Your own places.** An `optionOverrides` entry for the parameter takes
priority over the search: the parameter is answered from your list like any
other option list (a store's branches, say), and the search never runs.

**What the user can do**

| Input | Result |
|---|---|
| The pill coming up while the user is typing | The caret stays in the input; a click (or <kbd>Shift</kbd>+<kbd>Tab</kbd>) moves it into the search field |
| Tapping a place already chosen | Re-opens the field focused, its answer selected |
| Typing in the field | Searches after a short pause (2 characters or more) |
| <kbd>↓</kbd> / <kbd>↑</kbd> | Moves through the places found |
| A space in the input right after words that exactly name the top place found (its whole name, or what its brackets hold: "sfo" for "San Francisco International Airport (SFO)") | Commits that place, as a tap would. Only once the search for those words has answered, and not while the field itself has focus |
| <kbd>Enter</kbd> or a tap on a place | Commits it. With nothing found, Enter commits the typed text as written. So does Enter pressed before the search answers (within the 250ms pause): nothing is highlighted yet |
| <kbd>Esc</kbd>, or <kbd>Backspace</kbd> in an empty field | Back to the input, the pill left open |
| <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> | On to the next control / back to the input, as for any field |

**The committed value** reads as the place and its region (`Seattle, WA`), with
the server's lead-in before it when there is one (`in Seattle, WA`). A picked
place also records the provider's place ID and the place's name on the parameter's `metadata` under
`LOCATION_META_KEY` (`aiaPlace`); typed text records none:

```ts
import { LOCATION_META_KEY } from "@magicx-eng/ai-autocomplete-vanilla";

const place = param.metadata?.[LOCATION_META_KEY]; // { id: "ChIJ…", name: "Seattle" } | undefined
```

**Re-editing** a committed place re-opens the field on it, selected, so typing
replaces it.

**In your own UI** (Tier 3, or a custom dropdown): for a location pill,
`state.activeFormatType` is `"location"`, `state.filteredOptions` is empty, and
`state.locationView` holds `{ query, places, status, highlighted }`. Call
`ac.setLocationQuery(text)` as the user types (the SDK debounces and cancels
the searches), `ac.moveLocationHighlight(±1)` for the arrow keys, and
`ac.commitLocation(index?)` to answer. If your field lives outside the input,
call `ac.setLocationFieldFocused(true)` *before* moving focus into it (and
`false` when it leaves), so the input's blur doesn't close the panel.

---

## On phones: the keyboard after a pick

On a touch device (one whose main pointer is a finger: `(hover: none) and (pointer: coarse)`) the keyboard covers part of the dropdown. So a tapped pick puts the keyboard away, and it stays away while the shopper answers:

- The option becomes a chip and the next question shows in the same dropdown, which stays open.
- If the field was focused, it is blurred, so the keyboard goes down. If it was not, it is left unfocused.
- The same holds for the All row, a checkbox row and Done on a checkbox list, a calendar date, the time picker and the skip button. A pill tapped in the dropdown's pill bar does not focus the field either.
- The keyboard comes back when the shopper taps the field (the caret goes to the end of the text) or taps a chip to re-edit it. A chip's "×", the submit button and "See all results" work without it. The next tap outside the dropdown closes it.
- A pick made from the keyboard keeps focus in the field, with the caret after the new chip: arrow keys and Enter (on a hardware keyboard for instance), and any option, skip, Done, day or place activated without a pointer (Enter or Space on it, switch control, assistive technology that activates the element directly). A click that carries no click count (`event.detail === 0`) is read as one of these.

On a device whose main pointer is not touch, a pick focuses the field and places the caret after the chip, as before.

`focusInputOnSelect` changes the rule:

| Value | After a pick |
| --- | --- |
| `"auto"` (default) | Focus the field on a desktop. On a touch device, put the keyboard away as described above. |
| `"always"` | Focus the field on every device. On a phone the keyboard stays up, or comes up, after each pick. This was the behaviour before `"auto"` existed. |
| `"never"` | A pick never focuses the field. On a touch device a tapped pick still puts the keyboard away, as with `"auto"`. On a desktop a focused field stays focused and an unfocused one stays unfocused: a tap on a pill in the dropdown's pill bar does not focus it either, so the shopper clicks the field before typing. |

For example, `focusInputOnSelect: "always"`. `ac.update({ focusInputOnSelect })` changes it at any time.

With `renderMode: "dropdown"` or `"headless"` you own the input. The same rule applies to it as long as you report its focus and blur (`setFocused()`): on a touch device a tapped pick blurs your input, and the SDK does not focus it. If your own code focuses the input after a selection, skip that on a touch device.

`ac.focusesInputOnSelect()` tells your own code which rule is in force: when it returns `false`, do not focus your input after a pick. A host that focuses its input after every pick brings the keyboard straight back.

A pick your own code makes while a key press is being handled (Enter in your own `keydown` listener) is read as a keyboard pick too, and keeps focus. If the pick happens later than the key press (after a timer or a request), say so yourself: `ac.selectOption(option, { fromKeyboard: true })`. Without that, a call with no key press or click behind it counts as a tap.

Two things to know before relying on the default:

- **A tablet with a mouse or trackpad** still reports a touch main pointer, so a mouse click on an option there counts as a tap and blurs the field. `"always"` is the opt-out.
- **Screen readers.** A pick activated without a pointer keeps focus in the field (see above). A screen reader that activates an option by sending a touch, as a double-tap usually does, counts as a tap: nothing holds focus afterwards, it goes to the document body, and the user's position leaves the field until they move back to it. If that matters more to you than the keyboard covering the options, use `"always"`.

## CSS variables

Override these on the container element. The variables are declared with `:where()` (zero specificity), so a value you set on the container always wins without `!important`.

The full input also accepts `--aia-input-radius` and `--aia-written-text-font-weight` on its container or an ancestor. Omit them to retain the default `10px` radius and `300` weight; changing `mode` does not reset these overrides. In dropdown-only integrations, style your own input directly.

```css
.my-search {
  --aia-input-radius: 0;
  --aia-written-text-font-weight: 500;
}
```

| Variable | Default (light) | Default (dark) | Description |
|---|---|---|---|
| `--aia-font-family` | `inherit` | `inherit` | Font used by the library. Defaults to `inherit` so the library picks up your page's font automatically. Set this to pin a specific font on the library without changing the surrounding page. |
| `--aia-pill-bg` | `#bdbdbd` | `#bdbdbd` | Pill background |
| `--aia-pill-color` | `#000000` | `#ffffff` | Pill text |
| `--aia-pill-font-size` | `19px` | `19px` | Pill font size |
| `--aia-param-label-font-size` | `13.5px` | `13.5px` | Font size of the options box's header label: the parameter the options answer, the pill marked `[data-aia-pill-active]`. Style that label through `[data-aia-pill][data-aia-pill-active]`. |
| `--aia-option-bg` | `transparent` | `transparent` | Option background (highlighted) |
| `--aia-option-color` | `#000000` | `#ffffff` | Option text |
| `--aia-option-color-selected` | `#000000` | `#ffffff` | Highlighted option text |
| `--aia-option-font-size` | `16px` | `16px` | Option font size |
| `--aia-written-text-color` | `#000000` | `#ffffff` | Input text |
| `--aia-written-text-font-size` | `19px` | `19px` | Input text font size |
| `--aia-written-text-font-weight` | `300` | `300` | Written text weight in the full input. Completed chips keep their own typography. |
| `--aia-caret-color` | `--aia-written-text-color` | `--aia-written-text-color` | Editor caret color. Override independently of input text color. |
| `--aia-submit-bg` | `#000000` | `#ffffff` | Submit button background. Solid + full-opacity at rest, even when the input is empty/disabled. |
| `--aia-submit-color` | `#ffffff` | `#000000` | Submit button arrow color |
| `--aia-submit-bg-disabled` | `--aia-submit-bg` | `--aia-submit-bg` | Submit background when disabled (empty input). Defaults to the enabled background so themed colors aren't washed out. Set this for a faded rest state. |
| `--aia-submit-bg-ready` | `--aia-submit-bg` | `--aia-submit-bg` | Submit background once the request is complete (the button also lifts slightly). Defaults to the enabled background. |
| `--aia-submit-color-disabled` | `--aia-submit-color` | `--aia-submit-color` | Submit arrow color when disabled. Defaults to the enabled color. |
| `--aia-border` | `rgba(17, 24, 39, 0.14)` | `#505050` | Input container border color |
| `--aia-input-radius` | `10px` | `10px` | Full input corner radius. Set `0` for square corners. |
| `--aia-shadow` | `none` | `none` | Input container elevation (box-shadow). Flat by default; set it to add one |
| `--aia-dropdown-offset` | `13px` | `13px` | Gap between the input box and the dropdown (the dropdown's margin toward the input). |
| `--aia-content-inset-left` | `16px` | `16px` | Left inset of the SDK's content: the input wrapper's left padding, and the line the dropdown's content (parameter label, option text, product strip) starts on. Set it when you pad the field to clear a leading icon of your own, so the dropdown's content stays aligned under the typed text. Practical minimum is `10px` (the option text's own inset); both surfaces floor it there. |
| `--aia-footer-gap` | `12px` | `12px` | Breathing room above the dropdown footer (badge / keyboard hints), additive to the dropdown's 8px section gap. |
| `--aia-footer-chip-bg` | `--aia-surface` at 65% | `--aia-surface` at 65% | Fill behind the footer's keyboard hint and "Powered by Intent-1" badge. The option list scrolls under the footer, so this keeps both legible over the row passing behind them. `transparent` on the glass surface. |
| `--aia-dropdown-bg` | — | — | Optional bg color the dropdown's "glass" rim shadow tints toward. Set this to the page background behind the dropdown so the bottom-corner glow blends seamlessly. |
| `--aia-scrollbar-track` | `rgba(15, 23, 42, 0.05)` | `rgba(255, 255, 255, 0.08)` | The floating options box's thin scrollbar track, shown while a long list overflows. |
| `--aia-scrollbar-thumb` | `rgba(15, 23, 42, 0.22)` | `rgba(255, 255, 255, 0.28)` | That scrollbar's thumb. |
| `--aia-streak-rgb` | `99, 102, 241` | `255, 255, 255` | Comma-separated RGB triplet tinting the datepicker's pressed cell, and its selected cell when `--aia-date-selected-bg` is unset. The today ring uses `--aia-date-today-ring`, not this. |
| `--aia-product-card-width` | `116px` | `116px` | Width of a product card in the strip. The media tile is square, so this also sets its height. |
| `--aia-product-gap` | `8px` | `8px` | Gap between product cards. |
| `--aia-product-bg` | `transparent` | `transparent` | Product card background. |
| `--aia-product-bg-active` | `--aia-option-bg` | `--aia-option-bg` | Product card background on hover. |
| `--aia-product-media-bg` | `--aia-skeleton-bg` | `--aia-skeleton-bg` | Placeholder fill of the product tile: shown until the photo loads, and behind both fallback tiles (placeholder pictogram or title initial) used when an image URL is missing, blank or fails to load. Once a photo loads the tile is transparent. |
| `--aia-scroll-arrow-color` | `--aia-option-color` | `--aia-option-color` | Chevron color of the arrow (`--aia-scroll-arrow-color-hover` on hover). `optionsStyle: "classic"` only: the floating box draws a thin scrollbar instead (`--aia-scrollbar-*`). |
| `--aia-placeholder-fade` | `120ms` | `120ms` | Fade-out of the outgoing placeholder phrase when the starting-state placeholder changes (the incoming one types itself in). |
| `--aia-product-image-radius` | `8px` | `8px` | Corner radius of a product photo narrower than its square tile (a tall one), which is scaled to fit rather than cropped. A photo that fills the tile takes the tile's own 8px corners. |
| `--aia-product-placeholder-image` | storefront pictogram | storefront pictogram | The pictogram used by `productImageFallback: "image"` (the default) when an image URL is missing, blank or fails to load. Defaults to a two-tone storefront inlined as a data URI. Set any `url(...)` to swap it; it is centered and contained over `--aia-product-media-bg`. Does not affect `"initial"` tiles. |
| `--aia-product-title-color` | `--aia-option-color-selected` | `--aia-option-color-selected` | Product title text. Follows the option colors by default, so theming the panel moves suggestions and products together. |
| `--aia-product-price-color` | `--aia-option-color-selected` | `--aia-option-color-selected` | Product price text. |
| `--aia-product-compare-at-color` | `currentColor` | `currentColor` | The struck price before a markdown. Defaults to the price's colour. |
| `--aia-product-compare-at-opacity` | `0.6` | `0.6` | How far the struck price is dimmed. |
| `--aia-product-vendor-color` | `--aia-option-color` | `--aia-option-color` | Product vendor line. |
| `--aia-product-focus-ring` | `--aia-option-color-selected` | `--aia-option-color-selected` | Focus ring drawn on a keyboard-focused card. |
| `--aia-products-label-color` | `--aia-option-color` | `--aia-option-color` | "Items" section label. |
| `--aia-product-title-font-size` | `12px` | `12px` | Product title font size. |
| `--aia-product-price-font-size` | `11px` | `11px` | Product price font size. |
| `--aia-product-vendor-font-size` | `10px` | `10px` | Product vendor font size. |
| `--aia-products-label-font-size` | `11px` | `11px` | Section label font size. |
| `--aia-date-panel-width` | `312px` | `312px` | Max width of the whole dropdown panel while the calendar is up — the panel narrows to calendar size. |
| `--aia-date-cell-size` | `26px` | `26px` | Size of a day's square — the box that carries the highlight, the today ring and the selected fill. |
| `--aia-date-row-height` | `28px` | `28px` | Height of one week row. Lower it to fit a 6-week month in a shorter dropdown. |
| `--aia-date-row-min-height` | `20px` | `20px` | The shortest a week row may get when the dropdown is fitted to a short window and the weeks share what is left. Never applies above `--aia-date-row-height`. |
| `--aia-date-cell-font-size` | `13px` | `13px` | Day-number font size. |
| `--aia-date-month-font-size` | `14px` | `14px` | Font size of the "March 2026" header. |
| `--aia-date-weekday-font-size` | `11px` | `11px` | Font size of the S/M/T/W/T/F/S column letters. |
| `--aia-date-today-ring` | `--aia-option-color` | `--aia-option-color` | Outline drawn around today's date. |
| `--aia-date-selected-bg` | white at 12% | white at 12% | Fill behind the date a re-edited parameter already holds. |
| `--aia-date-range-bg` | white at 6% | white at 6% | Band across the days between the two ends of a picked date range. The ends themselves use `--aia-date-selected-bg`. |
| `--aia-date-reference-bg` | the day's text colour at 14% | the day's text colour at 14% | Fill behind a day another answer already holds (the pickup date while the return date is asked), shown for reference with the number in the selected text colour and a heavier weight; the day stays pickable. |
| `--aia-time-panel-width` | `240px` | `240px` | Max width of the whole dropdown panel while the time wheel is up. |
| `--aia-time-font-size` | `15px` | `15px` | The time wheel's numbers and its `:` separator. |
| `--aia-time-band-bg` | white at 8% | white at 8% | The band behind the wheels' top rows — the chosen time. |
| `--aia-confirm-bg` | `#262626` | `#a6a6a6` | The solid fill of a checked multi-select checkbox (and, in dark mode, of the Done buttons). |
| `--aia-checkbox-border` | the option text at 65% | the option text at 65% | Border of an unticked multi-select checkbox. Defaults to the option text colour so the box stays visible when the dropdown border is faint or transparent; a ticked box uses `--aia-confirm-bg`. |
| `--aia-confirm-bg-hover` | `#404040` | `#b8b8b8` | The Done buttons on hover in dark mode. |
| `--aia-confirm-color` | `#ffffff` | `#000000` | The checkbox's checkmark (and, in dark mode, the Done buttons' text). |
| `--aia-done-bg` / `--aia-done-bg-hover` / `--aia-done-color` | `#e4e8f0` / `#d8dde8` / `#2a3150` | `--aia-confirm-*` | The Done buttons (multi-select and time wheel). |
| `--aia-multi-done-bg` / `--aia-multi-done-bg-hover` / `--aia-multi-done-color` | `--aia-done-*` | `--aia-done-*` | Override the multi-select Done button alone. |
| `--aia-multi-done-bg-beside-see-all` / `--aia-multi-done-color-beside-see-all` | `transparent` / `--aia-option-color-selected` | `transparent` / `--aia-option-color-selected` | The multi-select Done button's fill and label colour at rest while "See all results" is shown under it, so the two do not compete (hover keeps `--aia-multi-done-bg-hover` and the Done colour). `--aia-multi-done-bg` and `--aia-done-bg` do not apply in this state. |
| `--aia-multi-done-width` | `100%` (classic: as wide as the widest option) | same | Width of the multi-select Done button. |
| `--aia-panel-min-width` | `160px` | same | Narrowest the floating options box gets when it hugs its options (desktop). Set `100%` to turn the hug off: the box then stays as wide as the field, up to `--aia-dropdown-max-width`. |
| `--aia-dropdown-max-width` | `544px` | same | Widest the floating options box gets. `none` lets it span the whole field (with `--aia-panel-min-width: 100%`, it always does). The calendar and the time wheel keep `--aia-date-panel-width` and `--aia-time-panel-width`. |
| `--aia-option-peek` | `0` | same | How much of one more option row a scrolling options list shows past its visible rows: a unitless number, 0 or more. `0.5` shows half of the next row, a hint that the list scrolls. A list where every option fits is unchanged, and a list that scrolls only because its options wrap onto more lines gets no peek (rows are counted, not measured). A negative reads as 0; a value with a unit (`0.5rem`, `50%`) is invalid and removes the list's height cap. Set it on the widget's container or any ancestor. |
| `--aia-focus-ring` | `none` | same | Outline drawn around the whole field while it has focus, e.g. `2px solid #1668e3`. Off by default. The editor inside never draws a ring of its own, whatever your page's `:focus-visible` rule says, so this is where focus shows. |
| `--aia-focus-ring-offset` | `0px` | same | Gap between that ring and the field's border; negative draws it over the border. |
| `--aia-multi-done-min-width` | `120px` | `120px` | Narrowest the multi-select Done button gets. |
| `--aia-time-done-bg` / `--aia-time-done-bg-hover` / `--aia-time-done-color` | `--aia-done-*` | `--aia-done-*` | Override the time wheel's Done button alone. |
| `--aia-see-all-bg` / `--aia-see-all-bg-hover` / `--aia-see-all-color` | `#2b2b2b` / `#3d3d3d` / `#ffffff` | `--aia-confirm-*` | The "See all results" button (`seeAllResults`). |
| `--aia-spinner-size` / `--aia-spinner-width` | `16px` / `2px` | same | The spinner a submit or product tap shows while your page loads: its diameter and stroke width. See "While your page loads". |
| `--aia-submit-spinner-color` / `--aia-see-all-spinner-color` | `currentColor` | same | That spinner on the arrow button and beside "See all results". |
| `--aia-product-spinner-color` / `--aia-product-spinner-bg` | `--aia-product-cart-color` / `--aia-product-cart-bg` | same | That spinner's arc and disc on a product card. |
| `--aia-see-all-height` / `--aia-see-all-radius` / `--aia-see-all-font-size` | `48px` / `12px` / `16px` | same | Its minimum height, corner radius and text size. |
| `--aia-location-field-bg-idle` | `transparent` | `transparent` | The location search field at rest. |
| `--aia-location-field-bg` | `--aia-streak-rgb` at 6% (indigo) | `--aia-streak-rgb` at 6% (white) | The location search field on hover or focus. |
| `--aia-location-field-radius` | `10px` | `10px` | Corner radius of the location search field. |
| `--aia-location-font-size` | `15px` | `15px` | The location field's text and the place names. |
| `--aia-location-row-bg-highlighted` | `--aia-streak-rgb` at 8% (indigo) | `--aia-streak-rgb` at 8% (white) | The highlighted (or hovered) place. |
| `--aia-skeleton-bg` | `rgba(189, 189, 189, 0.083)` | `#1a1b1d` | Fill color of the option and chip image tiles while their picture loads (unless `--aia-option-image-bg` / `--aia-chip-image-bg` are set). |
| `--aia-chip-remove-opacity` | `0.32` | `0.32` | Opacity of a chip's remove × (`showChipRemove`). The × is for a mouse or a tap and is hidden from assistive technology; from the keyboard, Backspace at the end of a chip removes it. |
| `--aia-chip-remove-opacity-hover` | `0.7` | `0.7` | Opacity of that × under a hovering pointer (never on touch). |

### Option pictures and counts

Tokens for the option thumbnail, the item count and the chip's picture (the README's "Option pictures and counts" note describes what each draws). The tile is sized by `--aia-option-image-size` (40px), rounded by `--aia-option-image-radius` (12px), spaced by `--aia-option-image-gap` (12px) and filled by `--aia-option-image-bg` (default: `--aia-skeleton-bg`) as a placeholder until its picture loads (or if the picture fails); a loaded picture is scaled to fit rather than cropped and sits on the dropdown's background, and one narrower than the tile is rounded on its own corners by `--aia-option-picture-radius` (6px); in a grid with pictures, an icon row draws its glyph at `--aia-option-tile-icon-size` (1.5em) so it holds the picture column; the count reads `--aia-option-count-font-size` (12px), `--aia-option-count-color` and `--aia-option-count-opacity` (0.6); the chip's tile reads `--aia-chip-image-size` (1.25em of the chip's font), `--aia-chip-image-radius` (4px) and `--aia-chip-image-bg` (default: `--aia-skeleton-bg`), the placeholder fill shown until the picture loads; a loaded picture narrower than the tile narrows it to the picture's own width, so the radius rounds the picture.

## Selector hooks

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
| `[data-aia-dropdown]` | The dropdown root (listbox). Carries `data-aia-has-products` while the product strip has cards, and `data-aia-fit` while it is fitted to a short screen (see [Short screens](./README.md#short-screens)). |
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

## Visitor id kept by the SDK

Without `visitorId`, the SDK can keep the id for you. Pass `analyticsConsent` so it knows the visitor's choice: `true` (allowed), `false` (declined), or `undefined` (not answered yet). Once allowed, it keeps a UUID v4 in the first-party cookie `aia_vid` for a year, renewed on use; declined, it removes that cookie. This needs the feature to be enabled for your account, and nothing is stored without `analyticsConsent`.

```ts
const ac = new AIAutocomplete(el, {
  // Cookiebot, as an example. Return undefined until the visitor answers.
  analyticsConsent: () => {
    const cookiebot = window.Cookiebot;
    return cookiebot?.hasResponse ? cookiebot.consent.statistics : undefined;
  },
});

// Apply a changed choice at once, rather than at the next event.
window.addEventListener("CookiebotOnAccept", () => ac.refreshAnalyticsConsent());
window.addEventListener("CookiebotOnDecline", () => ac.refreshAnalyticsConsent());
```

`getVisitorId()` returns the id the instance's events carry, so you can send it with your own events. It is `undefined` before the first response and whenever there is no id.

## Search id

Each search gets its own id, so what happens after it (a results page, a cart, an order) can be tied to the exact search. The SDK makes it: a new one starts with the widget, on `reset()`, and with the shopper's next input after a submit or a product pick. It rides on the SDK's own requests and events once the feature is enabled for your account; until then `getSearchId()` returns `undefined`.

Read it where the search is handed off, before the shopper types again:

```ts
onSubmit: (result) => {
  const searchId = ac.getSearchId();
  // Carry it to your results page, and send it with the events that follow.
},
```

The id of the last search the current tab handed off (a submit or a product pick) is also kept in `sessionStorage` under `aia:last-search`, as `{ id, at }`, where `at` is when it was handed off, in milliseconds since the epoch.

## Using your own server

By default the SDK sends its requests to the hosted Intent-1 service. Every
endpoint is replaceable through `apiConfig`, so the widget can talk to your own
server, a proxy, or a third-party service instead.

| Request | Method and URL | Option | Default |
|---|---|---|---|
| Suggestions | `POST {endpoint}` | `endpoint` | the hosted service's `…/api/suggest` |
| Starting state (only with `productId`) | `GET {base}/{productId}/{language}` | `startingStateEndpoint` (the base) | beside `endpoint`: `…/starting-state` |
| Location search | `POST {locationEndpoint}` | `locationEndpoint` | beside `endpoint`: `…/locations/autocomplete` |
| Telemetry events | `POST {telemetryEndpoint}` | `telemetryEndpoint` | beside `endpoint`: `…/telemetry/events` |

On the hosted service, the starting state is served from its CDN host
(`cdn.ai-autocomplete.com`) rather than the API host, so an allowlist for the
default setup (a Content Security Policy's `connect-src`, say) needs both.

"Beside `endpoint`" means the `/suggest` at the end of the endpoint's path is
replaced, keeping its origin, any path prefix and query
(`https://search.example.com/v1/suggest` → `https://search.example.com/v1/telemetry/events`).
When `endpoint` does not end in `/suggest` and one of the other options is not
set, that request is not sent:

- **Telemetry:** no events are sent.
- **Starting state:** it is asked for with an ordinary suggestion request (empty query) instead.
- **Location search:** the field takes typed text only.

```js
new AIAutocomplete(document.querySelector("#search"), {
  apiConfig: {
    endpoint: "https://search.example.com/v1/complete",
    // Needed because the endpoint above does not end in /suggest:
    telemetryEndpoint: "https://search.example.com/v1/events",
    startingStateEndpoint: "https://search.example.com/v1/start",
    locationEndpoint: "https://search.example.com/v1/places",
  },
});
```

The suggestion, location search and telemetry requests carry the same
headers: `Content-Type: application/json`, your `apiConfig.headers`,
`X-App-Identifier` when `appIdentifier` is set, and an `Authorization` header
from your API key or access token. The starting-state GET carries none of
them (no custom headers and no `Authorization`), so it can be served from a
cache; as a plain GET it still sends the page's cookies to a same-origin
endpoint. With your own
endpoint, the SDK opens no connection to the hosted service's hosts, including
the image CDN it otherwise warms up; images load from whatever URLs your
responses carry.

What each request sends and expects:

- **Suggestions:** the request body is `AutocompleteRequest` and the response
  `AutocompleteResponse`, both exported as types by
  `@magicx-eng/ai-autocomplete-vanilla`. The response's optional `custom_fields`
  block is described in [The catalog report](#the-catalog-report-customfields).
- **Starting state:** the response is the same `AutocompleteResponse`; see
  [Starting state](#starting-state). `{language}` is the lowercase primary
  language subtag (`es` for `es-MX`), or `zh-TW` for Traditional Chinese; the
  segment is left off when the language tag has no usable subtag.
- **Location search:** the body is `{ query, session_token, language }` and the
  response `{ places: [{ id, name, secondary? }] }` (the `LocationPlace` type).
  A 404 turns the search off for the rest of the session; see
  [Location search](#location-search).
- **Telemetry:** a fire-and-forget body of `source`, `session_id`, `type`, `at`
  and `query_data`, plus `visitor_id`, `search_id`, `request_id` and
  `language` when known. The response is ignored.
