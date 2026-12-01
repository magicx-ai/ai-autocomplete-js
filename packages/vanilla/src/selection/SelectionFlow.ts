import { type FormatType, isPickerFormat, resolveFormatType } from "../date/formatType";
import { placeNameOverlap } from "../location/location";
import type { CompletedParamState, Suggestion, SuggestionOption } from "../shared-types";
import type { CoreInputState, CoreState } from "../types";
import { findPrefixOverlap } from "../utils/filtering";
import { matchTypedPhrase } from "../utils/matchHighlight";
import { answeredParameter } from "../utils/paramType";
import { completedParamsEnd } from "../utils/segments";
import { optionPosition } from "../utils/telemetry";
import {
  completionNaming,
  editingSuggestion,
  isTraditionalAutocompleteSuggestion,
} from "../utils/traditionalAutocompleteSuggestion";

export interface SelectionInputs {
  text: string;
  completedParams: CompletedParamState[];
  filterBase: number;
  filteredOptions: SuggestionOption[];
  actionableSuggestions: Suggestion[];
  placeholderText: string;
  /**
   * The derived format of the active pill. Optional so pure callers can omit
   * it; when absent it is resolved from the suggestion alone, which misses an
   * `optionOverrides` entry that turns a location pill back into options.
   */
  activeFormatType?: FormatType;
}

export interface SelectionTelemetry {
  selectedOption: string;
  otherOptions: string[];
  /** The answered pill's type — the `key` of that pill in an `impression`. */
  key: string;
  /** 1-based rank of the option in the server's list for the pill; null when not in it. */
  position: number | null;
}

export interface SelectionResult {
  patch: Partial<CoreInputState>;
  telemetry: SelectionTelemetry;
  /** The suggestion being consumed by this selection (filtered out post-animation when more remain). */
  consumedSuggestion: Suggestion;
  /** Number of actionable suggestions left after this one is consumed. */
  remainingActionable: number;
}

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

// The suggestion's lead-in, unless the text already ends with it or the option starts with it.
function leadInToType(leadIn: string | undefined, prefix: string, optionText: string): string {
  const lead = words(leadIn ?? "");
  if (lead.length === 0) return "";
  const typed = words(prefix);
  const ending = typed.slice(-lead.length);
  const opening = words(optionText).slice(0, lead.length);
  if (ending.join(" ") === lead.join(" ") || opening.join(" ") === lead.join(" ")) return "";
  return (leadIn ?? "").trim().split(/\s+/).join(" ");
}

