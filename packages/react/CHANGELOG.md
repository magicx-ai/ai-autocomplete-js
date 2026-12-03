# @magicx-eng/ai-autocomplete-react

## 0.67.7

### Patch Changes

- 7fb2986: A key the widget uses now reads as `defaultPrevented` on the React event you forward through `inputProps.onKeyDown` or `handleKeyDown`, not only on the browser event. Before, a send-on-Enter app that checked `event.defaultPrevented` also sent the words typed so far when Enter picked an option. Enter is always the widget's: it picks the highlighted option or submits through `onSubmit`, so an app that sent from its own Enter handler after forwarding the key now sends from `onSubmit`. Shift+Enter is consumed the same way, and an app that passes no `onSubmit` gets no action from Enter.
- Updated dependencies [f41a1fd]
  - @magicx-eng/ai-autocomplete-vanilla@0.83.0

## 0.67.6

### Patch Changes

- b9f2420: Multi-select checkboxes are always visible: an unpicked box draws its own border (`--aia-checkbox-border`, default the option text at 65%) instead of the dropdown border, which stores often set faint or transparent, so the box only showed on hover.
- c9d4ac2: A chip that empties the search no longer turns grey: every chip in the box is the same colour. It keeps its "×" to remove it, and the `magicx-aia-segment--blocking` class. The `--aia-blocking-chip-opacity` token is gone.
- Updated dependencies [b9f2420]
- Updated dependencies [c9d4ac2]
  - @magicx-eng/ai-autocomplete-vanilla@0.82.1

## 0.67.5

### Patch Changes

- a2fbd09: Every endpoint the SDK calls is now configurable. `apiConfig` gains `telemetryEndpoint` and `startingStateEndpoint`, next to the existing `endpoint` and `locationEndpoint`; unset, each defaults to the `endpoint`'s sibling exactly as before. With no configuration, every request goes where it went before. For an `endpoint` that does not end in `/suggest`, telemetry is no longer sent unless `telemetryEndpoint` is set (it used to be posted to the suggestion endpoint itself). The READMEs describe the hosted service as the default rather than a requirement, add a "Using your own server" section to each REFERENCE.md, and clarify licensing: the MIT license covers the SDK; the hosted service is separate.
- e80f834: An option no longer stays invisible after a pick until you hover it. In Chrome, when the pointer left the options box before the next question arrived, one of the new options could stay on the first frame of its entrance (transparent) until something repainted it. The entrance looks the same as before.
- a56624f: The floating options box's scrollbar no longer appears in the middle of the box, over the options, until you hover. It now follows the panel's right edge when the panel's width changes.
- 0bbdf44: The README's License section links to the hosted service's Terms & Conditions, and "Using your own server" says more precisely what the starting-state request sends.
- Updated dependencies [a2fbd09]
- Updated dependencies [e80f834]
- Updated dependencies [a56624f]
- Updated dependencies [0bbdf44]
  - @magicx-eng/ai-autocomplete-vanilla@0.82.0

## 0.67.4

### Patch Changes

- Updated dependencies [fd2184f]
  - @magicx-eng/ai-autocomplete-vanilla@0.81.4

## 0.67.3

### Patch Changes

- 5c34115: The package now links to its public source repository and issue tracker.
- Updated dependencies [5c34115]
  - @magicx-eng/ai-autocomplete-vanilla@0.81.3

## 0.67.2

### Patch Changes

- a0c70e6: The package now includes its MIT `LICENSE` file, and its bug-report address is eng-frontend@magicx.ai.
- Updated dependencies [a0c70e6]
  - @magicx-eng/ai-autocomplete-vanilla@0.81.2

## 0.67.1

### Patch Changes

- edf7730: A multi_select chip opens for editing. Tapping it shows the checkbox list again with the chip's values ticked; Done replaces the chip with the new values and sends one request, and Done with every value unticked removes the chip. Before, the chip did nothing when tapped.
- Updated dependencies [edf7730]
  - @magicx-eng/ai-autocomplete-vanilla@0.81.1

## 0.67.0

### Minor Changes

- 057bddd: When a search finds no item, the chip whose removal finds items is greyed out and ends in a "×" that removes it, even with `showChipRemove` off. Reads the new `custom_fields.blocking_filters`; the state exposes `blockingChips`.

### Patch Changes

- Updated dependencies [057bddd]
  - @magicx-eng/ai-autocomplete-vanilla@0.81.0

## 0.66.3

### Patch Changes

- 678d316: Multi-select checkboxes draw their tick as a rounded stroke shaped like Apple's SF Symbols checkmark, instead of the text "✓", which changed with the font and read thin.
- 58a2420: Smoother option taps: a press shades the row instead of shrinking it, a multi-select tick animates only its checkbox, the options you didn't tap stay dimmed until they leave, and the next question is laid out at the panel's final width so its text no longer rewraps while the panel narrows.
- Updated dependencies [678d316]
- Updated dependencies [58a2420]
  - @magicx-eng/ai-autocomplete-vanilla@0.80.3

## 0.66.2

### Patch Changes

- 13b8ab2: In a checkbox (multi_select) question, Space and Enter no longer act on a row that only the pointer highlighted. A list drawn under a resting cursor used to highlight a row, so a Space typed between words ticked it and Enter answered with it, dropping the typed word. Rows the keyboard highlights work as before.
- Updated dependencies [13b8ab2]
  - @magicx-eng/ai-autocomplete-vanilla@0.80.2

## 0.66.1

### Patch Changes

- Updated dependencies [afdd489]
  - @magicx-eng/ai-autocomplete-vanilla@0.80.1

## 0.66.0

### Minor Changes

- bfb83a1: Add `startingState` (default `true`). Set it to `false` to request and show nothing while the input is empty: no starting-state request on mount, when the input is cleared or after `reset()`, a closed dropdown whatever the focus, and no lead-in text or rotating hint in the box. From the first typed character suggestions work as before, and clearing the box closes the dropdown and drops the last answer. `autoFocus` only decides focus on mount and `dropdownTrigger` also hides suggestions for typed text; this hides only the starting state. Available as the `startingState` prop in React (`<AIAutocomplete>` and `useAIAutocomplete`) and input in Angular (`<ai-autocomplete>` and `AIAutocompleteController`), and can be changed after mount.
- 09f0e48: Hand a submit the `custom_fields` that answer the query it submits.

  On a submit, `custom_fields` was the block of whichever response arrived last: the completions shown for the word being typed (no filters), or the answer to an earlier text. Enter right after typing `jackets men` reached `onSubmit` without the filters the query expressed.

  - New option `awaitAnswerOnSubmit` (default `false`): a submit (Enter, the submit button, See all results) whose stored block does not answer the submitted query first gets the full answer for it, then calls `onSubmit` with that answer's `custom_fields`, `identified_params` and `is_ready`. The submit shows as in progress (`isSubmitting`) while it waits, a second submit is ignored, and typing, picking an option or a product, or a press elsewhere cancels it without calling `onSubmit`.
  - New option `submitAnswerTimeoutMs` (default `2500`): the longest that wait lasts. When no answer came in time, or the request failed, `onSubmit` is called once with no `custom_fields` key. Treat a missing block as "no filters known".
  - New method `awaitSubmitResult()` (vanilla instance, React hook, Angular controller) for a submit button of your own: resolves to the result with the answer to it, or to `null` when the shopper changed the input meanwhile.
  - New field `custom_fields_stale: true` on `AutocompleteResult`, set when `custom_fields` does not answer the result's query. With `awaitAnswerOnSubmit` off, `onSubmit` is still called at once with the same block as before; the mark is the only change to the default. `onResult` and `getResult()` carry it too, for a result whose block came from completions or from an earlier text.
  - React: the hook also returns `getResult()`.

  See "The filters a submit carries" in each package's REFERENCE.md.

- 6e2be79: On a touch device, a tapped pick now puts the keyboard away and keeps it away. When the shopper taps an option (or the All row, a checkbox row or Done on a checkbox list, a calendar date, skip), the option becomes a chip, the next question shows in the same dropdown, and the field is not focused: it is blurred if it was focused, so the keyboard goes down and the next question's options are in view. The keyboard comes back when the shopper taps the field or a chip. A pick made from the keyboard (Enter, or an option, skip or Done activated without a pointer) keeps focus, and nothing changes on devices whose main pointer is not touch. This applies to every integration, including the ones that own the input (the SDK blurs the field it was told is focused).

  New option `focusInputOnSelect` (a prop in React, an input in Angular, also on the hook and the controller): `"auto"` (default) is the behaviour above, `"always"` focuses the field after every pick on every device, which is what phones did before this release, and `"never"` never focuses the field (on a touch device a tapped pick still puts the keyboard away).

  Headless integrations: `setCursor` is no longer called after a pick where a pick does not focus the field, unless the field still holds focus.

  A pick your own code makes inside a `keydown` handler keeps focus too; `selectOption(option, { fromKeyboard: true })` says the same for a pick made later than its key press. React now re-exports `focusesInputOnSelect`, `isTouchPrimary` and the `FocusInputOnSelect` type.

### Patch Changes

- Updated dependencies [bfb83a1]
- Updated dependencies [09f0e48]
- Updated dependencies [6e2be79]
  - @magicx-eng/ai-autocomplete-vanilla@0.80.0

## 0.65.1

### Patch Changes

- 25bd75f: Update the dropdown badge to "Powered by Intent-1" and link it to the Intent-1 site. Update the package descriptions and documentation.
- Updated dependencies [61d3272]
- Updated dependencies [25bd75f]
  - @magicx-eng/ai-autocomplete-vanilla@0.79.1

## 0.65.0

### Minor Changes

- ffa2c47: Each search gets its own id, sent with the SDK's requests and events once the feature is enabled for your account: a new one starts with the widget, on `reset()`, and with the shopper's next input after a submit or a product pick. `getSearchId()` returns it, and the tab's last handed-off search (a submit or a product pick) is kept in `sessionStorage` under `aia:last-search` (`LAST_SEARCH_KEY`). Until the feature is enabled nothing changes.

### Patch Changes

- Updated dependencies [ffa2c47]
  - @magicx-eng/ai-autocomplete-vanilla@0.79.0

## 0.64.0

### Minor Changes

- 7984b5f: New `analyticsConsent` option, as in vanilla 0.78.0: once the visitor allows analytics, and while the feature is enabled for your account, a site that passes no `visitorId` gets one kept in the first-party cookie `aia_vid`; a declined choice removes it. `getVisitorId()` and `refreshAnalyticsConsent()` are on the React hook and Tier 1 handle, and on the Angular component and controller. Without the option nothing changes.

## 0.63.1

### Patch Changes

- Updated dependencies [66c7b20]
  - @magicx-eng/ai-autocomplete-vanilla@0.78.0

## 0.63.0

### Minor Changes

- ca5fb92: New `--aia-option-peek` token: the fraction of one more option row a scrolling options list shows (default `0`). Set `0.5` to show half of the next row as a hint that the list scrolls; a list where every option fits is unchanged.

### Patch Changes

- 237d7e7: Arrow keys now scroll the options list so the highlighted option stays in view. Before, moving past the last visible row highlighted an option that was off screen.
- Updated dependencies [237d7e7]
- Updated dependencies [ca5fb92]
  - @magicx-eng/ai-autocomplete-vanilla@0.77.0

## 0.62.3

### Patch Changes

- 3daa4f3: A completed pill no longer breaks in the middle when the line it is on runs out: it moves to the next line whole. A pill wider than the whole field still wraps inside the field, now as one rounded box.
- Updated dependencies [3daa4f3]
  - @magicx-eng/ai-autocomplete-vanilla@0.76.3

## 0.62.2

### Patch Changes

- 5f30621: IME composition: when a key ends one syllable and starts the next (Korean `가` then `구`), the options no longer stay on the first syllable's completions until the composition ends. The answer for the committed text and the preview for the next syllable are requested together, and whichever landed last was shown. The preview now stays on screen when the committed answer lands after it.
- Updated dependencies [5f30621]
  - @magicx-eng/ai-autocomplete-vanilla@0.76.2

## 0.62.1

### Patch Changes

- 2df63f9: Fix the question label flickering after an answer. The label could vanish for a moment right after it appeared, and with another question already waiting, that question's name showed briefly before the next one replaced it. The label of the question just answered now stays in place and fades out with its options.
- Updated dependencies [2df63f9]
  - @magicx-eng/ai-autocomplete-vanilla@0.76.1

## 0.62.0

### Minor Changes

- 85bc9c5: The editor no longer picks up a page-wide focus ring. A rule like `:focus-visible { outline: 2px solid blue }` used to outline the bare editor whenever the page's stylesheet loaded after the SDK's (a dev server, CSS-in-JS, route-split CSS): a blue bar beside the caret while the field was empty, a box around the typed text once it wasn't. The editor now stays bare whatever the load order.

  To show focus on the field instead, set the new `--aia-focus-ring` token to an outline value (`2px solid #1668e3`); `--aia-focus-ring-offset` moves it in or out. It is off by default, and it is now the supported way to style focus: an `outline` set on `[data-aia-input]:focus` or `:focus-visible` no longer shows.

  The options box's 544px cap is now the `--aia-dropdown-max-width` token: `none` lets it span the whole field. Set `--aia-panel-min-width: 100%` as well to keep it at the field's width instead of hugging its widest option. Defaults are unchanged.

- 04e8f3d: A tap that hands the shopper off to a page of your own now shows that it took, for as long as that page is loading. New option `submitProgress`, **on by default**: read this before upgrading, since it changes what a repeat tap does.

  **What shows**

  - **Submit.** While a submit is in progress the arrow submit button shows a spinner in place of the arrow, and the See all results button one beside its label, whichever route started it: Enter, the arrow, or See all results.
  - **Product card.** The tapped card shows a spinner over its picture.

  The buttons and cards keep their size, stay enabled, keep their accessible names and carry `aria-busy="true"` meanwhile. The spinner turns slower under `prefers-reduced-motion`.

  **What is ignored meanwhile** (the behaviour change)

  Only a repeat of the same thing: another submit by any route while a submit is in progress, and another tap on the same card while its selection is in progress. So one tap is one `onSubmit` / `onProductSelect` call. A tap on a different product card goes through at once and that card becomes the busy one. A cmd/ctrl-click still opens the link in a new tab. The add-to-cart button and option taps are unchanged. In Tier 2 and 3 the same applies to Enter and to `selectProduct()`.

  Upgrade note: a repeat Enter on an unchanged query is ignored while a submit is in progress (with `resetOnSubmit: false`, or in Tier 2 and 3 when your handler leaves the query in place). It submits again once the hold has ended by any of the ways below.

  **Every way it ends**, whichever comes first

  - a promise your handler returned settles: `onSubmit` and `onProductSelect` may now return one, which is the exact fix for a handler that stays on the page (inline results, a quick view). A rejection is still reported as an unhandled rejection unless you catch it; if you catch it yourself, return the caught promise (`return work.catch(report)`), or the page sees one extra report;
  - the input changes (typing, a chip added or removed, `reset()`), or the products change for a card. With `resetOnSubmit` on, the default, a submit is never marked at all, so nothing changes for those integrations;
  - the shopper presses or types anywhere else on the page: the page did not leave, so the spinner is stale. A quick view or inline results therefore clear it at the first tap or key in them, with no code. A finger put down to scroll counts. Inside a closed shadow root the SDK cannot see where a press landed, so there a repeat press goes through;
  - you call the new `endSubmitProgress()` (vanilla instance, React hook and ref handle, Angular component and controller);
  - the page is shown again from the back/forward cache;
  - 8 seconds pass.

  **Angular.** Outputs cannot return a promise, so `(submitted)` and `(productSelect)` have no promise exit of their own. For a submit, call `controller.holdSubmit(promise)` from inside your `(submitted)` handler. For a product selection use `endSubmitProgress()`, on the `<ai-autocomplete>` component or the controller. The interaction rule above covers the common stay-on-page cases either way.

  **Turning it off.** `submitProgress: false` (vanilla option, React prop and hook option, Angular `[submitProgress]` input and controller option; it can change at runtime) restores the earlier behaviour: nothing is marked, and every press calls your handler.

  **Styling.** The busy state is a data attribute, the same in all three packages: `[data-aia-submit][data-aia-submit-state="busy"]`, `[data-aia-see-all] [data-aia-see-all-state="busy"]`, `[data-aia-product][data-aia-product-state="busy"]` (its picture is `[data-aia-product-media]`). The spinner is the `::after` of the two buttons and the `::before` of the card's picture, so it can be restyled or hidden with CSS alone. New variables, today's look as their fallbacks: `--aia-spinner-size`, `--aia-spinner-width`, `--aia-submit-spinner-color`, `--aia-see-all-spinner-color`, `--aia-product-spinner-color`, `--aia-product-spinner-bg`. See "While your page loads" in each package's REFERENCE.md.

  **Custom submit buttons.** A `submitButton` you pass in (an element in vanilla, a node in React, a template in Angular) is marked with the same `data-aia-submit-state="busy"` and `aria-busy` (in React and Angular, on the `[data-aia-submit-slot]` around it), so it can show the state its ignored presses come from. A product card marks nothing when the integration handles no selection.

  **For your own controls.** State now carries `isSubmitting` and `selectingProductId`, and `holdSubmit(returned?)` marks a submit you ran from your own button as in progress. Put `data-aia-submit` on such a button so a press on it counts as the repeat.

