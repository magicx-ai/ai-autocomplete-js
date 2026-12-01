import {
  clearPanelMorphPressLook,
  formatOptionCount,
  highlightParts,
  isMultiSelectToggleTap,
  OPTION_ENTER_DELAY_VAR,
  optionImageSources,
  optionLabel,
  type SelectOptionOptions,
  sanitizeOptionIconSvg,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { type CSSProperties, type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import type { SuggestionOption } from "../types";
import styles from "./SuggestionItem.module.css";

interface SuggestionItemProps {
  option: SuggestionOption;
  isHighlighted: boolean;
  checked?: boolean;
  onSelect: (option: SuggestionOption, how?: SelectOptionOptions) => void;
  /** The pointer entered this row (only called for a row that can be picked). */
  onHighlight: (event: MouseEvent) => void;
  /**
   * The pointer left this row. The owner clears the highlight if it is still
   * on this row: a hover highlight ends with the hover, so Enter afterwards
   * submits instead of picking a row the pointer is no longer on.
   */
  onUnhighlight?: (event: MouseEvent) => void;
  id: string;
  loading?: boolean;
  /** Whether to draw the option's `icon_svg` before its text. Default: true. */
  showIcon?: boolean;
  /** Whether to draw the option's `image_url` as a thumbnail before its text, in place of the icon. Default: true. */
  showImage?: boolean;
  /** Whether to show the option's `item_count` at the row's trailing edge. Default: true. */
  showCount?: boolean;
  /** Fade this option's text toward its bottom edge (last visible row of a scrollable grid). */
  scrollHint?: boolean;
  /**
   * Start delay of this row's entrance animation (ms) — each row rises in a
   * beat after the one nearer the input. Fixed for the row's lifetime: it's
   * read once on mount, so a re-render can't restart a row mid-rise.
   */
  enterDelayMs?: number;
}

/** Longest a pick keeps its press look when no new question replaces it. */
const PRESS_HOLD_MS = 2000;

/**
 * A second pick of the same row this soon is the same tap landing twice
 * (a fast double click): ignored, so it can't answer the next question with
 * this row's option. Matches the core's selection animation window, which
 * vanilla's grid gates on; a later tap (say after a failed request) works.
 */
const REPEAT_PICK_MS = 170;

export function SuggestionItem({
  option,
  isHighlighted,
  checked,
  onSelect,
  onHighlight,
  onUnhighlight,
  id,
  loading,
  showIcon = true,
  showImage = true,
  showCount = true,
  scrollHint,
  enterDelayMs = 0,
}: SuggestionItemProps) {
  const [enterDelay] = useState(enterDelayMs);
  const [pressed, setPressed] = useState(false);
  // Server-provided picture, drawn as a square thumbnail before the text. It
  // stands in for the icon: a row never leads with two visuals.
  const imageSources = showImage ? optionImageSources(option.image_url) : [];
  const imageSrc = imageSources[0] ?? null;
  // A thumbnail that fails to load falls back to the original; when every
  // source has failed the picture hides itself and the tile's placeholder
  // fill stays, so the rows keep their alignment. Keyed on the srcs, so a row
  // reused for a different picture tries again.
  const [failedSrcs, setFailedSrcs] = useState<readonly string[]>([]);
  const shownSrc = imageSources.find((src) => !failedSrcs.includes(src)) ?? null;
  // The All row's tile shows the first options' pictures together
  // (appearance.css lays out `data-aia-collage`); any other row shows one.
  const collage = showImage
    ? (option.imageCollage ?? [])
        .map((url) => optionImageSources(url)[0])
        .filter((src): src is string => src !== undefined)
    : [];
  const [collageLoaded, setCollageLoaded] = useState(false);
  // The src that last finished loading: once it is the one shown, the tile's
  // placeholder fill steps aside.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  // Server-provided icon, allowlisted before it touches the DOM. Memoised on
  // the markup: the same row re-renders on every highlight change.
  const iconHtml = useMemo(
    () =>
      !imageSrc && showIcon && option.icon_svg ? sanitizeOptionIconSvg(option.icon_svg) : null,
    [imageSrc, showIcon, option.icon_svg],
  );
  // The number alone; the unit word after it is the stylesheet's
  // (`--aia-option-count-unit`), appended by the count's ::after.
  const countLabel = showCount ? formatOptionCount(option.item_count) : null;
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rowRef = useRef<HTMLDivElement>(null);
  const lastPickRef = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  // `event` is the click that picked the row; a key press passes none. In a
  // multi_select question a click on the checkbox ticks it and waits for
  // Done, while a click on the rest of the row answers with it right away.
  const handleSelect = (event?: MouseEvent<HTMLElement>) => {
    if (loading || !option.is_tappable) return;
    const row = event?.currentTarget;
    const commit =
      checked !== undefined &&
      row !== undefined &&
      event !== undefined &&
      !isMultiSelectToggleTap(row, row.querySelector("[data-aia-checkbox]"), event);
    const tick = checked !== undefined && !commit;
    if (!tick) {
      const now = performance.now();
      if (now - lastPickRef.current < REPEAT_PICK_MS) return;
      lastPickRef.current = now;
    }
    if (commit) onSelect(option, { commit: true });
    else onSelect(option);
    // A tick that waits for Done changes only the checkbox. A pick holds the
    // press look until the next question replaces this row (its key carries
    // the question), so the other rows stay dim while the answer loads; the
    // timer only releases a press nothing replaces.
    if (tick) return;
    setPressed(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setPressed(false);
      clearPanelMorphPressLook(rowRef.current?.closest<HTMLElement>("[data-aia-dropdown]"));
    }, PRESS_HOLD_MS);
  };

  const className = [
    styles.item,
    isHighlighted && !loading ? styles.highlighted : "",
    option.liveMatch && !loading ? styles.liveMatch : "",
    option.is_tappable ? styles.tappable : styles.nonTappable,
    pressed ? styles.pressed : "",
    scrollHint ? styles.scrollHint : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rowRef}
      id={id}
      role="option"
      data-aia-option=""
      data-aia-loading={loading ? "" : undefined}
      data-aia-icon={iconHtml && option.icon ? option.icon : undefined}
      data-aia-image={imageSrc ? "" : undefined}
      data-aia-item-count={countLabel !== null ? option.item_count : undefined}
      aria-selected={checked ?? isHighlighted}
      className={className}
      style={{ [OPTION_ENTER_DELAY_VAR]: `${enterDelay}ms` } as CSSProperties}
      tabIndex={loading || !option.is_tappable ? -1 : 0}
      onClick={handleSelect}
      onKeyDown={(e) => {
        if (!loading && option.is_tappable && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          handleSelect();
        }
      }}
      onMouseEnter={!loading && option.is_tappable ? onHighlight : undefined}
      onMouseLeave={onUnhighlight}
    >
      <span className={styles.content}>
        {/* Only a row that can be picked gets a box: a hint row ("or type
            something else…") is not an answer to tick. It still reports
            aria-selected="false" like every unpicked row. */}
        {checked !== undefined && option.is_tappable && (
          <span
            className={styles.checkbox}
            aria-hidden="true"
            data-aia-checkbox=""
            data-checked={checked}
          />
        )}
        {imageSrc && collage.length > 1 && (
          <span
            className={`${styles.image} magicx-aia-option-image`}
            aria-hidden="true"
            data-aia-collage={collage.length}
            data-aia-image-loaded={collageLoaded ? "" : undefined}
          >
            {collage.map((src) => (
              <img
                // The core drops repeated pictures, so each source is unique.
                key={src}
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                draggable={false}
                onLoad={() => setCollageLoaded(true)}
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            ))}
          </span>
        )}
        {imageSrc && collage.length <= 1 && (
          // The tile keeps a placeholder fill until the picture loads, so a
          // slow or failed load leaves a neutral square rather than a gap. The
          // picture is decorative — the text is the option's accessible name.
          <span
            className={`${styles.image} magicx-aia-option-image`}
            aria-hidden="true"
            data-aia-image-loaded={shownSrc !== null && loadedSrc === shownSrc ? "" : undefined}
          >
            <img
              src={shownSrc ?? imageSrc}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
              hidden={shownSrc === null}
              onLoad={() => setLoadedSrc(shownSrc)}
              onError={() => {
                if (shownSrc !== null) setFailedSrcs((failed) => [...failed, shownSrc]);
              }}
            />
          </span>
        )}
        {iconHtml && (
          // The glyph is decorative — the text is the option's accessible
          // name — and the markup is the sanitizer's allowlisted output, never
          // the server's raw string.
          <span
            // The global class is the stable hook for consumer CSS across all
            // three packages; the module class carries this package's styles.
            className={`${styles.icon} magicx-aia-option-icon`}
            aria-hidden="true"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitizeOptionIconSvg output only
            dangerouslySetInnerHTML={{ __html: iconHtml }}
          />
        )}
        <span className={styles.text}>
          {option.matchedText
            ? highlightParts(optionLabel(option), option.matchedText).map((part, index) =>
                part.bold ? (
                  <strong
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
                    key={index}
                    className={`${styles.match} magicx-aia-option-match`}
                    data-aia-match-partial={part.partial ? "" : undefined}
                  >
                    {part.text}
                  </strong>
                ) : (
                  part.text
                ),
              )
            : optionLabel(option)}
          {option.parameterLabel && (
            // The space keeps the accessible name "Pizza Flavor" whatever the line's display is.
            <>
              {" "}
              <span className={`${styles.parameter} magicx-aia-option-parameter`}>
                {option.parameterLabel}
              </span>
            </>
          )}
        </span>
        {option.tag && <span className={styles.tag}>{option.tag}</span>}
        {countLabel !== null && (
          // Part of the row's accessible name, read after the option's text.
          <span className={`${styles.count} magicx-aia-option-count`}>{countLabel}</span>
        )}
      </span>
    </div>
  );
}
