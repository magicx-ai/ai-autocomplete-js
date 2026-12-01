import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import styles from "./AIAutocomplete.module.css";
import { AIAutocompleteDropdown } from "./AIAutocompleteDropdown";
import "./appearance.css";
import {
  type AppearanceMode,
  type AutocompleteResult,
  buildSubmitResult,
  focusEditorFromTap,
  ModeController,
  setCursorOffset,
  uiStringsFor,
  watchEditorHeight,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { PillList } from "./components/PillList";
import { SubmitButton } from "./components/SubmitButton";
import { useAIAutocomplete } from "./hooks/useAIAutocomplete";
import { useContentEditableEditor } from "./hooks/useContentEditableEditor";
import type { AIAutocompleteHandle, AIAutocompleteProps } from "./types";

function resolveInitialMode(mode: AppearanceMode): "light" | "dark" {
  if (mode !== "auto") return mode;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export const AIAutocomplete = forwardRef<AIAutocompleteHandle, AIAutocompleteProps>(
  function AIAutocomplete(
    {
      onSubmit,
      onResult,
      onError,
      optionOverrides,
      maskCompletedText,
      className,
      apiConfig,
      additionalContext,
      language,
      currency,
      productId,
      visitorId,
      analyticsConsent,
      columns,
      pillPlacement = "dropdown",
      mode = "auto",
      optionsPosition = "below",
      animations = true,
      optionsStyle = "floating",
      dropdownTrigger,
      closeDropdownOnBlur,
      focusInputOnSelect,
      startingState,
      prependPlaceholder,
      allOption,
      showNonTappableOptions,
      locationSearch,
      showOptionIcons = true,
      showChipIcons = true,
      showChipImages = true,
      showChipRemove = false,
      showOptionImages = true,
      showOptionCounts = true,
      showSkipButton,
      showProducts,
      submitProgress,
      awaitAnswerOnSubmit,
      submitAnswerTimeoutMs,
      productsLayout,
      productImageFallback,
      showProductVendor,
      autoFocus = true,
      onFocus,
      onBlur,
      value,
      completedParams: controlledParams,
      onChange: onChangeProp,
      onParamsChange,
      products,
      mapProducts,
      onProductSelect,
      onProductAddToCart,
      submitButton,
      resetOnSubmit = true,
      seeAllResults = false,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const pillContainerRef = useRef<HTMLSpanElement>(null);
    const editorAreaRef = useRef<HTMLDivElement>(null);
    const handleSubmitRef = useRef<(result: AutocompleteResult) => void | PromiseLike<unknown>>(
      () => {},
    );
    const modeControllerRef = useRef<ModeController | null>(null);
    // Holds the editor's input *ref object* (not its current value) so the
    // setCursor callback — defined before useContentEditableEditor runs — can
    // dereference the live DOM element at call time without a one-render lag.
    const editorInputRefHolder = useRef<React.RefObject<HTMLDivElement> | null>(null);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      if (modeControllerRef.current) {
        modeControllerRef.current.setMode(mode);
      } else {
        modeControllerRef.current = new ModeController(el, mode);
      }
      return () => {
        modeControllerRef.current?.destroy();
        modeControllerRef.current = null;
      };
    }, [mode]);

    const handleSetCursor = useCallback((offset: number) => {
      const el = editorInputRefHolder.current?.current;
      if (!el) return;
      el.focus();
      setCursorOffset(el, offset);
    }, []);

    const {
      completedParams,
      suggestionPills,
      setActivePill,
      skipActivePill,
      segments,
      newParamId,
      clearNewParamId,
      placeholderText,
      isFocused,
      isDropdownOpen,
      isActivePillSelected,
      blockingChips,
      isLoading,
      isReady,
      activeIndex,
      listboxId,
      handleTextChange,
      handleCompositionText,
      handleKeyDown,
      setFocused,
      editingParam,
      editingIdentified,
      editingAnchor,
      caretOffset,
      startEditingParam,
      removeParam,
      handleCaretAfterInput,
      handleCaretMove,
      replaceEditingRange,
      dropdownProps,
      reset,
      refreshProducts,
      prepareSubmit,
      getState,
      getResult,
      awaitSubmitResult,
      recordSubmit,
      holdSubmit,
      endSubmitProgress,
      getSearchId,
      getVisitorId,
      refreshAnalyticsConsent,
      isSubmitting,
    } = useAIAutocomplete({
      onSubmit: (result) => handleSubmitRef.current(result),
      onResult,
      onError,
      optionOverrides,
      maskCompletedText,
      apiConfig,
      additionalContext,
      language,
      currency,
      productId,
      visitorId,
      analyticsConsent,
      columns,
      dropdownTrigger,
      optionsPosition,
      closeDropdownOnBlur,
      focusInputOnSelect,
      startingState,
      prependPlaceholder,
      allOption,
      showNonTappableOptions,
      locationSearch,
      showOptionIcons,
      showOptionImages,
      showOptionCounts,
      showSkipButton,
      showProducts,
      submitProgress,
      awaitAnswerOnSubmit,
      submitAnswerTimeoutMs,
      onFocus,
      onBlur,
      value,
      completedParams: controlledParams,
      onChange: onChangeProp,
      onParamsChange,
      products,
      mapProducts,
      onProductSelect,
      onProductAddToCart,
      source: "full-sdk",
      setCursor: handleSetCursor,
    });

    // Shimmer auto-clear after the animation finishes.
    useEffect(() => {
      if (!newParamId) return;
      const t = window.setTimeout(() => clearNewParamId(), 650);
      return () => window.clearTimeout(t);
    }, [newParamId, clearNewParamId]);

    const blockingParamIds = useMemo(
      () => blockingChips.map((chip) => chip.paramId),
      [blockingChips],
    );

    const activeDescendantId = activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined;

    const { inputRef, editorProps, focus, blur, getPlainText } = useContentEditableEditor({
      segments,
      newParamId,
      editingParam,
      editingIdentified,
      editingAnchor,
      caretOffset,
      placeholderText,
      hintSuggestions: pillPlacement === "inline" ? [] : suggestionPills,
      isFocused,
      showChipIcons,
      showChipImages,
      showChipRemove,
      blockingParamIds,
      removeParam,
      focusInputOnSelect,
      isDropdownOpen,
      listboxId,
      activeDescendantId,
      autoFocus,
      handleTextChange,
      handleCompositionText,
      handleKeyDown,
      handleCaretAfterInput,
      handleCaretMove,
      startEditingParam,
      replaceEditingRange,
      setFocused,
    });

    // Wire the holder to the hook's ref. The ref *object* is stable across
    // renders, so this assignment is idempotent and reaches the live DOM
    // element via `.current` without snapshotting null on the first render.
    editorInputRefHolder.current = inputRef;

    // The pill list sits inline-adjacent to the editor and carries an 8px
    // left margin so it doesn't butt against the editor's text. When the
    // editor's text fills its line and the pill list wraps to a new line,
    // that margin becomes a stray indent at the start of the wrapped line —
    // detect that case and drop the margin via a data attribute the CSS
    // keys off. The wrap detection (pill row's top vs editor's bottom)
    // already handles the placeholder-only case correctly: the placeholder
    // still occupies the editor's line box, so pills sitting beside it are
    // NOT wrapped and the margin stays.
    // biome-ignore lint/correctness/useExhaustiveDependencies: segments/suggestionPills/isLoading are intentional re-measure triggers, not reads
    useLayoutEffect(() => {
      const container = pillContainerRef.current;
      const editor = inputRef.current;
      if (!container || !editor) return;

      const update = () => {
        const inner = container.firstElementChild as HTMLElement | null;
        if (!inner) return;
        const cRect = inner.getBoundingClientRect();
        const eRect = editor.getBoundingClientRect();
        const wrapped = cRect.top >= eRect.bottom - 2;
        if (wrapped) container.setAttribute("data-aia-pill-wrapped", "");
        else container.removeAttribute("data-aia-pill-wrapped");
      };

      update();
      const ro = new ResizeObserver(update);
      ro.observe(editor);
      return () => ro.disconnect();
    }, [segments, suggestionPills.length, isLoading, inputRef]);

    // A new line opens smoothly instead of popping in (see watchEditorHeight).
    useEffect(() => {
      const area = editorAreaRef.current;
      if (!area) return;
      return watchEditorHeight(area);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focus,
        blur,
        reset,
        refreshProducts,
        setMode: (m) => modeControllerRef.current?.setMode(m),
        skipActivePill,
        endSubmitProgress,
        getSearchId,
        getVisitorId,
        refreshAnalyticsConsent,
      }),
      [
        focus,
        blur,
        reset,
        refreshProducts,
        skipActivePill,
        endSubmitProgress,
        getSearchId,
        getVisitorId,
        refreshAnalyticsConsent,
      ],
    );

    const canSubmit = !!segments.length || completedParams.length > 0;

    // Hands a submit to `onSubmit`. `answered` is the core's own result for
    // it, whose catalog report answers the query or is left out or marked:
    // the report in state is the last response's, which may be an earlier
    // query's. The text is read from the editor.
    const deliverSubmit = useCallback(
      (fromButton: boolean, answered: AutocompleteResult) => {
        const state = getState();
        const result = buildSubmitResult(
          getPlainText(),
          state.completedParams,
          state.skippedParams,
          {
            identifiedParams: state.identifiedParams,
            isReady: state.isReady,
            customFields: answered.custom_fields ?? null,
            customFieldsStale: answered.custom_fields_stale === true,
          },
        );
        if (fromButton) recordSubmit(result);
        const returned = onSubmit(result);
        // The core marks Enter's submit in progress from what this returns;
        // the button's is marked here. Not when the reset below follows:
        // nothing would show, so nothing is written only to be taken back.
        if (fromButton && !resetOnSubmit) holdSubmit(returned);
        if (resetOnSubmit) reset();
        return returned;
      },
      [recordSubmit, holdSubmit, resetOnSubmit, getState, onSubmit, reset, getPlainText],
    );

    // The core prepares and records Enter before it calls back, after the
    // answer to it arrived when `awaitAnswerOnSubmit` is on. The button does
    // the same here.
    const handleButtonSubmit = useCallback(() => {
      if (!canSubmit) return;
      // A submit already in progress: this press is the same submit again.
      // (The core ignores a second Enter itself.)
      if (getState().isSubmitting) return;
      if (awaitAnswerOnSubmit) {
        // Null: the shopper changed the input while it waited.
        void awaitSubmitResult().then((answered) => {
          if (answered) deliverSubmit(true, answered);
        });
        return;
      }
      prepareSubmit();
      deliverSubmit(true, getResult());
    }, [
      canSubmit,
      getState,
      awaitAnswerOnSubmit,
      awaitSubmitResult,
      prepareSubmit,
      getResult,
      deliverSubmit,
    ]);

    handleSubmitRef.current = (answered) =>
      canSubmit ? deliverSubmit(false, answered) : undefined;

    // "See all results" submits as the submit button does, while typed text is
    // in the field (vanilla's renderInput gate).
    const showsSeeAll = seeAllResults && !dropdownProps.isInputEmpty && canSubmit;
    const handleSeeAllResults = handleButtonSubmit;

    const handleWrapperClick = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        // Clicking a pill activates it; don't steal focus away from where it lands.
        const target = e.target as HTMLElement | null;
        if (target?.closest("[data-aia-pill]")) return;
        // Tapping a location chip re-opens the location field, which takes
        // focus during the tap; the click that ends the tap must not take it back.
        if (document.activeElement?.closest("[data-aia-location]")) return;
        if (inputRef.current) focusEditorFromTap(inputRef.current);
      },
      [inputRef],
    );

    const showInlinePills = pillPlacement === "inline";
    const showDropdownPills = pillPlacement === "dropdown";

    return (
      <div
        ref={containerRef}
        className={`magicx-aia ${styles.container} ${className ?? ""}`}
        data-pill-placement={pillPlacement}
        data-options-position={optionsPosition}
        data-animations={animations ? "on" : "off"}
        data-aia-options-style={optionsStyle}
        data-mode={resolveInitialMode(mode)}
      >
        <AIAutocompleteDropdown
          {...dropdownProps}
          showPills={showDropdownPills}
          productsLayout={productsLayout}
          productImageFallback={productImageFallback}
          showProductVendor={showProductVendor}
          onSeeAllResults={showsSeeAll ? handleSeeAllResults : undefined}
          fullWidth={seeAllResults}
        />
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: container click delegates to editor focus */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: wrapper delegates focus to editor */}
        <div className={styles.inputWrapper} data-aia-input-wrapper="" onClick={handleWrapperClick}>
          <div ref={editorAreaRef} className={styles.editorArea} data-aia-editor="">
            <div {...editorProps} className={styles.input} data-aia-input="" />
            {showInlinePills && (isLoading || suggestionPills.length > 0) && (
              <span
                ref={pillContainerRef}
                className={styles.pillListContainer}
                data-aia-pill-list-container=""
              >
                <PillList
                  pills={suggestionPills}
                  activePillIndex={0}
                  activeSelected={isActivePillSelected}
                  onSelectPill={setActivePill}
                  loading={isLoading}
                />
              </span>
            )}
          </div>
          {submitButton === null ? null : submitButton === undefined ? (
            <SubmitButton
              disabled={!canSubmit}
              ready={canSubmit && isReady}
              busy={isSubmitting}
              onClick={handleButtonSubmit}
              label={uiStringsFor(language).submit}
            />
          ) : (
            // biome-ignore lint/a11y/useKeyWithClickEvents: consumer-provided element handles its own keyboard interaction
            // biome-ignore lint/a11y/noStaticElementInteractions: transparent slot — click bubbles from consumer's element
            <span
              data-aia-submit=""
              data-aia-submit-slot=""
              // A submit in progress ignores a press here too; the attribute
              // is what the consumer's own button shows that from.
              data-aia-submit-state={isSubmitting ? "busy" : undefined}
              aria-busy={isSubmitting ? true : undefined}
              className={styles.submitSlot}
              onClick={(e) => {
                if (!canSubmit) return;
                e.stopPropagation();
                handleButtonSubmit();
              }}
            >
              {submitButton}
            </span>
          )}
        </div>
      </div>
    );
  },
);
