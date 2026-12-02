# ai-autocomplete-js

## Project Overview

A guided AI-powered autocomplete experience, shipped as **three** npm packages from a pnpm workspace:

- **`@magicx-eng/ai-autocomplete-vanilla`** — framework-agnostic core (TypeScript + DOM). Three tiers.
- **`@magicx-eng/ai-autocomplete-react`** — React wrapper that consumes the vanilla core's Tier 3 internally. Two tiers.
- **`@magicx-eng/ai-autocomplete-angular`** — Angular wrapper (15+) that consumes the vanilla core's Tier 3 internally. Two tiers. Pinned to TypeScript 4.9 (Angular 15's compiler requirement) — coexists with the workspace's TS 5.9 via pnpm's per-package `node_modules`.

### Vanilla — three tiers (selected via `renderMode`)

- **Tier 1: `renderMode: "full"`** — Vanilla owns input (with inline pills), dropdown, and all DOM. Drop-in to any element.
- **Tier 2: `renderMode: "dropdown"`** — Consumer owns the input element; vanilla renders the dropdown (and pills) only and exposes `handleTextChange` / `handleKeyDown` to wire the consumer's input into the core.
- **Tier 3: `renderMode: "headless"`** — No DOM at all. Vanilla exposes state, events, and actions; consumer renders everything. Used internally by the React package.

### React — two tiers

- **Tier 1: `<AIAutocomplete />`** — Full React component. Owns input (with inline pills), dropdown, and all state. Analogous to vanilla Tier 1.
- **Tier 2: `<AIAutocompleteDropdown />` + `useAIAutocomplete()`** — Consumer owns input and pill rendering; the library provides the dropdown component and a logic hook. Analogous to vanilla Tier 2.

There's no React Tier 3 — both React tiers already wrap vanilla's Tier 3 headless mode internally. If you need raw state in a React app, install `@magicx-eng/ai-autocomplete-vanilla` directly and instantiate it with `renderMode: "headless"`.

### Angular — two tiers

- **Tier 1: `<ai-autocomplete>`** — Full Angular component (standalone). Owns input (with inline pills), dropdown, and all state. Analogous to vanilla Tier 1.
- **Tier 2: `AIAutocompleteController` + `<ai-autocomplete-dropdown>` + `[aiaInput]`** — Consumer owns the `<textarea>` element; the library provides a headless logic class (RxJS observables + actions), the dropdown component, and an input-binder directive that also implements `ControlValueAccessor`. Analogous to vanilla Tier 2.

There's no Angular Tier 3 either — both Angular tiers wrap vanilla's headless mode. For raw state in an Angular app, install `@magicx-eng/ai-autocomplete-vanilla` directly.

The component communicates with a server endpoint to progressively build structured queries. Users see pills for unfilled suggestion parameters, and bold text for completed ones. The dropdown shows options for the active pill.

## Tech Stack

- **Language:** TypeScript 5.x (strict mode) for vanilla, React, and the workspace root; TypeScript 4.9 pinned per-package for Angular (see Architecture below)
- **Frameworks:** React 17+ (peer of React package only); Angular 15+ (peer of Angular package only)
- **Bundler:** tsup (ESM + CJS + `.d.ts`) for vanilla and React; ng-packagr (Angular Package Format / partial Ivy) for Angular
- **Package Manager:** pnpm workspaces
- **Testing:** Vitest + React Testing Library + MSW for vanilla/React; Jest + `jest-preset-angular@13` + Angular TestBed for the Angular package
- **Linting:** Biome (lint + format) — single config at the workspace root
- **Styling:** CSS Modules (`.module.css`) for the React layer; plain CSS for the vanilla bundle (`packages/vanilla/src/styles.css`, `appearance.css`, `layout/*.css`) — inlined at build time into `__MAGICX_AC_STYLES__` and auto-injected at runtime in non-headless modes.
- **Playgrounds:** three dev apps under `apps/` (not published) — two Vite-based (vanilla, React) and one Angular CLI-based (Angular).

## Workspace Layout

```
ai-autocomplete-js/                               # repo root (pnpm workspace)
├── pnpm-workspace.yaml                        # packages: ["packages/*", "apps/*"]
├── package.json                               # private workspace root; scripts run via `pnpm -r` / `pnpm --filter`
├── tsconfig.base.json                         # shared compiler options
├── tsconfig.json                              # project references (IDE-only)
├── biome.json                                 # one lint/format config for the whole repo
├── README.md                                  # user-facing: what it is, install, quick start
├── CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, LICENSE
├── lessons.md, CLAUDE.md
├── .github/dependabot.yml                     # weekly grouped updates; Angular 15 / TS 4.9 majors ignored
├── .github/ISSUE_TEMPLATE/                    # bug / feature forms; questions go to Discussions
├── .github/workflows/
│   ├── ci.yml                                 # pnpm -r lint typecheck test build
│   ├── public-safety.yml                      # keeps private names out (scripts/check-public-safety.mjs)
│   ├── release.yml                            # Changesets: version PR, then publish
│   ├── claude.yml                             # @claude mentions (repo members only)
│   └── claude-code-review.yml                 # Claude review on ready PRs (skipped for forks and Dependabot)
├── packages/
│   ├── vanilla/                               # @magicx-eng/ai-autocomplete-vanilla
│   │   ├── package.json                       # real manifest (no workspace deps)
│   │   ├── tsup.config.ts                     # bundles core + inlines CSS into __MAGICX_AC_STYLES__
│   │   ├── tsconfig.json, vitest.config.ts
│   │   ├── README.md                          # package README (published to npm)
│   │   ├── src/
│   │   │   ├── index.ts                       # public surface (class + types + helpers)
│   │   │   ├── AIAutocomplete.ts              # core class — orchestrator (~625 lines)
│   │   │   ├── state.ts                       # createStore + createDerivedStore (two-tier store)
│   │   │   ├── styleInjector.ts               # inject bundled CSS on first init (non-headless modes)
│   │   │   ├── styles.css                     # BEM class rules for vanilla-rendered DOM
│   │   │   ├── types.ts                       # CoreInputState + CoreDerivedState + CoreOptions
│   │   │   ├── shared-types.ts                # wire types (re-exported to consumers)
│   │   │   ├── appearance.css                 # light/dark tokens
│   │   │   ├── controllers/
│   │   │   │   ├── fetchController.ts         # debounced fetch, abort, race-suppression
│   │   │   │   ├── keyboardController.ts      # Arrow/Enter/Tab/Escape/Backspace handling
│   │   │   │   ├── optionSourceController.ts  # optionOverrides: ask on pill activation + on the fetch tick; server fallback on a miss
│   │   │   │   └── pillsController.ts         # pill reordering on tap
│   │   │   ├── derive/
│   │   │   │   ├── dropdown.ts                # pure computeDropdownVisibility(inputs, opts)
│   │   │   │   └── state.ts                   # pure deriveAll(inputs, opts) — the 5 derived fields
│   │   │   ├── dom/
│   │   │   │   ├── cursorUtils.ts             # plain-text caret ↔ DOM Range (contentEditable)
│   │   │   │   └── scrollCaretIntoView.ts     # scroll the editor's own box back to a scripted caret
│   │   │   ├── promotion/
│   │   │   │   └── promote.ts                 # unified tryPromoteExactMatch (fresh + edit modes)
│   │   │   ├── reEdit/
│   │   │   │   └── ReEditManager.ts           # re-edit lifecycle: start / exit / replaceRange
│   │   │   ├── render/
│   │   │   │   ├── highlightScroll.ts         # scrolls the options list to the option the keyboard highlights (shared by the React + Angular grids)
│   │   │   │   ├── reconcileList.ts           # keyed list diff used by renderPills + renderDropdown
│   │   │   │   ├── renderInput.ts             # Tier 1 DOM builder + event wiring
│   │   │   │   ├── renderDropdown.ts          # dropdown DOM (pills + options grid + skeletons)
│   │   │   │   ├── renderDropdownOnly.ts      # Tier 2 adapter (consumer owns input)
│   │   │   │   ├── renderEditable.ts          # bold-text segment renderer for the contentEditable
│   │   │   │   └── renderPills.ts             # pill row diff
│   │   │   ├── selection/
│   │   │   │   └── SelectionFlow.ts           # pure computeSelectionPatch (non-edit option select)
│   │   │   ├── util/
│   │   │   │   ├── Emitter.ts                 # multi-listener typed event emitter
│   │   │   │   └── TimerScheduler.ts          # keyed timer registry (single clearAll() on destroy)
│   │   │   ├── layout/                        # CSS-only here (Stack.css, Cluster.css, Grid.css); inlined into the bundle
│   │   │   └── utils/                         # framework-agnostic helpers, also re-exported from index.ts
│   │   │       ├── api.ts                     # fetch wrapper — auth, token refresh, request shape
│   │   │       ├── auth.ts                    # auth header construction (re-exports the default URLs)
│   │   │       ├── endpoints.ts               # the ONLY home of default hosts/paths and URLs derived from `endpoint`; every endpoint overridable via apiConfig
│   │   │       ├── buildQuery.ts              # constructs raw_query with {{PLACEHOLDER}} tokens
│   │   │       ├── filtering.ts               # filterOptions, findExactMatch, effectiveFilterBase
│   │   │       ├── modeController.ts          # light/dark mode toggle
│   │   │       ├── overrides.ts               # applyOptionOverrides (pure) — strips server options for overridden types
│   │   │       ├── segments.ts                # deriveSegments, reconcileParams (pure)
│   │   │       ├── telemetry.ts               # telemetry sender
│   │   │       └── tokenManager.ts            # access-token lifecycle
│   │   └── tests/                             # Vitest specs (mirror src/ structure)
│   │
│   ├── react/                                 # @magicx-eng/ai-autocomplete-react
│   │   ├── package.json                       # depends on vanilla via "workspace:*"
│   │   ├── tsup.config.ts                     # bundles React shell; vanilla is external
│   │   ├── tsconfig.json, vitest.config.ts
│   │   ├── README.md                          # package README (published to npm)
│   │   ├── src/
│   │   │   ├── index.ts                       # public barrel for the React package
│   │   │   ├── AIAutocomplete.tsx             # Tier 1 React component (forwardRef + imperative handle)
│   │   │   ├── AIAutocomplete.module.css      # scoped styles for Tier 1
│   │   │   ├── AIAutocompleteDropdown.tsx     # Tier 2 presentation component
│   │   │   ├── AIAutocompleteDropdown.module.css
│   │   │   ├── appearance.css                 # imported by AIAutocomplete.tsx (auto-injected via tsup plain-css plugin)
│   │   │   ├── types.ts                       # React-only types; re-exports wire types from vanilla
│   │   │   ├── css.d.ts                       # CSS module type declarations
│   │   │   ├── components/                    # PillList, SuggestionGrid, SuggestionItem (+ .module.css)
│   │   │   ├── hooks/                         # useAIAutocomplete, useContentEditableEditor
│   │   │   └── layout/                        # Stack/Cluster/Grid (React components + their CSS)
│   │   └── tests/                             # Vitest + RTL specs (+ tests/mocks for MSW)
│   │
│   └── angular/                               # @magicx-eng/ai-autocomplete-angular
│       ├── package.json                       # depends on vanilla via "workspace:*"; pins TS 4.9 locally
│       ├── ng-package.json                    # ng-packagr config (Angular Package Format)
│       ├── tsconfig.lib.json, tsconfig.spec.json
│       ├── jest.config.js                     # Jest + jest-preset-angular@13
│       ├── README.md                          # published to npm
│       ├── CONTRIBUTING.md                    # TS 4.9 constraints; cross-package TS isolation
│       ├── src/
│       │   ├── public-api.ts                  # barrel — only public exports
│       │   ├── test-setup.ts                  # jest-preset-angular bootstrap + jsdom polyfills
│       │   └── lib/
│       │       ├── ai-autocomplete/           # Tier 1 <ai-autocomplete> component (public)
│       │       ├── ai-autocomplete-dropdown/  # Tier 2 <ai-autocomplete-dropdown> component (public)
│       │       ├── controller/                # AIAutocompleteController class + observables factory (public)
│       │       ├── input/                     # [aiaInput] directive + ControlValueAccessor (public)
│       │       ├── ai-autocomplete.module.ts  # Convenience NgModule re-exporting all standalone pieces
│       │       ├── shared/                    # types.ts, tokens.ts, style-injector.ts
│       │       └── internal/                  # pill-list, suggestion-grid, suggestion-item, editor-host (not exported)
│       └── tests/                             # Jest specs mirror src/lib/ (controller, input, dropdown, Tier 1, internal/, keyboard nav, mocks)
│
└── apps/                                      # not published
    ├── playground-react/                      # Vite dev app for the React package
    ├── playground-vanilla/                    # Vite dev app for the vanilla package
    └── playground-angular/                    # Angular CLI dev app for the Angular package
```

