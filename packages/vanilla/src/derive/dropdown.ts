export interface DropdownVisibilityInputs {
  /** True while re-editing a bold param. Bypasses caret-at-end and manual-trigger gating. */
  inEditMode: boolean;
  /** Number of options the dropdown would render right now (post-filter). */
  filteredOptionsLength: number;
  isFocused: boolean;
  /** The panel survives a blur — see CoreInputState.dropdownHeld. */
  dropdownHeld: boolean;
  text: string;
  caretOffset: number | null;
  isLoading: boolean;
  /** True after the user tapped a pill in `manual` trigger mode. */
  pillTapped: boolean;
  /**
   * True when there's an active pill whose underlying option set is empty (the
   * server returned a suggestion with no options to choose from) — as opposed
   * to options that exist but were filtered away by the typed query. The
   * dropdown stays open in this case so the pill chip remains visible even
   * though there's nothing to pick.
   */
  activePillHasNoOptions: boolean;
  /**
   * True when the product strip has cards to show. The panel's two halves are
   * independent: products hold it open on their own, so option filtering
   * emptying the list no longer takes the strip down with it. Always false
   * while `opts.showProducts` is false, which keeps every gate below exactly
   * as it was.
   */
  hasProducts: boolean;
}

export interface DropdownVisibilityOpts {
  dropdownTrigger?: "auto" | "manual" | "hidden";
  closeDropdownOnBlur?: boolean;
}

// Pure: is the dropdown open right now? See call site in deriveAll for the gating rules.
export function computeDropdownVisibility(
  inputs: DropdownVisibilityInputs,
  opts: DropdownVisibilityOpts,
): boolean {
  const trigger = opts.dropdownTrigger ?? "auto";
  const closeOnBlur = opts.closeDropdownOnBlur ?? true;
  const hasOptions = inputs.filteredOptionsLength > 0;
  // Keep the dropdown open when the active pill simply has no options (the
  // server returned a suggestion with an empty option set) so the pill chip
  // stays visible — as opposed to options that exist but were filtered away by
  // the typed query, which still closes the dropdown.
  const hasPillContent = hasOptions || inputs.activePillHasNoOptions;
  // Either half is enough to keep the panel open. Without this, filtering the
  // options down to zero closed the panel and took the product strip with it —
  // the exact gate the Shopify prototype had to render outside of.
  //
  // Only the *content* test widens: the trigger gates below are unchanged, so
  // `manual` still waits for a pill tap and `hidden` still never opens. Both
  // are explicit consumer opt-outs of an auto-opening panel, and a product
  // result is not a reason to overrule them.
  const hasContent = hasPillContent || inputs.hasProducts;

  if (inputs.inEditMode) {
    // While re-editing, dropdown visibility is governed solely by whether
    // cached options match the query — focus/manual gates don't apply (the
    // user is in a deliberate edit interaction).
    const focusGate = closeOnBlur ? inputs.isFocused || inputs.dropdownHeld : true;
    return hasContent && focusGate;
  }

  if (trigger === "auto") {
    const focusGate = closeOnBlur ? inputs.isFocused || inputs.dropdownHeld : true;
    // Outside re-edit, dropdown only opens when the caret is at the end of
    // the input — middle-of-text caret should NOT show suggestions. Trailing
    // whitespace is ignored so the dropdown stays open right after an option
    // selection (which appends a trailing space) or when the user pauses on
    // a word boundary.
    const trimmedEnd = inputs.text.replace(/\s+$/, "").length;
    const caretAtEnd = inputs.caretOffset == null || inputs.caretOffset >= trimmedEnd;
    return (hasContent || inputs.isLoading) && focusGate && caretAtEnd;
  }

  if (trigger === "manual") {
    return (hasContent || inputs.isLoading) && inputs.pillTapped;
  }

  return false;
}
