import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  inject,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import { DomSanitizer, type SafeHtml } from "@angular/platform-browser";
import {
  isSmartSuggestion,
  isTraditionalAutocompleteSuggestion,
  SMART_SUGGESTION_SPARKLE_SVG,
  type Suggestion,
} from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Internal pill list used by both the dropdown and Tier 1's inline pillbar.
 * Mirrors `packages/react/src/components/PillList.tsx` one-for-one — including
 * the per-index opacity ramp (1 / 0.7 / 0.4 / 0.2) and the skeleton-loading
 * fallback that preserves layout while the next fetch is in flight.
 *
 * @internal
 */
@Component({
  selector: "aia-pill-list",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./pill-list.component.html",
  styleUrls: ["./pill-list.component.css"],
})
export class PillListComponent {
  @Input() pills: Suggestion[] = [];
  @Input() activePillIndex = 0;
  @Input() rounded = false;
  /**
   * When true, pills become non-interactive shimmering skeletons. Real pills
   * (with their text) are rendered when provided so widths/positions match
   * the previous state; with no pills, fixed-width fallback placeholders are
   * rendered instead.
   */
  @Input() loading = false;
  /**
   * Whether the active (leading) pill should render selected (full opacity)
   * rather than its positional `first` tier. Auto trigger ⇒ true while a
   * dropdown option is highlighted; manual trigger ⇒ true after the user taps
   * the pill. See `AIAutocompleteController.isActivePillSelected$`.
   */
  @Input() activeSelected = false;

  @Output() readonly selectPill = new EventEmitter<number>();

  /** The sparkle after the Smart Suggestion header; a fixed SDK constant, so it is trusted as is. */
  readonly sparkleSvg: SafeHtml = inject(DomSanitizer).bypassSecurityTrustHtml(
    SMART_SUGGESTION_SPARKLE_SVG,
  );

  /** The traditional autocomplete suggestion heads completions instead of asking a question. */
  readonly isSmartSuggestion = isSmartSuggestion;
  /** The inert header over completions, which takes no pointer; a marked question stays tappable. */
  readonly isCompletionHeader = isTraditionalAutocompleteSuggestion;

  /** Fallback widths when loading with zero cached pills (matches React). */
  readonly fallbackSkeletonWidths = [125, 69];

  /** The active pill is "selected" only when `activeSelected` is set. */
  isSelected(index: number): boolean {
    return this.activeSelected && index === this.activePillIndex;
  }

  /**
   * Opacity per pill state — mirrors PillList.tsx `PILL_OPACITY`. The selected
   * pill is full opacity; otherwise pills take a positional tier (first / next
   * / last).
   */
  pillOpacity(index: number): number {
    if (this.isSelected(index)) return 1; // Selected
    if (index === 0) return 0.7; // First
    if (index === 1) return 0.4; // Next
    return 0.2; // Last
  }

  trackByType = (_: number, pill: Suggestion): string => pill.parameter;
  trackByWidth = (_: number, w: number): number => w;

  onPillClick(index: number): void {
    if (this.loading) return;
    this.selectPill.emit(index);
  }

  onPillMouseDown(event: Event): void {
    // Prevent the editor from losing focus when a pill is tapped.
    event.preventDefault();
  }
}
