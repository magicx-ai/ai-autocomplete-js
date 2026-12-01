import type { DateMonthView } from "./date/dateGrid";
import type { FormatType } from "./date/formatType";
import type { LocationView } from "./location/location";
import type {
  APIConfig,
  AppearanceMode,
  AutocompleteResult,
  CompletedParamState,
  CurrencyOptions,
  CustomFieldsReport,
  IdentifiedParamState,
  MatchedItem,
  OptionOverrides,
  Product,
  ProductImageFallback,
  ProductsConfig,
  ProductsLayout,
  Segment,
  SkippedParamState,
  Suggestion,
  SuggestionOption,
} from "./shared-types";
import type { TimeView } from "./time/time";
import type { BlockingChip } from "./utils/blockingChips";

/**
 * Raw, user/network/internal-driven fields. The store holds *only* these —
 * derived state is recomputed lazily on read. See {@link CoreDerivedState}.
 */
export interface CoreInputState {
  text: string;
  /**
   * The editor text while an IME composes a syllable (`text`), and the
   * committed `text` it was composed over (`over`). Null when no composition
   * shows text that differs from `text`. Option rows match their bold part
   * against it, so the bold part follows what the user sees. It is ignored
   * once `text` no longer equals `over`.
   */
  composing: { text: string; over: string } | null;
  completedParams: CompletedParamState[];
  /**
   * Server-identified params from the latest response. Revisable: replaced
   * wholesale per response, dropped when their text is edited away. Never
   * override or overlap completed params.
   */
  identifiedParams: IdentifiedParamState[];
  /**
   * Suggestions the user dismissed with the skip key (→). Held apart from
   * `completedParams` because they have no text in the input; folded into the
   * wire `completed_params` array (as `text: "skipped"`) on every request and
   * on the submit result. Cleared by `reset()` and when the input returns to
   * the starting state (nothing picked, at most the lead-in typed);
   * otherwise append-only — see {@link SkippedParamState} for why skips of a
   * since-filled type are filtered at build time rather than pruned here.
   */
  skippedParams: SkippedParamState[];
  /**
   * Open while the user has unresolved trailing text: anchored at the covered
   * offset where they started typing, snapshotting the actionable suggestions
   * that were on screen. While open, fetches carry `recently_suggested`
   * (snapshot ∪ current on-screen suggestions). Closes when the trailing text
   * becomes covered by a completed/identified param, is deleted back to the
   * anchor, is consumed by an option selection, or on reset().
   */
  pendingSpan: { anchor: number; snapshot: Suggestion[] } | null;
  suggestions: Suggestion[];
  /**
   * What the product strip shows. By default the items the latest `/suggest`
   * response reported as matching the query (`custom_fields.items.matched`,
   * mapped onto `Product`), replaced on every response and empty when the
   * response carried none — so the strip never shows items belonging to an
   * older query. With `opts.products` configured, the results of the latest
   * custom search instead, already transformed and capped by its `limit`,
   * cleared on an empty query and on a failed fetch/transform. Always empty
   * while `opts.showProducts` is false.
   */
  products: Product[];
  /**
   * Whether the latest applied response said the server completes the word
   * being typed (`meta.traditional_autocomplete`). While true the typed text
   * filters the active question's options by word start, the way the server
   * matches, so a fragment inside a word does not hold the request back.
   */
  traditionalAutocomplete: boolean;
  /**
   * Whether the server's location search is reachable. True from the start:
   * the SDK calls `…/locations/autocomplete` directly, with no signal needed
   * from `/suggest`. Set false for the rest of this instance once that route
   * answers 404 (a server without it), after which a location pill's search
   * field only takes typed text.
   */
  locationAutocomplete: boolean;
  /**
   * The catalog report the latest applied response carried, or null
   * when it carried none. Replaced wholesale per response, so it always
   * describes the suggestions on screen: which of the query's constraints the
   * catalog applied, which it had to drop, and how many items (and which) the
   * applied ones left standing. Null is "no news", not an empty catalog — a
   * response reads no catalog when it has no option-bearing parameter to
   * offer. See {@link CustomFieldsReport}.
   */
  customFields: CustomFieldsReport | null;
  /**
   * The consumer's {@link OptionSource} request for the pill on screen — the
   * active suggestion, or the completed param being re-edited. `type` is the
   * suggestion type it was asked for and `query` the phrase it was asked with;
   * the answer itself is written into that suggestion's (or param's) `options`
   * so every reader of those — filtering, exact-match promotion, the re-edit
   * cache — sees it without knowing where it came from. Null when no source
   * owns the pill on screen. Owned by `OptionSourceController`.
   */
  optionSearch: { parameter: string; query: string; status: "loading" | "done" } | null;
  activeDropdownIndex: number;
  /**
   * The pointer set `activeDropdownIndex`, and no key has moved it since. A
   * list drawn under a resting cursor gets a highlight nobody chose, so a
   * checkbox list's Space and Enter leave such a row alone.
   */
  highlightByPointer: boolean;
  newParamId: string | null;
  isLoading: boolean;
  isReady: boolean;
  error: Error | null;

