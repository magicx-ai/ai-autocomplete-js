import type { Suggestion } from "../shared-types";
import {
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
  SMART_SUGGESTION_SPARKLE_SVG,
} from "../utils/traditionalAutocompleteSuggestion";
import { type DelegatedHandlers, delegate, settleBeforeArming } from "./delegatedEvents";
import { reconcileList } from "./reconcileList";

interface PillContext {
  onSelectPill: (index: number) => void;
  loading: boolean;
}

/**
 * The list answers for its pills (see delegatedEvents.ts): a pill is
 * re-created with every new suggestion set, and a button carrying its own
 * click listener would count as clickable content appearing under a tap in
 * flight on iOS. The mousedown default is cancelled here for the same reason
 * it used to be on each button — focus stays in the editor.
 */
const PILL_HANDLERS: DelegatedHandlers<PillContext> = {
  itemSelector: "[data-aia-pill]",
  onClick: (pill, ctx) => {
    if (ctx.loading || (pill as HTMLButtonElement).disabled) return;
    const index = Number.parseInt(pill.dataset.aiaPillIndex ?? "-1", 10);
    if (index >= 0) ctx.onSelectPill(index);
  },
  preventMousedown: true,
};

const FALLBACK_SKELETON_WIDTHS = [125, 69];

// Opacity per pill state. The selected pill (active pill while the dropdown is
// open on it) is full opacity; otherwise pills take a positional tier:
// first → next → last.
function getPillOpacity(index: number, selected: boolean): number {
  if (selected) return 1; // Selected
  if (index === 0) return 0.7; // First
  if (index === 1) return 0.4; // Next
  return 0.2; // Last
}

export function renderPills(
  container: HTMLElement,
  pills: Suggestion[],
  activePillIndex: number,
  onSelectPill: (index: number) => void,
  rounded = false,
  loading = false,
  /**
   * Whether the active (leading) pill is in its selected state — full opacity
   * instead of the positional `first` tier. Auto trigger ⇒ true while a
   * dropdown option is highlighted; manual trigger ⇒ true after the user taps
   * the pill. See `CoreDerivedState.isActivePillSelected`.
   */
  activeSelected = false,
) {
  let list = container.querySelector<HTMLElement>(".magicx-aia-pill-list");
  if (!list) {
    list = document.createElement("span");
    list.className = "magicx-aia-pill-list";
    container.appendChild(list);
  }
  delegate(list, PILL_HANDLERS, { onSelectPill, loading });

  // No cached pills + loading → fallback fixed-width placeholders.
  if (loading && pills.length === 0) {
    list.setAttribute("data-aia-pill-list-loading", "");
    list.innerHTML = "";
    for (let i = 0; i < FALLBACK_SKELETON_WIDTHS.length; i++) {
      const width = FALLBACK_SKELETON_WIDTHS[i];
      const span = document.createElement("span");
      span.setAttribute("data-aia-pill-skeleton", "");
      span.className = `magicx-aia-pill magicx-aia-pill--skeleton${rounded ? " magicx-aia-pill--rounded" : ""}`;
      span.style.width = `${width}px`;
      span.style.setProperty("--aia-pill-opacity", String(getPillOpacity(i, false)));
      list.appendChild(span);
    }
    return;
  }

  if (loading) {
    list.setAttribute("data-aia-pill-list-loading", "");
  } else {
    list.removeAttribute("data-aia-pill-list-loading");
  }

  // Drop any leftover fallback placeholders before diffing the real pills.
  for (const skel of list.querySelectorAll<HTMLElement>("[data-aia-pill-skeleton]")) {
    skel.remove();
  }

  reconcileList(list, pills, {
    // The kind is part of the key: a header and a question pill are built differently.
    keyOf: (pill) =>
      `${pill.type?.kind ?? ""}|${isSmartSuggestion(pill) ? 1 : 0}|${pill.parameter}|${pill.text}`,
    create: (pill) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.tabIndex = -1;
      btn.setAttribute("data-aia-pill", "");
      btn.setAttribute("contenteditable", "false");
      if (isSmartSuggestion(pill)) {
        // The Smart Suggestion look, with a sparkle: the header over completions, or a marked question.
        // "header" marks the inert header over completions; a marked question stays tappable.
        btn.setAttribute(
          "data-aia-smart-suggestion",
          isTraditionalAutocompleteSuggestion(pill) ? "header" : "",
        );
        const text = document.createElement("span");
        text.className = "magicx-aia-smart-suggestion-text";
        text.textContent = pill.text;
        const sparkle = document.createElement("span");
        sparkle.className = "magicx-aia-smart-suggestion-sparkle";
        sparkle.innerHTML = SMART_SUGGESTION_SPARKLE_SVG;
        btn.append(text, sparkle);
      } else {
        btn.textContent = pill.text;
      }
      // Inserted disabled, armed after the flush below — a native button that
      // appears enabled cancels a tap in flight on iOS (settleBeforeArming).
      btn.disabled = true;
      return btn;
    },
    update: (el, _pill, i) => {
      const btn = el as HTMLButtonElement;
      // Selected = the active pill in its selected state (see activeSelected).
      const selected = activeSelected && i === activePillIndex && !loading;
      const classes = ["magicx-aia-pill"];
      if (rounded) classes.push("magicx-aia-pill--rounded");
      if (loading) classes.push("magicx-aia-pill--skeleton");
      btn.className = classes.join(" ");
      btn.style.width = "";
      btn.style.setProperty("--aia-pill-opacity", String(getPillOpacity(i, selected)));
      // Read back by PILL_HANDLERS at tap time; the button itself has no
      // listener.
      btn.dataset.aiaPillIndex = String(i);
      // The parameter the options below answer — the dropdown header shows only it.
      btn.toggleAttribute("data-aia-pill-active", i === activePillIndex);
      if (loading) {
        btn.setAttribute("data-aia-loading", "");
      } else {
        btn.removeAttribute("data-aia-loading");
      }
    },
  });
  // Only now, with every new button resolved once, may they become clickable.
  settleBeforeArming(list);
  for (const btn of list.querySelectorAll<HTMLButtonElement>("[data-aia-pill]")) {
    btn.disabled = loading;
  }
}

export function clearPills(container: HTMLElement) {
  container.querySelector(".magicx-aia-pill-list")?.remove();
}
