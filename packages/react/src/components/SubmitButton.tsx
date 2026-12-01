import { uiStringsFor } from "@magicx-eng/ai-autocomplete-vanilla";
import styles from "./SubmitButton.module.css";

interface SubmitButtonProps {
  /** Disabled when there's nothing to submit. */
  disabled?: boolean;
  /** The request is complete: the button lights up to invite the submit. */
  ready?: boolean;
  /**
   * A submit is in progress: the arrow gives way to a spinner. The button
   * stays enabled, so focus stays where it is; the submit ignores a press.
   */
  busy?: boolean;
  onClick: () => void;
  /** The accessible name. Default: the English word. */
  label?: string;
}

/**
 * The default circular submit button (up-arrow). Tier 1 renders this when the
 * consumer doesn't supply a custom `submitButton`. Themed via `--aia-submit-*`.
 */
export function SubmitButton({
  disabled,
  ready,
  busy = false,
  onClick,
  label = uiStringsFor().submit,
}: SubmitButtonProps) {
  return (
    <button
      type="button"
      data-aia-submit=""
      className={styles.submitButton}
      disabled={disabled}
      data-aia-ready={ready ? "" : undefined}
      data-aia-submit-state={busy ? "busy" : undefined}
      aria-busy={busy ? true : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" role="img" aria-label={label}>
        <path
          d="M9 14V4M9 4L4 9M9 4L14 9"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
