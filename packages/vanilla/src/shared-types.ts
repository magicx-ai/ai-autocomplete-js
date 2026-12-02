// === Primitive unions ===
export type TaskKind = "automation" | "email" | "insight";

// === Wire types ===
export interface CompletedParam {
  placeholder: string;
  parameter: string;
  text?: string;
  kind: TaskKind | null;
}

export interface SuggestionOption {
  text: string;
  /**
   * Client-only: the All row the SDK puts first when `allOption` is on.
   * Picking it skips the question, keeping every option.
   */
  selectsAll?: boolean;
  /**
   * Client-only: the pictures the All row's tile shows together (two to
   * four), the first options' own. `image_url` holds the first.
   */
  imageCollage?: string[];
  /**
   * The option's real, matchable value — present when the option has a
   * separate matchable value from its display `text` (e.g. a hierarchical
   * option's `text` is its last path segment, "Probiotics", while `value` is
   * the full path `text` was shortened from). Sent to the server on tap
   * instead of `text` (see `toWireParam`), so the server still matches the
   * full, collision-safe value while the row shows a short label. Falls
   * back to `text` when absent.
   */
  value?: string;
  /**
   * The icon's name — an identifier such as `"apple"`, exposed on the row as
   * `data-aia-icon` when its `icon_svg` draws. Never rendered as text: a row
   * without a drawable `icon_svg` shows `text` alone.
   */
  icon?: string;
  /**
   * Inline SVG markup for the option's icon, drawn before `text` in the
   * option's text color. Passed through `sanitizeOptionIconSvg` before it
   * touches the DOM; markup that fails it renders no icon.
   */
  icon_svg?: string;
  /**
   * URL of a picture for the option — the image of the best-matching catalog
   * item offering it. Present only when the server includes pictures for the
   * catalog being searched; absent otherwise. The built-in dropdown draws it
   * as a square thumbnail before the text (see `optionImageSrc` for which
   * URLs load).
   */
  image_url?: string;
  /**
   * How many catalog items offer this option. Present only when the server
   * includes counts, in which case the options also arrive ordered by it,
   * most items first; absent otherwise (a starting state carries pictures but
   * no counts). The built-in dropdown shows it at the row's trailing edge
   * (see `optionCountLabel`).
   */
  item_count?: number;
  tag?: string;
  is_tappable: boolean;
  kind: TaskKind | null;
  metadata?: Record<string, unknown>;
  /**
   * The parameter a tap on this option answers. The server names it on every
   * option; options the SDK builds itself (a calendar's dates) carry their
   * suggestion's.
   */
  parameter?: string;
  /**
   * The name the merchant gave `parameter` ("Brand" for `vendor`), sent only
   * when the merchant labelled it. Display only: the SDK captions the option
   * with it and always answers and reports `parameter`.
   */
  parameter_label?: string;
  /**
   * Set by the SDK, never the server, on the options that complete the word
   * being typed: the text typed since the last answer, whose match is drawn in bold.
   */
  matchedText?: string;
  /**
   * Set by the SDK, never the server, on the options that complete the word
   * being typed: the name of the parameter the option is a value of (the
   * server's `parameter_label` when it sends one, else "Flavor" for `flavor`),
   * which the built-in rows draw under the option's text. It
   * tells apart options that read alike but answer different parameters.
   */
  parameterLabel?: string;
  /**
   * Set by the SDK, never the server, on the one option the phrase being typed
   * is spelling out (its text starts with that phrase). The built-in rows light
   * it and dim the rest, so the choice reads as locked in before the word ends.
   */
  liveMatch?: boolean;
}

/**
 * The value type of a parameter — which picker it needs. The server sends it
 * for every date, date-range, time or location parameter; a parameter
 * without one is answered from its options. A `location` parameter that comes
 * with options is answered from them too; only one without options gets the
 * location search field.
 */
export interface SuggestionType {
  /** `traditional_autocomplete` marks a suggestion whose options complete the word being typed; it is never a pill. */
  kind:
    | "string"
    | "numeric"
    | "date"
    | "date_range"
    | "time"
    | "multi_select"
    | "location"
    | "boolean"
    | "traditional_autocomplete";
  /** How a date is written, e.g. "DD/MM/YYYY". */
  date_format?: string;
  /** What joins the two dates of a range, e.g. " to ". */
  separator?: string;
  unit?: string;
}