  // Internal tracking
  filterBase: number;
  filterInProgress: boolean;
  pillTapped: boolean;
  skipNextFetch: boolean;
  lastRawQuery: string;
  isFocused: boolean;
  /**
   * The open dropdown stays up through a blur. Latched on while the panel is
   * open and focused on a touch-primary device, and released by the next tap
   * outside the widget, so dismissing the keyboard leaves the panel on screen.
   * See controllers/holdOpenController.ts.
   */
  dropdownHeld: boolean;
  /**
   * The location pill's search field (inside the dropdown) holds focus, or is
   * about to: set by the field on press and before it focuses itself, ahead
   * of the main input's blur. Counts as focus for the dropdown's blur gate and
   * for the `focus` / `blur` events, so moving into the field neither closes
   * the panel nor tells the consumer the widget lost focus.
   */
  locationFieldFocused: boolean;
  /**
   * A submit is in progress: `onSubmit` ran and the page it opens has not
   * taken over yet. The submit controls show a spinner and a further submit
   * by any route is ignored. It ends when a promise `onSubmit` returned
   * settles, when the input changes, when the shopper presses or types
   * somewhere else on the page, when the page is shown again from the
   * back/forward cache, on `endSubmitProgress()`, or after 8 seconds.
   */
  isSubmitting: boolean;
  /**
   * The `id` of the product whose selection is in progress (`onProductSelect`
   * ran, its page has not taken over yet), else null. Its card shows a
   * spinner and selecting it again is ignored; another product goes through
   * and takes its place. It ends like `isSubmitting`, and when the products
   * change.
   */
  selectingProductId: string | null;

  /**
   * Re-edit state: while non-null, the user is editing a bold completed param.
   * The snapshot stays here even after the param is removed from
   * `completedParams` (when typing/backspace replaces its text), so the
   * dropdown can keep filtering the cached options.
   */
  editingParam: CompletedParamState | null;
  /** Plain-text offset where the edited param started (anchor for the edit region). */
  editingAnchor: number | null;
  /** Plain-text offset of the right edge of the edit region. Caret outside [anchor, tail] exits edit mode. */
  editingTail: number | null;
  /** Current caret offset within the editor. Tracked via DOM `selectionchange`. */
  caretOffset: number | null;

  /**
   * True for ~170ms after a user-initiated option selection so the press
   * animation can finish before the dropdown switches to its loading skeleton.
   * Set by selectOption / ReEditManager.selectOption, cleared by a timer.
   */
  inSelectionAnimation: boolean;