## Architecture

The vanilla core is a three-layer composition; both framework wrappers are thin shells on top.

1. **State** (`packages/vanilla/src/state.ts`) — `createStore<CoreInputState>` holds raw inputs. `createDerivedStore` wraps it with a lazily-memoized derived layer; `get()` returns `{ ...inputs, ...derive(inputs) }` on demand. No re-entrancy, no recompute subscriber.
2. **Logic** (`packages/vanilla/src/{controllers,reEdit,selection,promotion}/`) — controllers (`FetchController`, `KeyboardController`, `PillsController`, `OptionSourceController`) own their own concerns. `ReEditManager` owns the re-edit lifecycle. Pure modules (`SelectionFlow`, `promote`, `derive/*`) compute patches and derived state with no DOM access.
3. **Render** (`packages/vanilla/src/render/`) — direct DOM construction + a shared keyed-list diff (`reconcileList`). Vanilla Tier 1 (`buildDOM`) and Tier 2 (`buildDropdownOnly`) live here.
4. **Orchestration** (`packages/vanilla/src/AIAutocomplete.ts`) — wires the layers together, owns the store + emitter + timer scheduler + controllers + ReEditManager, and exposes the public API.

The React layer:

- **`useAIAutocomplete`** (`packages/react/src/hooks/useAIAutocomplete.ts`) — creates a `CoreAIAutocomplete` (imported from `@magicx-eng/ai-autocomplete-vanilla`) in `"headless"` mode, subscribes to its state, and exposes a single stable `actions` object. Returns flat `inputProps`/`dropdownProps` for spread-into-element use.
- **`<AIAutocomplete>`** (`packages/react/src/AIAutocomplete.tsx`) — Tier 1 React component. Owns the contentEditable lifecycle (caret, IME, paste, plaintext-only detection, `selectionchange`) and renders the editor + pills + dropdown via `useAIAutocomplete`.
- **`<AIAutocompleteDropdown>`** + component subtree — presentational, used by both tiers.

The Angular layer (analogous shape):

- **`AIAutocompleteController`** (`packages/angular/src/lib/controller/`) — plain TS class. Creates a `CoreAIAutocomplete` in `"headless"` mode, bridges the core's `subscribe(state)` to a `BehaviorSubject<CoreState>`, and exposes 16 per-field observables (`text$`, `completedParams$`, …) plus composite `state$` and `dropdown$`. Action methods are thin pass-throughs to the core. Consumer owns the lifecycle and must call `destroy()` in `ngOnDestroy`.
- **`<ai-autocomplete>`** (`packages/angular/src/lib/ai-autocomplete/`) — Tier 1 standalone component. Owns the contentEditable lifecycle via the internal `aiaEditorHost` directive, mirrors `<AIAutocomplete>` feature-for-feature, implements `ControlValueAccessor` for Reactive Forms, exposes imperative `focus`/`blur`/`reset`/`setMode` methods.
- **`<ai-autocomplete-dropdown>`** + internal building blocks (`PillList`, `SuggestionGrid`, `SuggestionItem`) — presentational, used by both tiers.
- **`[aiaInput]`** (`packages/angular/src/lib/input/`) — Tier 2 input binder. Wires a consumer-owned `<textarea>`/`<input>` to the controller; also implements `ControlValueAccessor`.

Both React and Angular import vanilla via the workspace dep (`"@magicx-eng/ai-autocomplete-vanilla": "workspace:*"`). At publish time pnpm rewrites that to the exact vanilla version, so npm consumers get a concrete pin.