export interface Suggestion {
  /**
   * Client-only: set on the questions of an answer that arrived while
   * `allOption` was on (never the starting state's), so this question leads
   * with an All option.
   */
  leadsWithAll?: boolean;
  parameter: string;
  text: string;
  required: boolean;
  options?: SuggestionOption[];
  type?: SuggestionType;
  /**
   * How the options relate to the typed text, when the server says: true
   * when they complete the last typed word, false when they follow the typed
   * text. Absent when the server does not say.
   */
  completes_word?: boolean;
  /**
   * Asks for the Smart Suggestion look (sparkle and shimmer) on an ordinary
   * question, such as one suggested for a question-style query. It changes
   * nothing about how the options are answered.
   */
  smart_suggestion?: boolean;
  /**
   * The joining words typed before the suggestion's answer, whether picked
   * ("from" before "Nov 17") or tapped ("some" before "Pants"). Typed as plain
   * text, so the completed param still holds only the answer, and left out when
   * the user already typed it or the option's text starts with it. An option
   * that replaces the word being typed takes none. Absent on servers that send
   * none, which then answer exactly as before.
   */
  lead_in?: string;
  /**
   * The name of an icon for the whole question, such as `"map-pinned"` for a
   * destination. The server sends it with `icon_svg` on a question it lists
   * no tappable options for, when it has an icon saved for the parameter.
   */
  icon?: string;
  /**
   * Inline SVG markup for the question's icon. The SDK copies it, with `icon`,
   * onto each `optionOverrides` option that brings no `icon_svg` or
   * `image_url` of its own, so the rows the app supplies draw it like any
   * option icon. It is not drawn anywhere else.
   */
  icon_svg?: string;
}

export interface InputItem {
  parameter: string;
  text: string;
  /** "need_confirmation" = a value the user may still be typing. It shows no pill and joins the result only on submit. */
  state: "completed" | "in_progress" | "need_confirmation";
  /** Absent or "selected" = echo of client params; "identified" = recognized by the server in the user's own words. */
  source?: "selected" | "identified";
  /**
   * The value type of the parameter this span was identified as. A span whose
   * type names a date or date range opens a calendar when tapped.
   */
  type?: SuggestionType;
  /**
   * The date an identified date span states, or the start of a date range, as
   * `YYYY-MM-DD` in the user's time zone. A relative phrase such as "this
   * Saturday" carries one. Absent when the span states no date.
   */
  iso_date?: string;
  /** The last day of an identified date range, `YYYY-MM-DD`. Absent while the range has no end. */
  iso_date_end?: string;
}

/** Wire shape for a server-identified param echoed back to the server. */
export interface IdentifiedParam {
  parameter: string;
  text: string;
}

/**
 * Wire shape for a recently-suggested hint entry: a suggestion that was on
 * screen when the user started typing the current unresolved trailing text.
 */
export interface RecentlySuggested {
  parameter: string;
  text: string;
  /** Texts of the tappable options shown for this question. Omitted when none were shown. */
  options?: string[];
}

/** Presentment currency context for suggestion requests. */
export interface CurrencyOptions {
  /** ISO 4217 presentment currency code. */
  code: string;
  /** Conversion rate from shop currency to presentment currency. Must be finite and positive. */
  rate: number;
  /** Optional ISO 3166 alpha-2 country code. */
  country?: string;
}

export interface AutocompleteRequest {
  data: {
    raw_query: string;
    completed_params: CompletedParam[];
    identified_params?: IdentifiedParam[];
    recently_suggested?: RecentlySuggested[];
    contact_account_count?: number;
    additional_context?: Record<string, unknown>;
    /**
     * Parameters whose options the consumer supplies through `optionOverrides`.
     * The server skips a client-supplied parameter that is not listed.
     */
    client_option_parameters: string[];
    /** Tells the server this client can show option-value completions of the word being typed. */
    accepts_traditional_autocomplete?: boolean;
    /** Set on a preview sent while an IME composes. The server answers completions only, or nothing. */
    traditional_autocomplete_only?: boolean;
  };
  meta: {
    request_id: string;
    request_at: string;
    language: string;
    currency?: string;
    currency_rate?: number;
    country?: string;
    client_version: string;
    /** The browser's IANA time zone ("Asia/Seoul"). Dates the user types are understood in this zone. */
    timezone?: string;
    session_id: string;
    source?: "full-sdk" | "headless-sdk";
    /** The wire format this SDK speaks ({@link SCHEMA_VERSION}). */
    schema_version: string;
  };
}

