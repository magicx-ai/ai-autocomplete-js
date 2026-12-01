import type { DerivedStore } from "../state";
import type { CoreDerivedState, CoreInputState } from "../types";
import { buildQuery } from "../utils/buildQuery";
import { isTraditionalAutocompleteSuggestion } from "../utils/traditionalAutocompleteSuggestion";

export interface PillSelectedEvent {
  rawQuery: string;
  selectedPill: string;
  otherPills: string[];
}

export interface PillsControllerCallbacks {
  onPillSelected?: (event: PillSelectedEvent) => void;
}

export class PillsController {
  constructor(
    private store: DerivedStore<CoreInputState, CoreDerivedState>,
    private callbacks: PillsControllerCallbacks = {},
  ) {}

  setActivePill(index: number) {
    const state = this.store.get();
    const actionable = state.suggestions.filter((s) => s.parameter !== "placeholder");
    if (index < 0 || index >= actionable.length) return;
    const moved = actionable[index];
    // The traditional autocomplete header is not a question, so tapping it selects nothing.
    if (isTraditionalAutocompleteSuggestion(moved)) return;
    const rest = actionable.filter((_, i) => i !== index);
    const placeholders = state.suggestions.filter((s) => s.parameter === "placeholder");

    if (this.callbacks.onPillSelected) {
      const { rawQuery } = buildQuery(state.text, state.completedParams);
      this.callbacks.onPillSelected({
        rawQuery,
        selectedPill: moved.text,
        otherPills: rest.map((s) => s.text),
      });
    }

    const nextSuggestions = [...placeholders, moved, ...rest];

    // Highlight the moved pill's first tappable option that answers it (not
    // the All row, which would skip it on Enter) so the pill reads as
    // "selected" (full opacity). `peek` derives the filtered options for the
    // not-yet-committed reorder so the highlight ships in the SAME write — no
    // intermediate notification carrying a stale activeDropdownIndex against the
    // new pill's options. -1 when the pill has no tappable option (it stays in
    // the `first` tier). In `hidden` mode the dropdown never opens, so the
    // highlight is inert there and the pill stays `first`.
    const firstTappable = this.store
      .peek({ suggestions: nextSuggestions })
      .filteredOptions.findIndex((o) => o.is_tappable && !o.selectsAll);

    this.store.set({
      suggestions: nextSuggestions,
      pillTapped: true,
      activeDropdownIndex: firstTappable,
    });
  }

  removeLastParam() {
    const state = this.store.get();
    if (state.completedParams.length === 0) return;
    this.store.set((s) => ({
      completedParams: s.completedParams.slice(0, -1),
      activeDropdownIndex: -1,
    }));
  }
}