The Angular package is the only one in the workspace pinned to TypeScript 4.9 (Angular 15's compiler refuses TS 5.x). pnpm's per-package `node_modules` isolation makes that coexist with the workspace's TS 5.9. The constraint and its design rationale are documented in `packages/angular/CONTRIBUTING.md`.

## Key Domain Concepts

- **Pills** — inline chips in the input representing unfilled suggestion parameters (e.g. `[type]`, `[goal]`). NOT completed values.
- **Completed params** — rendered as **bold text** in the input. Previously were pills that got filled.
- **Active pill** — the pill currently being filled. Always at index 0 (array is reordered on tap). Dropdown shows options for this pill.
- **`CompletedParam`** — wire type sent to the server. Only `placeholder`, `parameter`, `text`, `kind`. Requests carry `meta.schema_version` (`SCHEMA_VERSION`, "1.0"), and the server answers in that format: `parameter` names a parameter everywhere (`input`, `suggestions`, every option, `completed_params`, `identified_params` as `{ parameter, text }`, `recently_suggested`, catalog filters), and `suggestions[].type` is the parameter's value type (`{ kind, date_format?, separator?, unit? }`). A pick commits `answeredParameter(option, suggestion.parameter)` — the option's own parameter, else its suggestion's.
- **`CompletedParamState`** — extends `CompletedParam` with `id` (stable UUID), `suggestionParameter`, `suggestionValueType` (the source suggestion's `type`, so re-edit re-opens the same picker), `suggestionPlaceholder`, `options`. The `api.ts` layer strips these before sending. The `id` field enables identity-based matching to avoid indexOf collisions when multiple params have the same text.
- **Values waiting for confirmation** — an `input` token with `source: "identified"` and `state: "need_confirmation"` is a value the user may still be typing (for example "San" on the way to "San Francisco"). It gets no pill and is not echoed as `identified_params`. `prepareSubmit()` (and every submit path through it) adds it to `identifiedParams` when the text has not changed since the response. Any edit drops it until the next response.
- **Skipped params** — pills the user dismissed with <kbd>→</kbd> or the dropdown pill bar's trailing "skip" button (both route through the core's `skipActivePill()`; hide the button with `showSkipButton: false`). Held in their own state array (`skippedParams`) because they have no text in the input, and folded into the wire `completed_params` array as `{ placeholder: "", parameter, text: "skipped", kind: null }` by `withSkippedParams` — on every request (`api.ts`) and on every submit result (`buildSubmitResult`, which every submit path in all three packages goes through). They last until the input is back at the starting state (`isAtStartingState`: nothing picked, at most the lead-in typed): moving into it from a search forgets them, while a skip made at the starting state is kept.

- **Product strip** — the horizontal row of product cards below the dropdown's options. Its default source is the `/suggest` response itself: `custom_fields.items.matched` is mapped onto `Product[]` by `productsFromCustomFields` (`utils/matchedItems.ts`: the item's own `item_url` when the catalog named one and it is an http(s) or root-relative address, else `/products/{handle}` as a relative `url`, else no `url`) and written into `products` **inside the fetch controller's final `store.set`**, in the same notification as the response's suggestions (`FetchControllerCallbacks.productsForResponse` → `ProductsController.forResponse`). A consumer `products` config (`fetch` + `transform`) takes the strip over — the server's items are then not rendered, and the search rides the suggest request's own debounce, signal and version counter (`onRequest` → `ProductsController.run`). `showProducts: false` empties the strip and suppresses both sources. `ProductsController.resync()` re-derives the strip when `update()` changes its source. `mapProducts` maps server cards inside `ProductsController.forResponse` (never a custom integration's), and `refreshProducts()` maps stored items again without a request. Price-only changes keep the card element (`renderProductStrip` updates the price in place and clicks read the latest product), while other field changes rebuild it. `productsLayout: "list"` stacks the same cards as full-width rows: a `data-aia-products-layout` attribute on the strip's section, with the list rules appended after the row rules in every copy of the strip stylesheet (the parity test finds each base rule by first occurrence, and the list selectors contain the base selectors).
- **Fitted dropdown (`data-aia-fit`)** — when the open panel would run past the visible viewport (a phone's keyboard — measured on `window.visualViewport`, which is all the keyboard shrinks — or a short window), `attachViewportFit` (`render/viewportFit.ts`, shared by all three packages like the scroll arrow: vanilla's `renderDropdown`, React's `useViewportFit`, Angular's `syncViewportFit`) sets `data-aia-fit` and caps the panel at the space left (`--aia-dropdown-fit-height`, floor 160px). The fit block at the end of each appearance copy then makes the section stack the single scroll box and lifts the grid's row cap, so options, product strip and footer scroll together. A fitted panel goes back to the normal layout as soon as that layout fits again (a window grown or zoomed out, the keyboard closed, a shorter question): the two are not interchangeable, since fitting lifts the grid's row cap and a long list then pushes the strip below the fold. The normal height is read by dropping the attribute for one synchronous read (the stack's scroll restored) and cached per content (question, fitted content height, width), so scroll and resize frames only compare it with the space. Each opening decides afresh. `viewportFitStyles.test.ts` pins the four copies.
- **Held-open dropdown (`dropdownHeld`)** — on a touch-primary device (`(hover: none) and (pointer: coarse)`) the open panel survives the blur that dismissing the keyboard causes, and the next tap outside the widget closes it. `HoldOpenController` (`controllers/holdOpenController.ts`, in the core, so all three packages inherit it) latches `dropdownHeld` while the panel is open and focused, *before* the blur, and the derived focus gate reads `isFocused || dropdownHeld` — a subscriber reacting to the blur would close the panel for a frame. A press outside on a control (link, button, field — a theme's drawer-close button) drops the latch at `pointerdown`, so that blur closes the panel as before; if no blur follows within 150ms (a Tier 2 consumer's own input, an iOS button tap) it re-latches. While held, a document-level capture listener releases on the next outside tap (`pointerup` after an outside `pointerdown`, not cancelled into a scroll), after 150ms and only if the field wasn't re-focused. "Inside" is `[data-aia-dropdown]`, `[data-aia-input-wrapper]`, the mount element or its shadow host. `reset()` preserves the hold, like `isFocused`.
- **Focus after a pick (`focusInputOnSelect`, `settlePickFocus`)** — `focusInputOnSelect` is `"auto"` (default: a pick focuses the field where the pointer hovers, not on a touch-primary device), `"always"` or `"never"`; `focusesInputOnSelect(mode)` (`dom/pickFocus.ts`) resolves it, and the core exposes the resolved value as `focusesInputOnSelect()` for wrappers. Where a pick does not focus, a tapped pick on a touch-primary device puts the keyboard away: every public pick route (`selectOption`, `skipActivePill`, `commitMultiSelect`) runs through the core's `pick()`, which at the end of the outermost pick blurs the focused field (`releaseKeyboardAfterPick`: only while the store counts the widget as focused, so it is the widget's own field in every tier, a Tier 2 host's input included) after `HoldOpenController.holdThroughBlur()` has latched the panel, ahead of the blur. A pick made inside a keystroke (`typed()`: Enter on an option, a space that picks a place, → to skip) is exempt and keeps focus. The core also reads the event being dispatched, from a capture listener on the document (`onDocumentInput`): any `keydown`, and a click with `detail === 0` (Enter or Space on a row or button, assistive activation with no pointer), mark a pick made during that dispatch as a keyboard pick, on every route and in every package, a host's own key handler included; an event whose dispatch is over (`eventPhase === 0`) says nothing, so no timer is involved. `{ fromKeyboard: true }` on `selectOption` (`SelectOptionOptions`) is the explicit form for a pick made later than its key press. In tests, a tap is a click with `detail: 1`; `el.click()` and a bare `fireEvent.click` have `detail === 0` and read as keyboard. `isTouchPrimary()` (`dom/pickFocus.ts`, guarded: no `matchMedia` or a throwing one is "not touch"; the `MediaQueryList` is created once per `window.matchMedia` identity and its live `matches` read) is the single source for touch-primary; `HoldOpenController` asks it too rather than holding its own `MediaQueryList`. `"never"` on a non-touch device blurs nothing (there is no keyboard, and no latch to keep the panel). The three Tier 1 editors then settle focus through one helper, `settlePickFocus(input, offset, refocus)` (vanilla `renderInput`, React `useContentEditableEditor`, Angular `aiaEditorHost`): with `refocus`, or when the editor or the location field still holds DOM focus, focus and caret after the chip; otherwise the editor is left alone and no caret is placed (a selection set in a contentEditable focuses it in Chrome), and a caret left inside it is removed, because the rebuild would collapse it to the front and `selectionchange` would report caret 0, closing the panel. The core's own caret parks for a pick (re-edit pick, identified date) go through `schedulePickCursor`, which in headless mode does not call `setCursor` unless the store still says focused; Angular's `[aiaInput]` skips its `focus()` and `setSelectionRange` the same way; `setActivePill` leaves the field alone when the panel is open without focus. The wrapper click (`focusEditorFromTap`) puts the caret at the end when the editor held none (touch only). `pick()` also wraps `HoldOpenController.through`, so the latch survives the moment a pick leaves the panel empty before its request starts loading (nothing re-latches an unfocused field). Where this meets the submit wait and `startingState: false`: a submit is not a pick (`runSubmit` never goes through `pick()`, so Enter, the submit button and See all results never blur the field); a pick made while a submit waits for its answer ends the wait because it changes the query (`syncAnswerWait`), and the blur that follows writes only `isFocused`, which `answerKeyOf` does not read, so it is never taken for the shopper moving on; with `startingState: false`, emptying the input closes the panel and the hold drops with it (`through()` only keeps the latch inside a pick, and removing a chip is not one).
- **Catalog report (`customFields`)** — the optional `custom_fields` block on a `/suggest` response (`CustomFieldsReport`: `applied_filters`, `dropped_filters`, `items { total, matched }`), stored wholesale per response as `customFields` and `null` when the response carried none. Absence is "no catalog was read", not an empty catalog. It also rides on `AutocompleteResult` as `custom_fields` (omitted, not null, when absent — mirroring the wire), via `buildSubmitResult`'s `customFields` extra.
- **Whether the report answers the query** — the fetch controller records the query each stored answer was asked for (`answerKey`: raw query, completed params, skipped params) and forgets it for a traditional autocomplete answer, which reads the open word only. `FetchController.answersState(state)` compares it with the state's own key, and requires the block in state to be the one that answer carried; `reset()` calls `forgetAnswer()`, so the same words typed in the next session are a new query. The controller's key (`requestKey`) adds the language, currency and additional context to the query's; `identified_params` and `recently_suggested` are left out because each response replaces them, so no answer would ever match. A result whose block does not answer its query carries `custom_fields_stale: true` (`buildSubmitResult`'s `customFieldsStale` extra). With `awaitAnswerOnSubmit`, every SDK-run submit goes through the orchestrator's `runSubmit` → `withSubmitAnswer`: it ends the typed word, and when the stored answer is not the query's it waits for `FetchController.answerCurrent()` (the request on the wire for that key, else a `fullAnswer` request sent at once, which omits `accepts_traditional_autocomplete`), bounded by `submitAnswerTimeoutMs`; a timeout or failed request submits with no `custom_fields` key. The wait sets `isSubmitting`, is cancelled by a change to the query's `answerKeyOf` (content, not array identity) that is not the SDK's own (`settlingSubmit`, `isCommitting()`), by `answerHold` (a press or key elsewhere), `selectProduct`, `endSubmitProgress()`, `reset()` and `destroy()`. `awaitSubmitResult()` is the same wait for a consumer's own button; React's and Angular's Tier 1 buttons use it, and both wrappers take the report (and its mark) from the core's result instead of from state.

## API Call Triggers

1. **On mount** — empty request to get initial suggestions. With `productId` set, an empty request (no text, completed, skipped or identified params — mount, clearing the input, `reset()`) is a credential-free `GET …/starting-state/{productId}` beside the suggestion endpoint (or under `apiConfig.startingStateEndpoint`) instead (followed by the resolved language's primary subtag, lowercased, as in `…/starting-state/{productId}/es` for `es-MX`. `zh-TW`, `zh-Hant`, `zh-HK`, `zh-MO` and `zh-Hant-*` give `…/zh-TW`, matched case-insensitively with `_` read as `-`. Only the second subtag decides the Chinese path, with a script taking priority over the region, so `zh-Hans-HK` and other Chinese tags read `/zh`. See `utils/startingState.ts`); a failed or malformed answer falls back to the `/suggest` request in the same tick. With `startingState: false` none of this is requested: `FetchController.doFetch` stands down for an empty query with no completed params (mount, clearing, `reset()`, spaces alone), dropping any request in flight and clearing the last answer in the same store update and forgetting which query it answered (`standDown`, which calls `forgetAnswer()`, so the same words typed again are asked again), the derive layer keeps `isDropdownOpen` and `dropdownLoading` false while `isAtStartingState` holds (reading an IME's composing text as typed), and an answer's `placeholder` suggestion is dropped, so there is no lead-in to show or type through.
2. **On option selection** — immediate, no debounce. A `date-range` tap is not always a selection: the first of its two taps only records the start (nothing is committed, nothing is sent), and the second commits the span and fires like any other answer. A tap on a day before `dateFloor` (the known start of the range whose end a single-date question asks) is not a selection either: `applyOption` returns before any commit, and nothing is sent. A `multi_select` row toggle (a tap on or just past the row's checkbox, or keyboard and assistive activation) only changes the draft and sends nothing. A tap anywhere else on the row (`selectOption(option, { commit: true })`) picks that option if needed and commits it with every earlier pick in one undebounced request. Done (Enter or the Done button) commits every picked value in one undebounced request. Done with no picks, or typed text that matches no option, uses the skip flow (unmatched text first commits any picks). A re-opened `multi_select` chip follows the same rules: a toggle sends nothing, and Done (or a tap on a row's text) replaces the chip in one undebounced request. Done there with every value unticked is not a selection: it removes the chip as its "×" does and sends nothing at once. A tap on the **All** row (`allOption`) is not a selection either: it skips the question through `skipActivePill()`, so it fetches as a skip does (below).
3. **On typing** — debounced 100ms AND >= 2 new characters added to `raw_query` since last request. A slower tick (300ms) fetches on any change of `raw_query`, so a same-length replacement (paste, select-all) still reaches the server. While the typed text filters the active pill's options and matches none exactly, both ticks wait. While a multi_select question is open and the typed phrase matches at least one option, both ticks wait, and an exact match does not commit the option (the user commits with Done). If a product strip is showing, the 300ms tick bypasses this wait so the strip follows the typed phrase. When the latest response carried `meta.traditional_autocomplete: true` (the server completes a typed word; also on the starting-state answer), that filter matches by word start, as the server does, so a fragment inside a word ("a" in "Medium Heat") does not hold the request back. When the latest response carried `meta.phrase_exact_match: true`, that exact-match check (`findTypedExactMatch`) also compares the phrase from the start of the word the response cut, so "Pantalones de mujer" typed past a response for "Pantalones" opens the gate. That wait never applies to an traditional autocomplete suggestion (`type.kind: "traditional_autocomplete"`, options completing the word being typed; `isTraditionalAutocompleteSuggestion`): the next response refreshes its options, so typing over it fetches on the normal ticks.
4. **Never while an `optionOverrides` entry owns the active pill.** The consumer's function is asked on the same debounce tick instead (`OptionSourceController.tick`, called from the scheduler's `attemptFetch`). The server is asked as a **fallback** when the override answers empty for a non-empty phrase — once per phrase, through the scheduler's own gates with the length-delta rule relaxed to "raw query differs" (`attemptNow`) — and again on selection/skip as usual. An empty answer for `""` never triggers a request.
5. **On typing in the location search field, or in the main input while that field is showing** (a `location` pill that came with no options) — a separate request to `…/locations/autocomplete` beside the suggestion endpoint (or to `apiConfig.locationEndpoint`), never `/suggest`. While the field is on screen (`activeFormatType === "location"` and `isDropdownOpen`; never for a closed panel such as `dropdownTrigger: "manual"` before a tap) and not focused, each change of the main input's text, and the field coming on screen after the text was typed, puts the place-name end of the text after the last chip, and after any span the server recognized as a parameter other than the one being asked ("27th" in "on the 27th"; a span recognized as the asked location is the place itself and stays; `typedLocationQuery`), counting a span held for its word end under `commitOnWordEnd` and one still waiting for confirmation, which are another question's answer from the moment they are recognized (`segmentsWithPending`; admitting them re-runs the mirror, so a search already showing those words is cleared), into the field (`locationQueryFromTyped`: the last word; two when the word before starts a place name or the last ends one; three when a start word and an end word frame the last two; leading joining words are dropped, so "dropping off in" searches nothing) and searches it like typed field text (`subscribeLocationMirror`). A re-edit's phrase goes in uncut. A result shorter than `LOCATION_MIN_QUERY` leaves the field as it is, except when the place words were deleted (the phrase is blank, or the place-name end is empty and the text shrank) and the field still holds the search the input put there (`locationMirrored`): that search is cleared with them through `setLocationQuery("")`, which also aborts a pending location request and empties the places. A search typed in the field stays either way. It reads the text, not `optionQuery`, because a `/suggest` response mid-word resets `optionQuery` to "". Debounced 250ms (`LOCATION_DEBOUNCE_MS`) and only for a phrase of at least 2 characters (`LOCATION_MIN_QUERY`); each new phrase clears the pending timer and aborts the search in flight, and only the answer for the phrase still in the field may land. Called directly, with no signal needed from `/suggest`. Never sent when the consumer set `locationSearch: false`, or when an `optionOverrides` entry owns the parameter, or once the route has answered 404 (a server without it; the instance stops asking and the field takes typed text). Any other failure fails that search only. Committing a place (or the typed text) is an ordinary answer and fetches `/suggest` like any other selection, and so is a space typed right after words that exactly name the top place once its search has answered (see Option Selection Behavior).
6. **While an IME composes a syllable** (Tier 1 editors in all three packages): the editor calls `handleCompositionText(visibleText)` instead of `handleTextChange`. `FetchController.previewComposition` sends the visible text on the 100ms debounce with the current completed params. The answer is applied only when it carries a traditional autocomplete suggestion (suggestions and `traditionalAutocomplete` only). `text`, `lastRawQuery`, params, products, `result`/telemetry stay untouched, and any other answer is ignored. A newer preview aborts an older one, and any committed request aborts the preview and makes it stale through `fetchVersion`. At compositionend `handleChange` calls `endPreview`, which forces the next debounce tick to fetch past every gate, so the screen ends on the committed answer even when the committed text did not change. No preview during a re-edit. While composing, the core also stores the visible text as `composing` (`{ text, over }`, `over` being the committed `text` it sits on), and the traditional autocomplete rows match their bold part against it (`completionMatchedText`), so composing 녀 after 청 bolds "청년". `handleChange` clears it, and the derive ignores it once `text` moves off `over` (a pick, `setValue`). Vanilla Tier 1's caret restore skips while `data-aia-composing` is set: the editor then shows text `state.text` does not hold, and moving the caret would break the composition.
7. **On submit, when the stored answer is not the submitted query's** — only with `awaitAnswerOnSubmit` on (Enter, the submit button, See all results) or through `awaitSubmitResult()`; with the option off a submit sends nothing. `FetchController.answerCurrent()` waits for the request already on the wire for the same key, else clears the debounce timers, consumes `skipNextFetch` and sends a `fullAnswer` `/suggest` at once, past the scheduler's gates (the request omits `accepts_traditional_autocomplete`, so the answer is never completions). It is an ordinary committed request: it bumps the fetch version, writes the store and emits `result`. The orchestrator asks again while the answer is not the query's (a reused request answered with completions, or an answer that changed the query), at most `SUBMIT_ANSWER_ROUNDS` (4) requests per submit and within `submitAnswerTimeoutMs`; the request is not aborted when the wait times out or is cancelled. Nothing is sent when `answersState` already holds, which includes an answer that itself promoted the typed exact match (recorded under the promoted key while the text is the request's). With `startingState: false` a typed query's full-answer request goes out as usual, and an empty input (`FetchController.asksNothing`) has no answer to get: `withSubmitAnswer` submits at once without `custom_fields` and without marking `isSubmitting`, and `answerCurrent()` resolves `"unasked"`, which ends `pursueSubmitAnswer` like a failure.