export interface AutocompleteResponse {
  data: {
    raw_query: string;
    input: InputItem[];
    suggestions: Suggestion[];
    is_ready?: boolean;
    /**
     * The catalog report for this request. Absent whenever no
     * catalog was read — see {@link CustomFieldsReport}.
     */
    custom_fields?: CustomFieldsReport;
  };
  meta: {
    request_id: string;
    request_at: string;
    /** The server's funnel-telemetry switch. Absent means off: send no funnel events. */
    funnel_telemetry?: boolean;
    /**
     * The server's phrase exact match switch. When true, a typed phrase that
     * starts at the word the last request ended in can match an option
     * exactly. Absent means off.
     */
    phrase_exact_match?: boolean;
    /**
     * Set when the server completes the word being typed. Typed text that
     * only reaches an option mid-word ("a" in "Medium Heat") then asks the
     * server rather than waiting on the local filter. Absent means off.
     */
    traditional_autocomplete?: boolean;
    /**
     * Set when an `impression` should be sent only while the dropdown is
     * visible: when it opens, and for each response that changes what it
     * shows. Absent means one for every response that changes it.
     */
    visible_impression?: boolean;
    /**
     * Set when the SDK may keep its own visitor id for a site that passes no
     * `visitorId` and reports analytics consent. Absent means off.
     */
    sdk_visitor_id?: boolean;
    /**
     * Set when the SDK should send a `search_id`: the search each request and
     * event belongs to. Absent means off.
     */
    search_ids?: boolean;
    /** The request's `schema_version`, echoed back. */
    schema_version?: string;
  };
}

// === Catalog report (`custom_fields`) ===
/** Comparison an {@link ExpressedFilter} applies to its value. */
export type FilterOp = "eq" | "ne" | "lt" | "lte" | "gt" | "gte";

/**
 * One constraint the server read out of the query — a parameter, a value and
 * how the two compare ("price", "100", "lt").
 */
export interface ExpressedFilter {
  parameter: string;
  value: string;
  op: FilterOp;
  /**
   * Filters with the same group came from one typed word ("fleece" read as a
   * material and as a category). One of them is enough. Absent on a filter
   * that has no alternatives.
   */
  or_group?: string;
}

/**
 * One catalog item the query narrowed down to, in the shape needed to render
 * it. Only `source_id` and `title` are always present.
 */
export interface MatchedItem {
  /** Stable identity of the item within the catalog. */
  source_id: string;
  /** The item's id in the platform it was imported from, when it has one. */
  origin_id?: string;
  title: string;
  /**
   * The item's price as the catalog's number ("131.00").
   * The strip formats it with `currency` when the item has one.
   */
  price?: string;
  /**
   * The item's price before a markdown, as the catalog's number ("160.00").
   * Present only on a discounted item, always above `price`, and always the
   * same variant's as `price`. The strip strikes it through beside the price.
   */
  compare_at_price?: string;
  /** ISO 4217 currency code. Absent when unknown. */
  currency?: string;
  vendor?: string;
  /**
   * The platform's URL slug for the item, not a URL. The SDK builds a relative
   * `/products/{handle}` link from it for the product strip, which is right for
   * a widget running on the storefront itself.
   */
  handle?: string;
  image_url?: string;
  /**
   * The item's own page, as the merchant's catalog upload named it — absolute
   * (`https://…`) or storefront-relative (`/menu/pizza`). Set on uploaded
   * catalogs, where there is no platform slug to build a link from; a Shopify
   * item carries `handle` instead. When both are present the strip links here.
   */
  item_url?: string;
  /**
   * The variant a filter in the query chose for this item ("blue", "size 10"),
   * as the platform's numeric variant id. When set, `price` and `image_url`
   * are that variant's, and the strip links to `/products/{handle}?variant=…`
   * so the shopper lands on it.
   */
  variant_id?: string;
  /**
   * Whether the item can be bought: `false` is sold out. Absent when the
   * catalog doesn't say, which is not the same as sold out.
   */
  available?: boolean;
}

