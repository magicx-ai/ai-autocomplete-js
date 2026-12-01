import type {
  AccessTokenConfig,
  AccessTokenResult,
  APIConfig,
  APIKeyConfig,
  AppearanceMode,
  AutocompleteResult,
  BlockingChip,
  BlockingFilter,
  CompletedParam,
  CompletedParamState,
  CoreState,
  CurrencyOptions,
  CustomFieldsReport,
  DateMonthView,
  DateRange,
  ExpressedFilter,
  FilterOp,
  FormatType,
  IdentifiedParam,
  IdentifiedParamState,
  LocationPlace,
  LocationView,
  MatchedItem,
  MatchedItems,
  OptionOverrides,
  Product,
  ProductImageFallback,
  ProductsConfig,
  ProductsLayout,
  Segment,
  SelectOptionOptions,
  SkippedParamState,
  SubmitResultExtras,
  Suggestion,
  SuggestionOption,
  TaskKind,
  TimeView,
} from "@magicx-eng/ai-autocomplete-vanilla";
import type { ChangeEvent, KeyboardEvent, ReactNode } from "react";

// Re-export wire types so the React package's public surface stays unchanged.
export type {
  AccessTokenConfig,
  AccessTokenResult,
  APIConfig,
  APIKeyConfig,
  AppearanceMode,
  AutocompleteResult,
  BlockingChip,
  BlockingFilter,
  CompletedParam,
  CompletedParamState,
  CurrencyOptions,
  CustomFieldsReport,
  DateMonthView,
  DateRange,
  ExpressedFilter,
  FilterOp,
  FormatType,
  MatchedItem,
  MatchedItems,
  OptionOverrides,
  Product,
  ProductImageFallback,
  ProductsConfig,
  ProductsLayout,
  Segment,
  SelectOptionOptions,
  IdentifiedParam,
  IdentifiedParamState,
  SkippedParamState,
  SubmitResultExtras,
  Suggestion,
  SuggestionOption,
  LocationPlace,
  LocationView,
  TaskKind,
  TimeView,
};

// === Imperative handle ===
export interface AIAutocompleteHandle {
  focus: () => void;
  blur: () => void;
  reset: () => void;
  /**
   * Runs mapProducts synchronously on the shown items again without a request.
   * Keeps the same cards while updating their content.
   * Does nothing without mapProducts or with a custom products integration.
   */
  refreshProducts: () => void;
  setMode: (mode: AppearanceMode) => void;
  /**
   * Skip the active pill — same action as the dropdown's skip button / →.
   * Lets a consumer who hides the built-in button (`showSkipButton={false}`)
   * drive skipping from their own UI without dropping to Tier 2.
   */
  skipActivePill: () => void;
  /**
   * Ends whatever is in progress, a submit or a product selection, at once:
   * call it when the work your handler started is done and the shopper is
   * still on the page (a quick view opened, inline results drawn).
   */
  endSubmitProgress: () => void;
  /** The search in progress, or `undefined` until the feature is enabled for your account. Read it in your submit or product handler. */
  getSearchId: () => string | undefined;
  /** The visitor id the events carry right now, or `undefined` while there is none. */
  getVisitorId: () => string | undefined;
  /** Reads `analyticsConsent` again now, after the visitor changes their choice. */
  refreshAnalyticsConsent: () => void;
}