  /**
   * The options that were on screen when the user answered, held while the
   * answer's request is in flight so the loading skeleton draws *those* rows —
   * same count, same widths, same columns — instead of the next cached pill's.
   * Display-only: the active suggestion is unaffected, so nothing can select
   * from it. Null outside that window, and for a calendar answer (day cells
   * have no skeleton form).
   */
  skeletonOptions: SuggestionOption[] | null;
  /**
   * The question `skeletonOptions` were answering — the dropdown's active
   * pill at pick time (or the pill being re-edited). See `dropdownSuggestion`.
   */
  skeletonSuggestion: Suggestion | null;
  /**
   * For a multi-select answer, the values that were ticked when Done was
   * pressed, so the mirrored checkbox list fades out still showing them.
   * Null otherwise.
   */
  skeletonPicked: string[] | null;
  /**
   * Whether the answer's request has started since `skeletonOptions` was set.
   * Lets the derive layer tell "the request settled" (fade the skeleton out)
   * from "the request hasn't started yet" without a follow-up write — see
   * `skeletonExiting`.
   */
  skeletonRequested: boolean;

  /**
   * Which month the datepicker is showing, when one is showing at all.
   *
   * `key` scopes the view to the pill it was opened for (see `dateViewKey` in
   * `derive/state.ts`). A stale key is ignored rather than cleared, so moving
   * to a different date pill starts at the default month without any of the
   * flows that change the active pill — selection, skip, a landing response,
   * re-edit — having to remember to reset this.
   */
  dateViewMonth: (DateMonthView & { key: string }) | null;

  /**
   * The first end of a range the user is part-way through picking, as
   * `YYYY-MM-DD`, or null when no pick is in progress. Surfaces to readers as
   * the derived `dateRangeStart`, the way `dateViewMonth` surfaces as
   * `dateView`.
   *
   * Only meaningful while `activeFormatType` is `"date-range"`, where a date is
   * answered in two taps. `key` names the parameter the pick belongs to (see
   * `dateViewKey`), and unlike `dateViewMonth` a stale one is not merely
   * ignored — it is cleared, by the invariant in `AIAutocomplete`'s
   * constructor. Scoping alone would only HIDE it, and every key it can carry
   * reproduces exactly later in a session: the same pill type re-suggested, the
   * same param re-edited, the same span re-tapped. A resurrected start would
   * then pair with an unrelated tap and commit a span nobody chose.
   */
  pendingRangeStart: { iso: string; key: string } | null;

  /**
   * The time the user has moved the time wheel to, as minutes since midnight,
   * or null while it still shows its suggested starting time. Surfaces to
   * readers as the derived `timeView`.
   *
   * `key` scopes it to the pill it was set for, exactly like `dateViewMonth`
   * (see `dateViewKey`): a stale key is ignored, so the next time pill opens on
   * its own starting time without any flow having to reset this.
   */
  timeDraft: { minutes: number; key: string } | null;

  /** Picks for the active question, scoped by dateViewKey. */
  multiSelectDraft: { picked: string[]; key: string } | null;

  /**
   * The location search for the active location pill: what its field holds
   * and what the server answered. Surfaces to readers as the derived
   * `locationView`. `key` scopes it to the pill it was set for, exactly like
   * `dateViewMonth` (see `dateViewKey`): a stale key is ignored, so the next
   * location pill opens on an empty field.
   */
  locationSearch: (LocationView & { key: string }) | null;

  /**
   * Set while the user is picking a date for a span the server identified as
   * one — "september 5th" in "fly to vegas on september 5th".
   *
   * Held apart from `editingParam` rather than folded into it. An identified
   * span is not a completed param: it has no cached options, it lives in
   * `identifiedParams`, and the re-edit paths that read `editingParam` all
   * assume otherwise. Reusing that field would have meant auditing every one
   * of them for a shape they were never written for.
   *
   * `iso` is the date the span's text was read as, or null when it could not be
   * read with confidence (see `parseLooseDate`). Null costs only the
   * pre-selection — the calendar still opens.
   */
  editingIdentified: {
    id: string;
    /** The identified param's type, which the committed param inherits. */
    parameter: string;
    /** Plain-text offsets bounding the span being replaced. */
    anchor: number;
    tail: number;
    /**
     * The span's text when the picker opened. Re-checked against those offsets
     * before anything is spliced — if the input changed underneath, they no
     * longer bound the span and writing at them would corrupt an unrelated
     * part of the query.
     */
    text: string;
    iso: string | null;
    /**
     * The other end, when the span reads as a range ("september 11 to november
     * 16") rather than as one day. Null for a single date, and null for a range
     * whose text couldn't be read — which costs the pre-selection only.
     */
    isoEnd: string | null;
    /**
     * How this span is answered — a calendar, or a calendar in two taps.
     *
     * Resolved once when the picker opens and carried here rather than
     * re-derived, because it depends on the span's own text (a `travel_date`
     * written as a span is a range) and the derive layer only sees its type.
     */
    format: FormatType;
  } | null;
}