/** The items the applied filters left standing. */
export interface MatchedItems {
  /**
   * How many items the query narrowed the catalog to — `matched.length` at
   * most, and larger when the list was capped. Also counts what the query's own
   * words matched, so it drops as a typed word starts matching a title.
   */
  total: number;
  /**
   * The items themselves, capped by the server. Empty with a non-zero `total`
   * when nothing narrowed the catalog: naming arbitrary items as matches would
   * be worse than naming none.
   */
  matched: MatchedItem[];
}

/**
 * What the catalog lookup did for a request, as opposed to the suggestions
 * the response carries.
 *
 * Absent from a response whenever no catalog was read: a product with no
 * catalog, a starting-state response, or a request whose suggestions offer no
 * option-bearing parameter. Treat absence as "no news", not as an empty
 * catalog.
 *
 * `applied_filters` and `dropped_filters` are what make `items` interpretable:
 * the items answer the applied set, so without the dropped one "87 black
 * t-shirts" and "no black item, so here are t-shirts" look identical. Both
 * lists are always present, so a consumer reads `[]` rather than guarding a
 * null.
 */
export interface CustomFieldsReport {
  /** ISO 4217 currency code for the reported prices. */
  currency?: string;
  /** Constraints the catalog read actually ran under. */
  applied_filters: ExpressedFilter[];
  /**
   * Constraints the query expressed that the catalog could not answer — a
   * parameter it does not have, a bound that is not a number, or a value no
   * item carries. `items` were narrowed without them.
   */
  dropped_filters: ExpressedFilter[];
  items: MatchedItems;
  /**
   * The text part of the search, the words besides `applied_filters`. Send it
   * as the text query of a site's own results page. It can be empty.
   */
  search_query?: string;
  /**
   * Typed words the search did not use, in typed order: no filter took them
   * and they are not in `search_query` ("long sleeve" in "black merino long
   * sleeve"). Absent when there are none. A site's own results page can add
   * them to its text query.
   */
  ignored_words?: string;
  /**
   * When `items.total` is 0: each stated filter whose removal finds items, and
   * the item count without it. The largest total comes first. Absent when
   * there are none.
   */
  blocking_filters?: BlockingFilter[];
}

/** A filter the query stated, and the item count found without it. */
export interface BlockingFilter {
  parameter: string;
  value: string;
  op: FilterOp;
  total: number;
}

// === Client-only state types ===
export interface CompletedParamState extends CompletedParam {
  /** Client-only identity for values committed together. */
  group?: string;
  id: string;
  text: string;
  /** The originating option's `value` (see {@link SuggestionOption.value}), carried over so `toWireParam` can send it instead of the shortened `text`. */
  value?: string;
  /** Source suggestion's `parameter` — used by re-edit mode to render the dropdown pill. */
  suggestionParameter: string;
  /**
   * Source suggestion's `type` (its value type), carried so re-edit opens the
   * same picker the first pick did — see {@link Suggestion.type}.
   */
  suggestionValueType?: SuggestionType;
  /** Source suggestion's `text` — used by re-edit mode to render the dropdown pill. */
  suggestionPlaceholder: string;
  /**
   * The Smart Suggestion's own header ("Smart Suggestion"), kept for a pick from that list so
   * re-edit draws the list again under it; `suggestionPlaceholder` holds the pill's parameter label.
   */
  suggestionHeader?: string;
  /**
   * Source suggestion's `icon` / `icon_svg` (see {@link Suggestion.icon_svg}),
   * carried so the `optionOverrides` options asked again in re-edit draw the
   * same icon the first list did.
   */
  suggestionIcon?: string;
  suggestionIconSvg?: string;
  /** Cached options from the suggestion that produced this param — re-edit shows these. */
  options: SuggestionOption[];
  metadata?: Record<string, unknown>;
  /**
   * The picked option's `icon` / `icon_svg`, carried over so the completed
   * chip in the input draws the same glyph its option row did. Absent when a
   * consumer restores params itself or the answer came from a calendar.
   */
  icon?: string;
  icon_svg?: string;
  /**
   * The picked option's `image_url`, carried over so the completed chip draws
   * the same picture its option row did, in place of the icon. Absent when
   * the option carried none.
   */
  image_url?: string;
}