// === Component props ===
export interface AIAutocompleteProps {
  /**
   * Called on Enter or submit-button click with the final structured query.
   * Until the page it opens takes over, the submit is in progress: the submit
   * controls show a spinner and a further submit is ignored. Return a promise
   * to say when it is over, for a submit that stays on the page.
   */
  onSubmit: (result: AutocompleteResult) => void | PromiseLike<unknown>;
  /**
   * Called after every successful suggestion round-trip with the structured
   * query as the SDK now understands it — the same `AutocompleteResult` shape
   * `onSubmit` receives, so you can mirror the query as it is built (a live
   * preview, a draft, analytics) without waiting for submit.
   *
   * Fires once per response that was applied, including the initial request
   * on mount (an empty result). Does not fire for a request that failed, was
   * aborted, or was superseded before it returned, and nothing fires for a
   * keystroke that hasn't been sent yet. May be an inline arrow — the latest
   * function is always the one called.
   */
  onResult?: (result: AutocompleteResult) => void;
  onError?: (error: Error) => void;
  optionOverrides?: OptionOverrides;
  maskCompletedText?: boolean;
  className?: string;
  apiConfig?: APIConfig;
  /**
   * Optional user context. Include whatever you know about the user — a
   * profile, preferences, workspace, anything — to personalize suggested
   * parameters and options to them. May be re-created on every render; only
   * a genuinely different value reaches the core (same JSON.stringify
   * comparison used for `apiConfig`).
   */
  additionalContext?: Record<string, unknown>;
  /**
   * BCP 47 language tag (e.g. `"es"`), sent with every suggestion request.
   * Default: the browser language (`navigator.language`), else `"en-US"`.
   */
  language?: string;
  /** Sends currency context with suggestions when the code and a finite positive rate are set. */
  currency?: CurrencyOptions;
  /**
   * Your product id. When set, what the dropdown offers before anything is
   * typed is read from a cacheable URL for your product, with no credential,
   * instead of a suggestion request; it falls back to a suggestion request
   * when it cannot be read.
   */
  productId?: string;
  /**
   * Stable id for this visitor, kept by the host across page loads. Rides on
   * telemetry events so searches can be joined to what the visitor does
   * afterwards. Must be a UUID v4; omit to send none. A function is called
   * only once the server has funnel telemetry on.
   */
  visitorId?: string | (() => string | undefined);
  /**
   * Whether the visitor allowed analytics: `true`, `false`, or a function
   * returning either, or `undefined` while they have not answered. Once
   * allowed, and while the feature is enabled for your account, a site that
   * passes no `visitorId` gets one kept in the first-party cookie `aia_vid`
   * (a UUID v4, one year, renewed on use). Declined, that cookie is removed.
   * Omit it and the SDK never touches the cookie. Ignored when `visitorId` is
   * passed. A changed boolean applies at once; after a function's answer
   * changes, call `refreshAnalyticsConsent()`.
   */
  analyticsConsent?: boolean | (() => boolean | undefined);
  columns?: number;
  /** Where to render unfilled pills. "dropdown" (default) renders them above the options grid; "inline" renders them in the input. */
  pillPlacement?: "inline" | "dropdown" | "hidden";
  /** Color mode. "auto" listens to prefers-color-scheme. Default: "auto" */
  mode?: AppearanceMode;
  /** Where the dropdown opens relative to the input. Default: "below" */
  optionsPosition?: "above" | "below";
  /** Enable all SDK animations (press + shimmer). Default: true */
  animations?: boolean;
  /**
   * The options box's look and motion. Default `"floating"`: no stroke, sized
   * to the text, and it dissolves in where it sits and glides between
   * questions. `"classic"` brings back the earlier stroke, size and motion:
   * it unfolds out of the input with a stroke, at full size. The new header
   * layout stays.
   */
  optionsStyle?: "floating" | "classic";
  /** When the dropdown appears. "auto" (default) = shows when options available. "manual" = only on pill tap, closes after selection. "hidden" = never shows. */
  dropdownTrigger?: "auto" | "manual" | "hidden";
  /** When true (default), the dropdown closes when the input loses focus. Set to false to keep it open whenever options are available, regardless of focus. */
  closeDropdownOnBlur?: boolean;
  /**
   * Whether picking an option puts focus in the input. Default `"auto"`:
   * where the pointer hovers (a desktop) it does; on a touch device it does
   * not, and a tapped pick blurs the input, so the keyboard goes away and the
   * next question's options are in view (the dropdown stays open; a tap on
   * the input or a chip brings the keyboard back). A pick made from the
   * keyboard (Enter) keeps focus. `"always"` focuses on every device, which
   * keeps the keyboard up on a phone. `"never"`: a pick never focuses the
   * input. On a touch device a tapped pick still puts the keyboard away, as
   * with `"auto"`.
   */
  focusInputOnSelect?: "auto" | "always" | "never";
  /**
   * Whether anything is offered before the shopper types. Default `true`.
   * Set to `false` to request and show nothing while the input is empty: no
   * starting-state request, a closed dropdown, and no lead-in or hint in the
   * box. Typed text works as usual. Unlike `dropdownTrigger`, it hides only
   * the starting state; `autoFocus` only decides focus on mount.
   */
  startingState?: boolean;
  /** When true (default), the starting state's lead-in text is written before the first picked option. Set to false to show it as a hint only: a pick writes just the option. */
  prependPlaceholder?: boolean;
  /** When true (default), non-tappable options are rendered in the dropdown alongside tappable ones. Set to false to hide them entirely. */
  showNonTappableOptions?: boolean;
  /**
   * When true, a plain question of two or more options past the starting
   * state leads with an All option, pictured with the first options'
   * pictures; picking it skips the question. The price question, which
   * declines the bound with its own "any price", gets none. Default false.
   */
  allOption?: boolean;
  /**
   * When true (default), a location parameter without options searches the
   * server's location search (cities, addresses, landmarks) as the user types
   * in its field. Set to false to keep the field but take typed text only, so
   * nothing the user types is sent for a lookup.
   */
  locationSearch?: boolean;
  /** When true (default), an option that carries an `icon_svg` draws its icon before its text in the dropdown. Set to false to render option rows as text only. */
  showOptionIcons?: boolean;
  /** When true (default), a completed chip in the input draws the icon of the option that answered it. Set to false to render chips as text only. */
  showChipIcons?: boolean;
  /** When true (default), a completed chip in the input draws the picture (`image_url`) of the option that answered it, in place of its icon. Set to false to render chips without pictures. */
  showChipImages?: boolean;
  /** When true, every chip in the input (completed, or identified by the server in typed text) ends in a small, faint "×" that removes the chip in one tap (the same result as Backspace at the chip's trailing edge). Default: false. */
  showChipRemove?: boolean;
  /** When true (default), an option that carries an `image_url` draws it as a square thumbnail before its text in the dropdown (in place of its `icon_svg`). Set to false to render option rows without pictures. */
  showOptionImages?: boolean;
  /** When true (default), an option that carries an `item_count` shows it as a muted label at the row's trailing edge ("12 items"). Set to false to hide the counts. */
  showOptionCounts?: boolean;
  /**
   * When true (default), the dropdown's pill bar ends in a small "skip" button
   * that dismisses the active pill — same action as pressing → at the end of
   * the input. It sits at the header row's trailing edge, across from the
   * parameter label. Set to false to hide it. When pills render elsewhere
   * (`pillPlacement: "inline"` / `"hidden"`) the bar renders as a skip-only
   * row holding just the button, alone at the bar's trailing edge; it hides
   * during re-edit, on the loading skeleton, and while the input is empty
   * either way.
   */
  showSkipButton?: boolean;
  /** Focus the input on mount. Default: true. */
  autoFocus?: boolean;
  /** Called when the input gains focus. */
  onFocus?: () => void;
  /** Called when the input loses focus. */
  onBlur?: () => void;
  value?: string;
  completedParams?: CompletedParamState[];
  onChange?: (value: string) => void;
  onParamsChange?: (params: CompletedParamState[]) => void;
  /**
   * When true (default), the dropdown renders a horizontal row of product
   * cards below the options grid whenever it has products to show: by default
   * the items the `/suggest` response reports as matching the query, or the
   * results of a custom `products` search. Set to false to render no strip
   * and run no custom search.
   */
  showProducts?: boolean;
  /**
   * When true (default), a submit and a product card tap show that they took
   * while the page they open loads: the submit controls and the tapped card
   * show a spinner, and a repeat of the same tap is ignored until it is over
   * (a promise the handler returned settles, the input changes, the shopper
   * presses or types somewhere else, the page is shown again from the
   * back/forward cache, or 8 seconds pass). Set to false to turn
   * all of it off: nothing is marked, and every press calls your handler.
   */
  submitProgress?: boolean;
  /**
   * When true, a submit (Enter, the submit button, See all results) whose
   * `custom_fields` do not answer the submitted query first gets the full
   * answer for it, then calls `onSubmit` with that answer's `custom_fields`.
   * The submit shows as in progress while it waits, a second submit is
   * ignored, and typing, tapping or pressing elsewhere cancels it without
   * calling `onSubmit`. After `submitAnswerTimeoutMs`, or when the request
   * fails, `onSubmit` is called once with no `custom_fields` key: treat a
   * missing block as "no filters known". Default: false, where `onSubmit` is
   * called at once and a block that does not answer the query is marked
   * `custom_fields_stale: true`.
   */
  awaitAnswerOnSubmit?: boolean;
  /** The longest a submit waits for its answer, in milliseconds. Default: 2500. */
  submitAnswerTimeoutMs?: number;
  /**
   * How the product strip lays its cards out. `"row"` (the default) is a
   * horizontally scrolling shelf of cards. `"list"` stacks the same cards as
   * full-width rows — thumbnail on the left, title, vendor and price on the
   * right — for results that read as a list (courses, listings, documents)
   * rather than products on a shelf; the column scrolls vertically inside
   * `--aia-product-list-max-height`.
   */
  productsLayout?: ProductsLayout;
  /**
   * Fallback for a missing or failed product image. "image" (default) uses
   * the placeholder image; "initial" uses the title's first character.
   * Style initial tiles with `[data-aia-product-initial]` in CSS.
   */
  productImageFallback?: ProductImageFallback;
  /**
   * Whether product cards draw the product's `vendor` as a line above the
   * title. Default: true. Set to false when your product titles already name
   * the brand, so a card does not show it twice.
   */
  showProductVendor?: boolean;
  /**
   * Custom source for the product strip. Omit it and the strip shows the
   * items the `/suggest` response itself reports as matching the query, with
   * no extra request. Set it and the dropdown is fed by your own search
   * endpoint on the SDK's existing fetch cadence instead; the server's items
   * are then not rendered.
   *
   * The object may be re-created on every render: the hook forwards calls
   * through a stable proxy, so only setting or removing the config reaches
   * the core.
   *
   * Two consequences of that proxy, both deliberate:
   * - Swapping one live config for another (A → B, both defined) can't be told
   *   apart from a re-render, so A's cards stay on screen until the next
   *   request replaces them. Remove `products` and set it again to clear
   *   immediately.
   * - Setting a custom config mid-session shows nothing until the next
   *   `/suggest` request fires, because the product search rides that one
   *   scheduler and configuring it doesn't itself change the query. Removing
   *   the config restores the server's items at once.
   */
  products?: ProductsConfig;
  /**
   * Runs synchronously with the SDK's cards and their response items in the same order.
   * The product strip shows the returned array.
   * Does not apply to a custom products integration.
   * A throw or a result that is not an array keeps the SDK's cards.
   */
  mapProducts?: (products: Product[], items: MatchedItem[]) => Product[];
  /**
   * Called when the user activates a product card. The SDK does not navigate —
   * you decide what a selection means. Modifier / middle clicks are left to the
   * browser (so cmd-click still opens a tab) and don't fire this.
   */
  onProductSelect?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Adds a product to the cart from its card. When set, every card that isn't
   * sold out (`available: false`) shows an add-to-cart button in the bottom
   * right corner of its image; when unset, no card has one. Pressing the button
   * calls this, not `onProductSelect`, and the panel stays open. The SDK never
   * touches a cart itself.
   *
   * Return a promise to have the button show progress: it carries
   * `data-aia-cart-state="adding"` until the promise settles, then `"added"`
   * if it resolved. `"added"` stays until the card's product changes; pressing
   * again adds another unit (adding → added again). A rejection puts the
   * button back at rest.
   */
  onProductAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Custom submit button. Pass any ReactNode to replace the default button.
   * Pass `null` to render no button. Default (`undefined`) renders the built-in
   * arrow button. The library wraps the node so clicks bubble up and trigger submit.
   */
  submitButton?: ReactNode;
  /**
   * When true (default), the input is cleared and a new session starts after
   * `onSubmit` runs — on Enter and on the submit button. Set to false to leave
   * the query in place: when `onSubmit` navigates away, a cleared field
   * flashes empty until the next page paints. Call the handle's `reset()`
   * yourself when you want a fresh session.
   */
  resetOnSubmit?: boolean;
  /**
   * When true, the dropdown ends in a full-width "See all results" button,
   * shown while the field holds typed text. A click submits the query exactly
   * as Enter and the submit button do (`onSubmit` runs, then `resetOnSubmit`
   * applies), so an `onSubmit` that opens your results page takes the shopper
   * there. With it on, the dropdown keeps its full width at every step, the
   * empty starting state included, instead of narrowing to fit plain
   * options. Style it with the `--aia-see-all-*` custom properties.
   * Default: false.
   */
  seeAllResults?: boolean;
}