/**
 * Derived fields recomputed from {@link CoreInputState} + {@link CoreOptions}.
 * Never stored — produced lazily by the derive function and merged onto
 * `get()` reads / subscriber notifications.
 */
export interface CoreDerivedState {
  segments: Segment[];
  actionableSuggestions: Suggestion[];
  /**
   * What the dropdown renders. Options for the active pill, filtered by what
   * the user typed — EXCEPT when `activeFormatType` is a calendar one
   * (`"date"` / `"date-range"`), where these are the visible month's calendar
   * cells and the server's own options for
   * that suggestion are ignored. See {@link buildDateOptions}.
   */
  filteredOptions: SuggestionOption[];
  /**
   * How the active pill is answered: pick an option, or pick a date. Anything
   * that reasons about options has to consult this — the server still *sends*
   * options for a date suggestion, so code that only looks at `filteredOptions`
   * would keep acting on options the user can't see (see the filter-zone and
   * exact-match gates in `fetchController`).
   */
  activeFormatType: FormatType;
  /** The month the datepicker is showing. Null unless `activeFormatType` is a calendar one. */
  dateView: DateMonthView | null;
  /**
   * The first end of a range already picked, as `YYYY-MM-DD`, while the user is
   * choosing the second. Null whenever no pick is in progress — including for
   * every non-range format, so a UI can read it without checking the format
   * first. The calendars paint the span between it and the highlighted cell.
   */
  dateRangeStart: string | null;
  /**
   * The earliest day the active date question takes, as `YYYY-MM-DD`, or null.
   * Set while a single-date question asks the end of a date range whose start
   * an identified span already carries ("from this Saturday"): the calendars
   * mark that start, dim the days before it, and no earlier day can be picked.
   */
  dateFloor: string | null;
  /**
   * The days other date answers in the request already hold, as sorted
   * `YYYY-MM-DD` (the pickup day while the return day is asked). The calendars
   * box them for reference; they stay pickable. Empty unless
   * `activeFormatType` is a calendar one.
   */
  dateReferences: string[];
  /**
   * What the time wheel shows. Null unless `activeFormatType` is `"time"`.
   * `touched` is false while it still shows its suggested starting time.
   */
  timeView: TimeView | null;
  /** Selected option texts in pick order. Null outside a multi_select question. */
  multiSelectView: { picked: string[] } | null;
  /**
   * The checkbox list the dropdown draws: `multiSelectView`, or, while a
   * multi_select answer's request loads, that question's list with the values
   * Done sent still ticked, so it fades out with the rest of the dropdown
   * instead of vanishing. Render-only; handlers read `multiSelectView`.
   */
  dropdownMultiSelect: { picked: string[] } | null;
  /**
   * What the location search field shows. Null unless `activeFormatType` is
   * `"location"` (a location parameter that came with no options).
   */
  locationView: LocationView | null;
  placeholderText: string;
  /**
   * The part of `placeholderText` that leads the query: put before the first
   * answer and skipped over when the user retypes it. Equal to
   * `placeholderText`, or `""` when `prependPlaceholder` is `false`.
   */
  leadInText: string;
  /**
   * The phrase the active pill's options are filtered by — what the user has
   * typed for it, trimmed — or, during a re-edit, the replacement typed so
   * far. `""` when nothing has been typed for the pill yet. This is the query
   * an {@link OptionSource} is asked with.
   */
  optionQuery: string;
  /**
   * True while the consumer's {@link OptionSource} for the pill on screen has
   * been asked and hasn't answered yet. The built-in dropdowns show their
   * loading skeleton for it exactly as they do for `isLoading`; a custom UI
   * should treat it the same way. Never true for a pill without a source.
   */
  isSearchingOptions: boolean;
  /**
   * Whether the dropdown draws its loading skeleton: a request in flight
   * (outside re-edit and the post-answer press window), a consumer option
   * source still answering, or the skeleton's fade-out. Every built-in
   * dropdown reads this rather than `isLoading`.
   */
  dropdownLoading: boolean;
  /**
   * True after the answer's request settles, until the loading fade-out has
   * run, while the faded rows are still drawn from `skeletonOptions` and the
   * dropdown carries `data-aia-skeleton-exiting`. Derived, so it switches on
   * in the same state update that ends the loading — a renderer never sees a
   * frame between the two. The SDK's own stylesheets no longer read the
   * attribute; it stays as a styling hook.
   */
  skeletonExiting: boolean;
  /**
   * The options the dropdown renders: `skeletonOptions` while that skeleton
   * is drawn, otherwise `filteredOptions`. Rows are only interactive when
   * `dropdownLoading` is false, and then this *is* `filteredOptions`.
   */
  dropdownOptions: SuggestionOption[];
  /**
   * The question the dropdown's rows belong to while it draws the mirrored
   * skeleton (`skeletonSuggestion`), else null — use the active pill. Renderers
   * key rows by their question, so holding it steady keeps the skeleton rows
   * mounted from the pick through the fade-out; letting it follow the active
   * pill remounts them as the response lands, which replays their entrance
   * and flashes the old option text.
   */
  dropdownSuggestion: Suggestion | null;
  isDropdownOpen: boolean;
  /**
   * Whether the active (leading) pill should render in its `selected` state
   * (full opacity) rather than the de-emphasized `first` tier. True when the
   * dropdown is open AND a tappable option is highlighted (`activeDropdownIndex
   * >= 0 && is_tappable`). This rule is uniform across all trigger modes:
   * - `auto`: becomes true on keyboard nav / hover / pill tap.
   * - `manual`: becomes true on pill tap — `setActivePill` opens the dropdown
   *   and auto-highlights the first tappable option; false if the pill has no
   *   tappable option.
   * - `hidden`: always false (the dropdown never opens).
   */
  isActivePillSelected: boolean;
  /**
   * The chips whose removal finds items when the last report found none
   * (`customFields.blocking_filters`), largest total first. Empty otherwise.
   */
  blockingChips: BlockingChip[];
}

