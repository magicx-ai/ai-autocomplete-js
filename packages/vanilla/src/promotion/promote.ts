import type { CompletedParamState, Suggestion, SuggestionOption } from "../shared-types";
import type { CoreState } from "../types";
import {
  effectiveFilterBase,
  findExactMatch,
  findTypedExactMatch,
  leadIn,
} from "../utils/filtering";
import { indexOfParamText } from "../utils/locateParamText";
import { answeredParameter } from "../utils/paramType";
import { completedParamsEnd } from "../utils/segments";
import {
  completionNaming,
  isTraditionalAutocompleteSuggestion,
  reanswerNaming,
} from "../utils/traditionalAutocompleteSuggestion";

export type PromotionContext =
  | {
      mode: "fresh" | "submit";
      /** Try the current pill first when submit ends an open word. */
      finishWord?: boolean;
      text: string;
      completedParams: CompletedParamState[];
      suggestions: Suggestion[];
      filterBase: number;
      filterInProgress: boolean;
      phraseExactMatch?: boolean;
      prependPlaceholder?: boolean;
    }
  | {
      mode: "edit";
      text: string;
      completedParams: CompletedParamState[];
      editingParam: CompletedParamState;
      editingAnchor: number;
      editingTail: number;
    };

export interface PromotionResult {
  patch: Partial<CoreState>;
  caretPos: number;
  /** The option the typed text matched. */
  option: SuggestionOption;
  /** The matched suggestion for a new completed param. Absent when an existing param is edited. */
  suggestion?: Suggestion;
}

// Promote typed text to a bold param for an exact match. Return null for no match.
export function tryPromoteExactMatch(ctx: PromotionContext): PromotionResult | null {
  if (ctx.mode !== "edit") {
    return promoteFresh(ctx);
  }
  return promoteEdit(ctx);
}

function findSubmitMatch(
  suggestions: Suggestion[],
  text: string,
  completedParams: CompletedParamState[],
) {
  const suggestion = suggestions.find(isTraditionalAutocompleteSuggestion);
  if (!suggestion?.options) return null;

  // The open phrase starts after the last completed param.
  const openPhrase = text.slice(completedParamsEnd(text, completedParams)).trim().toLowerCase();
  if (!openPhrase) return null;
  // Options marked `completes_word: true` complete only the last word of that phrase.
  const typed =
    suggestion.completes_word === true ? (openPhrase.split(/\s+/).pop() ?? "") : openPhrase;

  const matchingOptions = suggestion.options.filter(
    (option) => option.is_tappable && option.text.trim().toLowerCase() === typed,
  );
  const answeredParameters = new Set(
    matchingOptions.map((option) => answeredParameter(option, suggestion.parameter)),
  );
  if (answeredParameters.size !== 1) return null;

  const option = matchingOptions[0];
  return { suggestion, option, matchText: option.text.trim() };
}

function findFreshMatch(ctx: Exclude<PromotionContext, { mode: "edit" }>) {
  const { text, suggestions, filterBase, filterInProgress, phraseExactMatch } = ctx;
  const suggestion = suggestions.find(
    (suggestion) =>
      suggestion.parameter !== "placeholder" && !isTraditionalAutocompleteSuggestion(suggestion),
  );
  if (!suggestion?.options || suggestion.type?.kind === "multi_select") return null;

  const placeholderText = suggestions
    .filter((sg) => sg.parameter === "placeholder")
    .map((sg) => sg.text)
    .join(" ");
  const effectiveBase = effectiveFilterBase(
    text,
    filterBase,
    leadIn(placeholderText, ctx.prependPlaceholder),
  );
  const option = findTypedExactMatch(
    suggestion.options,
    text,
    effectiveBase,
    filterInProgress,
    phraseExactMatch === true,
  );
  if (!option) return null;

  return { suggestion, option, matchText: option.text };
}