### Patch Changes

- Updated dependencies [85bc9c5]
- Updated dependencies [04e8f3d]
  - @magicx-eng/ai-autocomplete-vanilla@0.76.0

## 0.61.1

### Patch Changes

- a6711f4: IME composition: an answer that draws a chip while a syllable is still being composed (Korean `의` after `원목 식탁 `) no longer drops that syllable. The editor keeps the text node the IME writes into and draws the chip before it. When the syllable is not at the end of the text, the redraw waits until the composition ends.
- Updated dependencies [a6711f4]
  - @magicx-eng/ai-autocomplete-vanilla@0.75.1

## 0.61.0

### Minor Changes

- 3b51fe5: Adds `showProductVendor` (default true): set it to false to leave the vendor line off product cards.

### Patch Changes

- Updated dependencies [3b51fe5]
  - @magicx-eng/ai-autocomplete-vanilla@0.75.0

## 0.60.4

### Patch Changes

- 54ec738: Captions an option's parameter with its `parameter_label` when the server sends one. The caption under an option that completes the typed word now reads the merchant's name for the parameter (`Brand` for `vendor`), falling back to the parameter's own name. A pick from that list keeps the label as its chip's display name (`suggestionPlaceholder`), also after a re-edit swaps or retypes it; `SuggestionOption` gains the optional wire field `parameter_label`. Answers and telemetry still use `parameter`.
- Updated dependencies [54ec738]
  - @magicx-eng/ai-autocomplete-vanilla@0.74.4

## 0.60.3

### Patch Changes

- be48681: An option now highlights a typed Korean word that sits inside a compound word. Typing 화이 highlights "화이" in "플랫화이트", and composing 녀 after 청 highlights "청" normally and "년" of "우리청년" fainter. A word that starts with the typed text keeps priority: "화이트셔츠" still highlights its start, and an option with a word start highlights only the word starts. Only the first occurrence inside a word is highlighted. Latin text still highlights word starts only, so "ea" highlights nothing in "Medium Heat".
- Updated dependencies [be48681]
  - @magicx-eng/ai-autocomplete-vanilla@0.74.3

## 0.60.2

### Patch Changes

- c8cea58: A syllable that the typed text spells only in part is now drawn in a fainter highlight. Typing 청 and composing 녀 highlights "청" normally and "년" of "청년주택" fainter, because only its first jamo has been typed. A syllable typed in full keeps the normal highlight. The faint part carries `data-aia-match-partial`, `highlightParts` marks it with `partial: true`, and the new `--aia-option-match-partial-opacity` token (default 0.45) sets how faint it is.
- Updated dependencies [c8cea58]
  - @magicx-eng/ai-autocomplete-vanilla@0.74.2

## 0.60.1

### Patch Changes

- 880eb29: While a Korean (or other IME) syllable is being composed, the bold part of each word completion now matches the text shown in the input. Typing 청 and composing 녀 bolds "청년" in "청년주택" instead of only "청". The vanilla full editor also no longer moves the caret while a syllable is being composed.
- Updated dependencies [880eb29]
  - @magicx-eng/ai-autocomplete-vanilla@0.74.1

## 0.60.0

### Minor Changes

- c43bd12: IME composition: while a syllable is still being composed (Korean `읺` on the way to `인형`), the built-in editors now ask for completions of the visible text and show them, instead of waiting for the syllable to be committed. Only word completions from that answer are shown. The committed text, chips, product strip, `result` event and telemetry do not change until the composition ends, and the committed text is always requested once at that point. New `handleCompositionText(value)` on the vanilla core, the React `useAIAutocomplete` return and the Angular controller.

### Patch Changes

- 1abe59a: A traditional autocomplete suggestion with `completes_word: true` completes only the last typed word. A pick (tap, Enter or Tab) replaces only that word and keeps the earlier words as typed text. The option rows draw only that word in bold. Enter with nothing highlighted turns a last word that equals one option into its completed param. Without the field, completions behave as before.
- Updated dependencies [1abe59a]
- Updated dependencies [c43bd12]
  - @magicx-eng/ai-autocomplete-vanilla@0.74.0

## 0.59.2

### Patch Changes

- ed6a5e7: Options box back to full size: undo the 30% shrink from b6a3f3e. Option text, pictures, row padding, the parameter label, skip, counts and product cards return to their earlier sizes (the roomier rows from 6eec1fd scale up with them). The floating look, fades and every other change stay.
- Updated dependencies [ed6a5e7]
  - @magicx-eng/ai-autocomplete-vanilla@0.73.3

## 0.59.1

### Patch Changes

- 7227e42: With `seeAllResults` on, the dropdown keeps its full width at every step, the empty starting state included. A panel of plain options used to narrow to fit them, so right after an option was tapped (the next step still loading) the button was drawn narrow and then grew once the product cards arrived. React's `AIAutocompleteDropdown` takes `fullWidth` for the same behavior in a Tier 2 build.
- Updated dependencies [7227e42]
  - @magicx-eng/ai-autocomplete-vanilla@0.73.2

## 0.59.0

### Minor Changes

- 18ad7f9: `<AIAutocomplete seeAllResults>` ends the dropdown in a full-width "See all results" button while the field holds typed text, as the vanilla widget does. A click submits like Enter and the submit button (`onSubmit` runs, then `resetOnSubmit` applies). The button fades with the options while the next answer loads, follows the UI language, and is styled with the same `--aia-see-all-*` tokens. Vanilla's docs now say React has it too.

### Patch Changes

- Updated dependencies [18ad7f9]
  - @magicx-eng/ai-autocomplete-vanilla@0.73.1

## 0.58.0

### Minor Changes

- 15e9134: New `allOption` option (default false): a plain question of two or more options, past the starting state, leads with an All option (labelled in the UI language). Picking it skips the question, keeping every option. The Smart Suggestion, the price question (which has its own "any price"), pickers, multi-select questions and a list the shopper is filtering get no All.

### Patch Changes

- 15e9134: The All option's tile shows the first options' pictures together, up to four (two side by side, three as a tall half and two quarters, four in a 2x2 grid). With no pictures it keeps the question's last icon.
- c87fcd8: Clearing the search (back to nothing picked, at most the lead-in typed) forgets the questions skipped in it, so the next search is asked them again instead of sending them as skipped. A skip made at the starting state is kept.
- c395ca2: A tap that changes the question no longer bounces the options box at the end of its glide: when the options take their second column mid-glide, the box glides on to the height they now need instead of snapping there when it lands, and the next glide starts from the height the box landed at.
- 00026fd: While the options box glides wider, its new content is laid out at the width it lands at and the box reveals it as it opens, so two columns are never squeezed into the narrow width the box starts from.
- 00026fd: While the options box glides to a new width, the options grid plans its columns for the width it lands at, so a question no longer flips between one and two columns as the box widens.
- e4e7d1c: Options that share a text under different parameters (a smart suggestion's "Shoes" under Women type and Men type) are now separate rows. They used to share one row identity, which could leave rows from the previous answer on screen as loading placeholders.
- 00026fd: When the options box changes to a narrower or wider question, the leaving copy keeps the width it was drawn at and the box glides to its new width, instead of squeezing the old rows into the new width while they fade.
- 8652b3f: The product strip's English heading reads "Items" instead of "Best match". Its accessible name (the strip group's label) changes with it; other languages keep their own words.
- e4e7d1c: Tapping a pill picked from the Smart Suggestion list opens that list again under its Smart Suggestion header, each row naming its parameter, instead of a plain question titled with the pill's parameter.
- Updated dependencies [15e9134]
- Updated dependencies [15e9134]
- Updated dependencies [c87fcd8]
- Updated dependencies [c395ca2]
- Updated dependencies [00026fd]
- Updated dependencies [00026fd]
- Updated dependencies [00026fd]
- Updated dependencies [8652b3f]
- Updated dependencies [e4e7d1c]
  - @magicx-eng/ai-autocomplete-vanilla@0.73.0

## 0.57.2

### Patch Changes