/**
 * Full state shape (inputs + derived) exposed to consumers via `getState()`
 * and subscribers.
 */
export type CoreState = CoreInputState & CoreDerivedState;

/**
 * Render mode:
 * - "full" (default) — renders input + dropdown + pills. Tier 1.
 * - "dropdown" — renders only the dropdown with pills. Consumer owns the input. Tier 2.
 * - "headless" — no DOM. State + controllers only. For framework wrappers.
 */
export type RenderMode = "full" | "dropdown" | "headless";

/** Options passed to the AIAutocomplete constructor. */
export interface CoreOptions {
  apiConfig?: APIConfig;
  optionOverrides?: OptionOverrides;
  maskCompletedText?: boolean;
  /** When true, a word the user is still typing never becomes a chip. The word becomes a chip when it ends: a space, Enter, or Tab. Default: false. */
  commitOnWordEnd?: boolean;
  /**
   * Optional user context. Include whatever you know about the user — a
   * profile, preferences, workspace, anything — to personalize suggested
   * parameters and options to them.
   */
  additionalContext?: Record<string, unknown>;
  /**
   * BCP 47 language tag (e.g. `"es"`), sent with every suggestion request and telemetry event.
   * Default: the browser language (`navigator.language`), else `"en-US"`.
   * Only an explicit value selects the SDK UI language. The browser language does not.
   * UI languages: en, es, fr, pt-BR, it, tr, id, pl, de, nl, sv, nb, da, fi, ja, ko, zh-CN and zh-TW.
   * Unsupported languages use English.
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
   * Stable id for this visitor, kept by the host across page loads (e.g. a
   * first-party cookie). Rides on funnel telemetry so searches can be joined
   * to what the visitor does afterwards. Must be a UUID v4; omit to send none.
   *
   * A function is called only once the server has switched funnel telemetry
   * on, so a host that creates the id lazily (sets a cookie) creates nothing
   * while it is off.
   */
  visitorId?: string | (() => string | undefined);
  /**
   * Whether the visitor allowed analytics: `true`, `false`, or a function
   * returning either, or `undefined` while they have not answered. Once
   * allowed, and while the server has it on, a site that passes no `visitorId`
   * gets one kept for it in the first-party cookie `aia_vid` (a UUID v4, one
   * year, renewed on use). Declined, that cookie is removed. Omit it and the
   * SDK never touches the cookie. Ignored when `visitorId` is passed.
   */
  analyticsConsent?: boolean | (() => boolean | undefined);
  columns?: number;
  /** Where pills render in "full" mode. Default: "dropdown". Ignored in "dropdown" mode (always in dropdown). */
  pillPlacement?: "inline" | "dropdown" | "hidden";
  mode?: AppearanceMode;
  optionsPosition?: "above" | "below";
  animations?: boolean;
  /**
   * The options box's look and motion. Default `"floating"`: no stroke, sized
   * to the text, and it dissolves in where it sits and glides between
   * questions. `"classic"` brings back the earlier stroke, size and motion:
   * it unfolds out of the input with a stroke, at full size. The new header
   * layout stays.
   */
  optionsStyle?: "floating" | "classic";
  /** When the dropdown appears. "auto" = shows when options available. "manual" = only on pill tap. "hidden" = never. Default: "auto". */
  dropdownTrigger?: "auto" | "manual" | "hidden";
  /** When true (default), the dropdown closes when the input loses focus. Set to false to keep it open whenever options are available, regardless of focus. */
  closeDropdownOnBlur?: boolean;
  /**
   * Whether picking an option puts focus in the input. Default `"auto"`:
   * where the pointer hovers (a desktop) the input is focused with the caret
   * after the new chip; on a touch device it is not, and a tapped pick blurs
   * it, so the keyboard goes away and the next question's options are in
   * view. The dropdown stays open, and a tap on the input or on a chip brings
   * the keyboard back. A pick made from the keyboard (Enter) keeps focus
   * everywhere. `"always"` focuses on every device, which keeps the keyboard
   * up on a phone. `"never"`: a pick never focuses the input. On a touch
   * device a tapped pick still puts the keyboard away, as with `"auto"`.
   */
  focusInputOnSelect?: "auto" | "always" | "never";
  /**
   * Whether anything is offered before the shopper types. Default `true`: the
   * starting state (its opening question, lead-in text and items) is requested
   * on mount and whenever the input is empty again, and shows when the input
   * has focus. Set to `false` to request and show nothing while the input is
   * empty: no starting-state request (by its URL or as an empty query), a
   * closed dropdown, and no lead-in or hint in the box. From the first typed
   * character everything works as usual. `autoFocus` only decides whether the
   * input takes focus on mount, and `dropdownTrigger` also hides the
   * suggestions for typed text; this option hides only the starting state.
   */
  startingState?: boolean;
  /**
   * Whether the starting state's lead-in text is put in front of the first
   * answer. Default `true`: the text shows in the empty input and picking an
   * option writes it before the option ("Create a" + "email"). Set to `false`
   * to show it as a hint only: a pick writes just the option, and typing the
   * text's first letters is ordinary typing. Use it where the lead-in does not
   * read naturally before an answer, as in verb-final languages.
   */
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
  /**
   * When true, every chip in the input (completed, or identified by the
   * server in typed text) ends in a small, faint "×"
   * that removes the chip in one tap (the same result as Backspace at the
   * chip's trailing edge). Default: false.
   */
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
  /** Render mode. Default: "full". */
  renderMode?: RenderMode;
  /**
   * Where the SDK's stylesheet is injected. Defaults to the root the container
   * is mounted in — the document, or the shadow root when the widget is inside
   * one — so mounting into a shadow root is styled correctly with no
   * configuration. Set this only when the styles need to land somewhere else
   * than the container's own root. Applied once at construction; ignored by
   * `update()`, and by `renderMode: "headless"`, which injects no styles.
   */
  styleRoot?: Document | ShadowRoot;
  /**
   * Identifies which SDK surface is in use — sent as meta.source on both
   * /api/suggest and telemetry events. The hook can't distinguish on its own
   * — the Tier 1 component sets "full-sdk" when wiring it up. Default:
   * "headless-sdk".
   * @internal
   */
  source?: "full-sdk" | "headless-sdk";
  /** Focus the input on mount (Tier 1 / "full" render mode only). Default: true. */
  autoFocus?: boolean;
  /**
   * Custom submit button. Pass an HTMLElement to replace the default button.
   * Pass `null` to render no button. Default (`undefined`) renders the built-in
   * arrow button. Clicks on the provided element bubble up and trigger submit.
   */
  submitButton?: HTMLElement | null;
  /**
   * Tier 1 ("full") only. When true (default), the input is cleared and a new
   * session starts after `onSubmit` runs — on Enter and on the submit button.
   * Set to false to leave the query in place: when `onSubmit` navigates away,
   * a cleared field flashes empty until the next page paints. Call `reset()`
   * yourself when you want a fresh session. Tiers 2/3 never auto-reset.
   */
  resetOnSubmit?: boolean;
  /**
   * When true (default), the dropdown renders a horizontal row of product
   * cards below the options grid whenever it has products to show: by default
   * the items the `/suggest` response reports as matching the query, or the
   * results of a custom `products` search. Set to false to render no strip and
   * run no custom search; `customFields` stays readable either way.
   *
   * Turning it back on restores the server's items at once — they are already
   * in the store — while a custom `products` config repopulates on the next
   * request, since its search rides the suggest cadence.
   */
  showProducts?: boolean;
  /**
   * Tier 1 ("full") only; React's `<AIAutocomplete>` takes the same prop.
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
   * answer for it, then calls `onSubmit` with that answer's `custom_fields`,
   * `identified_params` and `is_ready`. That is the case when the shopper
   * submits while the dropdown shows completions of the word being typed, or
   * before the request for the latest text came back. The submit shows as in
   * progress (`isSubmitting`) while it waits, a second submit is ignored, and
   * typing, tapping an option or a product, or pressing elsewhere cancels it
   * without calling `onSubmit`. The wait is bounded by
   * `submitAnswerTimeoutMs`: when no answer came in time, or the request
   * failed, `onSubmit` is called once with no `custom_fields` key, never with
   * an earlier query's block, so treat a missing block as "no filters known".
   * Default: false, where `onSubmit` is called at once and a block that does
   * not answer the query is marked `custom_fields_stale: true`.
   */
  awaitAnswerOnSubmit?: boolean;
  /**
   * The longest a submit waits for its answer, in milliseconds, with
   * `awaitAnswerOnSubmit` on or through `awaitSubmitResult()`. Default: 2500.
   */
  submitAnswerTimeoutMs?: number;
  /**
   * How the product strip lays its cards out. `"row"` (the default) is a
   * horizontally scrolling shelf of cards. `"list"` stacks the same cards as
   * full-width rows — thumbnail on the left, title, vendor and price on the
   * right — for results that read as a list (courses, listings, documents)
   * rather than products on a shelf; the column scrolls vertically inside
   * `--aia-product-list-max-height`. Changing it through `update()` re-lays
   * the strip out at once.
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
   * Custom source for the product strip. Omit it and the strip shows the items
   * the `/suggest` response itself reports (`custom_fields.items`), with no
   * extra request. Set it and the dropdown is fed by your own search endpoint
   * on the SDK's existing fetch cadence instead; the server's items are then
   * not rendered.
   */
  products?: ProductsConfig;
  /**
   * Runs synchronously with the SDK's cards and their response items in the same order.
   * The product strip shows the returned array.
   * Does not apply to a custom products integration.
   * A throw or a result that is not an array keeps the SDK's cards.
   */
  mapProducts?: (products: Product[], items: MatchedItem[]) => Product[];