/**
 * A suggestion the user dismissed with the skip key (→) instead of filling.
 *
 * Client-only bookkeeping. A skipped suggestion has no text in the input, so
 * it can't live in `completedParams` — that array is reconciled against the
 * input on every keystroke and anything missing from the text is dropped.
 * Skipped entries are folded into the wire `completed_params` array (with
 * `text: "skipped"`, no placeholder) only when a request or a submit result is
 * built. See `withSkippedParams`.
 *
 * The array is cleared by `reset()` and when the input returns to the
 * starting state (nothing picked, at most the lead-in typed); otherwise it is
 * append-only — a skip is filtered out at build time when a param of its type
 * ended up filled, not pruned here. That's deliberate: the filter self-heals
 * if the user later deletes that param's text and the search still holds
 * something else (the skip reappears in the payload), where pruning would
 * have discarded the signal permanently. Consumers reading this array directly
 * should apply the same filter — `withSkippedParams` is exported for it.
 */
export interface SkippedParamState {
  id: string;
  /** The skipped suggestion's `parameter` (e.g. "goal"). */
  parameter: string;
  /** The suggestion's display text at skip time. Introspection only — never sent. */
  suggestionPlaceholder: string;
}

/**
 * Client-side state for a server-identified param. Tentative — replaced
 * wholesale from each response (latest wins) and dropped when its text no
 * longer matches. Never placeholder-substituted in raw_query.
 */
export interface IdentifiedParamState {
  id: string;
  parameter: string;
  text: string;
  /** The span's value type, from its `input` item. */
  type?: SuggestionType;
  /** The date the span states, or a range's start: `YYYY-MM-DD`. */
  isoDate?: string;
  /** The last day of a range the span states: `YYYY-MM-DD`. */
  isoDateEnd?: string;
}

// === Segment types (for text overlay rendering) ===
export type Segment =
  | { type: "text"; value: string }
  | { type: "completed"; value: string; param: CompletedParamState; params?: CompletedParamState[] }
  | { type: "identified"; value: string; param: IdentifiedParamState };

// === Appearance ===
export type AppearanceMode = "light" | "dark" | "auto";

// === Configuration ===
interface APIConfigBase {
  /**
   * Where suggestion requests go. Defaults to the hosted Intent-1 service's
   * suggestion endpoint (`…/api/suggest`). Point it at your own
   * server or proxy to replace it. When it ends in `/suggest`, the telemetry,
   * starting-state and location search endpoints default to its siblings;
   * otherwise set each of them, or that request is not sent (see each option).
   */
  endpoint?: string;
  /**
   * Where the location search lives. Defaults to the `endpoint`'s sibling
   * `…/locations/autocomplete` (`/api/suggest` → `/api/locations/autocomplete`).
   * Set it when `endpoint` points at a proxy with its own path; without it,
   * such an endpoint has no location search and the field takes typed text.
   */
  locationEndpoint?: string;
  /**
   * Where telemetry events are POSTed. Defaults to the `endpoint`'s sibling
   * `…/telemetry/events` (`/api/suggest` → `/api/telemetry/events`). Set it
   * when `endpoint` does not end in `/suggest`; without it, no telemetry is
   * sent for such an endpoint.
   */
  telemetryEndpoint?: string;
  /**
   * The base a product's starting state is read from with a GET, before
   * `/{productId}` and the language path (`…/starting-state/{productId}/es`).
   * Defaults to the `endpoint`'s sibling `…/starting-state`. Set it when
   * `endpoint` does not end in `/suggest`; without it, the starting state is
   * asked for with an ordinary suggestion request. Used only with `productId`.
   */
  startingStateEndpoint?: string;
  appIdentifier?: string;
  headers?: Record<string, string>;
}