- a65ed70: `showChipRemove`: chips the server identified in typed text now end in the same "×" as completed chips, and `removeParam(id)` removes either kind. Before, a typed word that became a chip had no × although it looked the same as a picked one.
- f6c3fe6: The product results now fade out and back in with the options when a request loads, instead of standing at full strength while the options change. In all three packages, tapping Done on a multi-select question now fades the ticked checkbox list and the Done button out with everything else instead of dropping them at once. In the vanilla package, which is the only one with "See all results", that button fades too, "See all results" is a full-width box with 12px corners and a lighter fill (`#2b2b2b`), and the Done button has no fill at rest while "See all results" sits under it (`--aia-multi-done-bg-beside-see-all`, with its label in the panel's text colour, `--aia-multi-done-color-beside-see-all`; a custom `--aia-multi-done-bg` or `--aia-done-bg` does not apply in that state).
- Updated dependencies [a65ed70]
- Updated dependencies [f6c3fe6]
  - @magicx-eng/ai-autocomplete-vanilla@0.72.2

## 0.57.1

### Patch Changes

- 377722b: Date picker: the box on a date the user already entered is now clearly visible on light and dark panels (it was a 7% tint that could not be seen on a white panel).
- 786228f: Location field: words the server recognized as another question's answer stay out of the next location question's field, also while they wait for their space under `commitOnWordEnd` ("Book flight to paris " no longer opens "Leaving from" with "paris" searched, and "from sfo" typed while the destination is asked is not searched as the destination). The next question then picks its own exact match on a space as before.
- Updated dependencies [377722b]
- Updated dependencies [786228f]
  - @magicx-eng/ai-autocomplete-vanilla@0.72.1

## 0.57.0

### Minor Changes

- e22eb11: New `showChipRemove` option (off by default): each completed chip in the input ends in a small, faint × that removes that chip in one tap or click.

### Patch Changes

- Updated dependencies [e22eb11]
  - @magicx-eng/ai-autocomplete-vanilla@0.72.0

## 0.56.0

### Minor Changes

- 4a4fb3c: Date picker: a date the user already entered shows as a soft highlighted box in the calendar, for reference.

### Patch Changes

- a82ff84: Location field: deleting the words typed for a place also clears the search they put in the field ("Book a Car fr" → "Book a Car " no longer leaves "fr" and its places on screen). A search typed in the field itself still stays.
- a88eaa9: The location search no longer starts with a joining word or with words already recognized as another answer: "dropping off in" searches nothing yet instead of "in", "to the beach" searches "beach", and "on the 27th" (recognized as a date) is not searched as a place.
- Updated dependencies [4a4fb3c]
- Updated dependencies [a82ff84]
- Updated dependencies [a88eaa9]
  - @magicx-eng/ai-autocomplete-vanilla@0.71.0

## 0.55.0

### Minor Changes

- 856121e: Tab in the main box now picks the first option (or the one highlighted with the arrow keys), the same as tapping it. With the dropdown closed, the first Tab still only opens it. Shift+Tab still moves the highlight back, and calendars and checkbox lists keep their Tab behaviour (Tab walks the rows; Space ticks one, Enter answers).

### Patch Changes

- 7a12dbc: When a new question fades in, the old options no longer pop back to full strength first. They had already been fading out while the request loaded, so the leaving copy now starts from the opacity that fade had reached, and when it has fully faded there is no leaving copy at all: the new options just fade in. The leaving copy also no longer carries a tapped option's press look, which had been dimming the new options until the copy was gone.
- Updated dependencies [7a12dbc]
- Updated dependencies [eccc124]
- Updated dependencies [fd692b6]
- Updated dependencies [856121e]
  - @magicx-eng/ai-autocomplete-vanilla@0.70.0

## 0.54.0

### Minor Changes

- 2bf1c48: The empty box now shows a hint built from the placeholder's lead word and the first three starting options, one at a time ("Find a jacket" → "Find a gift idea" → "Find trending sneakers"). Words the lines share stay put; the words that change blur and fade. Holds on the first option when animations are off or the visitor prefers reduced motion. Restyle with `--aia-hint-color`, `--aia-hint-font-weight` and `--aia-hint-icon-opacity`.

  The hint takes the place of the placeholder's typing animation while it shows. It does not show when pills sit inline beside the text (`pillPlacement: "inline"`).

### Patch Changes

- Updated dependencies [2bf1c48]
  - @magicx-eng/ai-autocomplete-vanilla@0.69.0

## 0.53.2

### Patch Changes

- e97947a: Options box: the panel hugs its options (widest option plus 36px of room per column) on desktop instead of spanning the whole text box, Done spans the panel with 14px more space above it, and a thin scrollbar half the list's height replaces the floating scroll arrow. Rows get more room (10.5px padding), option text is a little lighter, and the parameter label is 12px.
- ce48ffc: Options box: the loading state no longer draws a grey skeleton shimmer. While a request is in flight the previous options and the skip button fade out over 160ms (the fallback bars and placeholder pills only hold their space), and the new options fade in when the response lands.
- 6eec1fd: Options box: "skip" moves to the header row's trailing edge (no more "Gender | skip" rule beside the label), option rows get more vertical space (8.4px above and below instead of 5.6px, with the visible-rows cap kept in step), option text is a little lighter in the light theme (#333539), and the parameter label is a little larger (10.5px).
- Updated dependencies [46ded35]
- Updated dependencies [e97947a]
- Updated dependencies [ce48ffc]
- Updated dependencies [6eec1fd]
  - @magicx-eng/ai-autocomplete-vanilla@0.68.0

## 0.53.1

### Patch Changes

- Updated dependencies [77b908d]
  - @magicx-eng/ai-autocomplete-vanilla@0.67.1

## 0.53.0

### Minor Changes

- c273826: New `optionsStyle` option. The default, `"floating"`, is the new options box: no stroke, 30% smaller, dissolving in where it sits and gliding between questions. `optionsStyle: "classic"` brings back the earlier stroke, size and motion: the box unfolds out of the input with a stroke, at full size, with no glide or crossfade. Everything else in this release, the new header layout included, applies to both. Set it on the element that holds the dropdown (the root does this for you; a standalone `AIAutocompleteDropdown` needs `data-aia-options-style="classic"` on its `.magicx-aia` element or an ancestor of that element: with `mode` set the dropdown is that element, so any ancestor works; without `mode`, use your own `.magicx-aia` wrapper or an element above it).

### Patch Changes

- Updated dependencies [c273826]
  - @magicx-eng/ai-autocomplete-vanilla@0.67.0

## 0.52.1

### Patch Changes

- 8aa731a: Korean: the product strip heading now reads "추천 상품" instead of "최적 일치".
- Updated dependencies [d9b3da0]
- Updated dependencies [8aa731a]
- Updated dependencies [26b6506]
  - @magicx-eng/ai-autocomplete-vanilla@0.66.0

## 0.52.0

### Minor Changes

- abeae6d: Location field: the caret now stays in the main input when the location field appears. The field takes focus only when the user clicks or tabs into it, or when a saved place is edited again. Escape or Backspace hands focus back to where it came from, whichever way the user entered. Its placeholder now reads "Say a location" in a light weight. The field is not tinted by default. The tint shows only on hover or while the field has focus (set `--aia-location-field-bg-idle` to change the resting background).

  React and Angular hand-wired dropdowns that do not spread `dropdownProps` should pass the new `isReediting` prop so a re-edited place still opens with focus in the field.

### Patch Changes

- 56d03e0: Options box crossfade: the fading copy of the previous question no longer comes back into the Tab order when the panel reopens, on browsers without `inert`. The scroll arrow now seats itself on the live question's product strip, never on the one fading out.
- Updated dependencies [abeae6d]
- Updated dependencies [56d03e0]
  - @magicx-eng/ai-autocomplete-vanilla@0.65.0

## 0.51.0

### Minor Changes

- 4f577bf: Lighter options box: it now fades in (and out) instead of dropping down, has no stroke, no shadow and no footer, and its header shows only the parameter being asked in sentence case, with "skip" right after it behind a thin line ("Gender | skip"). The old border is still available through `--aia-dropdown-border`.

  `--aia-dropdown-reveal-scale` no longer does anything, since the box no longer drops down; it can be removed from your overrides. `--aia-skip-font-size` now defaults to 13.5px everywhere.

- 8ea02f7: The options box glides to its new height when the step changes, and the previous step crossfades out on top as the next one fades in. A 220ms close delay keeps the box from blinking off and on between keystrokes.
- b6a3f3e: Everything inside the options box is now 30% smaller: option text (`--aia-option-font-size` defaults to 11.2px), row padding, option pictures, the header label and "skip" (`--aia-skip-font-size` now defaults to 9.45px), multi-select checkboxes, the product strip and the corner radii. A multi-select list still shows three whole rows before it scrolls. The text box, its pills and the date, time and location pickers keep their size. If you override any of these variables, check your values against the new defaults.

### Patch Changes

- 45ce80d: The multi-select and time-picker Done buttons are 44px tall with 12px corners and 15px semibold text. In light mode they are a soft blue-gray (`#e4e8f0`) with dark navy text (`#2a3150`); dark mode keeps its gray fill and black text. New tokens `--aia-done-bg`, `--aia-done-bg-hover` and `--aia-done-color` set them; the ticked checkbox stays on the `--aia-confirm-*` colors.

  The multi-select Done button is now only as wide as the options above it (from the rows' start edge to the end of the widest option), at least 120px and at most the panel. Set `--aia-multi-done-width: 100%` for the old full-width button, or `--aia-multi-done-min-width` to change the minimum. The time picker's Done stays full width.

- Updated dependencies [4f577bf]
- Updated dependencies [8ea02f7]
- Updated dependencies [b6a3f3e]
- Updated dependencies [45ce80d]
  - @magicx-eng/ai-autocomplete-vanilla@0.64.0

## 0.50.0

### Minor Changes

- cce41e5: Add `prependPlaceholder` (default `true`). Set it to `false` to show the starting state's lead-in text as a hint only: picking an option writes just the option, not the lead-in before it.

### Patch Changes

- Updated dependencies [cce41e5]
  - @magicx-eng/ai-autocomplete-vanilla@0.63.0

## 0.49.2

### Patch Changes

- Updated dependencies [a438598]
  - @magicx-eng/ai-autocomplete-vanilla@0.62.0

## 0.49.1

### Patch Changes

- Updated dependencies [ca93d8b]
  - @magicx-eng/ai-autocomplete-vanilla@0.61.0

## 0.49.0

### Minor Changes

- eea4cee: The multi-select Done button now matches the time wheel's: it spans the full width of the options box. Both Done buttons are a solid fill with contrasting text (near-black gray with white in light mode, a soft gray with black in dark mode), and a checked multi-select checkbox uses the same fill with the same contrasting checkmark. New tokens `--aia-confirm-bg`, `--aia-confirm-bg-hover` and `--aia-confirm-color` set all three at once; `--aia-time-done-*` still override the time wheel's button and new `--aia-multi-done-bg` / `--aia-multi-done-bg-hover` / `--aia-multi-done-color` override the multi-select one. Both Done buttons are 36px tall (was 32px), and the footer is not shown while a Done button is (multi-select, time picker).

### Patch Changes

- Updated dependencies [eea4cee]
  - @magicx-eng/ai-autocomplete-vanilla@0.60.0

## 0.48.2

### Patch Changes

- bc348b1: Send the browser's time zone as `meta.timezone`, and open the calendar of an identified date or date-range span on the dates the response names for it (`iso_date`, `iso_date_end`). A relative phrase such as "this Saturday" now opens with its day marked. When a question asks the end of a date range whose start is already known, its calendar opens on the start's month with the start marked, and takes no earlier day.
- Updated dependencies [bc348b1]
  - @magicx-eng/ai-autocomplete-vanilla@0.59.0

## 0.48.1

### Patch Changes

- 59170ed: - `recently_suggested` entries carry the texts of the tappable options shown for each question.
  - An `input` token with `state: "need_confirmation"` shows no pill and is not sent back as `identified_params`. A submit of the same text adds it to the result's `identified_params`.
  - `prepareSubmit()` docs (vanilla, React, Angular) say a typed value with no pill yet joins `identifiedParams` only in that call.
- Updated dependencies [59170ed]
  - @magicx-eng/ai-autocomplete-vanilla@0.58.1

## 0.48.0

### Minor Changes

- 11ae23c: Location parameters without options get a location search field. A suggestion whose `type` is `{ kind: "location" }` and that carries no options is answered with a search field in the dropdown, in all three tiers, in place of the option list; one that carries options stays an option list. Typing in the field searches the server's `…/locations/autocomplete` (next to `/suggest`, or `apiConfig.locationEndpoint`) after a short pause, cancelling stale searches, and lists the places found; ↑ / ↓ move through them and Enter or a tap commits one, written as `Seattle, WA` (after the server's lead-in, if any) with the provider's place ID on the parameter's `metadata` as `aiaPlace: { id }`. The SDK calls the location search route directly; with nothing found, or once the route answers 404 (a server without it), Enter commits the typed text. The field takes focus while the widget has it and hands it back on an answer, Esc or backspacing out of it (Tab moves on, as for any field); focus in the field counts as the widget's focus, so the panel stays open and no `blur` event fires. Tapping a committed place re-opens the field on it, selected. A new `locationSearch` option (default `true`; a React prop and hook option, an Angular input and controller option) set to `false` keeps the field but takes typed text only, sending nothing for a lookup. An `optionOverrides` entry for a location parameter takes priority over the search, answering it from the consumer's list as an ordinary option list. New exports: `LOCATION_META_KEY`, `formatPlace` and the `LocationPlace` / `LocationView` types (all packages); `buildLocationOption`, `locationEndpointFor`, `LOCATION_MIN_QUERY` and `isPickerFormat` (vanilla), plus `setLocationQuery` / `moveLocationHighlight` / `commitLocation` / `setLocationFieldFocused` on the core and the Angular controller and `locationView` / `onLocationQuery` / `onLocationMove` / `onLocationCommit` / `onLocationFocusChange` / `isFocused` on the React dropdown props. New tokens: `--aia-location-field-bg`, `--aia-location-field-radius`, `--aia-location-font-size`, `--aia-location-row-bg-highlighted`. Also: the input no longer restores its caret while focus sits elsewhere in the widget, which in Chrome pulled focus back into it.

  The vanilla dropdown also draws the time wheel above its footer: the wheel was missing from the section order, so it stayed after a footer that was already on screen.

- 63a25e6: Multi-select questions answer on a tap of the row. A click or tap on a row's checkbox, or within 10px after it (never less than the first 44px of the row; mirrored in right-to-left), still ticks or unticks the row and waits for Done. A click or tap anywhere else on the row (its text, or the space after it) now answers right away with that option, together with anything already ticked, with no Done needed. Space, Enter and clicks that carry no pointer position (assistive technology) keep ticking, so a multi-select is still fully usable with Done. `selectOption(option, how?)` takes a new optional `{ commit: true }` on the core, the React hook, the React dropdown's `onSelect` and the Angular controller; without it the call is unchanged. New exports: the `SelectOptionOptions` type (all packages), and `isMultiSelectToggleTap`, `MULTI_SELECT_TOGGLE_SLOP_PX` and `MULTI_SELECT_TOGGLE_MIN_PX` (vanilla).
- 25fd55f: Text box motion: while a phrase is being typed, the option it spells out lights up and the others dim; a recognized word turns into its chip with the icon or picture tile growing in front of it; option rows enter with a shorter 40ms stagger and a softer 340ms rise and fade; the text box grows smoothly when a new line starts; and the submit button lifts once the request is ready (`--aia-submit-bg-ready` sets its color). All of it respects `prefers-reduced-motion` and `animations: false`. New exports: `watchEditorHeight` and `EDITOR_GROW_MS`.

### Patch Changes

- c179cae: The product strip's section label (and the strip's accessible name) reads "Best match" instead of "Products", in every language the SDK draws: for example "Mejor coincidencia" in Spanish, "Meilleure correspondance" in French and "Beste Treffer" in German. `uiStringsFor(language).products` returns the new wording.
- acb01d4: The date picker no longer loses its last week in a short window. When the dropdown is fitted to the visible screen (`data-aia-fit`: a short window, an embedded frame, a phone's keyboard), the calendar used to be cut off mid-row at the panel's edge, with the rest reachable only by a scroll nothing pointed to. Now the weeks share the space that is left, down to a new `--aia-date-row-min-height` (default `20px`; `--aia-date-row-height` stays the height when there is room), and the footer is hidden while a calendar is fitted, so the last week and the padding under it stay on screen. A squeezed row makes the selected-day square slightly wider than tall. A `--aia-date-row-height` set below the floor is still honoured as is. Only below that floor does the panel scroll. The day cells no longer carry a height of their own: the row height is set on the weeks grid (`grid-auto-rows`).
- 213c8be: A multi-select question shows three rows of options and scrolls the rest, in every layout (one column, two columns, phone), so its Done button is always in view right under the list. Before, the list showed up to four rows on desktop and five on a phone, and when the dropdown was fitted to a short viewport the whole panel scrolled and carried Done off screen. Fitted to the viewport, a multi-select now keeps its own scroll box and gives up rows before the panel scrolls.
- 26aa93a: Clearer npm page for each package: a `bugs` support email, and each README now opens with a quick start: install, a minimal working example, where to get a key, and links to the docs and the agent install guide. The npm registry cuts a README off at 65,536 characters, so the last sections of all three READMEs never reached npm. The longer guides (product strip, datepicker, time picker, multiple selections, location search, and the full CSS variable list) moved to a `REFERENCE.md` that ships in the package, with a short summary and link left in each README, so each README now fits whole, at under 60,000 bytes. The vanilla README no longer says "~10 KB gzipped": the ESM entry, styles included, is about 90 KB gzipped. The vanilla and react READMEs ended "Private package. All rights reserved."; they now say MIT, the license each `package.json` has always declared. The SDK code itself is unchanged.
- Updated dependencies [c179cae]
- Updated dependencies [acb01d4]
- Updated dependencies [11ae23c]
- Updated dependencies [63a25e6]
- Updated dependencies [213c8be]
- Updated dependencies [26aa93a]
- Updated dependencies [25fd55f]
  - @magicx-eng/ai-autocomplete-vanilla@0.58.0

## 0.47.1

### Patch Changes

- 264c7a4: Fix multi_select rows: an option icon no longer overlaps the option text beside a checkbox, and a row that cannot be picked ("or type something else…") no longer draws a checkbox.
- c440949: The add-to-cart button no longer turns the pointer into a progress cursor while your `onProductAddToCart` promise is in flight. The button's spinner is now the only sign the add is under way. Presses during the add are still ignored, and `data-aia-cart-state="adding"` and `aria-busy` are unchanged. If you styled `data-aia-cart-state="adding"` yourself, the SDK no longer sets `cursor` there.
- Updated dependencies [264c7a4]
- Updated dependencies [c440949]
  - @magicx-eng/ai-autocomplete-vanilla@0.57.1

## 0.47.0

### Minor Changes

- 795bdbd: Product cards strike through the price before a markdown beside the price: `Product.compareAtPrice`, set from the server's `compare_at_price` on discounted items.

### Patch Changes

- Updated dependencies [795bdbd]
  - @magicx-eng/ai-autocomplete-vanilla@0.57.0

## 0.46.0

### Minor Changes

- 600d5df: Add multi_select questions with checkbox options, a Done action, and grouped answer chips.
- 4c12876: Time parameters get a time wheel. A suggestion whose `type` is `{ kind: "time" }` is answered with three wheels — hour, minutes in fives, AM/PM — and a Done button in place of its option list, in all three tiers. Scroll or tap the wheels, or press ↑ / ↓ in the input to move the time five minutes; Done, or Enter once the wheel has been moved, commits it written as `7:30 PM` (after the server's lead-in, if any), with the exact time on the parameter's `metadata` as `aiaTime: "19:30"`. The server's own options for the parameter are never shown but choose where the wheel opens. Tapping a committed time re-opens the wheel on it. New exports: `formatTime`, `parseTime`, `TIME_META_KEY` (all packages); `isPickerFormat`, `buildTimeOption` and the wheel row helpers (vanilla), plus `setTime` / `commitTime` on the core and the Angular controller and `timeView` / `onTimeChange` / `onTimeCommit` on the React dropdown props. New tokens: `--aia-time-panel-width`, `--aia-time-font-size`, `--aia-time-band-bg`, `--aia-time-done-bg`, `--aia-time-done-bg-hover`, `--aia-time-done-color`.

### Patch Changes

- Updated dependencies [600d5df]
- Updated dependencies [4c12876]
  - @magicx-eng/ai-autocomplete-vanilla@0.56.0

## 0.45.0

### Minor Changes

- 0e918df: A product card's add-to-cart button now keeps its check once an add succeeds. After your `onProductAddToCart` promise resolves, the button carries `data-aia-cart-state="added"` until the card's product changes (a price-only change keeps it), instead of returning to rest after 1.5 seconds. Pressing it again still adds another unit: it goes back to `"adding"`, then `"added"`. A rejection still returns it to rest. If your styles or tests relied on `"added"` clearing by itself, key them off the product changing instead.

### Patch Changes

- fe90849: A product card's add-to-cart button now shows a spinner while your `onProductAddToCart` promise is in flight. The cart glyph turns into a turning arc instead of dimming, then becomes the check once the promise resolves, or the cart again when it rejects. Under `prefers-reduced-motion` the arc turns more slowly. The button's states (`data-aia-cart-state`, `aria-busy`) are unchanged. If you restyled `data-aia-cart-state="adding"`, note it no longer sets `opacity`.
- Updated dependencies [0e918df]
- Updated dependencies [fe90849]
  - @magicx-eng/ai-autocomplete-vanilla@0.55.0

## 0.44.0

### Minor Changes

- 8ea9a53: Send the current `optionOverrides` keys in `data.client_option_parameters` on each suggestion request. Send an empty array when no overrides exist. The server skips client-supplied parameters that are not listed.
- e51b24e: Product cards can carry an add-to-cart button. Pass `onProductAddToCart` and every card that isn't sold out draws one over the bottom right of its image. Pressing it calls the handler (never `onProductSelect`), shows progress while a returned promise is pending and a check once it resolves. Headless consumers call `addProductToCart(product)`.

### Patch Changes

- 594aa3c: Use the optional suggestion completes_word flag to replace the last typed word or append options without removing overlapping text.
- Updated dependencies [8ea9a53]
- Updated dependencies [594aa3c]
- Updated dependencies [e51b24e]
  - @magicx-eng/ai-autocomplete-vanilla@0.54.0

## 0.43.1

### Patch Changes

- e756055: Enter and the built-in submit button in vanilla, React, and Angular turn a typed word into a completed param when it equals exactly one traditional autocomplete candidate.

  Add `prepareSubmit()` to the vanilla instance, React hook actions, and Angular controller. Call it before building a submit result from your own button, then read the updated state.

- Updated dependencies [e756055]
  - @magicx-eng/ai-autocomplete-vanilla@0.53.1

## 0.43.0

### Minor Changes

- 5b08a4e: A date or date range picker can carry a `lead_in` ("from", "until"): picking its answer now types the lead-in as plain text before the answer, so the query reads "… in Tokyo from Nov 17" while the chip, its value and what the server receives for it stay the answer alone. Not typed when the text already ends with those words or the answer starts with them. A response without `lead_in` answers exactly as before. New optional field: `Suggestion.lead_in`.

### Patch Changes

- 6a0dbe3: Refresh npm metadata for discoverability: descriptions now match the ai-autocomplete.com positioning, keywords cover the search terms people and agents use (search, typeahead, combobox, natural-language search, …), and each package links its getting-started docs as `homepage`. No code changes.
- Updated dependencies [5b08a4e]
- Updated dependencies [6a0dbe3]
  - @magicx-eng/ai-autocomplete-vanilla@0.53.0

## 0.42.0

### Minor Changes

- 0c9bd6d: Add `--aia-input-radius` and `--aia-written-text-font-weight` for the full input in all three packages. Defaults remain 10px and 300. Set the tokens on the widget container or an ancestor, including a radius of 0 for square corners; overrides remain in effect when switching color modes.

### Patch Changes

- 9f0ecb4: A dropdown that was fitted to a short screen now returns to its normal layout as soon as it fits again (the window grows or is zoomed out, the keyboard closes, the page scrolls). Before, it stayed in the single-scroll layout until it closed, which drew a long option list in full and pushed the product strip out of sight.
- Updated dependencies [9f0ecb4]
- Updated dependencies [0c9bd6d]
  - @magicx-eng/ai-autocomplete-vanilla@0.52.0

## 0.41.2

### Patch Changes

- e3c9a85: Option pictures, product-strip photos and the picture in a completed chip no longer sit on a grey tile once they load: the tile's fill (`--aia-option-image-bg`, `--aia-product-media-bg`, `--aia-chip-image-bg`) is now only the placeholder shown while the picture loads, if it fails, and on skeleton rows and fallback tiles. A picture narrower than its tile is rounded on its own corners — `--aia-option-picture-radius` (6px) for options, `--aia-product-image-radius` (8px) for products, and the chip's existing `--aia-chip-image-radius`.
- Updated dependencies [e3c9a85]
  - @magicx-eng/ai-autocomplete-vanilla@0.51.2

## 0.41.1

### Patch Changes

- 9ccd05c: Open the connection to the image CDN as each suggestion request goes out, so option and product images from `cdn.ai-autocomplete.com` skip the connection setup (about 300ms on the first dropdown). Only for our own API hosts; a custom `apiConfig.endpoint` gets no hint.
- Updated dependencies [9ccd05c]
  - @magicx-eng/ai-autocomplete-vanilla@0.51.1

## 0.41.0

### Minor Changes

- dc9412e: Add an optional currency setting for suggestion requests. Send the currency code, conversion rate and optional country when the rate is finite and positive. Support runtime updates and expose the optional response currency type.

### Patch Changes

- Updated dependencies [dc9412e]
  - @magicx-eng/ai-autocomplete-vanilla@0.51.0

## 0.40.2

### Patch Changes

- f0ff9fb: The header over completions of the word being typed keeps the question label's type and gains a sparkle after it. When it appears, a two-tone glint sweeps the text twice and the sparkle twinkles as each lands. Neither runs under `prefers-reduced-motion`, and forced-colours mode draws the text plainly. The part of each completion that matches the typed text is drawn in an accent colour instead of plain bold. Restyle the header through `[data-aia-smart-suggestion]` and set the colour with `--aia-smart-suggestion-accent` (`#b84549` light, `#e0787b` dark) and the glint's centre with `--aia-smart-suggestion-glint`. The server now sends the header text "Smart Suggestion". Against a server that sends no text, the header still reads "Keep typing", translated.
- 56b75a8: A question the server marks with `smart_suggestion: true` is drawn with the Smart Suggestion header: its text sweeps with the glint and a sparkle follows it, as on the header over completions. It stays an ordinary question: its options answer as before and it can still be skipped. `isSmartSuggestion()` is exported beside `isTraditionalAutocompleteSuggestion()` and is true for either.
- Updated dependencies [f0ff9fb]
- Updated dependencies [56b75a8]
  - @magicx-eng/ai-autocomplete-vanilla@0.50.2

## 0.40.1

### Patch Changes

- 3eae253: Pictures in the dropdown's options and in the input's chips now scale to fit their tile instead of being cropped, so tall or wide product photos are shown whole.
- Updated dependencies [3eae253]
  - @magicx-eng/ai-autocomplete-vanilla@0.50.1

## 0.40.0

### Minor Changes

- 6367863: Option icons and pictures are now all-or-nothing per list: if any tappable option would draw neither an icon nor a picture, no row in the list draws one, so the dropdown never mixes rows with and without a leading visual. The check is exported as `optionsShowLeadingVisuals(options, showIcons, showImages)` for custom dropdowns.

### Patch Changes

- Updated dependencies [6367863]
  - @magicx-eng/ai-autocomplete-vanilla@0.50.0

## 0.39.5

### Patch Changes

- Updated dependencies [375f4bd]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.5

## 0.39.4

### Patch Changes

- Updated dependencies [15f399e]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.4

## 0.39.3

### Patch Changes

- 4ea8490: The placeholder hides while an input method for Japanese, Korean or Chinese composes text. On phones the footer fade is solid behind the hint, badge and scroll arrow, so a partly visible option no longer shows through them.
- Updated dependencies [4ea8490]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.3

## 0.39.2

### Patch Changes

- Updated dependencies [4d0ad97]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.2

## 0.39.1

### Patch Changes

- Updated dependencies [d5f174e]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.1

## 0.39.0

### Minor Changes

- aa23307: Options that complete the word being typed now show the name of their parameter under the text (for example "Flavor" or "Subcategory"), so options that read alike can be told apart. The line is styled with `--aia-option-parameter-font-size`, `--aia-option-parameter-color` and `--aia-option-parameter-opacity`.

### Patch Changes

- Updated dependencies [aa23307]
  - @magicx-eng/ai-autocomplete-vanilla@0.49.0

## 0.38.1

### Patch Changes

- d2bdce9: Product strip images now scale to fit their tile instead of being cropped, so tall or wide product photos are shown whole.
- Updated dependencies [d2bdce9]
  - @magicx-eng/ai-autocomplete-vanilla@0.48.1

## 0.38.0

### Minor Changes

- 3c978c4: Show option-value completions of the word being typed. Requests now send `accepts_traditional_autocomplete: true`; when the server answers with a suggestion of `type.kind: "traditional_autocomplete"`, its options appear under a "Keep typing" header (translated for every supported language), with the part of each word that matches the typed fragment in bold. Tapping one turns the typed fragment into an ordinary answer for that option's parameter, so the search is filtered by it and the answer is sent with later requests like any other. While the server says it completes a typed word (`meta.traditional_autocomplete`), typed text is matched against the active question's options by word start, so a fragment inside a word no longer holds the request back; against a server that does not say so, nothing changes.

### Patch Changes

- Updated dependencies [3c978c4]
  - @magicx-eng/ai-autocomplete-vanilla@0.48.0

## 0.37.0

### Minor Changes

- e18d161: On phones and tablets, dismissing the keyboard (a tap on the page, or the keyboard's done / hide key) now leaves the dropdown open so the shopper can see all of it; the next tap outside closes it. A tap on a link, button or other field outside still closes it straight away, and nothing changes with a mouse.

### Patch Changes

- Updated dependencies [e18d161]
  - @magicx-eng/ai-autocomplete-vanilla@0.47.0

## 0.36.0

### Minor Changes

- b19a8e7: The dropdown now fits short screens: when it would run past the visible screen (a phone's on-screen keyboard, a short window), it shrinks to the space left and the options, product strip and footer scroll together, so the products are reached by scrolling down instead of being cut off. The fitted dropdown carries `data-aia-fit` and its cap is in `--aia-dropdown-fit-height`.

### Patch Changes

- Updated dependencies [b19a8e7]
- Updated dependencies [cbe3ff0]
  - @magicx-eng/ai-autocomplete-vanilla@0.46.0

## 0.35.0

### Minor Changes

- 423e1d7: Add the `productId` option (React prop / hook option, Angular input / controller option): what the dropdown offers before anything is typed is read from a cacheable URL for the product, with no credential, and falls back to a suggestion request.

### Patch Changes

- Updated dependencies [0158fee]
  - @magicx-eng/ai-autocomplete-vanilla@0.45.0

## 0.34.0

### Minor Changes

- 92343f6: Add mapProducts to change the server's product cards before they draw, and refreshProducts to map them again.

### Patch Changes

- Updated dependencies [92343f6]
  - @magicx-eng/ai-autocomplete-vanilla@0.44.0

## 0.33.5

### Patch Changes

- Updated dependencies [2f7ca2e]
  - @magicx-eng/ai-autocomplete-vanilla@0.43.0

## 0.33.4

### Patch Changes

- 1b6fc4f: The React widget draws its own words in the `language` prop's language, as the vanilla widget does: the footer key hints, the skip button, the product strip label and sold-out badge, the submit button and scroll arrow names. Spanish for any `es` tag, English otherwise. The vanilla package exports `uiStringsFor` and the `UIStrings` type.
- Updated dependencies [1b6fc4f]
  - @magicx-eng/ai-autocomplete-vanilla@0.42.1

## 0.33.3

### Patch Changes

- Updated dependencies [7eb6c5d]
  - @magicx-eng/ai-autocomplete-vanilla@0.42.0

## 0.33.2

### Patch Changes

- Updated dependencies [341b5ba]
- Updated dependencies [cdf91e8]
  - @magicx-eng/ai-autocomplete-vanilla@0.41.0

## 0.33.1

### Patch Changes

- e3edc61: Fix the access-token sample in each README. The token endpoint returns `expires_at` in Unix seconds, but `expiresAt` is Unix milliseconds, so the sample's token always looked expired and the SDK fetched a new one before every request. The sample now multiplies by 1000. The SDK code is unchanged.
- 491d05d: Send the shopper language with each telemetry event. The value is the same one `/suggest` sends as `meta.language`: the `language` option, else the browser language, else `en-US`. Analytics can then split clicks and submits by language.
- Updated dependencies [4d3d1cd]
- Updated dependencies [4e26d0c]
- Updated dependencies [e3edc61]
- Updated dependencies [491d05d]
  - @magicx-eng/ai-autocomplete-vanilla@0.40.0

## 0.33.0

### Minor Changes

- 6fd87e1: Add the `language` option. When set, every suggestion request sends it instead of the browser language.

### Patch Changes

- Updated dependencies [6fd87e1]
  - @magicx-eng/ai-autocomplete-vanilla@0.39.0

## 0.32.6

### Patch Changes

- 7d671f8: Also ask Shopify's image CDN for small versions of WebP product pictures. Option thumbnails, chip pictures and product-strip cards that are `.webp` files on `cdn.shopify.com/s/files/…` or a store's `/cdn/shop/…` are requested at `width=120` (options, chips) or `width=360` (cards), with no `format`, so Shopify serves AVIF or WebP. PNGs keep `width` + `format=pjpg`; JPEGs and other files are unchanged. A failed load still falls back to the original.
- Updated dependencies [7d671f8]
  - @magicx-eng/ai-autocomplete-vanilla@0.38.3

## 0.32.5

### Patch Changes

- d5d95b1: Ask Shopify's image CDN for small versions of PNG product pictures instead of the full-size originals (often 1–2 MB). Option thumbnails and chip pictures that are PNGs on `cdn.shopify.com/s/files/…` or a store's `/cdn/shop/…` are requested at `width=120&format=pjpg`, product-strip cards at `width=360&format=pjpg`. JPEGs, other formats and other hosts are unchanged. If the small version fails to load, the row or card falls back to the original before hiding the picture or showing its placeholder. New exports: `optionImageSources` and `productImageSources` (the URLs to try in order, for a custom dropdown or strip) from all three packages; `shopifyImageSrc`, `productImageSrc`, `OPTION_IMAGE_WIDTH` and `PRODUCT_IMAGE_WIDTH` from vanilla.
- Updated dependencies [d5d95b1]
  - @magicx-eng/ai-autocomplete-vanilla@0.38.2

## 0.32.4

### Patch Changes

- Updated dependencies [ec734a1]
  - @magicx-eng/ai-autocomplete-vanilla@0.38.1

## 0.32.3

### Patch Changes

- Updated dependencies [05b96f4]
  - @magicx-eng/ai-autocomplete-vanilla@0.38.0

## 0.32.2

### Patch Changes

- 5e124ea: The calendar now opens only for a parameter whose `type` the server names as `date` or `date_range`. A parameter without a date type keeps its option list, however date-like its name or options look — a "Ring size" offering `4.75`, `7.25` and `8.5` no longer turns into a calendar. A date the server identified in the user's own words opens a calendar when its `input` item carries a date `type`.
- Updated dependencies [5e124ea]
  - @magicx-eng/ai-autocomplete-vanilla@0.37.0

## 0.32.1

### Patch Changes

- 64f1b4e: Keep the dropdown footer's hint / branding row at `--aia-footer-row-height` when the AI Autocomplete badge is hidden. The options grid reserves that height for the footer to sit over, but the row took its height from its contents: with the badge hidden it shrank to the keyboard hint's 22px (on phones, where the hint is hidden too, to nothing), so a sliver of the next option row showed under "tab to select" on desktop and the last row was cut off by the dropdown's bottom edge on phones.
- Updated dependencies [64f1b4e]
  - @magicx-eng/ai-autocomplete-vanilla@0.36.1

## 0.32.0

### Minor Changes

- 6de658c: **Breaking:** the SDK now speaks /suggest schema version 1.0 and renames every field that names a parameter to `parameter`.

  - Requests send `meta.schema_version: "1.0"` (exported as `SCHEMA_VERSION`).
  - `type` → `parameter` on `Suggestion`, `InputItem`, `CompletedParam`, `SkippedParamState`, `IdentifiedParamState`, `RecentlySuggested`, and in `CoreState`'s `optionSearch` and `editingIdentified`.
  - `CompletedParamState.suggestionType` → `suggestionParameter`.
  - `IdentifiedParam` is now `{ parameter, text }` (was `{ type, value }`), in requests and in `AutocompleteResult.identified_params`.
  - `ExpressedFilter.param` → `parameter`, in `custom_fields.applied_filters` / `dropped_filters`.
  - New: `SuggestionOption.parameter` — the parameter a tap on the option answers — and `Suggestion.type` — the parameter's value type (`{ kind, date_format, separator, unit }`); a `date` / `date_range` kind opens the matching calendar.
  - `optionOverrides` is keyed by the suggestion's `parameter`.

  Requires a server that serves schema version 1.0.

### Patch Changes

- Updated dependencies [6de658c]
  - @magicx-eng/ai-autocomplete-vanilla@0.36.0

## 0.31.0

### Minor Changes

- 40b5f47: Product cards show a "Sold out" badge, with the image dimmed, when `Product.available` is `false`. Cards built from the server's matched items carry `available` when the server reports it, and link to the variant the query chose (`/products/{handle}?variant=…`).

### Patch Changes

- Updated dependencies [40b5f47]
  - @magicx-eng/ai-autocomplete-vanilla@0.35.0

## 0.30.1

### Patch Changes

- c977150: Tapping a chip on mobile now opens the chip you tapped. Chips used to open only when the caret landed inside one, and touch browsers place the caret on their own — iOS Safari snaps it to a word boundary, often the end of the text — so a tap could miss its chip entirely or re-edit the last param instead. A tap or click on a chip (a completed param, or an identified date) now opens that chip directly. Adds `chipIdFromTap` and `keepCaretOnChip` to vanilla's editor helpers.
- Updated dependencies [c977150]
- Updated dependencies [9be5232]
  - @magicx-eng/ai-autocomplete-vanilla@0.34.0

## 0.30.0

### Minor Changes

- 5cedf95: `visitorId` is now an option on the React and Angular components and hook/controller, passed through to the core's funnel telemetry. The hook and controller expose `recordSubmit(result)`, and the React and Angular components call it from their submit buttons, so a button submit is recorded just like Enter. Nothing is sent until the server switches funnel telemetry on.

### Patch Changes

- Updated dependencies [ea9f29f]
- Updated dependencies [5cedf95]
  - @magicx-eng/ai-autocomplete-vanilla@0.33.0

## 0.29.4

### Patch Changes

- 63e4a2f: Draw an icon row's glyph larger in a grid where other rows have a picture. It used to keep its one-text-line size (1em) and looked lost in the picture-sized column it reserves; it now draws at 1.5em (24px at the default option font size), overridable with the new `--aia-option-tile-icon-size` token. Grids without pictures are unchanged.
- Updated dependencies [63e4a2f]
  - @magicx-eng/ai-autocomplete-vanilla@0.32.2

## 0.29.3

### Patch Changes

- 31d921c: Let consumers hide the footer attribution with CSS again
- Updated dependencies [31d921c]
  - @magicx-eng/ai-autocomplete-vanilla@0.32.1

## 0.29.2

### Patch Changes

- 18c08b6: Wheel and touch scrolling over the open dropdown no longer scroll the page behind it, even when the dropdown has nothing of its own to scroll. Scrollable areas inside it (the options grid, the product strip) still scroll until they reach their end. Vanilla exports the helper as `containScroll(element)`.
- Updated dependencies [18c08b6]
  - @magicx-eng/ai-autocomplete-vanilla@0.32.0

## 0.29.1

### Patch Changes

- f4841b7: The dropdown's options list no longer shows a scrollbar in Safari, and scrolling past the end of the list no longer scrolls the page behind the dropdown. The list now hides its scrollbar in every browser — as the product strip and the input already do — and sets `overscroll-behavior: contain`. It stays scrollable by wheel, trackpad, touch and keyboard, and the "more below" arrow still shows when there is more. `--aia-scrollbar-thumb` no longer has anything to colour.
- Updated dependencies [f4841b7]
  - @magicx-eng/ai-autocomplete-vanilla@0.31.1

## 0.29.0

### Minor Changes

- 262276b: A hovered option stops being highlighted when the pointer leaves it. The hover highlight used to linger, so on a storefront with no search button — where Enter is the search — pressing Enter picked an option the pointer was no longer on instead of searching. Keyboard highlights are unchanged: an option reached with the arrow keys or Tab is still picked by Enter, even after the pointer leaves some other option. The same applies to datepicker day cells.

  Adds `clearHighlight(index)` to the core (`AIAutocomplete`) and to Angular's `AIAutocompleteController`, and an optional `onUnhighlight(index)` to React's `AIAutocompleteDropdown` props (wired by `useAIAutocomplete`'s `dropdownProps`). A custom Tier 2 dropdown that builds its own props keeps the old lingering behaviour until it passes `onUnhighlight`.

### Patch Changes

- 43ef301: The dropdown footer's AI-Autocomplete attribution can no longer be hidden with CSS. The vanilla footer pins the properties that hide an element (`display`, `visibility`, and `opacity` on the footer, its row and the brand link) as inline `!important` declarations, which outrank any stylesheet's `!important`, and restores the attribution if a script removes it, rewrites it, strips its classes, retargets its link or edits those declarations away. The brand's hover dim moves from the link to its two text spans in all three packages so the link's opacity can be pinned; it looks the same, since the link's pill fill is the dropdown's own surface.
- 245565e: Keep a completed param when a later answer shares its text. Picking the material "mesh" after the size "m" deleted the "m" chip as a duplicated prefix, leaving the "m" of "mesh" bolded as the size and "esh" as plain text; the overlap check now only looks at text after the last completed param. Completed params are also located by whole word first, so a short answer like "m" no longer renders — or is sent to the server as `{{SIZE_1}}` — inside an earlier word such as "Women's" — including the "s" after its apostrophe, or the "shirt" of "t-shirt".
- e272187: Left-align option text that has no icon or picture. In an options grid where some rows show a picture, a row with neither a picture nor an icon was indented by the picture's width to line up with the picture rows' text; it now sits flush left.
- Updated dependencies [262276b]
- Updated dependencies [43ef301]
- Updated dependencies [245565e]
- Updated dependencies [e272187]
  - @magicx-eng/ai-autocomplete-vanilla@0.31.0

## 0.28.0

### Minor Changes

- 648f00c: Add `resetOnSubmit` (default `true`) to the rendered Tier 1 in all three packages. Tier 1 clears the input and starts a new session after submit; set `resetOnSubmit: false` to keep the query in place, e.g. when the submit handler navigates to a results page and a cleared field would flash empty until the next page paints. Call `reset()` yourself to start a fresh session. Vanilla reads the option at submit time, so `update({ resetOnSubmit })` takes effect on the next submit.

### Patch Changes

- Updated dependencies [648f00c]
  - @magicx-eng/ai-autocomplete-vanilla@0.30.0

## 0.27.0

### Minor Changes

- 3a8b546: Add `productImageFallback: "image" | "initial"` to both rendered tiers in all three packages. Product images now use the configured fallback when their URL is missing or blank, or loading fails; working images still take priority. The default `"image"` preserves the existing placeholder pictogram. Opt into title initials with `"initial"` and style their media tiles through `[data-aia-product-initial]` and the existing `--aia-product-media-bg` variable.

### Patch Changes

- 5e33503: In an options grid where some rows have a picture, rows without one now line up with them: the icon sits centred in the picture's column, the text starts at the same position, and the row is vertically centred like the picture rows. A row with neither a picture nor an icon is indented to match. Grids without pictures are unchanged.
- Updated dependencies [3a8b546]
- Updated dependencies [5e33503]
  - @magicx-eng/ai-autocomplete-vanilla@0.29.0

## 0.26.2

### Patch Changes

- 876c271: The loading skeleton after an answer now mirrors the options that were just on screen: each option's text turns into a bar of the same width, in the same columns, instead of drawing the next pill's options. This also covers rows with a picture or count, where the bars used to stretch across the whole column. The dropdown's skeleton bars fade in and out over 100ms instead of popping. The bars stay the same elements through the fade-out, so the previous options no longer flash before the new ones appear. The light-mode skeleton fill (`--aia-skeleton-bg`) is a third as dark (`rgba(189, 189, 189, 0.083)`). The option and chip image placeholders now default to `--aia-skeleton-bg`, so they match the other loading skeletons. Adds `dropdownLoading`, `dropdownOptions`, `dropdownSuggestion`, `skeletonExiting`, `skeletonOptions`, `skeletonSuggestion` and `skeletonRequested` to the core state, and exports `sameOptionRows` from the vanilla package.
- Updated dependencies [876c271]
  - @magicx-eng/ai-autocomplete-vanilla@0.28.2

## 0.26.1

### Patch Changes

- e302ab6: Fix taps on iOS Safari being cancelled when a `/suggest` response lands while the finger is down — the tap highlighted the option (or did nothing on a clear or submit button) and never went through. iOS treats new elements that carry their own click listener as "clickable content appearing" and downgrades the tap to a hover. Option rows, pills, the skip button and the datepicker's cells and month buttons no longer carry listeners of their own; their containers handle the tap instead. Pills, the skip button, the datepicker's month buttons and the product cards enter the document inert and are armed once styled, since a native button or link counts as clickable on its own; the scroll arrow stays disabled while it fades in for the same reason. The editor also stops rebuilding its completed-param chips when a pick's reveal animation ends 650ms later, which had the same effect on any tap in flight at that moment.

  Also: the option grid and the datepicker no longer take a second tap within the ~170ms press window after an answer, which had recorded a second param for the same pill.

  React and Angular: the shared scroll-arrow controller now keeps the arrow disabled while it fades in, and their stylesheets gain the matching `:disabled` cursor rule. The delegated-listener and press-window changes are vanilla-only; the wrappers' own option rows and pills are a follow-up.

- Updated dependencies [e302ab6]
  - @magicx-eng/ai-autocomplete-vanilla@0.28.1

## 0.26.0

### Minor Changes

- 4cee317: Flat chrome by default: nothing casts a shadow behind the input or the options panel, and the corners are half as round (input 10px, options panel 9px). The footer also sits a little further below the last option (`--aia-footer-gap` default 8px → 12px). `--aia-shadow` and `--aia-dropdown-shadow` still accept a consumer shadow, and the glass surface keeps its inset rim without the outer haze.

### Patch Changes

- f76892b: Fix option taps being dropped on iOS Safari while the options are still animating in. iOS treats a tap on an element whose own opacity is mid-animation as a hover: the row highlighted but was never selected. The entrance fade now runs on the option's inner content, like the rise already did, so the tappable row itself no longer animates.
- Updated dependencies [4cee317]
- Updated dependencies [f76892b]
  - @magicx-eng/ai-autocomplete-vanilla@0.28.0

## 0.25.0

### Minor Changes

- 00b9504: A picked option's `image_url` is carried onto its completed parameter (`CompletedParamState.image_url`), and the completed chip in the input draws it as a small rounded tile before its text, in place of the option's icon. A picture that fails to load leaves the tile's placeholder fill. New `showChipImages` option (default `true`) switches it off, with the icon drawing instead. New tokens: `--aia-chip-image-size`, `--aia-chip-image-radius`, `--aia-chip-image-bg`.
- f54090b: The unit word after an option's item count is now a token. The built-in rows print the number alone and the stylesheet appends `--aia-option-count-unit` (default `"items"`), or `--aia-option-count-unit-one` for a count of 1 (falls back to the plural token); set either to `""` for the number by itself. `formatOptionCount` is exported for a custom dropdown, and `optionCountLabel` takes an optional unit (one word, a `{ one, other }` pair, or `""`).
- 4a7d23d: `SuggestionOption` gains two optional fields the server may serve on an option: `image_url`, a picture of the best-matching catalog item offering it, and `item_count`, how many items offer it. `optionImageSrc` (the `src` to load an `image_url` with; only an `http(s)` URL is accepted), `optionCountLabel` (`"1 item"`, `"12 items"`) and `optionHasImage` are exported from all three packages for a custom dropdown that draws them itself.
- 543c8be: New `showOptionImages` and `showOptionCounts` options (default `true`) switch off the dropdown's option thumbnails and item counts respectively; with images off, an option's icon draws instead. Available on the vanilla options, the React `<AIAutocomplete>` props, `useAIAutocomplete` (folded into `dropdownProps`) and `<AIAutocompleteDropdown>`, and the Angular `<ai-autocomplete>` and `<ai-autocomplete-dropdown>` inputs.
- 52bd687: The built-in dropdown draws an option's `image_url` as a square thumbnail before its text (in place of its icon) and shows its `item_count` as a muted label at the row's trailing edge (`"12 items"`). A skeleton row keeps the tile's placeholder fill and hides the count, a picture that fails to load hides behind that fill, and a grid of picture rows raises its visible-rows cap to match. Rows without either field are unchanged. New tokens: `--aia-option-image-size`, `--aia-option-image-radius`, `--aia-option-image-gap`, `--aia-option-image-bg`, `--aia-option-count-font-size`, `--aia-option-count-color`, `--aia-option-count-opacity`.

### Patch Changes

- Updated dependencies [00b9504]
- Updated dependencies [f54090b]
- Updated dependencies [4a7d23d]
- Updated dependencies [543c8be]
- Updated dependencies [52bd687]
  - @magicx-eng/ai-autocomplete-vanilla@0.27.0

## 0.24.2

### Patch Changes

- Updated dependencies [9c4c6ae]
  - @magicx-eng/ai-autocomplete-vanilla@0.26.2

## 0.24.1

### Patch Changes

- f42a860: Typing into a widget mounted inside a shadow root no longer comes out reversed in Safari and on iOS. WebKit gives a shadow root no `Selection` of its own and reports the document's with its anchor retargeted to the shadow host, so the caret read as "not in the editor", every re-render skipped the caret restore, and each new character landed at the front of the field ("Tube" became "ebuT"). The caret is now read through `Selection.getComposedRanges()` (Safari 17+, Chrome 137+, Firefox 141+) and written with `Selection.collapse()`, which WebKit honours for a shadow tree where it silently drops `addRange()`. Engines with neither API (iOS before 17) restore the caret to the end of the text instead of leaving it at zero. Chromium, which owns a `Selection` per shadow root, is untouched.

  Also fixed, in all three packages: the consumer-isolation reset's `all: revert` made the editor read-only in WebKit, which implements `contenteditable` as a `-webkit-user-modify` presentational hint. The editor now pins that property by class.

- Updated dependencies [41d24e2]
- Updated dependencies [f42a860]
  - @magicx-eng/ai-autocomplete-vanilla@0.26.1

## 0.24.0

### Minor Changes

- c3ccc7b: `productsLayout: "list"` lays the product strip out as a vertical list — the same cards stacked as full-width rows, thumbnail on the left and text on the right, scrolling inside `--aia-product-list-max-height` — for results that read as a list rather than a shelf. `"row"`, the default, is unchanged.

### Patch Changes

- Updated dependencies [c3ccc7b]
  - @magicx-eng/ai-autocomplete-vanilla@0.26.0

## 0.23.1

### Patch Changes

- fbd4234: A mouse wheel over the product strip no longer scrolls the page once the row reaches either end. The turn stays the row's while the pointer is over the strip, matching the row's `overscroll-behavior-x: contain`; the page scrolls again as soon as the pointer leaves it.
- Updated dependencies [fbd4234]
  - @magicx-eng/ai-autocomplete-vanilla@0.25.1

## 0.23.0

### Minor Changes

- 29be94f: A mouse wheel over the product strip now scrolls it sideways. The strip hides its scrollbar, so a mouse had no way to reach the cards past the panel's edge; a vertical wheel turn over the row now moves the row and keeps the page still. Sideways and diagonal trackpad gestures, ctrl+wheel (zoom), a row with nothing to scroll and a turn past either end are left to the browser, so a row parked on its last card never traps page scrolling. Vanilla binds it in `renderProductStrip`; React and Angular bind the same `attachProductRowWheel` helper (now exported from the vanilla package) on their own row.

### Patch Changes

- Updated dependencies [29be94f]
  - @magicx-eng/ai-autocomplete-vanilla@0.25.0

## 0.22.0

### Minor Changes

- 4ce4d8e: Dropdown polish:

  - The dropdown's content — the parameter label, the option text, and the product strip's label and first card — now starts on one left line, under the typed text. A new `--aia-content-inset-left` token (default `16px`) positions both the input wrapper's left padding and the dropdown's content; set it when you pad the field to clear a leading icon of your own.
  - The option rows' entrance rise now runs on each row's inner content inside a clipping cell, so it no longer extends the grid's scrollable area: with a product strip under the list, the scrollbar used to flash in during the entrance and the second column shifted sideways by its width.
  - The "more below" scroll arrow centres itself on the product strip's "Products" row when a strip follows the option list, instead of sitting over the last visible option.

- 0031de3: Product cards link to a matched item's own `item_url` (named in an uploaded catalog) ahead of the `/products/{handle}` path; only http(s) and root-relative values are used.

### Patch Changes

- Updated dependencies [4ce4d8e]
- Updated dependencies [0031de3]
  - @magicx-eng/ai-autocomplete-vanilla@0.24.0

## 0.21.3

### Patch Changes

- d50e3a9: The submit arrow's `<svg>` root now pins `stroke: none` by class, alongside its width, height and fill, so a page's `svg { stroke: … }` no longer changes any computed style on the icon. Nothing drew with that value — the arrow's path pins its own stroke — so this is a consistency fix for consumers who diff computed styles.
- Updated dependencies [d50e3a9]
  - @magicx-eng/ai-autocomplete-vanilla@0.23.3

## 0.21.2

### Patch Changes

- 4506b83: The "more below" scroll arrow is now a bare chevron — no white disc, border or shadow around it, and the chevron itself grows from 14px to 18px — and it bobs gently, a few pixels up and back every couple of seconds, while it is shown. The fades are unchanged. `--aia-scroll-arrow-bg`, `--aia-scroll-arrow-border` and `--aia-scroll-arrow-shadow` no longer do anything.
- 5a35bec: A page's element rules no longer reach the SDK's icons. The consumer-isolation reset leaves inline SVG alone (reverting it would strip an icon's presentation attributes), so a page's `svg { display: block; max-width: 100%; margin: …; transition: … }` used to restyle every icon, and `svg { width: 100%; fill: currentColor }` resized the submit arrow and the dropdown's scroll chevron and filled them solid. The box properties a page puts on `svg` are now reverted by name on every icon under the SDK's roots, the arrow and the chevron pin their size and paint by class in all three packages, and a server-provided option icon carries its paint attributes on its own `style`, which no page selector outranks.
- Updated dependencies [4506b83]
- Updated dependencies [5a35bec]
  - @magicx-eng/ai-autocomplete-vanilla@0.23.2

## 0.21.1

### Patch Changes

- 5f4da0c: An option's `icon` is never shown as text. It is the icon's name (`"apple"`), and an option row now shows its `text` alone whenever the icon cannot draw — no `icon_svg`, markup that fails the allowlist, or `showOptionIcons: false` — instead of prefixing the name to the text. `optionLabel(option)` returns `option.text` accordingly.
- Updated dependencies [5f4da0c]
  - @magicx-eng/ai-autocomplete-vanilla@0.23.1

## 0.21.0

### Minor Changes

- 2d142ac: Page CSS no longer reaches the widget. Everything inside the input wrapper and the dropdown is reset to browser defaults before the SDK's own styles apply, so element and universal rules in the host page (`button { … }`, `a { … }`, `* { … }`, a CSS reset, a framework preflight) stop at the widget's edge, and inherited typography adjustments from the page (line-height, letter-spacing, text-transform, text-align, …) are pinned at those roots. Font family, size, weight and text colour still inherit from the page, every `--aia-*` variable and `data-aia-*` override keeps working, a consumer-provided submit button is left to the page's own stylesheet, and nothing the SDK ships styles elements outside its subtree. New `[data-aia-input-wrapper]` selector hook on the wrapper around the editor and the submit button. The layout primitives no longer sit in a `@layer layout` cascade layer.

### Patch Changes

- cbeae45: CSS-module class names now ship under the `aia-` namespace (`aia-pill-Ab3xZ` instead of `ParamPill-module_pill_Ab3xZ`), so every class the package renders starts with `aia-` or `magicx-aia-` and can never match a `.container`, `.pill` or `.dropdown` rule in a consumer's own stylesheet. The hashed names remain outside the public API; override through the `--aia-*` variables and `data-aia-*` selector hooks as before.
- Updated dependencies [2d142ac]
  - @magicx-eng/ai-autocomplete-vanilla@0.23.0

## 0.20.0

### Minor Changes

- 4085fbe: A product without an image now shows a storefront pictogram on its card instead of a faint empty frame. The pictogram is inlined into the stylesheet as a data URI, so it needs no network request and no asset pipeline, and it is drawn centered inside the media tile over `--aia-product-media-bg`. The new `--aia-product-placeholder-image` token swaps it for any `url(...)`; it replaces `--aia-product-placeholder-color`, which styled the old frame and no longer has anything to color.

### Patch Changes

- Updated dependencies [4085fbe]
  - @magicx-eng/ai-autocomplete-vanilla@0.22.0

## 0.19.0

### Minor Changes

- 4ec528b: The product strip now shows the items the `/suggest` response itself reports as matching the query, with no configuration and no extra request. Every response can carry a `custom_fields` block — the filters the catalog applied to the query, the filters it had to drop, and the items the applied ones left standing — and the SDK maps those items onto the strip's cards in the same state update as the response's suggestions, so the cards and the pills always describe one narrowing. Each card links to a relative `/products/{handle}`; an item without a handle renders as a card with no link, so `Product.url` is now optional. The whole block is exposed as `customFields` on state (the React hook's return and the Angular controller's `customFields$`) and as `custom_fields` on `AutocompleteResult`, so a consumer can print a result count or say which constraint could not be matched. A custom `products` config still takes the strip over exactly as before, and the new `showProducts` option (constructor option, React prop, Angular input; default `true`) turns the strip off entirely.

### Patch Changes

- Updated dependencies [4ec528b]
  - @magicx-eng/ai-autocomplete-vanilla@0.21.0

## 0.18.2

### Patch Changes

- bbdeb76: Icons no longer nudge sideways in Safari the moment they appear. Option rows and newly promoted chips animate in, and WebKit re-rasterized the icon on a different sub-pixel once that animation ended, which showed as a slight shift to the right. Each icon now keeps its own compositing layer, so its rendering is stable across the hand-off.
- Updated dependencies [bbdeb76]
  - @magicx-eng/ai-autocomplete-vanilla@0.20.2

## 0.18.1

### Patch Changes

- e04a6b3: Option rows no longer slide sideways around a request. While a row shows its loading skeleton its icon is hidden but keeps its column, and the hanging indent stays in place, so the skeleton bar and the text that replaces it start at the same x. Before this, an option that was on screen when a request fired lost its icon's width during loading and got it back when the response landed, which read as the text jumping left and then right.
- Updated dependencies [e04a6b3]
  - @magicx-eng/ai-autocomplete-vanilla@0.20.1

## 0.18.0

### Minor Changes

- 2bc0e93: A picked option's icon now follows it into the input. When an option with `icon_svg` is selected, typed to an exact match, or re-picked in re-edit, the completed parameter keeps the option's `icon` and `icon_svg`, and the chip in the text field draws the same glyph before its text. The glyph sits outside the editable text, so caret positions, offsets and the plain-text value are unchanged; the chip still wraps across lines. Params a consumer restores through `completedParams` carry no icon unless they set the fields themselves.
- 7450695: Two new options control where icons appear, both on by default. `showOptionIcons: false` renders the dropdown's option rows as text only, and `showChipIcons: false` renders the completed chips in the input as text only; in both cases the icon element is left out entirely rather than hidden, so no indent or spacing remains. They are constructor options in vanilla (and can be changed with `update()`), props on the React component (with `showOptionIcons` also accepted by the hook and the dropdown), and inputs on the Angular component (with `showOptionIcons` also an input on the dropdown). The React option row's icon now also carries the stable `magicx-aia-option-icon` class, so consumer CSS can target it the same way in all three packages.
- ad8b518: Options can now carry an icon. When a suggestion option arrives with `icon_svg` (inline SVG markup) the dropdown draws it before the option's text, one text line tall and in the option's text color, so it follows hover and highlight; `icon` is then the icon's name and is exposed on the row as `data-aia-icon` for consumer CSS. Every icon passes through the new `sanitizeOptionIconSvg` export before it reaches the DOM — only plain vector drawing elements survive, stripped of anything that could run script or load a resource — and markup that fails it renders no icon. An `icon` without `icon_svg` keeps its old meaning as display text prefixed to the option. Icons are hidden while a row shows its loading skeleton.

### Patch Changes

- Updated dependencies [2bc0e93]
- Updated dependencies [7450695]
- Updated dependencies [ad8b518]
  - @magicx-eng/ai-autocomplete-vanilla@0.20.0

## 0.17.3

### Patch Changes

- 0dd83a7: The datepicker no longer renders while a request is in flight. When the server suggests a plain parameter followed by a date, answering the first fired a request and the date pill became active before the response landed — the pill bar showed loading skeletons, but the body drew a live calendar over them. The dropdown now shows its fallback skeleton bars for that window and draws the calendar once the response arrives, the same way an ordinary pill's options are held as skeletons while loading.
- Updated dependencies [0dd83a7]
  - @magicx-eng/ai-autocomplete-vanilla@0.19.3

## 0.17.2

### Patch Changes

- 8defa77: The "more below" scroll arrow is visible again. Since the desktop footer went opaque, its fade plate had been painting over the disc, which sits half over the footer band by design — at rest only its shadow showed. The arrow now paints above the footer.
- Updated dependencies [8defa77]
  - @magicx-eng/ai-autocomplete-vanilla@0.19.2

## 0.17.1

### Patch Changes

- 01fdf10: The two-column option grid now always splits its width evenly (50/50). The tracks were previously sized to the options' measured widths, which read as columns of odd, unpredictable widths. The grid still only goes to two columns when every option provably fits on one line in half the box; otherwise it stays one scrollable column.
- cd311a6: The "more below" scroll arrow no longer moves, and it steps aside while you scroll. It fades in over a second when the list is at rest with more below, fades out over a second the moment the list scrolls, and fades back in once scrolling stops — unless the list is now at its end. It used to rise from behind the footer and drop or shrink away, which read as the disc sliding with the scroll. Internal: the `data-aia-leaving` attribute and `SCROLL_ARROW_LEAVE_MS` are gone (one `data-aia-visible` attribute drives both fades); `SCROLL_ARROW_FADE_MS` and `SCROLL_ARROW_SCROLL_IDLE_MS` document the timings.
- Updated dependencies [01fdf10]
- Updated dependencies [cd311a6]
  - @magicx-eng/ai-autocomplete-vanilla@0.19.1

## 0.17.0

### Minor Changes

- f73c9e2: Answer a date-range parameter with a range calendar. A parameter whose options are written as spans — `September 11 - October 13`, `September 11 to November 16` — now opens the datepicker in two-tap mode: the first tap sets the start, the second the end, and the pair commits as one answer with both ends also recorded on the completed parameter's metadata.

### Patch Changes

- Updated dependencies [f73c9e2]
  - @magicx-eng/ai-autocomplete-vanilla@0.19.0

## 0.16.0

### Minor Changes

- 84121af: `optionOverrides` entries can now answer asynchronously, so a parameter's options can come from your own search endpoint or a paginated list instead of a fixed array.

  An entry is now `(query, signal, suggestion) => SuggestionOption[] | Promise<SuggestionOption[]>`. It is called the moment its parameter becomes active — with whatever the user has already typed for it — and again on the SDK's typing debounce with each new phrase, so a consumer can run a second search for "mel" once the injected top-100 list has nothing for it. A plain array is applied at once; a promise shows the dropdown's loading skeleton until it settles. The answer is shown as-is (never re-filtered by the phrase it was produced for), and between calls the previous answer is filtered locally by what the user types.

  While an override owns the active parameter the server is not asked for suggestions. It is asked again when the parameter is answered or skipped, and as a fallback — once per phrase — when the override returns an empty list for a typed phrase. Re-editing a completed value of an overridden type asks the override the same way.

  Breaking for existing overrides: the function is no longer called on every keystroke from the derive layer, its `query` argument is the typed phrase for the parameter (trimmed), and its answer replaces the parameter's options wholesale (an empty array means "no options for this phrase"). A throw or rejection is logged once and treated as an empty answer. Tier 3 gains `state.optionQuery` and `state.isSearchingOptions`; the React hook's `isLoading` and the Angular controller's `isLoading$` are true while an answer is pending.

### Patch Changes

- 9aabe15: The "more below" scroll arrow now fades out in place when the option list reaches its end, instead of sliding back down into the footer. It still rises from behind the footer when there is more to scroll to. The fade is a 240ms opacity dissolve with a slight shrink, keyed off a new `data-aia-leaving` attribute the core's controller holds for its length; it is skipped entirely when animations are off or reduced motion is set.
- b987d93: Shorten the option press animation from 500ms to 170ms. The compress on the tapped option, the sibling dim, the loading-suppression window, and the cached next-pill hand-off all follow the same shorter envelope, so the dropdown moves on to the next parameter about a third of a second sooner.
- e708585: Fix the two-column option grid handing most of the box to the left column. The two tracks were sized in proportion to each column's widest option, which also spread all the spare width in that ratio — one long option on the left beside short ones like sizes on the right gave the left column ~85% of the grid and pushed the right column to the far edge. The left track is now exactly as wide as its widest option and the right track takes the rest, so the second column starts where the first column's longest text ends.
- Updated dependencies [84121af]
- Updated dependencies [9aabe15]
- Updated dependencies [b987d93]
- Updated dependencies [e708585]
  - @magicx-eng/ai-autocomplete-vanilla@0.18.0

## 0.15.0

### Minor Changes

- bc06d39: Report the structured query after every successful round-trip, not only on submit.

  A new `onResult` callback (vanilla and React; `(resultChange)` on the Angular component, `onResult` on the Angular controller) delivers an `AutocompleteResult` each time a suggestion response is applied — including the initial request and after a response that promoted typed text into a completed param, never for a failed, cancelled or superseded request. It is also available as `ac.on("result", …)` in vanilla, and on demand via `getResult()` on the vanilla instance and the Angular controller.

  `AutocompleteResult` gains two fields, on `onSubmit` as well: `identified_params` — parameters the server recognised in the user's own words, as `{ type, value }` — and `is_ready`, the server's verdict on whether the query is complete. `buildSubmitResult` takes them as an optional fourth argument, `{ identifiedParams, isReady }`, so a hand-rolled Tier 2 submit can report the same shape; the React hook now returns `identifiedParams` and the Angular controller exposes `identifiedParams$` for that purpose.

### Patch Changes

- Updated dependencies [bc06d39]
  - @magicx-eng/ai-autocomplete-vanilla@0.17.0

## 0.14.2

### Patch Changes

- Updated dependencies [dbfdc8f]
  - @magicx-eng/ai-autocomplete-vanilla@0.16.1

## 0.14.1

### Patch Changes

- Updated dependencies [082468e]
  - @magicx-eng/ai-autocomplete-vanilla@0.16.0

## 0.14.0

### Minor Changes

- 97193b5: Datepicker: a picked date is committed the way a person would write it — the weekday name alone ("Tuesday") for a date inside the next week, "March 23" for one later this year, and "March 23 2027" only when the year differs.

  Compatibility: the committed text was previously always `MONTH DAY YEAR`. If you parse it yourself, switch to the exported `parseDate`, which reads all three shapes back into a `Date`.

- 917e621: Desktop options grid: five-plus options lay out as two columns of three visible rows whenever every option provably fits on one line (the columns may be unequal — each is sized to its widest option); otherwise the list stays one scrollable column. Four or fewer options keep one fully visible column, and mobile is unchanged. The desktop footer is now opaque (options no longer show through it); a scrollable grid signals more options by fading the last visible row's text toward its bottom edge. New core exports: `planOptionsGrid`, `measureOptionsGrid`, `OptionsGridPlan`; `computeOptionsGridLayout` is now the measurement-free one-column baseline.
- 7108f8b: Interaction polish on the starting state and the options box, across all three packages:

  - **Placeholder types itself in.** The starting-state placeholder (the server's lead-in, e.g. "Create a") now types in character by character (~33 ms/char, a beat at word boundaries) instead of appearing whole; when the phrase changes the old one fades out first. Clears instantly the moment the user types. New `--aia-placeholder-fade` token.
  - **The panel unfolds open.** Clicking into the box no longer just fades the dropdown in — the panel expands from a near-zero-height sliver at the input's edge to full height, top to bottom, with a single spring settle (320 ms, ~5% overshoot) while the rows cascade in. Closing keeps the single 400 ms fade. The direction flips with `optionsPosition="above"`; tune the collapsed height via `--aia-dropdown-reveal-scale`.
  - **Option rows enter with a staggered rise.** Each row fades in while rising ~16 px into place, one row after another from the input's side outward (the nearest row first — reversed for `optionsPosition="above"`). The dropdown itself now opens in 150 ms (closing keeps the 400 ms fade) so the rows' entrance is what the eye follows. Skeleton rows are unaffected.
  - **"More below" scroll arrow.** When the option list is taller than its box, a round chevron button rises from behind the dropdown's lower edge at the bottom-centre of the list; it hides once scrolled to the end and scrolls the list a page on click. New tokens `--aia-scroll-arrow-bg` / `-color` / `-color-hover` / `-border` / `-shadow`, selector hook `[data-aia-scroll-arrow]`.
  - **Footer badge inset.** The "AI Autocomplete" badge now sits as far from the dropdown's right edge as from its bottom (12 px both ways).

  All of the new motion respects `animations: false` and `prefers-reduced-motion`.

### Patch Changes

- 3ee4ed5: Compact datepicker: the dropdown narrows to a calendar-sized panel (312px, tunable via `--aia-date-panel-width`) while a date parameter is active, and the calendar itself tightens — shorter rows, smaller day cells, and a slimmer bottom edge, with the header and side gutters left as they were.
- e950c64: Datepicker: days before today are grayed out so the month visibly starts at today — but they stay fully pickable, by click, hover, and keyboard alike.
- 14981dc: The input box's default elevation shadow (`--aia-shadow`) is half as strong in both light and dark mode. Consumers who set their own `--aia-shadow` are unaffected.

  Angular gets that elevation for the first time: its Tier 1 input reads `var(--aia-shadow, none)` like the other two, but nothing in the Angular package ever defined the token, so the field rendered flat. It now ships the same (halved) default, and a parity test pins the whole `--aia-*` table across the three packages so a token defined in some copies and not others fails by name.

- 1ffe837: Pressing an option no longer flashes a glass fill and border streaks. The picked option's text compresses down while the other options step back to 35% opacity. The unused `--aia-streak-glass-bg` token is gone; `--aia-streak-rgb` remains (the date grid still reads it).
- 6977ae4: Re-editing a committed answer and picking a different option now moves the caret to the end of the input instead of parking it right after the replaced text, so the options box stays open for the follow-up suggestion.
- 56b53ca: Show a readable label on the dropdown pill for a date the SDK picked out of the user's own words. It carried the raw parameter type (`travel_date`) — both while the calendar is open over those words and again if that parameter is re-edited after being answered — and now reads as words (`travel date`), the way every other parameter's pill does.
- 9a089ce: Keep the caret visible after the editor moves it. Browsers scroll an editor to the caret while you type, but not when the caret is moved for you — so answering a parameter from the dropdown (or any other programmatic caret move) could leave the caret, and everything typed next, outside the visible box: off to the side in a single-line editor, or below the fold once the text passes the editor's height cap. Every caret placement now scrolls the editor's own box back to the caret, and only that box — never the surrounding page. Exported as `scrollCaretIntoView` for consumers who place the caret themselves.
- Updated dependencies [3ee4ed5]
- Updated dependencies [97193b5]
- Updated dependencies [e950c64]
- Updated dependencies [917e621]
- Updated dependencies [14981dc]
- Updated dependencies [1ffe837]
- Updated dependencies [7108f8b]
- Updated dependencies [6977ae4]
- Updated dependencies [56b53ca]
- Updated dependencies [9a089ce]
  - @magicx-eng/ai-autocomplete-vanilla@0.15.0

## 0.13.0

### Minor Changes

- ab98f07: Answer date parameters with a calendar instead of an option list.

  A suggestion whose type names a date (`end_date`, `due date`, `startDate`) now
  renders a datepicker in place of its options — as does one whose name says
  nothing but which offers at least three options written as dates, so a
  parameter called `when` or `arrival` is recognised too. Arrow keys move by day and week,
  Enter commits the date as `MONTH DAY YEAR` (e.g. `March 23 2026`), and
  re-editing a committed date re-opens the calendar on the month it holds.
  Filtering is off while the calendar is up — typing sends a request on the usual
  debounce instead.

  A date the user writes into the query themselves — "fly to vegas on september
  5th" — is now tappable too, opening the calendar on that month with the day
  marked. The written date is read where it can be read (`september 5th`,
  `5th September`, `Sept 5`, `September 5, 2026`, `2026-09-05`, with or without a
  year); an ambiguous numeric like `09/05` or a phrase like `next friday` opens
  the calendar unmarked rather than guessing. Picking replaces the user's words
  with the canonical form and answers the parameter.

  New on the core: `activeFormatType` and `dateView` in state, and
  `showPreviousMonth()` / `showNextMonth()`. React exposes them through
  `dropdownProps`; Angular through `dropdown$` and matching controller methods.
  All three packages also export `parseDate` for turning a committed date back
  into a `Date`. Nothing changes for a suggestion that isn't a date.

  Also fixes the Angular package's re-exports of `buildSubmitResult` and
  `withSkippedParams`. They were declared in the published types but missing from
  the bundle that `exports` resolves by default, so importing either one from
  `@magicx-eng/ai-autocomplete-angular` typechecked and then resolved to
  `undefined` at runtime.

### Patch Changes

- Updated dependencies [ab98f07]
  - @magicx-eng/ai-autocomplete-vanilla@0.14.0

## 0.12.1

### Patch Changes

- 217e483: Revert `generateStartingStateOptions` support across all three packages, shipped in the previous release. The behavior it opted into is now automatic and needs no client-side configuration. Requests no longer send `generate_starting_state_options`, and the option is removed from `CoreOptions` / the React props / the Angular inputs and constructor options.
- Updated dependencies [217e483]
  - @magicx-eng/ai-autocomplete-vanilla@0.13.1

## 0.12.0

### Minor Changes

- 79883ae: Add `generateStartingStateOptions` support across all three packages. When `true`, each time the query is empty, the initial suggestions are generated fresh — personalized to `additionalContext` when set — instead of the fixed defaults. The initial placeholder text itself is unchanged. Optional and backward-compatible — omit it and requests are byte-identical to today.

  - Vanilla: new `generateStartingStateOptions` option on `AIAutocomplete` (constructor and `update()`).
  - React: new `generateStartingStateOptions` prop on `<AIAutocomplete />` and `useAIAutocomplete()`.
  - Angular: new `generateStartingStateOptions` input on `<ai-autocomplete>` and `AIAutocompleteController`.

### Patch Changes

- Updated dependencies [79883ae]
  - @magicx-eng/ai-autocomplete-vanilla@0.13.0

## 0.11.0

### Minor Changes

- d03e574: Add `additionalContext` support across all three packages — an optional field for including user context (a profile, preferences, workspace, anything you know about them) so suggested parameters and options are personalized to that user.

  - Vanilla: new `additionalContext` option on `AIAutocomplete` (constructor and `update()`).
  - React: new `additionalContext` prop on `<AIAutocomplete />` and `useAIAutocomplete()`.
  - Angular: new `additionalContext` input on `<ai-autocomplete>` and `AIAutocompleteController`.

### Patch Changes

- Updated dependencies [d03e574]
  - @magicx-eng/ai-autocomplete-vanilla@0.12.0

## 0.10.1

### Patch Changes

- 324c8b8: Hide the dropdown's skip button while the input is empty. The pristine starting state stays free of the affordance: the button now follows the same `isInputEmpty` flag the footer hint already uses, appearing alongside the "→ to skip" hint once the user has typed. The keyboard path (→) still works from the empty state.
- Updated dependencies [324c8b8]
  - @magicx-eng/ai-autocomplete-vanilla@0.11.1

## 0.10.0

### Minor Changes

- 5c60d69: Add a "skip" button to the dropdown's pill bar. It dismisses the active pill — the same action as pressing → at the end of the input — giving mouse and touch users a skip affordance for the first time. The button sits at the trailing edge of the pill bar (top-right when the dropdown opens below the input, bottom-right with `optionsPosition: "above"`), hovers with the option-row highlight fill, hides during re-edit and on the loading skeleton, and can be turned off with the new `showSkipButton: false` option (all three packages, both tiers). When pills render elsewhere (`pillPlacement: "inline"` / `"hidden"`) the bar renders as a skip-only row holding just the button.

  The skip action is now public API: `skipActivePill()` on the vanilla core, the Angular controller and Tier 1 component, and via the React hook's `skipActivePill` / `dropdownProps.onSkip` and the Tier 1 imperative handle. The core guards it against the re-edit and post-selection windows (so an answer can never be recorded as a skip), and fetch responses that raced a skip no longer resurrect the dismissed pill. Pill bars in all three packages now scroll overflowing pills inside a masked `[data-aia-pill-scroll]` region so they fade out instead of colliding with the button; style the button via `[data-aia-skip]` and the `--aia-skip-*` tokens.

### Patch Changes

- Updated dependencies [5c60d69]
  - @magicx-eng/ai-autocomplete-vanilla@0.11.0

## 0.9.1

### Patch Changes

- 803e749: Refine the in-dropdown parameter label: drop the dashed outline around it and left-align its text with the option text below, so the label reads as a section header for its options rather than a floating chip. No public API or prop changes.

  Removes the `--aia-pill-border` custom property, which the dashed outline was its only consumer of. Overriding it no longer has any effect.

- Updated dependencies [803e749]
  - @magicx-eng/ai-autocomplete-vanilla@0.10.1

## 0.9.0

### Minor Changes

- f947c2c: Request fresh suggestions after **every** answered suggestion, not just the last one.

  Previously, selecting an option only triggered a `/suggest` request once the cached pill list was exhausted (or client-side filtering emptied the options). Any pill after the first was therefore answered against suggestions the server had computed before it knew any of the user's answers.

  Now each selection sends its answer straight back, so the next parameter the server suggests is conditioned on the one just given. The request is issued directly by the selection (undebounced) rather than by the typing scheduler, which gated on a raw-query length delta a selection can't be relied on to clear.

  While the request is in flight the dropdown behaves as it already did when the cache ran dry: the selection animation plays, then the panel enters its loading state — mirroring the next cached pill's layout when there is one, otherwise the pill just answered. Responses replace the cached suggestions wholesale.

  Note that this loading state is **non-interactive**, not merely visually busy: options carry `tabIndex -1` and no click handler, so neither a click nor Enter/Tab can select while the request is in flight. This is deliberate — it is what guarantees each answer is given against server-conditioned suggestions rather than the cache. The user-visible consequence is that answers can no longer be chained at cache speed; each one waits on a round-trip.

  Re-editing a completed param now refetches too, once the replacement is committed. Previously it was the one answer path that reached the server only on the next keystroke or at submit, which left the remaining suggestions conditioned on the answer the user had just replaced. The request is issued after the pick, not during it, so the re-edit dropdown's cached options never swap mid-interaction.

  Skipping a pill with <kbd>→</kbd> is unchanged: it still rides along on the next request that goes out, and fetches immediately only when it consumes the last cached pill. A decline carries less signal than an answer, and making it fetch would cost a blocking round-trip per skip.

  No public API or prop changes.

- 26a430d: Redesign the input field and suggestion dropdown for a clearer visual hierarchy:

  - **Input**: grows with content, then locks height at five rows and scrolls internally with no visible scrollbar; the cap is five line boxes rather than a fixed pixel height, so it still lands on a whole row when `--aia-written-text-font-size` is changed. Recognized-text chips are now rounded rectangles (not capsules) and wrap — an over-long chip splits into two rounded blocks instead of overflowing. Chip letter-spacing is tightened so a recognized phrase stays the same width as the plain text.
  - **Written text + chips** now match the option size (16px) so the query never reads smaller than the choices below it.
  - **Dropdown**: param labels render as smaller, uppercase small-caps section headers; options are larger (16px) and darker. On mobile the option list shows five rows; on web it shows four rows in one column, splitting into two balanced columns only when there are five or six options.
  - **Footer**: the "AI Autocomplete" brand sits on its own opaque, fully-rounded pill so "AI" stays legible over the scroll fade.
  - **Angular**: the Tier 1 input wrapper now honours `--aia-shadow`, which vanilla and React already did.

  The options-grid row/column policy is exported from the vanilla package (`computeOptionsGridLayout`, `optionsGridTemplateColumns`, `isOptionsGridMobileViewport`, `OPTIONS_GRID_MOBILE_QUERY`) so all three packages lay the grid out identically. No other public API or prop changes.

### Patch Changes

- Updated dependencies [f947c2c]
- Updated dependencies [26a430d]
  - @magicx-eng/ai-autocomplete-vanilla@0.10.0

## 0.8.2

### Patch Changes

- 5361b9b: Fix Cmd+A/Ctrl+A collapsing onto the first chip when the input starts with one. A select-all range anchors at its deepest start position — the text node inside the leading `<strong>` — so the `selectionchange` handler read it as "the caret landed in a chip", started re-edit, and the re-edit caret park wiped the selection. Re-edit now only starts for a collapsed selection, so range selections (select-all, shift-arrow, drag) are left alone.
- Updated dependencies [5361b9b]
  - @magicx-eng/ai-autocomplete-vanilla@0.9.1

## 0.8.1

### Patch Changes

- 321603b: Inherits the core's consumer-callback containment: a `onChange` / `onSubmit` / `onStateChange` handler that throws is now logged and contained instead of unwinding into the SDK, which could previously leave the widget stuck on its loading state with no request issued. A throwing `onSubmit` no longer clears the user's typed query.
- a2861a1: List the product strip in each package's README feature list.

  The strip's reference docs shipped with the feature — an API section with a worked integration example, the behavioural guarantees, the `--aia-product-*` token rows and the `[data-aia-product*]` selector hooks. The bullet list at the top of each README was the gap, and on npm that list is the first thing a reader sees. Docs only; a patch bump so the updated README actually reaches the registry.

- Updated dependencies [c799421]
- Updated dependencies [a2861a1]
- Updated dependencies [3a4016d]
  - @magicx-eng/ai-autocomplete-vanilla@0.9.0

## 0.8.0

### Minor Changes

- 2086b46: Add an opt-in product strip to the dropdown, in all three packages.

  Pass `products: { fetch, transform, limit? }` and the dropdown renders a labelled, horizontally scrolling row of product cards below the options grid — image (or a placeholder tile), vendor, title, price, with the card reflowing around whichever optional fields a result is missing. The integration owns only the request and the mapping to the six-field `Product` type; every platform gets the same UI. `onProductSelect(product)` fires on activation — the SDK never navigates, though the cards are real `<a href>` elements so cmd-click and "copy link address" still work.

  The product search rides the SDK's existing fetch cadence: same debounce, same `AbortController`, same version guard as `/suggest`, so there is no second scheduler to drift out of step, empty queries never reach the integration, and a superseded response is never rendered. A rejected fetch or a throwing `transform` clears the strip, logs once, and leaves the suggestions half completely untouched.

  The panel's two halves are now independent: it opens if _either_ has content, so products keep it open when option filtering empties the option list, and suggestions behave exactly as before when there are none. The options grid's footer-overlap band is zeroed where it is defined whenever a strip is present, so the strip can't inherit the pull that lands a following section on top of the last option row.

  Strip colors resolve through the existing `--aia-option-*` chain — theming the panel moves suggestions and products together — with new `--aia-product-*` tokens for card-specific overrides. Nothing changes when `products` is not configured: no request, no markup, no layout shift.

  Both wrappers expose the same capability over the same core. React: `products` / `onProductSelect` on `<AIAutocomplete />` and `useAIAutocomplete()`, `products` + `selectProduct` on the hook's return, and the strip rendered by `<AIAutocompleteDropdown />` via `dropdownProps`. An inline `products={{ fetch, transform }}` is safe — the hook forwards through a stable proxy, so a re-created object doesn't read as a swapped integration. Angular: `[products]` / `(productSelect)` on `<ai-autocomplete>`, `products` / `onProductSelect` on `AIAutocompleteController` with a `products$` observable and a `selectProduct()` action, and the strip rendered by `<ai-autocomplete-dropdown>`.

### Patch Changes

- 0f83c1f: Soften the completed-param pill and the options box.

  In **light mode** the pill's fill keeps the same palette gray (neutral-750) but drops to a 30% lighter tint (`a15` → new `a105` rung, 0.15 → 0.105). Dark mode is unchanged: the fill is a light gray tinting the surface, so thinning it lightens over white but darkens over black.

  The options box's stroke now renders its palette gray at 50% alpha over the surface (neutral-900 in light, neutral-400 in dark), landing exactly halfway between its old value and the surface behind it, and its drop shadow halves to `rgba(0, 0, 0, 0.05)` in both modes.

  Themed entirely through the existing `--aia-completed-pill-bg`, `--aia-dropdown-border` and `--aia-dropdown-shadow` variables, so consumer overrides are unaffected.

- Updated dependencies [0f83c1f]
- Updated dependencies [2086b46]
  - @magicx-eng/ai-autocomplete-vanilla@0.8.0

## 0.7.0

### Minor Changes

- 9c616df: Report skipped suggestions to the server. Pressing → to dismiss a pill was previously client-only; the skip is now recorded and sent in `completed_params` as `{ placeholder: "", type, text: "skipped", kind: null }` on every subsequent request and in the `onSubmit` result. Skipping the last available pill fires an immediate request so fresh suggestions can replace it.

  New public surface: `buildSubmitResult(text, completedParams, skippedParams)` and `withSkippedParams` (vanilla, re-exported from React and Angular), the `SkippedParamState` type, `skippedParams` on the React hook's return, and `skippedParams$` / `getState().skippedParams` on the Angular controller.

### Patch Changes

- Updated dependencies [9c616df]
  - @magicx-eng/ai-autocomplete-vanilla@0.7.0

## 0.6.8

### Patch Changes

- 705a438: feat: identified-param support. Response `input` tokens with `source: "identified"` (parameters the server recognized in the user's own words) become revisable client state: rendered as pills (same styling as completed for now), replaced wholesale per response, dropped when their text is edited away, and echoed back to the server as `data.identified_params`. Identified text stays inline in `raw_query` — never placeholder-substituted — and identified params never override or overlap completed params.
- 7e12b4a: feat: pending-span tracking + `recently_suggested` hint. A span opens on the first keystroke past covered text (snapshotting the on-screen actionable suggestions) and closes when that trailing text becomes covered by a completed/identified param, is deleted back to the anchor, is consumed by an option selection, or on `reset()`. While a span is open, fetches attach `data.recently_suggested` = span snapshot ∪ current on-screen suggestions (snapshot first, deduped by type, capped at 4); with no span the field is omitted entirely.
- Updated dependencies [ee44a2e]
- Updated dependencies [705a438]
- Updated dependencies [7e12b4a]
- Updated dependencies [94bdd13]
  - @magicx-eng/ai-autocomplete-vanilla@0.6.0

## 0.6.7

### Patch Changes

- 35410ee: Dropdown polish: lighter loading bars, full-width single column, list running under a fading footer, and a scroll reset per suggestion

  - Loading skeleton bars are half as strong as before — `--aia-skeleton-bg` drops to `rgba(189, 189, 189, 0.25)` in light mode and `#1a1b1d` in dark mode.
  - Option columns now stretch to share out the full width (`--aia-grid-max: 1fr`), so a lone column spans the whole options box instead of stopping at 250px.
  - The option list runs under the dropdown footer instead of being cut off above it. The footer overlaps the scroll box by its own height and the grid reserves a matching band of bottom padding, so mid-scroll rows pass behind the footer while the last option can still be scrolled fully clear of it. The footer's background is the fade — transparent at the band's top edge, the dropdown surface at its bottom — and the keyboard hint and AI-Autocomplete badge sit on a 65%-opaque surface fill (`--aia-footer-chip-bg`, `transparent` on the glass surface) so they stay legible without hiding the row passing behind them. The footer is `pointer-events: none` — restored to `auto` on the hint and branding groups — so it doesn't swallow clicks on the rows underneath while its own chips still absorb theirs.
    - The band's padding and margin are declared **outside** `@layer layout`: a host page's `* { margin: 0; padding: 0 }` reset is unlayered and beats every layered declaration regardless of specificity, which would silently zero them.
    - New public token: `--aia-footer-chip-bg` (documented in all three READMEs). `--aia-footer-row-height` links the band to the branding badge's height, and the unused `--aia-grid-scroll-pad` knob is gone.
    - The `Grid` primitive's old fade overlay (`.aia-grid-fade` / `data-fade`, plus its ResizeObserver and scroll listeners) is removed.
  - `optionsPosition: "above"` mirrors the same band — and the fade direction — to the top edge, where its reversed stack puts the footer.
  - Selecting an option scrolls the options grid back to the top, so the next parameter's list opens at its first option.

- Updated dependencies [35410ee]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.7

## 0.6.6

### Patch Changes

- 10cde83: Add `utm_source` to the "AI Autocomplete" dropdown-footer attribution link, derived from the embedding page's hostname, so referrals are attributed even when the host site sends a `no-referrer` policy.
- Updated dependencies [10cde83]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.6

## 0.6.5

### Patch Changes

- Updated dependencies [4304609]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.5

## 0.6.4

### Patch Changes

- 93c7c33: Fix completed-param pills rendering ~1-2px lower than the surrounding input text. The pill now aligns to the text baseline (`vertical-align: baseline` instead of `middle`), so the pill text and its capsule are vertically centered with adjacent text.
- Updated dependencies [93c7c33]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.4

## 0.6.3

### Patch Changes

- 187d3a7: Redesigned pills to match the new design: suggestion pills (ParamPill) are now transparent with a dashed border; completed params render as compact pills (RichTextPill) with primary-color regular-weight text, a hover highlight, pointer cursor, and a persistent highlight while a pill is being re-edited (cleared when an option is selected).
- Updated dependencies [187d3a7]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.3

## 0.6.2

### Patch Changes

- Updated dependencies [b2e4a6f]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.2

## 0.6.1

### Patch Changes

- Updated dependencies [404bce8]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.1

## 0.6.0

### Minor Changes

- b7638e1: Polish the bare-component defaults so a zero-override `<AIAutocomplete>` matches the design spec in both light and dark mode, and expose new override tokens:

  - Submit button stays solid + full-opacity at rest (no more 0.4 dimming when empty). New `--aia-submit-bg-disabled` / `--aia-submit-color-disabled` tokens (default to the enabled colors) opt into a faded disabled state.
  - Added `--aia-shadow` (input container elevation) and changed the default light-mode `--aia-border` to `rgba(17, 24, 39, 0.14)`.
  - New `--aia-dropdown-offset` token (default `13px`) controls the gap between the input and dropdown.
  - New `--aia-footer-gap` token (default `8px`) adds breathing room above the dropdown footer.
  - `autoFocus` now places a collapsed caret in the empty input so the caret is visibly blinking immediately.
  - Removed the dropdown footer's hairline divider (and the now-unused `--aia-footer-divider` token) across the vanilla, React, and Angular packages.

### Patch Changes

- Updated dependencies [b7638e1]
  - @magicx-eng/ai-autocomplete-vanilla@0.5.0

## 0.5.4

### Patch Changes

- 258f4f1: Dropdown chrome refinements across all three packages:

  - On mobile-width viewports (≤768px) the footer's keyboard hint ("tab to select") and its divider are hidden, leaving only the AI-Autocomplete branding pinned to the right.
  - The grid scroll fade now uses a gradient into the dropdown surface color (`--aia-surface`) instead of a backdrop blur. On the glass surface (`data-aia-surface="glass"`) the fade is not rendered.

- Updated dependencies [258f4f1]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.7

## 0.5.3

### Patch Changes

- 3a12622: Change the default `pillPlacement` from `"inline"` to `"dropdown"` across all three packages. Unfilled pills now render in the dropdown by default; pass `pillPlacement="inline"` to restore the previous behavior.
- Updated dependencies [3a12622]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.6

## 0.5.2

### Patch Changes

- 9431d65: Dropdown option grid now caps at 120px (down from ~200px) before scrolling, and shows a bottom blur fade while there's hidden overflow below. The vanilla package previously had no fade at all — it now matches React and Angular. The fade band covers 30% of the grid's visible height.
- Updated dependencies [9431d65]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.5

## 0.5.1

### Patch Changes

- 516ddad: Dropdown footer hint now shows "tab to select" only while the input is empty. Once any text is typed the hint reads "→ to skip".

  The `hasTabbedToHighlight` state field/prop has been removed across all packages — it was only used to drive the footer hint, which no longer depends on it. `getFooterHint` now takes `(optionHighlighted, isInputEmpty)`.

- 71b2056: Sync component styles with Figma: pill horizontal padding `8px` → `10px`, input wrapper horizontal padding `10px` → `16px`, and the highlighted suggestion item font weight `700` → `500` (Inter Medium).
- Updated dependencies [516ddad]
- Updated dependencies [71b2056]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.4

## 0.5.0

### Minor Changes

- 7d8a576: Add a `mode` prop to `<AIAutocompleteDropdown>` so headless consumers no longer need to wrap it in a `.magicx-aia` element.

  When `mode` (`"light" | "dark" | "auto"`) is set, the dropdown scopes the SDK's design tokens to its own root (adds the `magicx-aia` class + `data-mode`), so a standalone `<AIAutocompleteDropdown {...dropdownProps} mode="auto" />` is fully styled and themed on its own. `"auto"` follows `prefers-color-scheme` and updates live.

  Leave `mode` unset when the dropdown is rendered inside a `.magicx-aia` ancestor (e.g. Tier 1, or your own themed wrapper) — it then inherits that ancestor's tokens and mode, exactly as before. This keeps Tier 1 unchanged.

### Patch Changes

- 7d8a576: Add 8px horizontal padding to the pill list (`padding: 0 8px` on the pill-list container) across all three packages, keeping the React, Angular, and vanilla pill rows visually consistent.
- Updated dependencies [7d8a576]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.3

## 0.4.2

### Patch Changes

- f80a4fd: Dropdown footer: whenever the keyboard hint shows the Tab key it now always reads "tab to select". Previously the empty-input case read "tab to skip".
- Updated dependencies [f80a4fd]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.2

## 0.4.1

### Patch Changes

- 06a0787: Sync component styling to the updated Figma designs: input-wrapper corner radius 24px → 20px, dropdown corner radius 25px → 18px, dropdown shadow alpha 0.12 → 0.1, footer divider 0.5px → 1px, the vanilla dropdown max-width 516px → 544px (aligning it with the React/Angular builds and the Figma frame width), and the dropdown internal spacing to match Figma's box model exactly — container padding 10px/8px, section gap 8px, and the pill row's redundant wrapper inset removed (pills now sit at the 8px edge, options/footer at 16px), and the footer's vertical padding removed (now 0/8px — spacing comes from the 8px section gap). Also fix the dark-mode option-selection background, which was `transparent` (invisible) — it's now `#323232` (light mode stays `#eef2ff`).
- Updated dependencies [06a0787]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.1

## 0.4.0

### Minor Changes

- 47cec6d: Make the headless integration path (custom inputs like a Tiptap/ProseMirror editor) work without internal workarounds:

  - **Arrow-key dropdown navigation no longer requires a `data-aia-input` attribute.** When the keyboard handler can't introspect the host element (any editor that isn't a `<textarea>`/`<input>` or the SDK's own contentEditable), it now falls back to the plain-text caret offset the consumer already reports via `handleCaretMove` / `handleCaretAfterInput` to decide whether the caret is at the end of the input. Previously Arrow Up/Down silently failed to enter the dropdown for unrecognized editors.
  - **`<AIAutocompleteDropdown>` now positions itself above/below via `optionsPosition`.** The hook's `dropdownProps` carries `optionsPosition` (default `"below"`), so headless consumers who spread `dropdownProps` get the same above/below placement — including the internal layout reversal (options nearest the input, footer flipped) — as the Tier 1 component, with no wrapper attribute and no hand-copied CSS.
  - **`<AIAutocompleteDropdown>` self-injects `appearance.css`.** Importing the dropdown now brings the design tokens, box-sizing reset, and `optionsPosition` rules with it, so a headless consumer rendering only the dropdown is styled correctly without also importing the Tier 1 component.

### Patch Changes

- fd3c003: Match the updated Figma pill states (Selected / First / Next / Last).

  Pills now decouple **selection** from **position**. The leading pill renders
  `Selected` (full opacity) only while a tappable dropdown option is highlighted;
  otherwise it takes its positional tier — `First` (0.7), then `Next` (0.4), then
  `Last` (0.2) for the rest. Tapping a pill now also highlights that pill's first
  option, so the tap is what makes the pill `Selected`:

  - **`auto`** — open with nothing highlighted ⇒ `First`; highlighting an option
    (keyboard, hover, or tapping the pill) ⇒ `Selected`.
  - **`manual`** — closed ⇒ `First`; tapping the pill opens the dropdown and
    highlights its first option ⇒ `Selected`.
  - **`hidden`** — always `First` (the dropdown never opens).

  Previously the leading pill was always full opacity regardless of state. This
  adds a new `First` tier (0.7) and a new `CoreDerivedState.isActivePillSelected`
  derived flag (exposed as the React `dropdownProps.activeSelected` and Angular
  `controller.isActivePillSelected$`), plus the highlight-on-tap behavior in
  `PillsController.setActivePill`. The React `Pill`/`PillList` Code Connect
  mappings were updated to the new Figma `State` variants (`Active → selected`,
  `First`, `Next`, `Last`).

- fd3c003: Rework keyboard navigation around the dropdown and surface contextual footer hints:

  - **Tab** now highlights options instead of selecting the first one. With nothing highlighted it lands on the first option; each subsequent press advances to the next (Shift+Tab retreats), wrapping at either end. A first Tab also opens a closed dropdown. **Enter** commits the highlighted option. This holds even while a placeholder is visible — Tab navigates the options rather than filling the placeholder text.
  - **Right arrow** at the end of the input (with no option highlighted) now removes the active pill and promotes the next pill to active, rather than reordering the pills. Skipping the last remaining pill clears it, which closes the dropdown; in `auto` mode it reopens on the next fetch.
  - **Closing the dropdown** now fades out the populated dropdown as a whole. Previously the pills/options were torn down the instant the underlying state emptied (e.g. skipping the last pill with →) while the always-present footer kept fading, flashing a footer-only "no options" box mid-transition. The last visible content is now retained for the fade.
  - **Dropdown footer** keyboard hint is now contextual with four states: `enter` "to proceed" (an option is highlighted — takes priority), `tab` "to skip" (the input is empty — with nothing typed there's nothing to select, so Tab skips the active pill, regardless of whether the user has tabbed yet), `→` "to skip" (text typed and the user has tabbed, with nothing highlighted), and `tab` "to select" (fresh, with text typed). It resets on `reset()`. When the dropdown renders above the input, the footer's divider now sits below the hint row (adjacent to the options) instead of above it.

  The vanilla package adds a new `getFooterHint` export (shared by the React and Angular footers) and a `hasTabbedToHighlight` field on the core state.

- Updated dependencies [47cec6d]
- Updated dependencies [fd3c003]
- Updated dependencies [fd3c003]
  - @magicx-eng/ai-autocomplete-vanilla@0.4.0

## 0.3.0

### Minor Changes

- 780c92f: Align the default appearance to the Figma design system:

  - **Input bar** now uses the themed solid surface — `--aia-surface` background + `--aia-border` border, `30px` radius (was a transparent fill with a `#9ea5b2` border and `23px` radius).
  - **Type scale** matches the design tokens: pills and options default to `18px` and the input's written text to `20px` (were all `19px`).
  - **Pill background** opacity is `30%` (was `25%`), matching the design's `rgba(189,189,189,0.3)`.
  - **Pills** are now flat capsules (removed the frosted-glass `box-shadow` + `backdrop-filter`), with no active-state treatment and no hover style — just the pointer cursor — matching the Figma components. (Pill sequence position is still conveyed by opacity.)

  All values remain `--aia-*` defaults, so consumer overrides continue to win.

- 780c92f: Default the dropdown surface to **solid** (matching the Figma design system) instead of frosted glass. New `--aia-surface` and `--aia-border` tokens drive the dropdown background + border, themed per light/dark mode (light: white / `#b0b0b0`; dark: black / `#505050`) and overridable by consumers. Opt back into the glass look by setting `data-aia-surface="glass"` on the dropdown element.

### Patch Changes

- 780c92f: Align dropdown padding with the updated Figma components. The dropdown now pads only vertically (`15px 0`) and each child insets its own `15px` horizontally (pill bar, footer, fallback skeleton), so the suggestion grid spans the full width and each option's highlight/border-streak animation reaches the dropdown edges while the text stays inset `15px`. Option padding becomes a symmetric `10px 15px` (was `10px 14px 10px 0`) and the footer badge becomes `2.5px 5.5px` (was `2px 5.5px`). Pills, footer, and divider keep the same visual inset.
- 780c92f: Move the suggestion grid's spacing from the grid `gap` onto each option (matching the Figma `SuggestionGrid`): the grid now has no gap and each `SuggestionItem` carries `padding: 10px 14px 10px 0` (row gap via vertical padding, column gap via right padding). Visual spacing is unchanged, but the option now owns the inter-item space so its border-streak animation fills the full cell.
- 780c92f: Extract the submit button into a dedicated component — `SubmitButton` (React/Angular) and a `createSubmitButton` helper (vanilla) — mirroring the Figma design system. The default submit button now dims (opacity 0.4) while disabled, matching the design's Disabled state. No public API change.
- 2e75f38: Rework keyboard navigation around the dropdown and surface contextual footer hints:

  - **Tab** now highlights options instead of selecting the first one. With nothing highlighted it lands on the first option; each subsequent press advances to the next (Shift+Tab retreats), wrapping at either end. A first Tab also opens a closed dropdown. **Enter** commits the highlighted option. This holds even while a placeholder is visible — Tab navigates the options rather than filling the placeholder text.
  - **Right arrow** at the end of the input (with no option highlighted) now removes the active pill and promotes the next pill to active, rather than reordering the pills. Skipping the last remaining pill clears it, which closes the dropdown; in `auto` mode it reopens on the next fetch.
  - **Dropdown footer** keyboard hint is now contextual with three states: `tab` "to select" (default), `→` "to skip" (after tabbing, when nothing is highlighted), and `enter` "to proceed" (an option is highlighted). It resets to "tab to select" on `reset()`. When the dropdown renders above the input, the footer's divider now sits below the hint row (adjacent to the options) instead of above it.

  The vanilla package adds a new `getFooterHint` export (shared by the React and Angular footers) and a `hasTabbedToHighlight` field on the core state.

- Updated dependencies [780c92f]
- Updated dependencies [780c92f]
- Updated dependencies [780c92f]
- Updated dependencies [780c92f]
- Updated dependencies [780c92f]
- Updated dependencies [2e75f38]
  - @magicx-eng/ai-autocomplete-vanilla@0.3.0

## 0.2.1

### Patch Changes

- 5228aba: Spacing fixes and angular fixes
- Updated dependencies [5228aba]
  - @magicx-eng/ai-autocomplete-vanilla@0.2.1

## 0.2.0

### Minor Changes

- 369177d: Up arrow compatible with dropdown above position

### Patch Changes

- Updated dependencies [369177d]
  - @magicx-eng/ai-autocomplete-vanilla@0.2.0

## 0.1.44

### Patch Changes

- 6391406: Monorepo restructure
- Updated dependencies [6391406]
  - @magicx-eng/ai-autocomplete-vanilla@0.1.20