export interface UseAIAutocompleteOptions {
  /**
   * Called on Enter with the final structured query. A promise it returns
   * ends `isSubmitting` when it settles.
   */
  onSubmit?: (result: AutocompleteResult) => void | PromiseLike<unknown>;
  /**
   * Called after every successful suggestion round-trip with the structured
   * query as the SDK now understands it — see `AIAutocompleteProps.onResult`.
   * A hand-rolled submit should hand the consumer the same shape; build it
   * with `buildSubmitResult(text, completedParams, skippedParams, { identifiedParams, isReady })`.
   */
  onResult?: (result: AutocompleteResult) => void;
  onError?: (error: Error) => void;
  optionOverrides?: OptionOverrides;
  maskCompletedText?: boolean;
  apiConfig?: APIConfig;
  /**
   * Optional user context. Include whatever you know about the user — a
   * profile, preferences, workspace, anything — to personalize suggested
   * parameters and options to them. May be re-created on every render; only
   * a genuinely different value reaches the core (same JSON.stringify
   * comparison used for `apiConfig`).
   */
  additionalContext?: Record<string, unknown>;
  /**
   * BCP 47 language tag (e.g. `"es"`), sent with every suggestion request.
   * Default: the browser language (`navigator.language`), else `"en-US"`.
   */
  language?: string;
  /** Sends currency context with suggestions when the code and a finite positive rate are set. */
  currency?: CurrencyOptions;
  /**
   * Your product id. When set, what the dropdown offers before anything is
   * typed is read from a cacheable URL for your product, with no credential,
   * instead of a suggestion request; it falls back to a suggestion request
   * when it cannot be read.
   */
  productId?: string;
  /**
   * Stable id for this visitor, kept by the host across page loads. Rides on
   * telemetry events so searches can be joined to what the visitor does
   * afterwards. Must be a UUID v4; omit to send none. A function is called
   * only once the server has funnel telemetry on.
   */
  visitorId?: string | (() => string | undefined);
  /**
   * Whether the visitor allowed analytics: `true`, `false`, or a function
   * returning either, or `undefined` while they have not answered. Once
   * allowed, and while the feature is enabled for your account, a site that
   * passes no `visitorId` gets one kept in the first-party cookie `aia_vid`
   * (a UUID v4, one year, renewed on use). Declined, that cookie is removed.
   * Omit it and the SDK never touches the cookie. Ignored when `visitorId` is
   * passed. A changed boolean applies at once; after a function's answer
   * changes, call `refreshAnalyticsConsent()`.
   */
  analyticsConsent?: boolean | (() => boolean | undefined);
  columns?: number;
  /**
   * SDK surface identifier — sent as meta.source on both /api/suggest and
   * telemetry events. Set automatically by the Tier 1 `<AIAutocomplete />`
   * component. Consumers using the hook directly should leave this unset
   * (defaults to "headless-sdk").
   * @internal
   */
  source?: "full-sdk" | "headless-sdk";
  /** When the dropdown appears. Default: "auto". */
  dropdownTrigger?: "auto" | "manual" | "hidden";
  /** Where the dropdown opens relative to the input. Affects arrow-key direction (ArrowUp descends into the options when "above"). Default: "below". */
  optionsPosition?: "above" | "below";
  /** When true (default), the dropdown closes when the input loses focus. Set to false to keep it open whenever options are available. */
  closeDropdownOnBlur?: boolean;
  /**
   * Whether picking an option puts focus in the input. Default `"auto"`:
   * where the pointer hovers (a desktop) it does; on a touch device it does
   * not, and a tapped pick blurs the input, so the keyboard goes away and the
   * next question's options are in view (the dropdown stays open; a tap on
   * the input or a chip brings the keyboard back). A pick made from the
   * keyboard (Enter) keeps focus. `"always"` focuses on every device, which
   * keeps the keyboard up on a phone. `"never"`: a pick never focuses the
   * input. On a touch device a tapped pick still puts the keyboard away, as
   * with `"auto"`.
   */
  focusInputOnSelect?: "auto" | "always" | "never";
  /**
   * Whether anything is offered before the shopper types. Default `true`.
   * Set to `false` to request and show nothing while the input is empty: no
   * starting-state request, a closed dropdown, and no lead-in or hint in the
   * box. Typed text works as usual. Unlike `dropdownTrigger`, it hides only
   * the starting state; `autoFocus` only decides focus on mount.
   */
  startingState?: boolean;
  /** When true (default), the starting state's lead-in text is written before the first picked option. Set to false to show it as a hint only: a pick writes just the option. */
  prependPlaceholder?: boolean;
  /** When true (default), non-tappable options are rendered in the dropdown alongside tappable ones. Set to false to hide them entirely. */
  showNonTappableOptions?: boolean;
  /**
   * When true, a plain question of two or more options past the starting
   * state leads with an All option, pictured with the first options'
   * pictures; picking it skips the question. The price question, which
   * declines the bound with its own "any price", gets none. Default false.
   */
  allOption?: boolean;
  /**
   * When true (default), a location parameter without options searches the
   * server's location search (cities, addresses, landmarks) as the user types
   * in its field. Set to false to keep the field but take typed text only, so
   * nothing the user types is sent for a lookup.
   */
  locationSearch?: boolean;
  /**
   * When true (default), `dropdownProps` asks the dropdown to draw each
   * option's `icon_svg` before its text. Set to false for text-only rows.
   */
  showOptionIcons?: boolean;
  /**
   * When true (default), `dropdownProps` asks the dropdown to draw each
   * option's `image_url` as a thumbnail before its text. Set to false for
   * rows without pictures.
   */
  showOptionImages?: boolean;
  /**
   * When true (default), `dropdownProps` asks the dropdown to show each
   * option's `item_count` at the row's trailing edge. Set to false to hide
   * the counts.
   */
  showOptionCounts?: boolean;
  /**
   * When true (default), `dropdownProps` asks the dropdown to render its
   * trailing "skip" button (see `AIAutocompleteProps.showSkipButton`). Set to
   * false to hide it.
   */
  showSkipButton?: boolean;
  /** Called when the input gains focus. */
  onFocus?: () => void;
  /** Called when the input loses focus. */
  onBlur?: () => void;
  /**
   * When true (default), the dropdown renders a horizontal row of product
   * cards below the options grid whenever it has products to show: by default
   * the items the `/suggest` response reports as matching the query, or the
   * results of a custom `products` search. Set to false to render no strip
   * and run no custom search.
   */
  showProducts?: boolean;
  /**
   * When true (default), a submit and a product card tap show that they took
   * while the page they open loads: the submit controls and the tapped card
   * show a spinner, and a repeat of the same tap is ignored until it is over
   * (a promise the handler returned settles, the input changes, the shopper
   * presses or types somewhere else, the page is shown again from the
   * back/forward cache, or 8 seconds pass). Set to false to turn
   * all of it off: nothing is marked, and every press calls your handler.
   */
  submitProgress?: boolean;
  /**
   * When true, a submit (Enter, the submit button, See all results) whose
   * `custom_fields` do not answer the submitted query first gets the full
   * answer for it, then calls `onSubmit` with that answer's `custom_fields`.
   * The submit shows as in progress while it waits, a second submit is
   * ignored, and typing, tapping or pressing elsewhere cancels it without
   * calling `onSubmit`. After `submitAnswerTimeoutMs`, or when the request
   * fails, `onSubmit` is called once with no `custom_fields` key: treat a
   * missing block as "no filters known". Default: false, where `onSubmit` is
   * called at once and a block that does not answer the query is marked
   * `custom_fields_stale: true`.
   */
  awaitAnswerOnSubmit?: boolean;
  /** The longest a submit waits for its answer, in milliseconds. Default: 2500. */
  submitAnswerTimeoutMs?: number;
  /**
   * How the product strip lays its cards out. `"row"` (the default) is a
   * horizontally scrolling shelf of cards. `"list"` stacks the same cards as
   * full-width rows — thumbnail on the left, title, vendor and price on the
   * right — for results that read as a list (courses, listings, documents)
   * rather than products on a shelf; the column scrolls vertically inside
   * `--aia-product-list-max-height`.
   */
  productsLayout?: ProductsLayout;
  /**
   * Fallback for a missing or failed product image. "image" (default) uses
   * the placeholder image; "initial" uses the title's first character.
   * Style initial tiles with `[data-aia-product-initial]` in CSS.
   */
  productImageFallback?: ProductImageFallback;
  /**
   * Whether product cards draw the product's `vendor` as a line above the
   * title. Default: true. Set to false when your product titles already name
   * the brand, so a card does not show it twice.
   */
  showProductVendor?: boolean;
  /**
   * Custom source for the product strip. Omit it and the strip shows the
   * items the `/suggest` response itself reports as matching the query, with
   * no extra request. Set it and the dropdown is fed by your own search
   * endpoint on the SDK's existing fetch cadence instead; the server's items
   * are then not rendered.
   *
   * The object may be re-created on every render: the hook forwards calls
   * through a stable proxy, so only setting or removing the config reaches
   * the core.
   *
   * Two consequences of that proxy, both deliberate:
   * - Swapping one live config for another (A → B, both defined) can't be told
   *   apart from a re-render, so A's cards stay on screen until the next
   *   request replaces them. Remove `products` and set it again to clear
   *   immediately.
   * - Setting a custom config mid-session shows nothing until the next
   *   `/suggest` request fires, because the product search rides that one
   *   scheduler and configuring it doesn't itself change the query. Removing
   *   the config restores the server's items at once.
   */
  products?: ProductsConfig;
  /**
   * Runs synchronously with the SDK's cards and their response items in the same order.
   * The product strip shows the returned array.
   * Does not apply to a custom products integration.
   * A throw or a result that is not an array keeps the SDK's cards.
   */
  mapProducts?: (products: Product[], items: MatchedItem[]) => Product[];
  /**
   * Called when the user activates a product card. The SDK does not navigate —
   * you decide what a selection means. Modifier / middle clicks are left to the
   * browser (so cmd-click still opens a tab) and don't fire this.
   */
  onProductSelect?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Adds a product to the cart from its card. When set, every card that isn't
   * sold out (`available: false`) shows an add-to-cart button in the bottom
   * right corner of its image; when unset, no card has one. Pressing the button
   * calls this, not `onProductSelect`, and the panel stays open. The SDK never
   * touches a cart itself.
   *
   * Return a promise to have the button show progress: it carries
   * `data-aia-cart-state="adding"` until the promise settles, then `"added"`
   * if it resolved. `"added"` stays until the card's product changes; pressing
   * again adds another unit (adding → added again). A rejection puts the
   * button back at rest.
   */
  onProductAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  value?: string;
  completedParams?: CompletedParamState[];
  onChange?: (value: string) => void;
  onParamsChange?: (params: CompletedParamState[]) => void;
  /**
   * Tier 1 helper. Invoked by the core when re-edit / Backspace flows need
   * the editor caret parked at a specific plain-text offset. The Tier 1
   * `<AIAutocomplete />` component supplies this from its inputRef; headless
   * consumers can ignore it.
   * @internal
   */
  setCursor?: (offset: number) => void;
}

