import {
  ATTRIBUTION_URL,
  buildAttributionUrl,
  getFooterHint,
  type UIStrings,
  uiStringsFor,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { useEffect, useState } from "react";
import { Cluster } from "../layout/Cluster";
import styles from "./DropdownFooter.module.css";

interface DropdownFooterProps {
  /**
   * Whether an option is currently highlighted. Takes priority: when true the
   * hint reads "enter to proceed".
   */
  isOptionHighlighted?: boolean;
  /**
   * Whether the input has no typed text. When true (and no option is
   * highlighted) the hint reads "tab to select" — see {@link getFooterHint}.
   */
  isInputEmpty?: boolean;
  /** The words of the widget language. Default: English. */
  strings?: UIStrings;
}

// Dropdown chrome: a keyboard hint on the left, AI-Autocomplete branding on the
// right.
export function DropdownFooter({
  isOptionHighlighted = false,
  isInputEmpty = false,
  strings = uiStringsFor(),
}: DropdownFooterProps) {
  const { key, hint } = getFooterHint(isOptionHighlighted, isInputEmpty, strings);
  // Initial state is the bare base URL so it matches server-rendered output (no
  // hydration mismatch); the effect appends utm_source after mount on the client.
  const [brandHref, setBrandHref] = useState(ATTRIBUTION_URL);
  useEffect(() => {
    setBrandHref(buildAttributionUrl());
  }, []);
  return (
    <footer className={styles.footer} data-aia-footer="">
      <Cluster justify="between" noWrap className={styles.row}>
        <Cluster gap="5px" className={styles.hintGroup}>
          <kbd className={styles.key}>{key}</kbd>
          <span className={styles.hint}>{hint}</span>
        </Cluster>
        <a className={styles.brandLink} href={brandHref} target="_blank" rel="noopener noreferrer">
          <span className={styles.badge}>
            <span className={styles.brand}>Powered by Intent-1</span>
          </span>
        </a>
      </Cluster>
    </footer>
  );
}
