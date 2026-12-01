import { CommonModule } from "@angular/common";
import {
  type AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostListener,
  Input,
  inject,
  NgZone,
  type OnChanges,
  Output,
  type SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  isOptionsGridMobileViewport,
  measureOptionsGrid,
  needsOptionsGridMeasurement,
  type OptionsGridPlan,
  optionEnterDelayMs,
  optionsShowLeadingVisuals,
  planOptionsGrid,
  pointerMayHighlight,
  releasePanelHug,
  type SuggestionOption,
  sameOptionRows,
  syncHighlightScroll,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { GridComponent } from "../layout/grid.component";
import { SuggestionItemComponent } from "../suggestion-item/suggestion-item.component";

/**
 * Internal grid of suggestion options. Mirrors
 * `packages/react/src/components/SuggestionGrid.tsx` — a thin wrapper over the
 * `Grid` layout primitive (which owns the auto-fit columns and the
 * capped-height scroll). It only wires each option to its
 * select/highlight handlers and listbox-scoped id.
 *
 * @internal
 */
@Component({
  selector: "aia-suggestion-grid",
  standalone: true,
  imports: [CommonModule, GridComponent, SuggestionItemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./suggestion-grid.component.html",
})
export class SuggestionGridComponent implements OnChanges, AfterViewChecked {
  @Input() options: SuggestionOption[] = [];
  @Input() picked?: string[];
  @Input() activeIndex = -1;
  @Input() listboxId = "";
  @Input() loading = false;
  /**
   * Identity of the suggestion these options belong to. When it changes the
   * grid scrolls back to the top, so the next parameter's options are read
   * from the first one instead of from the previous list's scroll offset.
   */
  @Input() groupKey = "";
  /**
   * Which side of the input the dropdown opens on. The rows' entrance starts
   * from the input's side outward, so "above" reverses the order.
   */
  @Input() optionsPosition: "above" | "below" = "below";
  /** Whether rows draw their `icon_svg` before the text. Default: true. */
  @Input() showIcons = true;
  /** Whether rows draw their `image_url` as a thumbnail before the text. Default: true. */
  @Input() showImages = true;
  /** Whether rows show their `item_count` at the trailing edge. Default: true. */
  @Input() showCounts = true;

  /**
   * Icons and pictures are all-or-nothing across the list — no single row can
   * decide its own (see `optionsShowLeadingVisuals`).
   */
  get leadingVisuals(): boolean {
    return optionsShowLeadingVisuals(this.options, this.showIcons, this.showImages);
  }

  @Output() readonly select = new EventEmitter<SuggestionOption>();
  /** A multi_select row was clicked on its text: answer with it right away. */
  @Output() readonly commitSelect = new EventEmitter<SuggestionOption>();
  @Output() readonly highlight = new EventEmitter<number>();
  /** The pointer left option `index` — the dropdown clears a highlight still on it. */
  @Output() readonly unhighlight = new EventEmitter<number>();

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly zone = inject(NgZone);

  @ViewChild(GridComponent, { static: false }) private gridComp?: GridComponent;

  /**
   * The measured layout plan. Starts as the measurement-free baseline (one
   * column); after each view update the rendered rows are measured and the
   * plan upgrades to two columns when they provably fit — same two-pass the
   * React grid does with its layout effect, all through `planOptionsGrid`.
   */
  plan: OptionsGridPlan = planOptionsGrid(0, false, null, null);
  private needsMeasure = true;
  /**
   * The rows the current plan was measured from. A skeleton mirroring them
   * keeps that plan — see `sameOptionRows`.
   */
  private measuredRows: SuggestionOption[] | null = null;

  // Re-measure when the viewport changes (breakpoint or width both matter to
  // the two-column fit).
  @HostListener("window:resize")
  onResize(): void {
    this.needsMeasure = true;
    this.cdr.markForCheck();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Only the inputs the plan depends on reset it — activeIndex changes on
    // every arrow key and must not knock a measured two-column grid back to
    // the baseline (the React grid's layout effect excludes it the same way).
    if (!changes["options"] && !changes["loading"]) return;
    if (this.loading && sameOptionRows(this.measuredRows, this.options)) return;
    this.measuredRows = this.loading ? null : this.options;
    this.needsMeasure = true;
    // The pre-measure baseline for the new inputs, so the first paint is the
    // same one-column layout the other packages start from.
    this.plan = planOptionsGrid(this.options.length, isOptionsGridMobileViewport(), null, null);
  }

  /** The grid element, once the view has it. */
  private get gridElement(): HTMLDivElement | undefined {
    return this.gridComp?.gridRef?.nativeElement;
  }

  /**
   * The pointer entered row `index`. `pointerMayHighlight` marks the highlight
   * as the pointer's, so the list does not scroll for it, and refuses the
   * events a list scrolled by a key sends a resting cursor.
   */
  onRowHighlight(index: number, event: MouseEvent): void {
    if (pointerMayHighlight(this.gridElement, index, event)) this.highlight.emit(index);
  }

  /** The pointer left row `index`. */
  onRowUnhighlight(index: number, event: MouseEvent): void {
    if (pointerMayHighlight(this.gridElement, -1, event)) this.unhighlight.emit(index);
  }

  ngAfterViewChecked(): void {
    // A new plan lands in a microtask and the view is checked again: the
    // highlight is brought into view then, in the columns it will be shown in.
    if (this.measurePlan()) return;
    // A highlight the keyboard moved brings its row into view. After the
    // view update, so the grid's own scroll reset for a new group has run.
    // Outside the zone: the scroll runs on animation frames, and none of
    // them changes anything a binding reads. Skeleton rows show none.
    const grid = this.gridElement;
    if (!grid) return;
    const index = this.loading ? -1 : this.activeIndex;
    this.zone.runOutsideAngular(() => syncHighlightScroll(grid, index));
  }

  /**
   * Measure the rendered rows when the inputs changed, and schedule the plan
   * they give. True when a different plan is on its way.
   */
  private measurePlan(): boolean {
    if (!this.needsMeasure) return false;
    this.needsMeasure = false;
    const isMobile = isOptionsGridMobileViewport();
    const grid = this.gridElement;
    // Measuring clones every row and forces a layout — skip it whenever the
    // plan would ignore the result (mobile, fewer than five options).
    const shouldMeasure =
      grid && !this.loading && needsOptionsGridMeasurement(this.options.length, isMobile);
    // Measure at the panel's full width; the dropdown hugs it again after.
    const panel = grid?.closest<HTMLElement>("[data-aia-dropdown]");
    if (shouldMeasure && panel) releasePanelHug(panel);
    const measured = shouldMeasure ? measureOptionsGrid(grid) : null;
    const next = planOptionsGrid(
      this.options.length,
      isMobile,
      measured?.rowWidths ?? null,
      measured?.gridWidth ?? null,
    );
    const unchanged =
      next.template === this.plan.template &&
      next.maxHeight === this.plan.maxHeight &&
      next.scrollHintIndices.join() === this.plan.scrollHintIndices.join();
    if (unchanged) return false;
    // The view was already checked this cycle — apply the measured plan in a
    // fresh microtask so OnPush picks it up without an
    // ExpressionChangedAfterItHasBeenChecked error.
    queueMicrotask(() => {
      this.plan = next;
      this.cdr.markForCheck();
    });
    return true;
  }

  isScrollHint(index: number): boolean {
    return !this.loading && this.plan.scrollHintIndices.includes(index);
  }

  /**
   * Start delay of row `index`'s entrance — each row rises in a beat after
   * the one nearer the input. Skeleton rows fade in together (they're
   * placeholders, not content arriving).
   */
  enterDelayMs(index: number): number {
    if (this.loading) return 0;
    // Across the columns the measured plan settled on — the two-column
    // upgrade only decides that after the rows exist.
    return optionEnterDelayMs(index, this.plan.cols, this.options.length, this.optionsPosition);
  }

  /**
   * The group is part of the identity: a new suggestion's options are new
   * rows and get the entrance animation even when one spells the same as a
   * row already on screen. So is the parameter: a smart suggestion offers one
   * text under several parameters ("Shoes" under Women type and Men type).
   */
  trackByOptionText = (_: number, opt: SuggestionOption): string =>
    `${this.groupKey}\0${opt.parameter ?? ""}\0${opt.text}`;
}