  // Events
  /**
   * Called when the user submits (Enter, or the submit button in Tier 1).
   * Until the page it opens takes over, the submit is in progress
   * (`isSubmitting`): return a promise to say when it is over, for a submit
   * that stays on the page.
   */
  onSubmit?: (result: AutocompleteResult) => void | PromiseLike<unknown>;
  /**
   * Called after every successful suggestion round-trip with the structured
   * query as the SDK now understands it — the same `AutocompleteResult` shape
   * `onSubmit` delivers, so a consumer can mirror the query as it is built
   * (a live preview, a draft, analytics) without waiting for submit.
   *
   * Fires once per response that was applied, including the initial request
   * on mount (an empty result) and after a response that promoted typed text
   * into a completed param. Does not fire for a request that failed, was
   * aborted, or was superseded by a newer one before it returned. Nothing
   * fires for a keystroke that hasn't been sent yet — read `getResult()` for
   * the current value on demand.
   */
  onResult?: (result: AutocompleteResult) => void;
  onError?: (error: Error) => void;
  onChange?: (text: string) => void;
  onParamsChange?: (params: CompletedParamState[]) => void;
  onStateChange?: (state: CoreState) => void;
  /** Called when the input gains focus (or `setFocused(true)` is called). */
  onFocus?: () => void;
  /** Called when the input loses focus (or `setFocused(false)` is called). */
  onBlur?: () => void;
  /**
   * Called when the user activates a product card. The SDK does NOT navigate —
   * the integration decides what a selection means (open the PDP, add to cart,
   * fill the input, …). Modifier / middle clicks are left to the browser so
   * cmd-click and "copy link address" keep working, and don't fire this.
   */
  onProductSelect?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Adds a product to the cart from its card. When set, every card that isn't
   * sold out (`available: false`) shows an add-to-cart button in the bottom
   * right corner of its image. When unset, no card has one. Pressing the button
   * calls this, not `onProductSelect`, and the panel stays open. The SDK never
   * touches a cart itself; the integration does the adding.
   *
   * Return a promise to have the button show progress. It carries
   * `data-aia-cart-state="adding"` until the promise settles, then `"added"` if
   * it resolved. `"added"` stays until the card's product changes; pressing
   * again adds another unit (adding → added again). A rejection puts the button
   * back at rest.
   */
  onProductAddToCart?: (product: Product) => void | PromiseLike<unknown>;

  // Controlled mode
  value?: string;
  completedParams?: CompletedParamState[];

  /**
   * Headless-mode caret setter. The core invokes this in place of writing to
   * its own `domRefs.input` when re-edit / Backspace flows need to park the
   * caret at a specific plain-text offset. Wrappers that own the DOM (React,
   * etc.) must provide this — vanilla "full" mode falls back to `domRefs`.
   * Not called after a pick where a pick does not focus the field
   * (`focusInputOnSelect`: a touch-primary device by default), unless the
   * field still holds focus because the pick was made from the keyboard. A
   * `setCursor` that focuses would raise the keyboard over the next
   * question's options.
   * @internal
   */
  setCursor?: (offset: number) => void;
}