function promoteFresh(ctx: Exclude<PromotionContext, { mode: "edit" }>): PromotionResult | null {
  const { text, completedParams, suggestions } = ctx;
  const match =
    ctx.mode === "submit"
      ? ((ctx.finishWord ? findFreshMatch(ctx) : null) ??
        findSubmitMatch(suggestions, text, completedParams))
      : findFreshMatch(ctx);
  if (!match) return null;
  const { suggestion, option, matchText } = match;

  // Preserve the typed case so deriveSegments can find the completed param.
  const matchLower = matchText.toLowerCase();
  const optionStart = text.toLowerCase().lastIndexOf(matchLower);
  const paramStart = optionStart >= 0 ? optionStart : Math.max(0, text.length - option.text.length);
  const paramEnd = paramStart + matchText.length;
  const optionInText = text.slice(paramStart, paramEnd);

  const hasTrailingSpace = paramEnd < text.length && text[paramEnd] === " ";
  const caretPos = hasTrailingSpace ? paramEnd + 1 : paramEnd;

  const completed: CompletedParamState = {
    id: crypto.randomUUID(),
    placeholder: "",
    parameter: answeredParameter(option, suggestion.parameter),
    text: optionInText,
    value: option.value,
    kind: option.kind,
    suggestionParameter: suggestion.parameter,
    suggestionValueType: suggestion.type,
    suggestionPlaceholder: suggestion.text,
    suggestionIcon: suggestion.icon,
    suggestionIconSvg: suggestion.icon_svg,
    ...(ctx.mode === "submit" && isTraditionalAutocompleteSuggestion(suggestion)
      ? completionNaming(
          answeredParameter(option, suggestion.parameter),
          suggestion.text,
          option.parameter_label,
        )
      : {}),
    options: suggestion.options ?? [],
    metadata: option.metadata,
    icon: option.icon,
    icon_svg: option.icon_svg,
    image_url: option.image_url,
  };

  return {
    patch: {
      text,
      completedParams: [...completedParams, completed],
      suggestions: suggestions.filter((suggestionEntry) => suggestionEntry !== suggestion),
      filterBase: caretPos,
      newParamId: completed.id,
      caretOffset: caretPos,
      activeDropdownIndex: -1,
    },
    caretPos,
    option,
    suggestion,
  };
}

function promoteEdit(ctx: Extract<PromotionContext, { mode: "edit" }>): PromotionResult | null {
  const { text, completedParams, editingParam, editingAnchor, editingTail } = ctx;
  // Skip while the original bold is still in completedParams (user hasn't
  // typed yet — the editQuery would just be the param's own text).
  if (completedParams.some((p) => p.id === editingParam.id)) return null;

  const editQuery = text.slice(editingAnchor, editingTail);
  const match = findExactMatch(editingParam.options, editQuery);
  if (!match) return null;

  // Locate the matched portion within the edit region so we know where the
  // new param's text sits in the full input. Preserve the user's typed
  // casing so deriveSegments (case-sensitive indexOf) can still find it.
  const matchLower = match.text.toLowerCase();
  const matchStart = editQuery.toLowerCase().lastIndexOf(matchLower);
  const paramStart = editingAnchor + Math.max(0, matchStart);
  const paramEnd = paramStart + match.text.length;
  const optionInText = text.slice(paramStart, paramEnd);

  // The promoted param ends here in the text — the anchor for keeping
  // completedParams in text order below. The caret itself goes to the END of
  // the input (like ReEditManager.selectOption): committing a re-edited answer
  // mid-text must not strand the caret there, or the caret-at-end gate in the
  // dropdown derive keeps the options box closed for the follow-up suggestion.
  const afterParam = paramEnd < text.length && text[paramEnd] === " " ? paramEnd + 1 : paramEnd;
  const caretPos = text.length;

  const newParam: CompletedParamState = {
    id: crypto.randomUUID(),
    placeholder: "",
    ...reanswerNaming(editingParam, match),
    text: optionInText,
    value: match.value,
    kind: match.kind,
    options: editingParam.options,
    metadata: match.metadata,
    icon: match.icon,
    icon_svg: match.icon_svg,
    image_url: match.image_url,
  };

  // Insert at the correct text-order position. The editing param is already
  // gone from completedParams; walk the remaining params and insert before
  // the first one whose text sits past the edit region.
  let insertAt = completedParams.length;
  let scanPos = 0;
  for (let i = 0; i < completedParams.length; i++) {
    const idx = indexOfParamText(text, completedParams[i].text, scanPos);
    if (idx === -1) continue;
    if (idx >= afterParam) {
      insertAt = i;
      break;
    }
    scanPos = idx + completedParams[i].text.length;
  }
  const newParams = [...completedParams];
  newParams.splice(insertAt, 0, newParam);

  return {
    patch: {
      text,
      completedParams: newParams,
      newParamId: newParam.id,
      filterBase: caretPos,
      editingParam: null,
      editingAnchor: null,
      editingTail: null,
      caretOffset: caretPos,
      activeDropdownIndex: -1,
    },
    caretPos,
    option: match,
  };
}
