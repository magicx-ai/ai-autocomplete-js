import {
  buildDateOptions,
  DATE_META_ISO,
  type DateMonthView,
  isoDate,
  parseDate,
  selectedIsoFromText,
  todayView,
  viewOf,
} from "../date/dateGrid";
import { selectedRangeFor } from "../date/dateRange";
import { isCalendarFormat, isPickerFormat, resolveFormatType } from "../date/formatType";
import { carriedDay, carriedIdentifiedRange } from "../date/looseDate";
import type { LocationView } from "../location/location";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../shared-types";
import { initialTime, type TimeView } from "../time/time";
import type { CoreDerivedState, CoreInputState, CoreOptions } from "../types";
import { blockingChips } from "../utils/blockingChips";
import {
  effectiveFilterBase,
  extractFilterQuery,
  filterOptions,
  isTypingPlaceholderPrefix,
  leadIn,
  markLiveMatch,
} from "../utils/filtering";
import { completedParamsEnd, deriveSegments } from "../utils/segments";
import {
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
  optionParameterLabel,
} from "../utils/traditionalAutocompleteSuggestion";
import { uiStringsFor } from "../utils/uiStrings";
import { computeDropdownVisibility } from "./dropdown";

/**
 * Identity of the pill the datepicker is open for.
 *
 * `inputs.dateViewMonth` is only honoured while its key still matches, so a
 * month the user paged to is scoped to the pill they paged it for. Every flow
 * that swaps the active pill — a selection, a skip, a landing response,
 * entering or leaving re-edit — changes this string as a side effect, which is
 * why none of them has to reset the view explicitly.
 */
export function dateViewKey(inputs: {
  editingParam: CompletedParamState | null;
  editingAnchor: number | null;
  editingIdentified: { parameter: string; anchor: number } | null;
  actionableSuggestions: Suggestion[];
}): string {
  if (inputs.editingIdentified) {
    // Keyed on where the span sits, not on its id. The id is re-issued by every
    // response that lands mid-pick, so keying on it would throw away a month
    // the user had paged to each time one arrived — undoing the continuity the
    // re-bind in `AIAutocomplete` exists to preserve.
    const { parameter, anchor } = inputs.editingIdentified;
    return `identified:${parameter}@${anchor}`;
  }
  const editing = inputs.editingParam != null && inputs.editingAnchor != null;
  return editing
    ? `edit:${inputs.editingParam?.id}`
    : `pill:${inputs.actionableSuggestions[0]?.parameter ?? ""}`;
}

/**
 * Which month to open on: the month of the date already in the param being
 * re-edited, otherwise the current month.
 */
/** The month a `YYYY-MM-DD` falls in, or the current month when there isn't one. */
function defaultViewForIso(iso: string | null): DateMonthView {
  if (!iso) return todayView();
  const [y, m] = iso.split("-").map(Number);
  return { year: y, month: m - 1 };
}

function defaultDateView(editingText: string | undefined): DateMonthView {
  const existing = parseDate(editingText);
  return existing ? viewOf(existing) : todayView();
}

/** The carried start of an identified date-range span of this parameter that has no end yet. */
function carriedRangeStart(
  parameter: string | undefined,
  identifiedParams: CoreInputState["identifiedParams"],
): string | null {
  if (!parameter) return null;
  for (const param of identifiedParams) {
    if (param.parameter !== parameter || param.type?.kind !== "date_range") continue;
    const range = carriedIdentifiedRange(param);
    if (range && range.end == null) return range.start;
  }
  return null;
}

/**
 * Every day the request already states, as sorted, distinct `YYYY-MM-DD`: each
 * end of the date and date-range chips and the date spans the server
 * recognized, except the one being re-edited. A calendar marks them so the
 * pickup day stays in view while the return day is picked.
 */