Client-side filtering happens instantly on every keystroke (substring, case-insensitive; by word start while `meta.traditional_autocomplete` is on), except over an traditional autocomplete suggestion, whose options stay unfiltered until the next response replaces them. If 0 options remain, hide dropdown. If 1 remains and user presses Enter/Tab, auto-select it.

### Option Selection Behavior

Selecting an option fires a `/suggest` request immediately (undebounced) on **every** answered suggestion — not only once the cached pills run out. The next suggestions therefore come back from a request that already carries the answer just given. The request is issued directly by `selectOption` rather than by the typing scheduler, whose raw-query length gate a selection can't be relied on to clear (`buildQuery` swaps the option's text for a `{{TYPE_N}}` token).

While that request is in flight the dropdown holds a loading state and its options are non-interactive, so an answer is always given against server-conditioned suggestions. The skeleton it draws mirrors the options that were on screen when the user answered (`skeletonOptions`, set by both selection paths and display-only — the active suggestion is the next cached pill as before), and those rows fade out over 160ms with their text intact — no grey bars, no shimmer. With nothing cached, the fallback bars and placeholder pills are hidden but keep their space, so the box doesn't jump; the disabled skip button fades out with the rows and back in with the new options. The fade stops at `opacity: 0.01`, not 0, because iOS cancels a tap on an element leaving exactly 0. Every renderer reads the core's derived `dropdownLoading` / `dropdownOptions` / `dropdownSuggestion` for this rather than computing its own loading flag. `dropdownSuggestion` is the question the mirrored rows came from; the renderers key rows by question, so it holds the skeleton rows mounted from the pick through the fade-out. Following the active pill instead remounts them as the response lands, which replays their entrance and flashes the old option text. The pill bar follows the same question: while the mirror is drawn, every renderer builds its pills with `dropdownPillsFor` (`derive/dropdownPills.ts`), which keeps the answered question in front of the pills still waiting, so its label fades out in place and the panel's crossfade (keyed on the leading pill's text) runs once, when the response's content lands. Jumping to the next cached pill at loading start crossfaded that pill's name in over the fading rows. That crossfade also cancels the entrance fade of each live pill it dissolves in (`dropEntranceFades` in `panelMorph.ts`): Chrome dropped a label still running its own opacity animation when the dissolve around it ended. When the request settles, the core keeps the faded rows mounted for whatever is left of the 160ms fade (`SKELETON_FADE_MS`, timed from when the mirrored rows went on screen) before the response's options replace them, so a fast response never swaps out half-faded text and a slow one swaps at once; a response that beats the press window releases the mirror at once. `skeletonExiting` (derived, so it switches on in the same state update that ends loading) still stamps `data-aia-skeleton-exiting` on the dropdown, but no SDK stylesheet reads it — it stays as a consumer hook. A date pill that becomes active in that window (the server suggested it after the pill just answered) shows the (hidden, space-holding) fallback bars rather than a live calendar — every dropdown renderer (vanilla `renderDropdown`, React `<AIAutocompleteDropdown>`, Angular `<ai-autocomplete-dropdown>`) gates the calendar on its `isLoading`, since a month of day cells has no skeleton form and a calendar over loading pills would take an answer the response is about to invalidate.

