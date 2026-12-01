import type { CompletedParamState, Suggestion, SuggestionOption } from "../shared-types";
import { answeredParameter, identifiedParamLabel } from "./paramType";

/** The fields that say which parameter a completed param answers and how its pill is labelled. */
export type ParamNaming = Pick<
  CompletedParamState,
  | "parameter"
  | "suggestionParameter"
  | "suggestionValueType"
  | "suggestionPlaceholder"
  | "suggestionHeader"
  | "suggestionIcon"
  | "suggestionIconSvg"
>;

/**
 * Naming for a pick from the traditional autocomplete suggestion, which has no parameter or
 * text of its own: the option's parameter, labelled for the pill with the option's
 * `parameter_label` when the server sent a non-blank one, else read as words. The label is
 * display only; `parameter` stays what the server and telemetry are sent. The source
 * type is kept so a later re-edit knows the chip came from that list.
 */
export function completionNaming(parameter: string, header?: string, label?: string): ParamNaming {
  return {
    parameter,
    suggestionParameter: parameter,
    suggestionValueType: { kind: "traditional_autocomplete" },
    suggestionPlaceholder: label?.trim() || identifiedParamLabel(parameter),
    ...(header ? { suggestionHeader: header } : {}),
  };
}

/**
 * The question re-edit asks of a completed param: its own suggestion, from the cached metadata.
 * A pick from the Smart Suggestion list is asked again as that list, under its header, so its
 * rows keep the parameter each one answers.
 */
export function editingSuggestion(editing: CompletedParamState): Suggestion {
  if (editing.suggestionValueType?.kind === "traditional_autocomplete") {
    return {
      parameter: editing.suggestionParameter,
      // Without a saved header (the server left the list's text empty, or a
      // pick typed through), the text stays empty and the dropdowns label it
      // as they label the fresh list (labelTraditionalAutocomplete).
      text: editing.suggestionHeader ?? "",
      required: true,
      type: editing.suggestionValueType,
      options: editing.options,
    };
  }
  return {
    parameter: editing.suggestionParameter,
    text: editing.suggestionPlaceholder,
    required: true,
    options: editing.options,
  };
}

/** Naming for a re-edited param answered again from its own cached options. */
export function reanswerNaming(
  editing: CompletedParamState,
  option: SuggestionOption,
): ParamNaming {
  const answered = answeredParameter(option, editing.suggestionParameter);
  // A chip from the traditional autocomplete list follows whichever parameter the new option names.
  if (editing.suggestionValueType?.kind === "traditional_autocomplete")
    return completionNaming(answered, editing.suggestionHeader, option.parameter_label);
  return {
    parameter: answered,
    suggestionParameter: editing.suggestionParameter,
    suggestionValueType: editing.suggestionValueType,
    suggestionPlaceholder: editing.suggestionPlaceholder,
    suggestionIcon: editing.suggestionIcon,
    suggestionIconSvg: editing.suggestionIconSvg,
  };
}

/** True for the suggestion whose options complete the word being typed. */
export function isTraditionalAutocompleteSuggestion(
  suggestion: Suggestion | undefined | null,
): boolean {
  return suggestion?.type?.kind === "traditional_autocomplete";
}

/** A parameter's catalog name as a shopper reads it: separators become spaces and the first letter is capitalized. */
export function parameterDisplayName(parameter: string | undefined): string | undefined {
  const words = parameter?.replace(/[_\-\s]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : undefined;
}

/** The caption naming an option's parameter: the server's `parameter_label` when it sends a non-blank one, else the parameter read as words. */
export function optionParameterLabel(
  option: Pick<SuggestionOption, "parameter" | "parameter_label">,
): string | undefined {
  return option.parameter_label?.trim() || parameterDisplayName(option.parameter);
}

/** True for a suggestion drawn with the Smart Suggestion header: the traditional autocomplete one, or a question the server marks. */
export function isSmartSuggestion(suggestion: Suggestion | undefined | null): boolean {
  return isTraditionalAutocompleteSuggestion(suggestion) || suggestion?.smart_suggestion === true;
}

/** Drops the traditional autocomplete suggestion where only real pills make sense. */
export function withoutTraditionalAutocomplete(suggestions: Suggestion[]): Suggestion[] {
  return suggestions.some(isTraditionalAutocompleteSuggestion)
    ? suggestions.filter((suggestion) => !isTraditionalAutocompleteSuggestion(suggestion))
    : suggestions;
}

/** Gives the traditional autocomplete suggestion its header when the server left the text empty. */
export function labelTraditionalAutocomplete(
  suggestions: Suggestion[],
  header: string,
): Suggestion[] {
  return suggestions.some(
    (suggestion) => isTraditionalAutocompleteSuggestion(suggestion) && !suggestion.text,
  )
    ? suggestions.map((suggestion) =>
        isTraditionalAutocompleteSuggestion(suggestion) && !suggestion.text
          ? { ...suggestion, text: header }
          : suggestion,
      )
    : suggestions;
}

/**
 * The sparkle drawn after the Smart Suggestion header (over completions, or on a marked question), in currentColor.
 * A fixed string, so React and Angular can insert it as markup too.
 */
export const SMART_SUGGESTION_SPARKLE_SVG =
  '<svg viewBox="0 0 20 20" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">' +
  '<path class="aia-sparkle-large" d="M8 5C8.5 9.5 10.5 11.5 15 12C10.5 12.5 8.5 14.5 8 19C7.5 14.5 5.5 12.5 1 12C5.5 11.5 7.5 9.5 8 5Z"/>' +
  '<path class="aia-sparkle-small" d="M16 1C16.2 3 17 3.8 19 4C17 4.2 16.2 5 16 7C15.8 5 15 4.2 13 4C15 3.8 15.8 3 16 1Z"/>' +
  "</svg>";

/** True when some pill is a question the shopper can decline. */
export function hasSkippablePill(suggestions: Suggestion[]): boolean {
  return suggestions.some((suggestion) => !isTraditionalAutocompleteSuggestion(suggestion));
}