function answeredDays(
  inputs: Pick<
    CoreInputState,
    "completedParams" | "identifiedParams" | "editingParam" | "editingIdentified"
  >,
): string[] {
  const days = new Set<string>();
  const add = (iso: string | null | undefined) => {
    if (iso) days.add(iso);
  };
  for (const param of inputs.completedParams ?? []) {
    if (param.id === inputs.editingParam?.id) continue;
    const kind = param.suggestionValueType?.kind;
    if (kind === "date") {
      // The exact day the calendar committed, as the range branch prefers:
      // the text can be a weekday name that would re-resolve against today.
      add(carriedDay(param.metadata?.[DATE_META_ISO]) ?? selectedIsoFromText(param.text));
    }
    if (kind === "date_range") {
      const range = selectedRangeFor(param);
      add(range?.start);
      add(range?.end);
    }
  }
  for (const param of inputs.identifiedParams ?? []) {
    if (param.id === inputs.editingIdentified?.id) continue;
    const kind = param.type?.kind;
    if (kind !== "date" && kind !== "date_range") continue;
    // Wire strings: only a real `YYYY-MM-DD` may steer the calendar's month.
    const range = carriedIdentifiedRange(param);
    add(range?.start);
    add(range?.end);
  }
  return [...days].sort();
}

/**
 * The phrase being typed for the active question: the text after the last
 * chip, or the re-edited chip's own phrase while re-editing. Not the filter
 * query: a response moves the filter base to the end of the text, and the
 * filter query then reads "" while the same word is still being typed.
 */
export function livePhraseOf(
  inputs: Pick<CoreInputState, "text" | "completedParams" | "editingParam" | "editingAnchor">,
  optionQuery: string,
): string {
  const inEditMode = inputs.editingParam != null && inputs.editingAnchor != null;
  return inEditMode
    ? optionQuery
    : inputs.text.slice(completedParamsEnd(inputs.text, inputs.completedParams));
}

/**
 * A price question (price, prices, price_range, max_price...): it declines the
 * bound with its own "any price", so All would be a second way to say it.
 */
const PRICE_PARAMETER = /price/i;

/**
 * Whether a question leads with All: a plain choice of two or more options.
 * The Smart Suggestion completes a word rather than asks, and a picker (a
 * calendar, the time wheel, a location search) or a multi-select answers its
 * own way. Any other value type (string, numeric, boolean, a location with
 * options) is still a list of options.
 */
function takesAllOption(suggestion: Suggestion | undefined): boolean {
  if (!suggestion || isSmartSuggestion(suggestion)) return false;
  if (isPickerFormat(resolveFormatType(suggestion))) return false;
  if (suggestion.type?.kind === "multi_select") return false;
  if (PRICE_PARAMETER.test(suggestion.parameter)) return false;
  return (suggestion.options ?? []).filter((option) => option.is_tappable).length >= 2;
}

/**
 * Whether the input is back at the starting state: nothing picked, and nothing
 * typed past the lead-in (or part of it).
 */
export function isAtStartingState(
  text: string,
  completedCount: number,
  leadInText: string,
): boolean {
  if (completedCount > 0) return false;
  const typed = text.trim();
  return (
    typed === "" ||
    typed.toLowerCase() === leadInText.trim().toLowerCase() ||
    isTypingPlaceholderPrefix(typed, 0, leadInText)
  );
}

/** The most pictures All's tile shows together. */
const ALL_OPTION_COLLAGE_SIZE = 4;

/**
 * Prepends All. Its tile shows the first options' pictures together (up to
 * four), so it previews what it covers; with none, it carries the question's
 * last icon, so the rows keep their visuals either way.
 */
function withAllOption(options: SuggestionOption[], label: string): SuggestionOption[] {
  const all: SuggestionOption = { text: label, kind: null, is_tappable: true, selectsAll: true };
  // A picture two options share is shown once.
  const pictures = [
    ...new Set(
      options
        .filter((option) => option.is_tappable && option.image_url)
        .map((option) => option.image_url as string),
    ),
  ].slice(0, ALL_OPTION_COLLAGE_SIZE);
  if (pictures.length > 0) {
    all.image_url = pictures[0];
    if (pictures.length > 1) all.imageCollage = pictures;
    return [all, ...options];
  }
  let last: SuggestionOption | undefined;
  for (const option of options) if (option.is_tappable) last = option;
  if (last?.icon) all.icon = last.icon;
  if (last?.icon_svg) all.icon_svg = last.icon_svg;
  return [all, ...options];
}