export interface UseAIAutocompleteReturn {
  multiSelectView: { picked: string[] } | null;
  toggleMultiSelectOption: (option: SuggestionOption) => void;
  commitMultiSelect: () => void;
  completedParams: CompletedParamState[];
  /**
   * Suggestions the user dismissed with the skip key (→). Not rendered
   * anywhere — pass them to `buildSubmitResult` (or read them for your own
   * telemetry) so a hand-rolled submit carries the same `text: "skipped"`
   * entries the SDK's own requests do.
   */
  skippedParams: SkippedParamState[];
  /**
   * Params the server identified in the user's own words. Already rendered
   * through `segments`; exposed so a hand-rolled submit can pass them to
   * `buildSubmitResult` and report the same `identified_params` the SDK's
   * own results carry.
   */
  identifiedParams: IdentifiedParamState[];
  suggestionPills: Suggestion[];
  setActivePill: (index: number) => void;
  /**
   * Skip the active pill — same action as pressing → at the end of the input.
   * The built-in dropdown's skip button calls this; hand-rolled skip
   * affordances call it directly. The skipped suggestion joins
   * `skippedParams`.
   */
  skipActivePill: () => void;
  removeLastParam: () => void;
  reset: () => void;
  /**
   * Runs mapProducts synchronously on the shown items again without a request.
   * Keeps the same cards while updating their content.
   * Does nothing without mapProducts or with a custom products integration.
   */
  refreshProducts: () => void;
  /**
   * Prepare the typed word before you build a submit result from your own button.
   * A typed value with no pill yet joins `identifiedParams` only in this call. Read `getState()` after it.
   */
  prepareSubmit: () => void;
  /** Read the current state, including changes from prepareSubmit(). */
  getState: () => CoreState;
  /**
   * The structured query as it stands, as `onResult` and `onSubmit` deliver
   * it. Its `custom_fields` are the last response's: `custom_fields_stale`
   * marks a block that does not answer this query.
   */
  getResult: () => AutocompleteResult;
  /**
   * The result to submit from your own button, with `custom_fields` that
   * answer it: prepares the submit as `prepareSubmit()` does, then waits for
   * the answer to the query when the stored one is for another, for up to
   * `submitAnswerTimeoutMs`. Resolves without a `custom_fields` key when no
   * answer came, and to null when there is nothing to submit (the input
   * changed while it waited, or a submit is already in progress).
   */
  awaitSubmitResult: () => Promise<AutocompleteResult | null>;
  /**
   * Records a submit in telemetry. Enter is recorded by the SDK; call this
   * from a submit button you render, so each submit is counted once.
   */
  recordSubmit: (result: AutocompleteResult) => void;
  /**
   * Marks a submit you ran from your own button as in progress
   * (`isSubmitting`): call it right after your handler, with what the handler
   * returned. A promise ends it when it settles; otherwise it ends when the
   * input changes, when the page is shown again from the back/forward cache,
   * or after 8 seconds. Enter is marked by the SDK.
   */
  holdSubmit: (returned?: unknown) => void;
  /**
   * Ends whatever is in progress, a submit or a product selection, at once:
   * call it when the work your handler started is done and the shopper is
   * still on the page (a quick view opened, inline results drawn).
   */
  endSubmitProgress: () => void;
  /** The search in progress, or `undefined` until the feature is enabled for your account. Read it in your submit or product handler. */
  getSearchId: () => string | undefined;
  /** The visitor id the events carry right now, or `undefined` while there is none. */
  getVisitorId: () => string | undefined;
  /** Reads `analyticsConsent` again now, after the visitor changes their choice. */
  refreshAnalyticsConsent: () => void;
  /**
   * A submit is in progress: `onSubmit` ran and the page it opens has not
   * taken over yet. Enter is ignored meanwhile; skip your own button's submit
   * while it is true.
   */
  isSubmitting: boolean;
  /**
   * The `id` of the product whose selection is in progress (`onProductSelect`
   * ran, its page has not taken over yet), else null. Selecting it again
   * is ignored meanwhile; another product goes through and takes its place.
   */
  selectingProductId: string | null;
  segments: Segment[];
  newParamId: string | null;
  clearNewParamId: () => void;
  suggestions: Suggestion[];
  activeIndex: number;
  isReady: boolean;
  isLoading: boolean;
  isFocused: boolean;
  isDropdownOpen: boolean;
  /**
   * Whether the active (leading) pill should render selected (full opacity)
   * rather than the de-emphasized `first` tier. In `auto` trigger this is true
   * only while a dropdown option is highlighted; in `manual` it's true once the
   * pill has been tapped (the dropdown is open).
   */
  isActivePillSelected: boolean;
  /** The chips whose removal finds items when the search found none, largest total first. */
  blockingChips: BlockingChip[];
  placeholderText: string;
  listboxId: string;
  error: Error | null;
  /**
   * What the product strip shows: the items the latest `/suggest` response
   * reported as matching the query, or the results of a custom `products`
   * search. Already spread into `dropdownProps` — read it directly only if
   * you render your own strip.
   */
  products: Product[];
  /**
   * The catalog report the latest response carried, or null when it
   * carried none: which of the query's constraints the catalog applied, which
   * it dropped, and how many items (and which) the applied ones left
   * standing. Null is "no news", not an empty catalog.
   */
  customFields: CustomFieldsReport | null;
  /**
   * Announce a product selection (fires `onProductSelect`). The built-in
   * dropdown calls this for you; hand-rolled strips call it themselves. The SDK
   * never navigates.
   */
  selectProduct: (product: Product) => void;
  /**
   * Add a product to the cart through `onProductAddToCart`. The built-in
   * dropdown's cart buttons call this for you; hand-rolled strips call it
   * themselves. Resolves once the handler's promise settles and rejects with
   * its error. Without a handler it does nothing.
   */
  addProductToCart: (product: Product) => Promise<void>;
  /** Tier 1 helper: forward plain-text input to the core (autocapitalize handled). */
  handleTextChange: (value: string) => void;
  /** Tier 1 helper: forward the editor text while an IME composes. Only completions for the word are shown. */
  handleCompositionText: (value: string) => void;
  /** Tier 1 helper: forward keyboard events to the core. */
  handleKeyDown: (e: KeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => void;
  /** Tier 1 helper: notify the core of focus state. */
  setFocused: (focused: boolean) => void;
  /** Tier 1 re-edit: snapshot of the bold param currently being re-edited (null when not editing). */
  editingParam: CompletedParamState | null;
  /**
   * Set while the user is picking a date for a span the server identified as
   * one — "september 5th" in "fly to vegas on september 5th". Null otherwise.
   */
  editingIdentified: {
    id: string;
    parameter: string;
    anchor: number;
    tail: number;
    iso: string | null;
  } | null;
  /** Tier 1 re-edit: plain-text offset where the editing region starts (null when not editing). */
  editingAnchor: number | null;
  /** Tier 1 helper: latest known caret offset within the editor. Promote paths stamp this with the position the caret should land after a completion. */
  caretOffset: number | null;
  /** Tier 1 re-edit: enter re-edit mode for the bold param with the given id. */
  startEditingParam: (paramId: string) => void;
  /** Remove the chip (completed or identified) with the given id (the chip's "×", `showChipRemove`); the same result as Backspace at the chip's trailing edge. Returns false when no chip has that id. */
  removeParam: (paramId: string) => boolean;
  /** Tier 1 re-edit: exit re-edit mode. */
  exitEditMode: () => void;
  /** Tier 1 re-edit: update caret tracking after a text-input event (extends edit tail). */
  handleCaretAfterInput: (offset: number | null) => void;
  /** Tier 1 re-edit: update caret on a selection-only move (may exit edit mode). */
  handleCaretMove: (offset: number | null) => void;
  /** Tier 1 re-edit: replace the bold param being edited with the given text. Returns true when applied. */
  replaceEditingRange: (replacement: string) => boolean;
  inputProps: {
    value: string;
    placeholder: string | undefined;
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
    onFocus: () => void;
    onBlur: () => void;
    role: "combobox";
    "aria-expanded": boolean;
    "aria-activedescendant": string | undefined;
    "aria-autocomplete": "list";
    "aria-controls": string;
  };
  dropdownProps: AIAutocompleteDropdownProps;
}

export interface AIAutocompleteDropdownProps {
  suggestions: Suggestion[];
  activeIndex: number;
  /**
   * An option row was picked. In a multi_select question `how.commit` is true
   * when the tap landed on the row's text rather than its checkbox: answer
   * with the option right away instead of only ticking it.
   */
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  onHighlight: (index: number) => void;
  /**
   * The pointer left option `index`. Clear the highlight if it is still on
   * that option (the hook wires the core's `clearHighlight`): a hover
   * highlight that outlived the hover made Enter pick an option the pointer
   * was no longer on instead of submitting the search.
   */
  onUnhighlight?: (index: number) => void;
  isOpen: boolean;
  id: string;
  className?: string;
  /** Pills to render inside the dropdown. Provided by `dropdownProps` from the hook. */
  pills?: Suggestion[];
  /** Called when a pill inside the dropdown is clicked. Provided by `dropdownProps` from the hook. */
  onPillClick?: (index: number) => void;
  /** Whether to render pills inside the dropdown. Default: true. Tier 2 consumers who render their own pills should set this to false. */
  showPills?: boolean;
  /**
   * Skip the active pill — the pill bar's trailing "skip" button routes here.
   * Provided by `dropdownProps` from the hook (wired to `skipActivePill`).
   * The button only renders when this is set.
   */
  onSkip?: () => void;
  /**
   * Whether the pill bar ends in the "skip" trailing button. Default: true
   * (the hook's `dropdownProps` already folds in the `showSkipButton` option
   * and hides the button during re-edit). Requires `onSkip` and real `pills`;
   * with `showPills` false the bar renders as a skip-only row holding just
   * the button.
   */
  showSkipButton?: boolean;
  /**
   * Whether option rows draw their `icon_svg` before the text. Default: true
   * (the hook's `dropdownProps` folds in the `showOptionIcons` option).
   */
  showOptionIcons?: boolean;
  /**
   * Whether option rows draw their `image_url` as a square thumbnail before
   * the text, in place of the icon. Default: true (the hook's `dropdownProps`
   * folds in the `showOptionImages` option).
   */
  showOptionImages?: boolean;
  /**
   * Whether option rows show their `item_count` at the trailing edge.
   * Default: true (the hook's `dropdownProps` folds in the
   * `showOptionCounts` option).
   */
  showOptionCounts?: boolean;
  /**
   * Extra disabled gate for the skip button beyond `isLoading`. Provided by
   * `dropdownProps` from the hook (wired to `inSelectionAnimation`): the
   * UI-facing loading flag is deliberately suppressed during the ~170ms
   * post-selection window, but `skipActivePill` no-ops in it — the button
   * renders disabled instead of swallowing clicks silently. Default: false.
   */
  skipDisabled?: boolean;
  /** Whether the active pill renders selected (full opacity) vs. the `first` tier. Provided by `dropdownProps` from the hook. Default: false. */
  activeSelected?: boolean;
  /** True while a fetch for the latest query is in flight. Replaces options/pills with a skeleton. */
  isLoading?: boolean;
  /** True while the loading skeleton fades out before the response's options replace it. Provided by `dropdownProps` from the hook. */
  skeletonExiting?: boolean;
  /** When the input has no typed text, the footer hint reads "tab to select". Provided by `dropdownProps` from the hook. */
  isInputEmpty?: boolean;
  /**
   * The widget language, provided by `dropdownProps` from the hook.
   * UI languages: en, es, fr, pt-BR, it, tr, id, pl, de, nl, sv, nb, da, fi, ja, ko, zh-CN and zh-TW.
   * Unsupported languages use English.
   */
  language?: string;
  /** Product cards to render below the options grid. Provided by `dropdownProps` from the hook. Empty (the default) renders no strip. */
  products?: Product[];
  /** Called when a product card is activated. Provided by `dropdownProps` from the hook. */
  onProductSelect?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Called when a card's add-to-cart button is pressed. When set, every card
   * that isn't sold out draws the button; when unset, none do. Provided by
   * `dropdownProps` from the hook when `onProductAddToCart` is set. Return a
   * promise to have the button show `data-aia-cart-state="adding"`, then
   * `"added"` once it resolves, until the card's product changes.
   */
  onProductAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  /** How the product strip lays its cards out — see the Tier 1 prop of the same name. Default: `"row"`. */
  productsLayout?: ProductsLayout;
  /**
   * Fallback for a missing or failed product image. "image" (default) uses
   * the placeholder image; "initial" uses the title's first character.
   * Style initial tiles with `[data-aia-product-initial]` in CSS.
   */
  productImageFallback?: ProductImageFallback;
  /**
   * Whether product cards draw the product's `vendor` as a line above the
   * title. Default: true. Set to false when your product titles already name
   * the brand, so a card does not show it twice.
   */
  showProductVendor?: boolean;
  /**
   * Called when focus moves into / out of the product strip. The panel closes
   * on blur by default and the input blurs the instant a card takes focus, so
   * without this a card is unreachable by Tab. Provided by `dropdownProps`
   * from the hook (wired to `setFocused`).
   */
  onProductFocusChange?: (focused: boolean) => void;
  /**
   * Where the dropdown opens relative to the input. When `"above"`, the dropdown
   * positions itself above (and reverses its internal layout so options sit
   * nearest the input). Provided by `dropdownProps` from the hook, so headless
   * consumers get the same above/below behavior as Tier 1 with no extra CSS.
   * Default: `"below"`.
   */
  optionsPosition?: "above" | "below";
  /**
   * How the active pill is answered. `"date"` and `"date-range"` render a
   * calendar in place of the options grid, and `suggestions[0].options` then
   * carries that month's cells rather than the parameter's own options — the
   * core swaps them before they reach here. A `"date-range"` parameter is
   * answered by two taps of that calendar, a start and an end, committed as one
   * span. `"time"` renders the time wheel in place of the options grid, drawn
   * from `timeView`. `"location"` (a location parameter that came with no
   * options) renders a search field over the server's location search, drawn
   * from `locationView`. Provided by `dropdownProps` from the hook.
   * Default: `"options"`.
   */
  formatType?: FormatType;
  /** The month the calendar shows. Null unless `formatType` is a calendar one. Provided by `dropdownProps` from the hook. */
  dateView?: DateMonthView | null;
  /** `YYYY-MM-DD` already held by the param being re-edited, so its cell reads as the current answer. Provided by `dropdownProps` from the hook. */
  selectedDateIso?: string | null;
  /** Both ends of a range param being re-edited, so both cells read as the current answer. Provided by `dropdownProps` from the hook. */
  selectedDateRange?: DateRange | null;
  /** The first end of a range picked so far, while the user chooses the second. On a single-date question (`formatType: "date"`) it is the known start of the range whose end is asked: days before it are dimmed and cannot be picked. Provided by `dropdownProps` from the hook. */
  dateRangeStart?: string | null;
  /** Days other answers already hold, boxed on the calendar for reference and still pickable. Provided by `dropdownProps` from the hook. */
  dateReferences?: readonly string[];
  /** Page the calendar back a month. Provided by `dropdownProps` from the hook. */
  onPreviousMonth?: () => void;
  /** Page the calendar forward a month. Provided by `dropdownProps` from the hook. */
  onNextMonth?: () => void;
  /** What the time wheel shows. Null unless `formatType` is `"time"`. Provided by `dropdownProps` from the hook. */
  timeView?: TimeView | null;
  multiSelectView?: { picked: string[] } | null;
  onMultiSelectCommit?: () => void;
  /**
   * Set to draw the full-width "See all results" button below the products;
   * a click calls it. `<AIAutocomplete seeAllResults>` sets it to its own
   * submit while the field holds typed text. Omitted → no button.
   */
  onSeeAllResults?: () => void;
  /**
   * A submit is in progress: the "See all results" button shows a spinner and
   * ignores a press. Provided by `dropdownProps` from the hook. Default false.
   */
  seeAllBusy?: boolean;
  /**
   * The `id` of the product whose selection is in progress: its card shows a
   * spinner. Provided by `dropdownProps` from the hook. Default null.
   */
  busyProductId?: string | null;
  /**
   * Keep the panel at its full width at every step instead of hugging its
   * options, so drawing "See all results" never changes its width.
   * `<AIAutocomplete seeAllResults>` sets it, the empty starting state
   * included. Default false.
   */
  fullWidth?: boolean;
  /** The user turned the time wheel; commits nothing. Provided by `dropdownProps` from the hook. */
  onTimeChange?: (minutes: number) => void;
  /** The time wheel's Done — answer the pill. Provided by `dropdownProps` from the hook. */
  onTimeCommit?: () => void;
  /** What the location search field shows. Null unless `formatType` is `"location"`. Provided by `dropdownProps` from the hook. */
  locationView?: LocationView | null;
  /** True while a saved answer is being re-edited; a location field then takes focus with it selected. Provided by `dropdownProps` from the hook. */
  isReediting?: boolean;
  /** The location field's text changed. Provided by `dropdownProps` from the hook. */
  onLocationQuery?: (query: string) => void;
  /** ArrowDown / ArrowUp in the location field. Provided by `dropdownProps` from the hook. */
  onLocationMove?: (delta: number) => void;
  /** Answer the location pill: the place at `index`, else the highlighted place, else the typed text. Provided by `dropdownProps` from the hook. */
  onLocationCommit?: (index?: number) => void;
  /** The location field took or let go of focus. Provided by `dropdownProps` from the hook. */
  onLocationFocusChange?: (focused: boolean) => void;
  /**
   * Whether the widget has focus. A location field takes focus while it does,
   * so the user types straight into it. Provided by `dropdownProps` from the hook.
   */
  isFocused?: boolean;
  /**
   * Color mode for a **standalone** dropdown. When set, the dropdown scopes the
   * SDK's design tokens to its own root (adds the `magicx-aia` class +
   * `data-mode`), so headless consumers don't need to wrap it in a
   * `.magicx-aia` element. `"auto"` follows `prefers-color-scheme`.
   *
   * Leave it unset when the dropdown is rendered inside a `.magicx-aia`
   * ancestor (e.g. Tier 1, or your own themed wrapper) — it then inherits that
   * ancestor's tokens and mode, and self-scoping would override them.
   */
  mode?: "light" | "dark" | "auto";
}