export interface APIKeyConfig extends APIConfigBase {
  type?: "apiKey";
  apiKey?: string;
  authScheme?: "Bearer" | "Basic";
}

export interface AccessTokenConfig extends APIConfigBase {
  type: "accessToken";
  accessToken?: string;
  getAccessToken: () => Promise<AccessTokenResult>;
}

export interface AccessTokenResult {
  accessToken: string;
  /** UNIX ms. If provided, SDK refreshes proactively 30s before expiry. */
  expiresAt?: number;
}

export type APIConfig = APIKeyConfig | AccessTokenConfig;

// === Option overrides ===
/**
 * Supplies the options for one suggestion type in place of the server's,
 * which are never shown for an overridden type.
 *
 * Called
 * - the moment a pill of this type becomes active (a response suggests it, a
 *   skip or a selection moves it to the front, a completed param of this type
 *   is tapped to re-edit), with whatever the user has already typed for it —
 *   usually `""`, the request for the default list;
 * - again on the SDK's typing debounce with each new phrase, so a consumer
 *   whose options live behind a request can run a second search or page
 *   through a larger list. Return the same list early if the phrase is
 *   already covered by what was last returned.
 *
 * A plain array is applied synchronously — the right shape for a fixed or
 * locally computed list. A promise shows the dropdown's loading state until it
 * settles. Either way the answer is listed as-is, never filtered again by the
 * phrase it was produced for, so a fuzzy or synonym match survives. Between
 * two calls the previous answer is filtered locally by what the user types,
 * for instant feedback.
 *
 * The server is not asked for suggestions while an override owns the active
 * pill. It is asked again when the user answers or skips the pill, and as a
 * fallback when the override returns an empty list for a non-empty phrase —
 * the typed text then goes to the server the way it does for a pill with no
 * matching options. An empty answer for `""` leaves the pill with no options,
 * and the override is not re-asked for a phrase it has already answered empty.
 *
 * Honour `signal` in anything asynchronous: it is aborted when a newer phrase
 * supersedes this call, when the pill stops being active, and on `destroy()`.
 * A rejected promise or a throw is contained — logged once per instance and
 * treated as an empty answer.
 */
export type OptionOverride = (
  query: string,
  signal: AbortSignal,
  suggestion: Suggestion,
) => Promise<SuggestionOption[]> | SuggestionOption[];

/** Per-suggestion-type option overrides, keyed by the suggestion's `type`. */
export type OptionOverrides = Record<string, OptionOverride>;

// === Products ===
/**
 * A single product card in the dropdown's product strip.
 *
 * Platform-agnostic on purpose: the server's matched items (the default
 * source) and every custom integration (Shopify search today, others later)
 * map onto exactly these fields, so the SDK renders one strip regardless of
 * where the results came from. Only `id` and `title` are required — the card
 * reflows when any of the rest is missing. Do NOT grow this shape casually; a
 * new field is a new contract every source has to satisfy.
 */
export interface Product {
  /** Stable identity — used as the render key, so it must be unique per result set. */
  id: string;
  title: string;
  /**
   * Destination for the card's `href`. Absent, the card has no link — it is
   * still activatable and still emits `onProductSelect`, but cmd-click and
   * "copy link address" have nothing to open. Selection never navigates; see
   * `onProductSelect`.
   */
  url?: string;
  /** Absent/null renders the placeholder tile — plenty of catalogues have no images. */
  imageUrl?: string | null;
  /**
   * Display text. The built-in strip formats it with the item's currency when the server sends one.
   * A custom integration (`opts.products`) supplies its own text.
   */
  price?: string;
  /**
   * The price before a markdown, as display text, struck through beside
   * `price`. Shown only when `price` is set too. The built-in strip sets it
   * from the server's `compare_at_price`, formatted like the price; a custom
   * integration supplies its own text and decides when an item is discounted.
   */
  compareAtPrice?: string;
  vendor?: string;
  /**
   * `false` marks the card sold out: a "Sold out" badge over the image, and
   * the image desaturated. The card stays selectable. Absent or `true` shows no
   * badge — leave it out when availability is unknown.
   */
  available?: boolean;
}

