import {
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
} from "@magicx-eng/ai-autocomplete-vanilla";
import type { CSSProperties } from "react";
import type { Suggestion } from "../types";
import { PARAM_PILL_OPACITY, ParamPill, type PillState } from "./ParamPill";
import pillStyles from "./ParamPill.module.css";
import styles from "./PillList.module.css";

interface PillListProps {
  pills: Suggestion[];
  activePillIndex: number;
  onSelectPill: (index: number) => void;
  /**
   * Whether the active pill should render in the `selected` state (full
   * opacity) rather than its positional `first` tier. In `auto` dropdown mode
   * this is true only while a dropdown option is highlighted; in `manual` mode
   * it becomes true once the user taps a pill. Default: false.
   */
  activeSelected?: boolean;
  /** Use capsule-shaped pills (fully rounded). Default: false. */
  rounded?: boolean;
  /**
   * When true, the rendered pills become non-interactive shimmering skeletons.
   * Real pills (with their text) are rendered when provided so widths/positions
   * match the previous state; when `pills` is empty, fixed-width fallback
   * placeholders are rendered instead.
   */
  loading?: boolean;
}

const FALLBACK_SKELETON_WIDTHS = [125, 69];

/**
 * Map a pill's index to its positional emphasis tier. The selected (active)
 * pill is handled separately — only the at-most-three positions get a tier
 * here: first, next, then last for everything after.
 */
function pillStateForIndex(index: number): PillState {
  if (index === 0) return "first";
  if (index === 1) return "next";
  return "last";
}

export function PillList({
  pills,
  activePillIndex,
  onSelectPill,
  activeSelected,
  rounded,
  loading,
}: PillListProps) {
  if (loading && pills.length === 0) {
    return (
      <span className={styles.list} data-aia-pill-list-loading="">
        {FALLBACK_SKELETON_WIDTHS.map((w, i) => (
          <span
            key={`skel-${w}`}
            data-aia-pill-skeleton=""
            className={`${pillStyles.pill} ${rounded ? pillStyles.rounded : ""} ${pillStyles.skeleton}`}
            style={
              {
                width: w,
                "--aia-pill-opacity": PARAM_PILL_OPACITY[pillStateForIndex(i)],
              } as CSSProperties
            }
          />
        ))}
      </span>
    );
  }

  return (
    <span className={styles.list} data-aia-pill-list-loading={loading ? "" : undefined}>
      {pills.map((pill, i) => {
        // The active pill is "selected" only when activeSelected is set;
        // otherwise it shows its positional tier (first/next/last).
        const selected = Boolean(activeSelected) && i === activePillIndex;
        return (
          <ParamPill
            key={`${pill.parameter}-${pill.text}`}
            label={pill.text}
            state={selected ? "selected" : pillStateForIndex(i)}
            selected={selected}
            active={i === activePillIndex}
            rounded={rounded}
            loading={loading}
            smartSuggestion={isSmartSuggestion(pill)}
            completionHeader={isTraditionalAutocompleteSuggestion(pill)}
            onClick={() => onSelectPill(i)}
          />
        );
      })}
    </span>
  );
}