/**
 * The typed text a completion's options answer: the text after the last
 * completed param, or only its last word when the suggestion has
 * `completes_word: true`. While an IME composes, it reads the visible text.
 */
function completionMatchedText(inputs: CoreInputState, suggestion: Suggestion | undefined): string {
  const { composing } = inputs;
  const visibleText = composing?.over === inputs.text ? composing.text : inputs.text;
  const typedTail = visibleText.slice(completedParamsEnd(visibleText, inputs.completedParams));
  if (suggestion?.completes_word !== true) return typedTail;
  return typedTail.match(/\S+(?=\s*$)/)?.[0] ?? "";
}

// Pure derive: raw inputs + opts → segments / actionable / filtered / placeholder / isDropdownOpen.
export function deriveAll(inputs: CoreInputState, opts: CoreOptions): CoreDerivedState {
  const segments = deriveSegments(inputs.text, inputs.completedParams, inputs.identifiedParams);
  const actionableSuggestions = inputs.suggestions.filter((s) => s.parameter !== "placeholder");
  const activeSuggestion = actionableSuggestions[0] as Suggestion | undefined;

  // With `startingState: false` nothing is offered before the shopper types:
  // no lead-in is shown or typed through, and the panel stays closed while
  // the input is empty (below).
  const startingStateOff = opts.startingState === false;
  const placeholderText = startingStateOff
    ? ""
    : inputs.suggestions
        .filter((s) => s.parameter === "placeholder")
        .map((s) => s.text)
        .join(" ");
  const leadInText = leadIn(placeholderText, opts.prependPlaceholder);

  // Clamp filterBase so it never exceeds text length. Promote the placeholder
  // to filterBase when the user has typed through it — the filter query should
  // be just the text past the server-suggested prefix.
  const clampedFilterBase = effectiveFilterBase(
    inputs.text,
    Math.min(inputs.filterBase, inputs.text.length),
    leadInText,
  );
  // What the user typed IS the filter query, with one exception: retyping the
  // placeholder's own lead-in ("Cre" of "Create a") is not filtering. That's
  // the same rule the fetch scheduler applies before it suppresses a request,
  // shared so the two can't disagree about whether the user is filtering.
  //
  // There's deliberately no "has a response landed yet" guard. It would be
  // dead code: `filterQuery` only ever reaches the active suggestion's options
  // (below), so with no suggestions there is nothing to filter either way. The
  // guard that used to sit here keyed off `lastRawQuery !== ""`, which the
  // mount fetch's empty raw query could never satisfy — so filtering from an
  // empty input never switched on at all and every option stayed on screen
  // while the user typed a prefix of one.
  const typingPlaceholderPrefix =
    clampedFilterBase === 0 &&
    isTypingPlaceholderPrefix(inputs.text, inputs.completedParams.length, leadInText);
  const filterQuery = typingPlaceholderPrefix
    ? ""
    : extractFilterQuery(inputs.text, clampedFilterBase, inputs.filterInProgress);
  // No consumer code runs from here. An `optionOverrides` entry answers
  // through the store — `OptionSourceController` writes its result into the
  // suggestion's own `options` — so the derive layer only ever reads state.
  const baseOptions = activeSuggestion?.options ?? [];

  // Re-edit mode: dropdown filters the edited param's cached options instead
  // of the active suggestion's options. While the bold param's still in the
  // DOM (user just tapped it, hasn't typed yet), show the FULL cached list —
  // filtering by the param's own text would only match itself. Once the user
  // starts typing (param removed from completedParams), filter by what they
  // typed.
  const inEditMode = inputs.editingParam != null && inputs.editingAnchor != null;
  // The checkbox list shows exactly when this holds; the live-match lighting
  // below must skip the same lists, so both read this one value.
  // A re-opened multi_select chip (its params share a `group`) asks its
  // question again the same way: as checkboxes, not a pick-one list.
  const showsMultiSelectList =
    !inputs.editingIdentified &&
    (inEditMode
      ? inputs.editingParam?.group != null
      : activeSuggestion?.type?.kind === "multi_select");
  let filteredOptions: SuggestionOption[];
  let optionQuery: string;
  let sourceOptions: SuggestionOption[];
  let sourceType: string | undefined;
  if (inEditMode && inputs.editingParam && inputs.editingAnchor != null) {
    const editingId = inputs.editingParam.id;
    const paramStillPresent = inputs.completedParams.some((p) => p.id === editingId);
    const editCaret = inputs.caretOffset ?? inputs.editingAnchor;
    const editQuery = paramStillPresent ? "" : inputs.text.slice(inputs.editingAnchor, editCaret);
    optionQuery = editQuery.trim();
    sourceOptions = inputs.editingParam.options;
    sourceType = inputs.editingParam.suggestionParameter;
    // A pick from the Smart Suggestion list shows that list again, each row naming its parameter.
    filteredOptions =
      inputs.editingParam.suggestionValueType?.kind === "traditional_autocomplete"
        ? filterOptions(inputs.editingParam.options, editQuery).map((option) => ({
            ...option,
            matchedText: optionQuery,
            parameterLabel: optionParameterLabel(option),
          }))
        : filterOptions(inputs.editingParam.options, editQuery);
  } else {
    optionQuery = filterQuery.trim();
    sourceOptions = baseOptions;
    sourceType = activeSuggestion?.parameter;
    // Candidates already answer the typed word; the next response refreshes them.
    filteredOptions = isTraditionalAutocompleteSuggestion(activeSuggestion)
      ? baseOptions.map((option) => ({
          ...option,
          matchedText: completionMatchedText(inputs, activeSuggestion),
          parameterLabel: optionParameterLabel(option),
        }))
      : filterOptions(baseOptions, filterQuery, inputs.traditionalAutocomplete);
  }
  // A consumer source that has answered for exactly this phrase is shown
  // as-is. Its answer was produced FOR the phrase, and re-filtering it by
  // substring would drop a fuzzy or synonym match ("St Kilda" for "mel").
  // Any other phrase — the user typed on since — filters the last answer
  // locally until the next one lands, so the list never sits stale for the
  // length of a debounce window.
  const search = inputs.optionSearch;
  const searchMatchesPill = search != null && sourceType != null && search.parameter === sourceType;
  if (searchMatchesPill && search.status === "done" && search.query === optionQuery) {
    filteredOptions = sourceOptions;
  }
  const isSearchingOptions = searchMatchesPill && search.status === "loading";
  // Consumer-controlled visibility of non-tappable options. Defaults to true
  // (current behavior). When false, strip them from what the dropdown sees.
  const hideNonTappable = opts.showNonTappableOptions === false;
  if (hideNonTappable) {
    filteredOptions = filteredOptions.filter((o) => o.is_tappable);
  }
  // A question its answer marked (with `allOption` on, never on the starting
  // state's answer) leads with All, which skips it, until the shopper starts
  // filtering it. Text cleared back to nothing or the lead-in is the starting
  // state again, whose list may come back without a request, so a mark left
  // on screen does not hold there. Turning `allOption` off takes it off at once.
  const atStartingState = isAtStartingState(inputs.text, inputs.completedParams.length, leadInText);
  if (
    opts.allOption === true &&
    activeSuggestion?.leadsWithAll === true &&
    !atStartingState &&
    !inEditMode &&
    !inputs.editingIdentified &&
    filterQuery.trim() === "" &&
    takesAllOption(activeSuggestion)
  ) {
    filteredOptions = withAllOption(filteredOptions, uiStringsFor(opts.language).allOption);
  }
  // The row the phrase being typed is spelling out, lit before the word ends.
  // Keyed off the text after the last chip, not the filter query: a response
  // moves the filter base to the end of the text, and the row should stay lit
  // while the same word is still being typed.
  const livePhrase = livePhraseOf(inputs, optionQuery);
  // A multi_select checkbox list filters to the typed word and keeps its own
  // highlighted row, so it is left unlit. So is the traditional autocomplete
  // list (and a re-edit of a chip picked from it): every row in it completes
  // the typed word, so lighting the first would dim rows that match equally.
  const showsCompletionList = inEditMode
    ? inputs.editingParam?.suggestionValueType?.kind === "traditional_autocomplete"
    : isTraditionalAutocompleteSuggestion(activeSuggestion);
  if (!showsMultiSelectList && !showsCompletionList) {
    filteredOptions = markLiveMatch(filteredOptions, livePhrase);
  }

  // A date suggestion answers with a calendar, so its options — which the
  // server still sends — are replaced wholesale by the visible month's cells.
  // Re-edit asks the same question of the param being edited, via the
  // suggestion type it was completed from, so tapping a bold date re-opens the
  // calendar instead of the cached options it would otherwise filter.
  // An identified-date edit outranks whatever pill is active: the user tapped a
  // specific span in their own text, so that span is what the calendar answers.
  const identifiedEdit = inputs.editingIdentified;
  const formatSource = inEditMode
    ? inputs.editingParam && {
        type: inputs.editingParam.suggestionValueType,
        options: inputs.editingParam.options,
      }
    : activeSuggestion;
  // An identified span resolved its own format when the picker opened, and it
  // is carried on the edit rather than re-derived here: it depends on the
  // span's own text (a `travel_date` the user wrote as a span is a range), and
  // only that flow has ever seen it.
  const resolvedFormat = identifiedEdit ? identifiedEdit.format : resolveFormatType(formatSource);
  // A consumer's option override for a location parameter answers it with the
  // consumer's own list, so the location search gives way to the options grid.
  const pillParameter = inEditMode
    ? inputs.editingParam?.suggestionParameter
    : activeSuggestion?.parameter;
  const activeFormatType =
    resolvedFormat === "location" && pillParameter && opts.optionOverrides?.[pillParameter]
      ? "options"
      : resolvedFormat;
  // The span an already-answered range param holds, which re-opens the
  // calendar on the right month with both ends marked.
  const editingRange =
    inEditMode && activeFormatType === "date-range" ? selectedRangeFor(inputs.editingParam) : null;
  // Note this runs AFTER the `showNonTappableOptions` filter above and replaces
  // its result wholesale. That is deliberate: a calendar's padding cells are
  // non-tappable but structural — they are what puts the 1st under the right
  // weekday — so honouring that option here would collapse the grid's alignment.
  // The option is about hiding options the user can't pick, and padding is not
  // an option. Pinned by a test so a future tidy-up doesn't "fix" it.
  // A single-date question about a range the user has only started ("from this
  // Saturday") asks that range's end: the calendar continues from the start.
  const startedRange =
    !inEditMode && !identifiedEdit && activeFormatType === "date"
      ? carriedRangeStart(activeSuggestion?.parameter, inputs.identifiedParams)
      : null;
  let dateView: DateMonthView | null = null;
  let dateRangeStart: string | null = null;
  const dateReferences = isCalendarFormat(activeFormatType) ? answeredDays(inputs) : [];
  // With nothing else to open on, the calendar opens on the earliest day
  // already stated that is not past, so the reference mark is in view.
  if (isCalendarFormat(activeFormatType)) {
    const today = isoDate(new Date());
    const referenceDay = dateReferences.find((iso) => iso >= today) ?? null;
    const key = dateViewKey({ ...inputs, actionableSuggestions });
    const paged = inputs.dateViewMonth;
    dateView =
      paged && paged.key === key
        ? { year: paged.year, month: paged.month }
        : identifiedEdit
          ? // The month the span's own text was read as. Null `iso` means the
            // text couldn't be read — the calendar opens on the current month
            // with nothing marked, which costs a page-turn, not correctness.
            defaultViewForIso(identifiedEdit.iso)
          : // A range opens on the month its start falls in: the end is the
            // half being changed more often, but the start is what anchors the
            // span, and paging forward from it is the direction the calendar
            // already reads.
            editingRange
            ? defaultViewForIso(editingRange.start)
            : startedRange
              ? defaultViewForIso(startedRange)
              : // Another answer's day helps a question asked fresh; a date
                // being changed opens on its own month.
                referenceDay && !inEditMode
                ? defaultViewForIso(referenceDay)
                : defaultDateView(inputs.editingParam?.text);
    filteredOptions = buildDateOptions(dateView);
    // Scoped to the pill it was picked for, exactly like the paged month: a
    // half-finished pick belongs to one parameter and must not follow the user
    // to the next one. Scoping is the display rule only — a stale pick is also
    // cleared outright (see `pendingRangeStart`), because a key can come back.
    const pending = inputs.pendingRangeStart;
    if (activeFormatType === "date-range" && pending && pending.key === key) {
      dateRangeStart = pending.iso;
    }
  }

  // A time suggestion answers with the time wheel, so — as for a calendar —
  // its options never reach the screen. Unlike a calendar's, they are not
  // wasted: the times the server suggested pick where the wheel opens (see
  // `initialTime`). The list is emptied rather than swapped for rows because
  // the wheel is not a list the keyboard walks by index; it is moved and
  // committed through `stepTime` / `commitTime`.
  let timeView: TimeView | null = null;
  if (activeFormatType === "time") {
    const key = dateViewKey({ ...inputs, actionableSuggestions });
    const draft = inputs.timeDraft;
    timeView =
      draft && draft.key === key
        ? { minutes: draft.minutes, touched: true }
        : {
            minutes: initialTime({
              editingText: inEditMode ? inputs.editingParam?.text : null,
              options: inEditMode ? inputs.editingParam?.options : activeSuggestion?.options,
            }),
            touched: false,
          };
    filteredOptions = [];
  }

  // A location parameter without options answers with a search field over the
  // server's location search. Its results are rows of their own, walked and
  // committed through `moveLocationHighlight` / `commitLocation`, so the
  // (empty) option list stays empty.
  let locationView: LocationView | null = null;
  if (activeFormatType === "location") {
    const key = dateViewKey({ ...inputs, actionableSuggestions });
    const search = inputs.locationSearch;
    if (search && search.key === key) {
      const { key: _key, ...view } = search;
      locationView = view;
    } else {
      locationView = {
        // Re-editing a location answer opens the field on it.
        query: inEditMode ? (inputs.editingParam?.text ?? "") : "",
        places: [],
        status:
          inputs.locationAutocomplete && opts.locationSearch !== false ? "idle" : "unavailable",
        highlighted: -1,
      };
    }
    filteredOptions = [];
  }

  // An active pill with a genuinely empty option set (the server or the
  // consumer's override returned no options at all) — distinct from options
  // that were filtered away by the typed query. Keeps the dropdown open so the
  // pill chip stays visible. An override that answered empty for a typed
  // phrase counts as this too: the pill then has nothing to offer for what was
  // typed, and the chip staying up is what tells the user which parameter the
  // text they keep typing is going to.
  // When `showNonTappableOptions === false` the dropdown hides non-tappable
  // options, so the pill's *effective* option set is only its tappable ones. A
  // pill whose options are all non-tappable then has nothing to render and must
  // be treated as having no options, otherwise the dropdown closes and the pill
  // chip disappears.
  const countsAsOption = (o: SuggestionOption): boolean => (hideNonTappable ? o.is_tappable : true);
  let activePillHasNoOptions: boolean;
  if (inEditMode) {
    const editOptions = inputs.editingParam?.options ?? [];
    activePillHasNoOptions =
      inputs.editingParam != null && editOptions.filter(countsAsOption).length === 0;
  } else {
    activePillHasNoOptions =
      activeSuggestion != null && baseOptions.filter(countsAsOption).length === 0;
  }

  // The wheel is the pill's content: it has no options by design, and must
  // hold the panel open the way a pill with nothing to offer does.
  if (timeView) activePillHasNoOptions = true;
  // The search field is the pill's content: it has no options by design, and
  // must hold the panel open the way a pill with nothing to offer does.
  if (locationView) activePillHasNoOptions = true;

  // What the editor shows: a syllable an IME is still composing is typed text,
  // though the store's text does not hold it yet.
  const visibleText = inputs.composing?.over === inputs.text ? inputs.composing.text : inputs.text;
  const startingStateHidden =
    startingStateOff && isAtStartingState(visibleText, inputs.completedParams.length, leadInText);

  const dropdownVisible = computeDropdownVisibility(
    {
      // An identified-date edit gates like a re-edit: the caret is parked inside
      // the user's own text, so the caret-at-end rule would close the panel the
      // moment it opened.
      inEditMode: inEditMode || identifiedEdit != null,
      filteredOptionsLength: filteredOptions.length,
      isFocused: inputs.isFocused || inputs.locationFieldFocused,
      dropdownHeld: inputs.dropdownHeld,
      text: inputs.text,
      caretOffset: inputs.caretOffset,
      // A pending consumer search holds the panel open the way a pending
      // suggest request does: the skeleton it shows needs somewhere to be.
      isLoading: inputs.isLoading || isSearchingOptions,
      pillTapped: inputs.pillTapped,
      activePillHasNoOptions,
      hasProducts: inputs.products.length > 0,
    },
    {
      dropdownTrigger: opts.dropdownTrigger,
      closeDropdownOnBlur: opts.closeDropdownOnBlur,
    },
  );
  const isDropdownOpen = dropdownVisible && !startingStateHidden;

  // The leading pill renders "selected" (full opacity) only while a tappable
  // dropdown option is highlighted; otherwise it shows the de-emphasized
  // `first` tier. This rule is uniform across triggers: in `auto` the highlight
  // comes from keyboard nav / hover / tapping the pill, and in `manual` tapping
  // the pill both opens the dropdown and highlights its first option (see
  // PillsController.setActivePill). In `hidden` the dropdown never opens, so the
  // guard below keeps the pill in `first`.
  const isActivePillSelected =
    isDropdownOpen &&
    inputs.activeDropdownIndex >= 0 &&
    Boolean(filteredOptions[inputs.activeDropdownIndex]?.is_tappable);

  // Re-edit shows cached options, and the press animation finishes before the
  // skeleton swaps in. A consumer option source still answering shows the
  // skeleton in any mode — its pill has nothing else to show yet.
  // The answer's request has settled but the skeleton it drew is still fading.
  // A response that beats the press window never drew one, so doesn't fade.
  const skeletonExiting =
    !startingStateHidden &&
    inputs.skeletonOptions !== null &&
    inputs.skeletonRequested &&
    !inputs.isLoading &&
    !inputs.editingParam &&
    !inputs.inSelectionAnimation;
  const dropdownLoading =
    !startingStateHidden &&
    ((inputs.isLoading && !inputs.editingParam && !inputs.inSelectionAnimation) ||
      isSearchingOptions ||
      skeletonExiting);
  const drawsMirror = dropdownLoading && inputs.skeletonOptions !== null;
  const dropdownOptions =
    drawsMirror && inputs.skeletonOptions ? inputs.skeletonOptions : filteredOptions;
  const dropdownSuggestion = drawsMirror ? inputs.skeletonSuggestion : null;
  const multiSelectView = showsMultiSelectList
    ? {
        picked:
          inputs.multiSelectDraft?.key === dateViewKey({ ...inputs, actionableSuggestions })
            ? inputs.multiSelectDraft.picked
            : [],
      }
    : null;
  const dropdownMultiSelect =
    multiSelectView ??
    (drawsMirror && inputs.skeletonSuggestion?.type?.kind === "multi_select"
      ? { picked: inputs.skeletonPicked ?? [] }
      : null);

  return {
    segments,
    actionableSuggestions,
    filteredOptions,
    dropdownLoading,
    dropdownOptions,
    dropdownSuggestion,
    skeletonExiting,
    activeFormatType,
    dateView,
    dateRangeStart,
    dateFloor: startedRange,
    dateReferences,
    timeView,
    multiSelectView,
    dropdownMultiSelect,
    locationView,
    placeholderText,
    leadInText,
    optionQuery,
    isSearchingOptions,
    isDropdownOpen,
    isActivePillSelected,
    blockingChips: blockingChips(segments, inputs.customFields),
  };
}