// Pure: non-edit-mode option selection → patch + telemetry + follow-up; null when no active suggestion.
export function computeSelectionPatch(
  inputs: SelectionInputs,
  option: SuggestionOption,
): SelectionResult | null {
  const activeSuggestion = inputs.actionableSuggestions[0];
  if (!activeSuggestion) return null;

  // The traditional autocomplete suggestion names no parameter of its own; each option does.
  const completesWord = isTraditionalAutocompleteSuggestion(activeSuggestion);
  const optionParameter = option.parameter;
  if (completesWord && !optionParameter) return null;
  const answeredParam =
    completesWord && optionParameter
      ? optionParameter
      : answeredParameter(option, activeSuggestion.parameter);

  // The typed word keeps growing after the response landed, so the whole text
  // is what the option answers, not just the part before `filterBase`.
  const base = completesWord ? inputs.text.length : inputs.filterBase;
  let prefix = inputs.text.slice(0, base);

  const inputWasEmpty = prefix.length === 0 && inputs.text.length === 0;
  // The user is still typing within the server-provided placeholder (e.g.
  // typed "Cre" for placeholder "Create a"). Selecting an option here should
  // keep the placeholder rather than discard it — otherwise tapping "email"
  // replaces "Cre" with just "email" instead of "Create a email".
  const inputIsPlaceholderPrefix =
    prefix.length === 0 &&
    inputs.text.length > 0 &&
    inputs.placeholderText.length > 0 &&
    inputs.placeholderText.toLowerCase().startsWith(inputs.text.toLowerCase());
  if ((inputWasEmpty || inputIsPlaceholderPrefix) && inputs.placeholderText) {
    prefix = `${inputs.placeholderText} `;
  }

  // Only the text after the last completed param can overlap the option: a
  // completed param is an earlier answer, not the start of this one. Letting
  // the overlap reach into it deleted a size "m" chip when "mesh" was picked,
  // leaving the "m" of "mesh" bolded as the size and "esh" as plain text.
  const answeredEnd = Math.min(
    completedParamsEnd(inputs.text, inputs.completedParams),
    prefix.length,
  );
  // Whether the option takes over text the user is typing ("ope" → "open").
  let continuesTyped = false;
  // A suggestion marked `completes_word: true` replaces only the last typed
  // word, traditional autocomplete included.
  if (completesWord && activeSuggestion.completes_word !== true) {
    // The typed words that read as a phrase inside the option are replaced; with
    // no such phrase, only the fragment being typed is.
    const typedWords = [...prefix.slice(answeredEnd).matchAll(/\S+/g)];
    const phrase = matchTypedPhrase(option.text, prefix.slice(answeredEnd));
    const replaced = typedWords[typedWords.length - (phrase?.typedWords ?? 1)];
    prefix = prefix.slice(
      0,
      replaced
        ? answeredEnd + (replaced.index ?? 0)
        : Math.max(prefix.lastIndexOf(" ") + 1, answeredEnd),
    );
  } else if (activeSuggestion.completes_word === true) {
    const typedWords = [...prefix.slice(answeredEnd).matchAll(/\S+/g)];
    const replaced = typedWords[typedWords.length - 1];
    prefix = prefix.slice(
      0,
      replaced
        ? answeredEnd + (replaced.index ?? 0)
        : Math.max(prefix.lastIndexOf(" ") + 1, answeredEnd),
    );
  } else if (activeSuggestion.completes_word !== false) {
    // A picked place also takes over the words that named it in another form:
    // what its brackets hold ("sfo"), or its name without accents.
    const typed = prefix.slice(answeredEnd);
    const overlapChars = Math.max(
      findPrefixOverlap(typed, option.text),
      placeNameOverlap(typed, option),
    );
    if (overlapChars > 0) prefix = prefix.slice(0, prefix.length - overlapChars);
    continuesTyped = overlapChars > 0;
  }

  const needsSpace = prefix.length > 0 && prefix[prefix.length - 1] !== " ";
  // The suggestion's joining words go before whatever is picked or tapped, as
  // plain text outside the completed param. An option that replaces or
  // completes the word being typed takes none: it already continues what the
  // user typed. Nor does an option of a picker pill an `optionOverrides` entry
  // turned back into the app's own list: the server wrote the lead-in for its
  // picker, not that list.
  const replacesWord = completesWord || activeSuggestion.completes_word === true || continuesTyped;
  const overridesPicker =
    inputs.activeFormatType !== undefined &&
    !isPickerFormat(inputs.activeFormatType) &&
    isPickerFormat(resolveFormatType({ type: activeSuggestion.type }));
  const leadIn =
    replacesWord || overridesPicker
      ? ""
      : leadInToType(activeSuggestion.lead_in, prefix, option.text);
  const newText = `${prefix}${needsSpace ? " " : ""}${leadIn ? `${leadIn} ` : ""}${option.text} `;
  // The input capitalizes whatever starts it on the next keystroke, so a completed word that starts the text is written capitalized.
  const startsInput =
    inputWasEmpty || inputIsPlaceholderPrefix || (completesWord && prefix.length === 0);
  const finalText =
    startsInput && newText.length > 0 ? newText[0].toUpperCase() + newText.slice(1) : newText;

  // Preserve the case of the option as it ends up in the final text (matters
  // when capitalize-first-letter rewrote it) so deriveSegments (case-sensitive
  // indexOf) can locate it.
  const optionStart = finalText.toLowerCase().lastIndexOf(option.text.toLowerCase());
  const optionInFinal =
    optionStart >= 0 ? finalText.slice(optionStart, optionStart + option.text.length) : option.text;

  const naming = completesWord
    ? completionNaming(answeredParam, activeSuggestion.text, option.parameter_label)
    : {
        parameter: answeredParam,
        suggestionParameter: activeSuggestion.parameter,
        suggestionValueType: activeSuggestion.type,
        suggestionPlaceholder: activeSuggestion.text,
        suggestionIcon: activeSuggestion.icon,
        suggestionIconSvg: activeSuggestion.icon_svg,
      };
  const completed: CompletedParamState = {
    id: crypto.randomUUID(),
    placeholder: "",
    ...naming,
    text: optionInFinal,
    value: option.value,
    kind: option.kind,
    options: activeSuggestion.options ?? [],
    metadata: option.metadata,
    icon: option.icon,
    icon_svg: option.icon_svg,
    image_url: option.image_url,
  };

  const remainingActionable = inputs.actionableSuggestions.length - 1;

  return {
    patch: {
      text: finalText,
      filterBase: finalText.length,
      completedParams: [...inputs.completedParams, completed],
      newParamId: completed.id,
      caretOffset: finalText.length,
      pillTapped: false,
      activeDropdownIndex: -1,
      // Every answered suggestion goes back to the server, so the next
      // parameter it suggests is conditioned on the answer just given rather
      // than replayed from the cache the previous response shipped. The
      // debounced scheduler must not be the thing that issues it: it gates on
      // a raw-query length delta (>= 2 chars, or >= 1 on the slow timer), and
      // a selection can move that length by less than that — buildQuery swaps
      // the option's text for a `{{TYPE_N}}` token, so a long option can leave
      // the query barely longer, or exactly the same length, than before.
      // `selectOption` fires the request itself (undebounced); this flag keeps
      // the scheduler from issuing a second, redundant one.
      skipNextFetch: true,
      inSelectionAnimation: true,
      // The selection consumes any open pending span: the typed trailing text
      // is replaced by the selected option (now a completed param).
      pendingSpan: null,
    },
    telemetry: {
      selectedOption: option.text,
      otherOptions: inputs.filteredOptions.filter((o) => o.text !== option.text).map((o) => o.text),
      // The pill's own parameter, as its impression reports it; an traditional autocomplete pick has no pill.
      key: completesWord ? answeredParam : activeSuggestion.parameter,
      // Rank in the server's list, the order an impression reports, so a
      // selection reads against it however the shopper had filtered.
      position: optionPosition(activeSuggestion.options ?? [], option.text),
    },
    consumedSuggestion: activeSuggestion,
    remainingActionable,
  };
}