For the ~170ms of the press animation after an answer (`inSelectionAnimation`) the answered pill's options are still on screen; the built-in option grid and datepicker take no tap in that window (the `interactive` flag on `renderSuggestionGrid` / `renderDateGrid`, from `skipDisabled`), so a fast double-tap cannot record two params for one pill. A multi-select answer skips that window: its question is consumed in the same patch, so the checkbox list and Done fade out at once under the loading flag, which also blocks their taps. The core's `selectOption` itself still accepts a programmatic second answer; the guard is the view's, like the skip button's `disabled`.

The press is a held look, not a timed flash. The picked row keeps its pressed background shade and its siblings stay dimmed until the next question's options replace them (vanilla `pressRow` / `releasePress` in `renderSuggestionGrid.ts`, released when a new group arrives and re-applied to a row rebuilt while loading). A 2s safety release (`PRESS_HOLD_MS`) clears a press nothing replaced, and also clears the press baked into the stored panel copy (`clearPanelMorphPressLook`); a new group's release leaves that copy alone, since it is the pressed list fading out. When the panel glides, `panelMorph` bakes the press look into the ghost copy (`bakePressLook`) and refreshes a reused snapshot while a press is live, so the dissolve never flashes the unpressed rows. A multi_select checkbox tick animates only its checkbox, never the row press. React and Angular ignore a repeat pick of a row within 170ms (`REPEAT_PICK_MS` in their `SuggestionItem`).

Re-editing a completed param (tapping the bold text and picking a different option) fetches the same way once the replacement is committed — changing an answer is answering, and everything suggested after that param came from requests that carried the value just replaced. The request goes out *after* the pick, never during it: the re-edit dropdown shows that param's own cached options, and a response mid-interaction would swap them under the user.

A **date range** is answered in two taps of the same calendar and commits once, so it fetches once. The first tap writes `dateRangeStart` and returns before every commit path in `selectOption`; the second builds the synthetic option `buildRangeOption` returns and re-enters `selectOption`, which then behaves exactly as a single date does — same commit paths, same undebounced request. Half a pick is not an answer, so there is nothing to condition the next suggestion on until the span is whole.

A single-date question can ask the **end of a range already started**: an identified span of the same parameter has type `date_range` and carries a start (`isoDate`) and no end. The derived `dateFloor` then holds that start. The calendar opens on its month and marks it, days before it are dimmed, and `applyOption` refuses a pick of one before every commit path, so it commits nothing and fires no request. This differs from a day gone by, which is dimmed and stays pickable. The floor day itself and every later day answer like any other date.

A `multi_select` row toggle changes only the draft. A pointer tap toggles when it lands between the row's leading edge and 10px past the checkbox (at least 44px wide, mirrored in RTL; `isMultiSelectToggleTap`); keyboard and assistive activation (`event.detail === 0`) always toggle. A tap anywhere else on the row answers: it picks that option if it is not already picked, then commits like Done. Done commits all picks together through the normal selection flow in one undebounced request. The input shows one joined chip, with one `completed_params` entry per value using the same parameter. The `raw_query` joins one token per value in plain words (`{{P_1}} and {{P_2}}`). Done with no picks, or unmatched typed text, uses the skip flow. Unmatched text first commits any picks.

A `multi_select` chip re-opens like any other completed param (a tap, or ArrowLeft at its trailing edge; any of its values names it). `ReEditManager.start` holds the edit on the group's first param, spans every member, and seeds `multiSelectDraft` with the chip's values, so the checkbox list opens with them ticked. Toggles change only the draft. Done, or a tap on a row's text, commits through `ReEditManager.selectMultiple`, not the normal selection flow: the chip's span becomes the newly joined values, one param per value under a fresh group, and one undebounced request goes out after the commit, as for any re-edit. Done with every value unticked removes the chip (`removeParam`) and fires no request of its own. Leaving the edit drops the draft and keeps the answer. Typing over the chip removes every member and filters the checkbox list; an exact match does not commit, and words that match no option stay as plain text and close the edit.

A **location** pill without options is answered from the location search field. Typing in it, or in the main input while it is not focused (cut to the place-name end of the phrase, also mirrored once when the field comes on screen), asks `…/locations/autocomplete` (trigger 5 above), never `/suggest`. `commitLocation` turns the picked place, or the typed text, into an option (`buildLocationOption`) and re-enters `selectOption`, so the answer fetches `/suggest` once, undebounced, exactly like a tapped option. A space typed in the main input right after words that exactly name the top place (its name, or what its brackets hold; `spacePicksTopPlace`) takes the same path, so it too fires `/suggest` once, undebounced: only once the location search for the words now in the input has answered, only while the panel is open, and never while the field has focus.

A **submit** picks nothing and normally sends nothing. With `awaitAnswerOnSubmit` (or `awaitSubmitResult()`) it is trigger 7 above: ending the typed word can promote it to a completed param exactly as a pick would, and the full-answer request for that new state goes out at once instead of on the debounce the promotion scheduled, whose timers it clears so the same request is not sent twice.

