import { SMART_SUGGESTION_SPARKLE_SVG } from "@magicx-eng/ai-autocomplete-vanilla";
import type { CSSProperties, MouseEvent } from "react";
import styles from "./ParamPill.module.css";

/**
 * Visual emphasis tier for a pill. The selected (active) pill renders in the
 * `selected` state; every other pill takes its tier from its position in the
 * upcoming-params sequence — `first`, `next`, then `last` for the rest —
 * progressively de-emphasized.
 */
export type PillState = "selected" | "first" | "next" | "last";

/** Opacity applied per state. Kept here so `PillList` skeletons stay in sync. */
export const PARAM_PILL_OPACITY: Record<PillState, number> = {
  selected: 1,
  first: 0.7,
  next: 0.4,
  last: 0.2,
};

interface ParamPillProps {
  /** Pill label text. */
  label: string;
  /** Visual emphasis tier (drives opacity). */
  state: PillState;
  /** Renders the selection outline (the pill at the active index). */
  selected?: boolean;
  /** The pill at the active index — the parameter the options below answer. */
  active?: boolean;
  /** Capsule shape (fully rounded). Default: false. */
  rounded?: boolean;
  /** Non-interactive shimmering skeleton. */
  loading?: boolean;
  /** The Smart Suggestion look: sentence case, with a shimmer and a sparkle. */
  smartSuggestion?: boolean;
  /** The inert header over traditional autocomplete completions, which takes no pointer. */
  completionHeader?: boolean;
  onClick?: () => void;
}

/**
 * ParamPill — the unfilled suggestion pill (Figma component "ParamPill",
 * formerly "Pill"). Rendered in the dropdown pill-bar and the inline pill list.
 */
export function ParamPill({
  label,
  state,
  active,
  rounded,
  loading,
  smartSuggestion,
  completionHeader,
  onClick,
}: ParamPillProps) {
  const className = [styles.pill, rounded ? styles.rounded : "", loading ? styles.skeleton : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      data-aia-pill=""
      data-aia-pill-active={active ? "" : undefined}
      data-aia-loading={loading ? "" : undefined}
      data-aia-smart-suggestion={smartSuggestion ? (completionHeader ? "header" : "") : undefined}
      tabIndex={-1}
      contentEditable={false}
      suppressContentEditableWarning
      className={className}
      style={{ "--aia-pill-opacity": PARAM_PILL_OPACITY[state] } as CSSProperties}
      onMouseDown={(e: MouseEvent) => e.preventDefault()}
      onClick={loading ? undefined : onClick}
      disabled={loading}
    >
      {smartSuggestion ? (
        <>
          <span className={`${styles.smartText} magicx-aia-smart-suggestion-text`}>{label}</span>
          <span
            className={`${styles.smartSparkle} magicx-aia-smart-suggestion-sparkle`}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed SDK constant, never server markup
            dangerouslySetInnerHTML={{ __html: SMART_SUGGESTION_SPARKLE_SVG }}
          />
        </>
      ) : (
        label
      )}
    </button>
  );
}