/**
 * How the product strip lays its cards out. `"row"` is the horizontally
 * scrolling shelf; `"list"` stacks the same cards as full-width rows —
 * thumbnail on the left, text on the right — for results that read as a list
 * (courses, listings, documents) rather than products on a shelf.
 */
export type ProductsLayout = "row" | "list";

/** What a product tile shows when its image is missing or fails to load. */
export type ProductImageFallback = "image" | "initial";

/**
 * Custom product-search wiring for the strip. Absent (the default), the strip
 * shows the items the `/suggest` response itself reports as matching the query
 * (`custom_fields.items`), with no extra request. Set it to source the cards
 * from your own search instead: the server's items are then never rendered
 * (they stay readable on `customFields`), and the SDK fetches through this
 * config on its own cadence. To render no strip at all, set `showProducts`
 * to false.
 */
export interface ProductsConfig {
  /**
   * Runs the platform's product search. The integration owns the request
   * entirely — auth headers, GraphQL body, locale prefixes, whatever the
   * platform needs — and must honour `signal`: the SDK aborts it the moment a
   * newer query supersedes this one.
   *
   * Called on the SDK's own fetch cadence (the same debounce that drives
   * `/suggest`), never on a timer of its own, and never with an empty query.
   */
  fetch: (query: string, signal: AbortSignal) => Promise<unknown>;
  /**
   * Maps the platform's raw payload onto `Product[]`. Kept separate from
   * `fetch` so integrations can unit-test the mapping without a network; fold
   * it into `fetch` and return the mapped array if you prefer.
   *
   * A throw here is treated exactly like a rejected fetch: the strip clears,
   * the suggestions half is untouched.
   *
   * The output is trusted: `Product.url` goes straight onto the card's `href`
   * with no sanitisation, and modifier / middle clicks are deliberately left
   * to the browser. If the platform response is not fully under your control,
   * validate the URL inside `transform`.
   *
   * One cross-framework caveat: Angular's `[href]` binding runs its own URL
   * sanitiser, so a scheme it doesn't recognise (`myapp://…`) is rewritten to
   * `unsafe:myapp://…` there while vanilla and React emit it verbatim. Stick
   * to http/https if the same integration has to serve all three packages.
   */
  transform: (raw: unknown) => Product[];
  /** Optional cap the SDK applies after `transform`. */
  limit?: number;
}

// === Result ===
/**
 * The structured query as the SDK currently understands it.
 *
 * Delivered to `onResult` after every successful suggestion round-trip and to
 * `onSubmit` when the user submits. Both are built by `buildSubmitResult`, so
 * a submit is just the last result the consumer already saw — plus whatever
 * the user typed in between.
 */
export interface AutocompleteResult {
  /** Plain text as the user sees it, trimmed. */
  query: string;
  /** `query` with each completed param replaced by its `{{PLACEHOLDER}}` token. */
  raw_query: string;
  /**
   * Params the user filled (in query order), followed by any they skipped
   * (`text: "skipped"`, no placeholder). See `withSkippedParams`.
   */
  completed_params: CompletedParam[];
  /**
   * Params the server identified in the user's own words — spans it matched to
   * a parameter type without the user picking an option. Tentative: replaced
   * wholesale by every response and dropped as soon as the text no longer
   * matches. Never tokenized in `raw_query`.
   */
  identified_params: IdentifiedParam[];
  /** Whether the server considers the query complete enough to act on. */
  is_ready: boolean;
  /**
   * The catalog report for the latest applied response — the filters
   * it applied and dropped, and the items they left standing. Present only
   * when that response carried the block; see {@link CustomFieldsReport}.
   */
  custom_fields?: CustomFieldsReport;
  /**
   * Present, and true, when `custom_fields` does not answer this query: the
   * block came from the answer to an earlier query (the request for this one
   * has not come back yet), or from an answer that only completes the word
   * being typed and read no filters from the query. Read `applied_filters`
   * and `items` only when it is absent. With `awaitAnswerOnSubmit` on, a
   * submit never carries it: the block answers the submitted query or is left
   * out.
   */
  custom_fields_stale?: true;
}