Skipping a pill (<kbd>→</kbd>, the dropdown's skip button, or the **All** row with `allOption` on — one shared `skipActivePill()` path) does **not** fetch on its own while cached pills remain — a decline carries less signal than an answer, and skipping through several pills would otherwise cost a blocking round-trip each. The skip rides along on the next request that goes out, and does fetch immediately when it consumes the last cached pill.

### Consumer-owned pills (`optionOverrides`)

An `optionOverrides` entry is `(query, signal, suggestion) => SuggestionOption[] | Promise<SuggestionOption[]>`. The server's options for that type are stripped on every response (`applyOptionOverrides`), so the pill lands with `options: []`, and `OptionSourceController` asks the consumer: immediately when the pill (or a re-edit of a param of that type) comes on screen, with the phrase already typed for it (`state.optionQuery`), and again on each fetch tick with a new phrase. The answer is written into the suggestion's own `options` (or `editingParam.options`), so filtering, exact-match promotion (including the `phrase_exact_match` phrase compare) and the re-edit cache read it without knowing where it came from; `optionSearch` records which `(type, query)` it answered so the derive layer shows an answer for the current phrase **unfiltered** and filters the last answer locally otherwise. `isSearchingOptions` is the per-pill loading flag; every UI site folds it into its `isLoading` (vanilla Tier 1/2, React hook, Angular controller).

The derive layer never calls consumer code any more — no `ConsumerBoundary` wrapping is needed for overrides; the controller contains throws/rejections itself (logged once per instance, treated as an empty answer).

A miss is remembered as `(type, query)` in the controller, not in the store: it is what stops the fallback response re-suggesting the same type from asking the same question again, and it is cleared by the next non-empty answer for that type and by `reset()`. `maybeExitReEditOnNoMatch` consults `owns(type, optionQuery)` so a re-edit isn't abandoned on the previous answer while the consumer is still answering for the current phrase.

**When you change when a request fires, update both `## API Call Triggers` and this section in the same commit.** They describe one behavior from two angles and will silently drift apart otherwise — as they already had before every-answer-refetches landed.

## Controlled / Uncontrolled Mode

The hook supports both modes:
- **Uncontrolled** (default) — internal state for `text` and `completedParams`.
- **Controlled** — pass `value`, `completedParams`, `onChange`, `onParamsChange`. When `value` is provided, the hook uses it directly and calls `onChange` on mutations. Same for `completedParams`/`onParamsChange`.

The hook keeps the caller's `on*` callbacks live via refs so the stable proxies registered with the core (at mount) always see the latest function. Controlled `value` / `completedParams` are pushed to the core via dedicated sync effects.

## Events (emitter)

The core owns a `Map<event, Set<listener>>` emitter (`packages/vanilla/src/util/Emitter.ts`). `opts.on*` callbacks are registered as initial listeners at construction; `instance.on(event, cb)` adds more and returns a remove-this-listener unsubscribe. `instance.update()` does **not** swap event listeners — use `on()` for dynamic management. (`update()`'s type signature excludes the `on*` fields via `CoreUpdateOptions = Partial<Omit<CoreOptions, "onSubmit" | ...>>` so misuse is a compile error.)

### The `result` event

`result` delivers an `AutocompleteResult` after every `/suggest` response the core applied. It is emitted from the orchestrator's `onResponse` fetch-controller callback, which runs **after** the response's final `store.set` — never from the request-time snapshot — because a response can promote typed text into a completed param and it replaces `identifiedParams` wholesale. Superseded, aborted and failed requests never emit it. The payload is built by the same `buildSubmitResult` every submit path uses (vanilla Enter / button, React Tier 1, Angular Tier 1), taking `{ identifiedParams, isReady, customFields }` as its fourth argument; `identified_params` goes through `toWireIdentifiedParams`, the one place the `{ type, value }` shape is spelled out, shared with the request body in `api.ts`. If you add a field to `AutocompleteResult`, add it in the builder and nowhere else. `getResult()` returns the same object on demand.

### Hand-offs in progress (`isSubmitting`, `selectingProductId`)

A submit and a product selection hand the shopper off to the integration's own page. The core marks each in progress from the moment its handler ran until that page takes over, in `CoreInputState`: `isSubmitting` and `selectingProductId`. One `HandoffHold` each (`packages/vanilla/src/util/handoffHold.ts`, timers on the instance's `TimerScheduler`) ends it at the first of:

- the thenables the handlers returned settling (`Emitter.collect` hands them back). The hold re-raises a rejection on the promise it creates: watching a promise marks it handled, and an integration's failed async handler must still reach `unhandledrejection`;
- its key changing (text + completed param ids, plus product ids for a selection), checked by one store subscriber;
- the shopper interacting elsewhere: `pointerdown` / `keydown` in the capture phase on the container's owner document, attached only while a hold is active. "On the control" is judged over `composedPath()` against attribute selectors (`[data-aia-submit], [data-aia-see-all]`; `[data-aia-product][data-aia-product-state="busy"]`), so it holds in all three packages and across open shadow roots. A keydown is judged a task later, and skipped if `handleKeyDown` saw the event (`ownKeys`): the widget's own input, in any tier, is not "elsewhere", and that is what keeps a repeat Enter ignored;
- `endSubmitProgress()`, `pageshow` with `persisted`, `HANDOFF_BUSY_TIMEOUT_MS` (internal, 8s), `submitProgress` turned off, `reset()`, `destroy()`.

Only a repeat of the same thing is ignored: `emitSubmit` returns early while a submit is held, and `selectProduct` returns early for the held product id; a different product ends the hold and proceeds. A hold is not started when nothing handles the selection (no `productSelect` listener; React and Angular register a stand-in listener up front, so theirs answers `HANDOFF_NOT_HANDLED` when the consumer passed no handler / nothing observes the output), when the handler threw, when it already changed the input, when Tier 1's own reset follows in the same task (`resetOnSubmit`), when the handler started one itself (`holdSubmit(promise)` from inside the handler, the route for Angular outputs), or with `submitProgress: false` (default true; read at call time, so `update()` flips it).

Every submit route has to pass through it. Enter goes through `emitSubmit` in all three packages. React's and Angular's own buttons build their submit outside the core, so they check `isSubmitting` first and call `holdSubmit(returned)` after their handler, unless their reset follows. A custom submit button is marked too (vanilla: the consumer's element, kept as `DOMRefs.submitTarget`; React and Angular: the `[data-aia-submit-slot]` span). The renderers only draw: `data-aia-submit-state` / `data-aia-see-all-state` / `data-aia-product-state="busy"` plus `aria-busy`, with the spinner a pseudo-element in each stylesheet copy (parity-tested in `submitBusyParity`, `seeAllResultsParity` and `productStripParity`). Controls stay enabled so focus never moves. The busy attribute sits in `:where()` in every copy, so the documented attribute-only selectors (`[data-aia-submit][data-aia-submit-state="busy"]::after`, `[data-aia-see-all] [data-aia-see-all-state="busy"]::after`, `[data-aia-product][data-aia-product-state="busy"] [data-aia-product-media]::before`) outrank the SDK's rule in all three packages; keep it that way when touching those rules. Tokens: `--aia-spinner-size`, `--aia-spinner-width`, `--aia-submit-spinner-color`, `--aia-see-all-spinner-color`, `--aia-product-spinner-color`, `--aia-product-spinner-bg` (fallbacks only, not defined in appearance.css).

## Root resolution (shadow DOM)

The vanilla core can be mounted inside a shadow root, which means **`document` is not automatically the right root**. Anything that reaches outside the widget's own subtree goes through `packages/vanilla/src/dom/roots.ts`:

| Instead of | Use | Why |
|---|---|---|
| `document.getSelection()` / `el.ownerDocument.getSelection()` — to *read* a caret or range | `getCaretFor(node)` / `getSelectionRangeFor(node)` | Only Chromium gives a shadow root its own `Selection`. WebKit has no `ShadowRoot.getSelection()`, and its document-level one retargets `anchorNode` / `getRangeAt()` to the shadow host — the caret reads as "not in the editor", the restore after a re-render is skipped, and typing comes out reversed. The helpers read through `Selection.getComposedRanges()` there (Safari 17+, Chrome 137+, Firefox 141+; the Safari 17–18 rest-parameter form is handled). |
| `sel.removeAllRanges(); sel.addRange(range)` — to *write* a caret | `setCaretFor(node, container, offset)` | WebKit's document selection silently drops an `addRange()` whose range is in a shadow tree (`rangeCount` stays 0); `collapse()` places it. `getSelectionFor(node)` still exists for the raw object, but nothing should read `anchorNode` or `getRangeAt()` off it inside a shadow root. |
| `document.getElementById(id)` | `getElementByIdFor(node, id)` | `getElementById` cannot cross a shadow boundary — the lookup returns null and the caller falls back to a wrong default (this is how the keyboard controller lost its live column count). |
| `document.head` for styles | `injectStyles(rootOf(container))` | A stylesheet in `document.head` never reaches a shadow tree. Injection is deduped per root (a `WeakSet`), never by a module-global flag — a page can mount one widget in each. |
| `document.activeElement` | `rootOf(el).activeElement` | Retargets to the host inside a shadow root. |

Facts verified in Chromium, worth not re-deriving: `selectionchange` is dispatched at the **document only** (not composed, not dispatched at the shadow root), so that listener target stays as-is; only the *reading* of the selection is root-sensitive. `document.contains(el)` and `elementFromPoint` are also host-retargeted.

Facts verified in WebKit (Playwright builds 2215 and 2359, Safari 26.0 / 26.6), worth not re-deriving: there is no `ShadowRoot.getSelection()`; `document.getSelection().anchorNode` for a caret in a shadow-mounted editor is `<body>`; `getComposedRanges({ shadowRoots: [root] })` and the legacy `getComposedRanges(root)` both report the real position; `addRange()` with a shadow-tree range is dropped, `collapse()` and `setBaseAndExtent()` are not. And one that is CSS, not selection: WebKit implements `contenteditable` as a `-webkit-user-modify` presentational hint, which the consumer-isolation reset's `all: revert` rolls back — the editor computes to `read-only` and nothing can be typed. Every editor stylesheet pins `-webkit-user-modify` by class per `contenteditable` value (`EDITOR_USER_MODIFY*` in the parity test); Chromium is unaffected either way.

Facts verified on iOS Safari 18.2 (the Simulator, driven through `safaridriver` with `safari:useSimulator` and W3C touch actions), worth not re-deriving: a tap on a scripted-clickable element — a `div` with a click handler, like an option row — whose **own** `opacity` is mid-animation is dropped by iOS's tap-or-hover pass: `touchend` and the `mouseenter`/`mouseover` hover events fire (so the row highlights), `mousedown`/`click` never do. A child's opacity animating is fine, a constant sub-1 opacity is fine, and a native `<button>` mid-fade is fine (the pill bar's fade tapped through). That is why the option entrance fade lives on `.magicx-aia-option-content` and never on the row (`optionEntranceOverflow.test.ts` pins it for all three copies). The second rule is about listeners, not opacity: iOS also cancels a tap in flight when elements that carry their **own** click / mousedown / mouseup listener (or native buttons with one) are inserted within ~30 ms of the touch — a `/suggest` response rendering while the finger is on a clear button or the submit arrow. Elements inserted with only `cursor: pointer` and a delegated listener on their container are exempt and stay tappable, so every repeated element the dropdown re-creates on a response (option rows, pills, the skip button, the datepicker's cells and month buttons) is handled by its container through `render/delegatedEvents.ts` and carries no listener of its own; `delegatedTapHandlers.test.ts` greps the renderers for regressions. The same rule covers the editor: a rebuilt chip inside the contenteditable is clickable content appearing, so a render that changes only which chip is revealed or re-edited restyles the existing chips in place (`renderEditableContent`) — the reveal ends 650ms after every pick, and a wholesale rebuild there cancelled whatever was being tapped at that instant. A native `<button>` that is not disabled and an `<a href>` count as clickable with no listener at all, so the pill buttons, the skip button, the calendar's month buttons and the product cards are inserted inert and armed (enabled, given their `href` and listener) only after `settleBeforeArming` has forced their first style resolution — iOS judges an element the first time its style resolves, and a later change to an already-visible element is not an appearance. The scroll arrow, a native button that fades in from 0 when a fresh group's last row lands, stays `disabled` through its fade and is armed once shown (`scrollArrow.ts`). For the same reason `magicx-aia-fadeIn` (pills, revealed chips) starts at `opacity: 0.01`, never 0: exactly zero is "hidden" to iOS and a clickable element leaving it mid-tap cancels the tap. Playwright's touch emulation (Chromium and WebKit alike) dispatches the click regardless, so none of this is provable outside the real engine — see the `lessons.md` entry for the harness.

Engines with neither `ShadowRoot.getSelection()` nor `getComposedRanges()` (iOS before 17) cannot read a shadow-root caret at all. `renderEditable` then restores the caret to the end of the new text whenever the editor actually has focus (`hasFocusWithinRoot`), rather than leaving the live selection collapsed at the front of the field. That write still has to be a `collapse()`: `setCaretFor` picks it for every shadow root the document selection stands in for, not only when the caret is readable, or the restore would be dropped like any other `addRange()`.

And the one that isn't a call-site problem at all: a shadow root's own `Selection` reports the **canonicalized** caret position, not the position that was set. A caret set immediately after a `<strong>` reads back as "at the end of that `<strong>`'s text node" — so `setCursorOffset`'s boundary policy (hop OUT of the chip so the caret doesn't read as a tap on it) is *unobservable* inside a shadow root, and the document's selection can't arbitrate because it retargets to the host. `setCursorOffset` therefore reads the caret straight back after writing it and records the boundary on the editable (`data-aia-caret-escaped-chip`); `caretEscapedChip()` is what any "is the caret inside this chip?" reader must consult. Nothing is ever recorded in the light DOM, where the position reads back exactly as set. Plain-text *offsets* are unaffected — both forms of a boundary position map to the same offset — so only DOM-identity questions need this.

Style injection deliberately splits: shadow roots adopt one constructable `CSSStyleSheet` (parsed once per document, `<style>` fallback where unsupported), documents keep the `<style data-magicx-aia>` in `<head>` they have always had — adopted sheets sort after every `<style>`/`<link>`, so moving light-DOM consumers onto them would promote SDK rules above consumer CSS injected after mount.

jsdom implements the shadow DOM tree but neither its style scoping nor its selection scoping, so test what each environment can prove — see the `lessons.md` entry before writing a shadow-DOM test. `tests/mocks/shadowSelection.ts` holds one stand-in per engine shape: `ShadowSelection` (Chromium's per-root selection with its canonicalization) and `WebKitDocumentSelection` (the retargeting document selection with `getComposedRanges`), used by `shadowRootCaret.test.ts` and `shadowRootWebKit.test.ts` respectively.

This is vanilla only. The React and Angular wrappers still read `document.getSelection()` / `document.activeElement` in their own editor hosts and their CSS is injected into `document.head` at import time, so they do **not** work in a shadow root yet.

## CSS namespace conventions

Every CSS class and custom property the library emits is prefixed so it can't collide with consumer styles. There are three prefix families, used at different layers:

| Prefix | Where | Why |
|---|---|---|
| `magicx-aia-*` | Vanilla BEM classes in `packages/vanilla/src/styles.css` (e.g. `magicx-aia-input-wrapper`, `magicx-aia-dropdown`) | Public-style stable class names exposed for consumer override. |
| `aia-*` | Internal layout primitives (`layout/Stack.css` `.aia-stack`, etc., in both packages) | Internal-only; would collide with consumer `.stack` / `.grid` if unprefixed. |
| `--aia-*` | All CSS custom properties (`--aia-pill-bg`, `--aia-stack-space`, …) | Tokens consumers can override; required by `lessons.md`. |
| `aia-<local>-<hash>` | React CSS-module classes (`.pill` in `ParamPill.module.css` ships as `aia-pill-Ab3xZ`) | Generated at build time from the one pattern in `packages/react/cssModuleNaming.ts`, which `tsup.config.ts` and `vitest.config.ts` both read so tests see the shipped shape. |

When adding a new class or CSS variable to *any* of the library's stylesheets, pick the matching family. Module CSS files (`*.module.css`) get the `aia-` prefix from the build's scoping pattern so their local names don't need one, but they still consume `--aia-*` variables.

The rule is enforced, not just documented. `packages/vanilla/tests/packaging/classNamePrefix.test.ts` reads every stylesheet, template and DOM builder in all three packages and fails on any class that is not `magicx-aia`, `magicx-aia-*` or `aia-*` (and on a React module-naming pattern that doesn't start with `aia-`). A `classNamePrefix` spec in each package walks the rendered DOM for the same guarantee at runtime.

### Consumer isolation

Namespacing keeps the SDK's *class* rules apart from the page's; it does nothing against a page's element and universal rules (`button { … }`, `* { … }`, a reset, a preflight). Those are shut out by one rule, duplicated verbatim in the four appearance copies (vanilla, React, Angular shared, Angular Tier 1):

- **Scope:** everything under the two roots the SDK owns — `[data-aia-input-wrapper]` (Tier 1 editor + submit button) and `[data-aia-dropdown]` — gets `all: revert` plus `box-sizing: border-box`. The roots' ancestors (the consumer's container, which vanilla Tier 1 and Tier 2 *append into* without clearing) are untouched, so the reset never reaches consumer markup.
- **Excluded:** inline SVG (`revert` strips presentation attributes — `stroke`, `d`, `fill="none"` — and blanks the icons) and `[data-aia-submit-slot]` with its subtree — the consumer's own submit button (vanilla marks the consumer's element; React and Angular mark the slot that wraps their markup).
- **Inline SVG, by name instead:** two rules at the same (0,0,5), right after the root pins, revert the box properties a page puts on `svg` (`display`, `vertical-align`, position, margin, `max-width`, transition, …) on every icon root under the two roots, and `transition`/`animation` on the paths inside — never width, height, fill, the stroke family, opacity or transform, which an icon carries as presentation attributes. Those are pinned by class for the icons the SDK draws itself (`.magicx-aia-submit svg`, `.magicx-aia-scroll-arrow svg`, and the React/Angular module equivalents — `consumerIsolation.test.ts` checks all six), and a server-provided option icon gets its paint attributes copied onto its own `style` by `sanitizeOptionIconSvg`, which no page selector outranks. What is left: a page's `path { … }` or `svg { transform }`, neither seen in practice.
- **Specificity (0,0,5):** `:where(...)` for the scope, then five `:not(html)`. Beats any type-only page selector up to five compounds deep; loses to every rule that names a class, attribute or id, so the SDK's own rules and a consumer's `data-aia-*` overrides win as before. A `.page button { … }` rule still reaches in, as it always did — a shadow root (vanilla only) is the complete answer. So does any page rule that names a pseudo-class: a global `:focus-visible { outline … }` is (0,1,0), ties with the editor's own `outline: none`, and wins whenever the page's CSS loads after the SDK's (Vite dev, CSS-in-JS, route-split CSS) — it outlined the bare editor in a host app. The editor's `:focus` / `:focus-visible` rules are therefore pinned at (0,3,0) (`.input[contenteditable]:focus…`), and a field-level ring is the opt-in `--aia-focus-ring` on the wrapper's `:focus-within` (`focusRingAndPanelWidth.test.ts`).
- **Inherited typography** is pinned at the two roots in a second rule (line-height, letter-spacing, word-spacing, text-transform, text-indent, text-align, text-shadow, font-style, font-variant, white-space, visibility, cursor): `revert` leaves an inherited property to inherit, so `body { letter-spacing: 0.05em }` would otherwise flow in through the container. Font family, size, weight and colour deliberately keep inheriting ("inherits your font").

Two consequences for every stylesheet in the repo, enforced by `packages/vanilla/tests/packaging/consumerIsolation.test.ts`:

1. **Every SDK rule needs a class, attribute, id or pseudo-class in its selector.** A type-only or `:where()`-only rule is (0,0,n) and loses to the reset silently. Angular component hosts are the trap: `aia-grid { display: contents }` was one — style hosts through a `host: { class }` binding instead.
2. **No cascade layers.** A layered declaration loses to every unlayered one regardless of specificity, and the reset is unlayered; the layout primitives left `@layer layout` for this reason.

jsdom cannot evaluate `revert`, so the cascade is proven in a real browser, not in the suites: serve `apps/playground-react/dist` (`?mock=1`) or `apps/playground-vanilla/dist` (`?mock=date`), inject a hostile stylesheet (`button { … }`, `* { … }`, `body { letter-spacing … }`) with Playwright and read computed styles inside `.magicx-aia`. The per-package `consumerIsolation` specs pin the DOM markers the reset scopes to.

Layout CSS is intentionally duplicated between `packages/vanilla/src/layout/*.css` (CSS-only, bundled into the vanilla auto-injected stylesheet) and `packages/react/src/layout/*.css` (imported by the React layout components). The React layer runs in `"headless"` mode so vanilla's auto-injection doesn't fire on its behalf — React ships its own copy.

### Duplicated stylesheets

Some stylesheets exist as two or three hand-maintained copies. This is deliberate, not debt: React and Angular run the core in `"headless"` mode, so vanilla's auto-injected stylesheet never fires on their behalf and each package has to ship its own. The copies are:

| What | Copies |
|---|---|
| Layout primitives (Stack / Cluster / Grid) | `packages/vanilla/src/layout/*.css`, `packages/react/src/layout/*.css`, `packages/angular/src/lib/internal/layout/*.component.css` |
| Appearance layer (tokens, root box-sizing, the consumer-isolation reset + root typography pins, `optionsPosition` reversal, the footer-overlap band, the fitted-to-viewport layout) | `packages/vanilla/src/appearance.css`, `packages/react/src/appearance.css`, `packages/angular/src/lib/shared/appearance.css`, `packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css` |
| Product strip | `packages/vanilla/src/styles.css` (BEM classes), `packages/react/src/components/ProductStrip.module.css` (CSS module), `packages/angular/src/lib/internal/product-strip/product-strip.component.css` (prefixed globals) |
| Datepicker (calendar chrome + day cells) | `packages/vanilla/src/styles.css` (BEM classes), `packages/react/src/components/DateGrid.module.css` (CSS module), `packages/angular/src/lib/internal/date-grid/date-grid.component.css` (prefixed globals) |

Rules when you touch one:

1. **Change every copy in the same commit.** Only the class-naming layer may differ (`magicx-aia-*` / CSS-module local / `aia-*`); the declarations must match.
2. **Back it with a parity test.** `packages/vanilla/tests/render/productStripParity.test.ts` is the model: map each copy's selectors onto a package-independent key, compare normalised declaration sets, and fail when one copy declares a rule the others don't. Per-package "contract" specs (which tokens a rule reads, which box owns the scroll) are useful but do **not** catch geometry or typography drift.
3. **Re-derive the cascade per copy.** The copies are not identical in selector *shape* — e.g. React's and Angular's shared appearance layers carry an extra unwrapped `[data-aia-dropdown][data-options-position="above"]` selector that vanilla's `:where()`-wrapped rule doesn't. A new rule that wins on specificity in one copy can lose on source order in another. See the `lessons.md` entry on duplicated appearance layers.
4. **A rule that genuinely must differ per package** goes in the parity test's opt-out map with a written reason, not silently.
5. **Pin the tokens, not just the rules.** A rule-level parity test compares `box-shadow: var(--aia-shadow, none)` and passes in all three packages while the token behind it is defined in only two — the third resolves to the fallback and renders nothing, with no error anywhere. `packages/vanilla/tests/render/appearanceTokensParity.test.ts` compares the `--aia-*` table itself, and every new token belongs in every copy the same commit it is added to. This is not hypothetical: Angular's Tier 1 input shipped with no elevation at all because `--aia-shadow` was never defined there.

## Server API

POST endpoint. Request contains `raw_query` (with `{{PLACEHOLDER}}` tokens) + `completed_params` array. Response contains `input` (parsed segments), `suggestions` (next parameters to fill with options). The request and response types are in `packages/vanilla/src/shared-types.ts`.

Auth can be configured via:
1. **Runtime** — `apiConfig` prop: `{ apiKey, authScheme, headers }`.
2. **Build-time** — `MAGICX_AI_AUTOCOMPLETE_API_KEY` environment variable (fallback).

### Endpoints are replaceable

Every URL the SDK requests comes from `packages/vanilla/src/utils/endpoints.ts`: the hosted defaults (origin, suggest path, CDN host map) and the URLs derived beside `endpoint` (`…/suggest` → `…/telemetry/events`, `…/starting-state`, `…/locations/autocomplete`). `apiConfig` overrides each one (`endpoint`, `telemetryEndpoint`, `startingStateEndpoint`, `locationEndpoint`). When `endpoint` does not end in `/suggest` and an override is unset, that request is not sent: no telemetry, the starting state goes through an ordinary suggestion request, the location field takes typed text. Never put a hosted hostname or a `/suggest` rewrite anywhere else — `tests/packaging/endpointsSource.test.ts` fails on it. Consumer-facing docs: "Using your own server" in each package's `REFERENCE.md`.

## Public repository

This repository is public, and so is everything in it: code, comments, tests, fixtures, docs, commit messages, pull request titles and descriptions, review threads. The server is not. Write only what a client of the API can observe — the wire contract and the behavior it produces — and never:

- how the server works inside (its pipeline, models, prompts, storage, ranking, flags, the language it is written in), or the names, PRs or design docs of private repositories;
- customer or prospect names, or catalog data copied from a real deployment (sample data is made up);
- internal tickets, people, channels, dashboards or hostnames other than the public API and CDN.

`.github/workflows/public-safety.yml` runs `scripts/check-public-safety.mjs` on every pull request and push to main. It reads its terms from the `PUBLIC_SAFETY_DENYLIST` secret, never from the tree — a committed list of private names would publish them. To run it locally, put the same terms, one per line, in a gitignored `.public-safety-denylist` at the root.

## Documentation

All documentation aimed at SDK users — package `README.md`s, public JSDoc/TSDoc on exported types and options — is consumer-facing. Describe observable behavior only (what a flag does, what changes for the caller). Never mention the server's internal implementation (how it stores data or how it computes a response) — the server is a black box to consumers, and to these docs.

## Commands

All commands run from the repo root.

```
pnpm install                                                # Install workspace deps
pnpm dev                                                    # React playground (Vite, localhost:5173)
pnpm dev:vanilla                                            # Vanilla playground (Vite, localhost:5174)
pnpm -r build                                               # Build both packages + playgrounds (topo order)
pnpm --filter @magicx-eng/ai-autocomplete-vanilla build     # Build vanilla only
pnpm --filter @magicx-eng/ai-autocomplete-react build       # Build React only
pnpm -r test                                                # Run all package test suites
pnpm --filter @magicx-eng/ai-autocomplete-vanilla test      # Vanilla tests only
pnpm --filter @magicx-eng/ai-autocomplete-react test        # React tests only
pnpm test:watch                                             # Vitest watch (React package)
pnpm test:coverage                                          # Coverage across packages
pnpm typecheck                                              # tsc --noEmit per package
pnpm lint                                                   # Biome check (entire repo)
pnpm lint:fix                                               # Biome auto-fix
pnpm format                                                 # Biome format
pnpm changeset                                              # Record a version bump for the next release
```

## Playgrounds consume the packages the way a consumer does

The three apps under `apps/` exist to exercise the SDK **as it actually ships**. A consumer installs a published tarball and imports the built `dist/` — so the playgrounds must resolve `@magicx-eng/ai-autocomplete-*` through the workspace link to each package's build output, and nothing else.

- **Never alias a package to its `src/`** — no Vite `resolve.alias`, no `tsconfig` `paths`, no webpack alias, no `ng` path mapping, not even guarded behind a dev-only condition. A source alias skips the build, so it silently hides everything the build is responsible for: the entry points and `exports` map in `package.json`, `.d.ts` emit, CSS inlining into `__MAGICX_AC_STYLES__`, tree-shaking, and the vanilla ↔ React/Angular boundary. A playground that only works through an alias is a playground that proves nothing about the published package.
- Rebuild instead of hot-reloading the SDK. `pnpm dev` / `dev:vanilla` / `dev:angular` pre-build the packages they depend on (the root `predev*` scripts); re-run them, or `pnpm --filter <pkg> build --watch`, after editing package source. The slower loop is the point — it is the consumer's loop.
- Playground-only test scaffolding (a mock backend, a fixture, a query-string flag) stays inside `apps/` and must never require changing how the packages themselves are resolved or built.

## Releases (Changesets)

Versioning and publishing run through [Changesets](https://github.com/changesets/changesets) — no manual `npm publish` or version bumps.

- When a PR affects either published package, run `pnpm changeset` and commit the resulting `.changeset/*.md` file alongside the code change. The CLI prompts for which packages, what bump (patch / minor / major), and a one-line summary.
- On every push to `main`, `.github/workflows/release.yml` opens or updates a **"chore: version packages"** PR that consumes pending changesets, bumps `package.json` versions, and writes per-package `CHANGELOG.md`. Merging that PR triggers `changeset publish`.
- **`release.yml` takes one of two paths per run, and only one of them runs the checks.** It branches on the same condition `changesets/action` does — whether `.changeset/` holds any pending `*.md`:
  - **Pending changesets → versioning path.** Lint, build, test and typecheck all run, then the version PR is opened or updated. This is the run that vets the code.
  - **No pending changesets → publish path** (i.e. the version PR was just merged). Lint, test and typecheck are **skipped**: they already passed on the versioning run, and merging the version PR only added version bumps and `CHANGELOG.md` entries on top of that same commit. Re-running them would make every release wait for a second full suite before shipping.
  - The **build is not skipped on the publish path** — it is not a check. No published package has a prepack/prepublishOnly hook, and all three need `dist/` to exist already: vanilla and react ship `files: ["dist"]` (without the build, `changeset publish` uploads a tarball with no `dist/`), and angular publishes from `publishConfig.directory: "dist"`, where ng-packagr writes its own manifest (without the build, the publish fails on the missing directory). On that path the build is scoped to `packages/*` — the `apps/` playgrounds are never published.
  - If you add a check to this workflow, gate it on `steps.path.outputs.pending == 'true'` unless it genuinely has to run at publish time.
  - A plain push to `main` carrying **no** changeset at all also lands on the publish path (checks skipped, one `packages/*` build), which is harmless: `changeset publish` skips any package whose local version is already on npm, so the run is a no-op. Unchecked code cannot reach npm that way — publishing requires a version bump, and a version bump only comes from the version PR, whose own run ran the checks.
- `updateInternalDependencies: "patch"` (in `.changeset/config.json`) auto-bumps react when vanilla bumps, since react depends on vanilla via `workspace:*`. pnpm rewrites that to the concrete vanilla version at publish time.
- `publishConfig.access` is set to `public` on all three packages; no `--access` flag needed at publish time.
- All three playground apps are listed in `.changeset/config.json`'s `ignore` array and never get versioned.

Full contributor guide in `.changeset/README.md`.

## Coding Conventions

### TypeScript
- `strict: true` — no `any` unless unavoidable (add comment explaining why)
- Prefer `interface` for object shapes, `type` for unions/intersections
- Use `export type {}` for type-only exports
- No enums — use union types (`type Status = "idle" | "loading" | "error"`)
- Use `satisfies` for type-safe narrowed literals

### React
- Functional components only, no class components
- **Named exports only** — no `export default` (enforced by Biome, config files excluded)
- Prefer early returns over nested ternaries in JSX
- Destructure props in function signature
- `useCallback`/`useMemo` only when there's a measurable benefit
- Every `useEffect` must return a cleanup function if it creates subscriptions/timers/listeners

### Naming
- Components: `PascalCase.tsx`
- Hooks: `camelCase use*.ts`
- Utilities: `camelCase.ts`
- Types/Interfaces: `PascalCase`
- Constants: `UPPER_SNAKE_CASE`
- CSS Modules: `PascalCase.module.css`
- Tests: mirror source with `.test` suffix

### General
- Only each package's `src/index.ts` is a barrel. Internal files import directly.
- `const` over `let`, never `var`
- `===` over `==`
- Keep files under ~300 lines (sub-hooks can be longer if focused on one concern)
- No `console.log` in production code (Biome warns)

## Testing

- Add a regression test whenever we fix a bug or an issue
- Unit tests for hooks and utilities
- Component tests with React Testing Library
- API mocking with MSW (network-level interception, `tests/mocks/` per package)
- Test files in each package's `tests/` directory, mirroring its `src/` structure
- Setup file at `tests/setup.ts` per package (jest-dom matchers + jsdom polyfills)

## Publishing work: the review and merge gates

Pushing or opening a PR is gated. `.claude/hooks/review-gate.sh` runs as a
`PreToolUse` hook on the Bash tool (wired in `.claude/settings.json`) and blocks
any command that starts with `git push`, `gt submit`, `gt stack submit`, `gt ss`
or `gh pr create` unless the current `HEAD` has been approved.

Approval comes from **`/review-loop`**, which runs the same standard as the
GitHub `claude-code-review.yml` workflow — locally, and in a loop — spawning a
fresh Sonnet reviewer each round, fixing what it flags, and re-reviewing until
it returns `READY`. On approval it writes `HEAD` to
`<git-dir>/review-loop-pass`, which the gate matches against the current commit.

Two consequences worth knowing:

- **Any new commit or amend invalidates the approval**, because the marker holds
  a specific SHA. That is deliberate: it forces a re-review of whatever is
  actually about to be pushed, not of an earlier version of it.
- **The gate self-filters.** It only matches a publish command at the *start* of
  a command segment, so mentioning `git push` in a commit message, an `echo`, or
  any other `git` subcommand is ignored and runs untouched.

The marker lives inside `.git/`, so it is never committed and never shared —
approval is per-clone, which is what you want.

### The merge gate

Merging is gated too, by a second `PreToolUse` hook,
`.claude/hooks/github-review-loop.sh`. It blocks `gh pr merge` (including
`--admin`) unless the Claude review **on GitHub** says `🟢 Ready to merge` for the
PR's current head commit; `gt merge` and `gh api -X PUT …/merge` are always
blocked. **`/github-review-loop`** gets a PR there: it asks `@claude` for a
re-review of the head, fixes what it flags, pushes (through the push gate) and
repeats.

The merge gate has no local marker. At merge time it reads the PR's `claude[bot]`
comments and takes the latest one whose `Reviewed commit:` line names the head
commit (`claude-code-review.yml` writes that line from the event's head SHA, and
`/github-review-loop`'s `@claude` re-review asks for it). A review of an earlier
commit doesn't count, 🟡 Minor fixes needed blocks like 🔴, and a ready merge must
pass `--match-head-commit <sha>` so a later push can't ride in. It fails closed:
if `gh` can't prove the verdict, the merge is blocked.

## Lessons Learned

**RULE:** When you make a mistake (lint/type/test failure, wrong assumption, etc.), log it in `lessons.md` at project root. Read `lessons.md` before starting any task. Never repeat the same mistake.

Entry format:
```
### [Category] Short description
**Mistake:** What went wrong
**Fix:** How it was resolved
```