/**
 * The skeleton-mirror fields an answer writes: the options on screen when the
 * user answered (see `CoreInputState.skeletonOptions`), with its request not
 * yet started. Null for a calendar — day cells have no skeleton form, so the
 * fallback bars stand in.
 */
export function skeletonMirror(
  state: Pick<
    CoreState,
    "filteredOptions" | "activeFormatType" | "actionableSuggestions" | "editingParam"
  >,
  picked?: string[],
): Pick<
  CoreInputState,
  "skeletonOptions" | "skeletonSuggestion" | "skeletonPicked" | "skeletonRequested"
> {
  const mirrored =
    isPickerFormat(state.activeFormatType) || state.filteredOptions.length === 0
      ? null
      : state.filteredOptions;
  // The question the rows were answering, built as the dropdowns build it
  // (editingSuggestion): re-edit asks the edited param's own question, so the
  // mirrored rows keep their group and do not remount mid-fade.
  const editing = state.editingParam;
  const question: Suggestion | null = editing
    ? editingSuggestion(editing)
    : (state.actionableSuggestions[0] ?? null);
  return {
    skeletonOptions: mirrored,
    skeletonSuggestion: mirrored ? question : null,
    skeletonPicked: mirrored ? (picked ?? null) : null,
    skeletonRequested: false,
  };
}
