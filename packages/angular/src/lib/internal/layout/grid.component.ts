import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  Input,
  type OnChanges,
  type SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import { optionsGridTemplateColumns } from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Intrinsic grid layout primitive — auto-fits as many columns as fit between
 * `min` and `max` wide, wrapping to new rows when there's no more horizontal
 * room. Mirrors the React `<Grid>` component / vanilla `.aia-grid` primitive.
 *
 * Optionally scrolls (`scroll`, capped height).
 *
 * @internal
 */
@Component({
  selector: "aia-grid",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./grid.component.html",
  styleUrls: ["./grid.component.css"],
  host: { class: "aia-grid-host" },
})
export class GridComponent implements OnChanges {
  /** Minimum cell width. CSS length, e.g. "16rem". Columns auto-fit at runtime. */
  @Input() min = "16rem";
  /** Maximum cell width. CSS length. Defaults (via CSS) to `1fr` (stretch). */
  @Input() max?: string;
  /** Gap between cells. */
  @Input() gap?: string;
  /** Cap the height and scroll vertically when content overflows. */
  @Input() scroll = false;
  /** Max height when `scroll`. CSS length. Defaults (via CSS) to 120px. */
  @Input() maxHeight?: string;
  /** Scroll back to the top whenever this key changes (`scroll` only). */
  @Input() scrollResetKey?: string;
  /** Fixed column count. Overrides the intrinsic auto-fit when set; rows fill left-to-right. */
  @Input() cols?: number;
  /** Explicit `grid-template-columns` value. Overrides `cols` when set. */
  @Input() template?: string;
  /**
   * Identity of the content group on screen, mirrored onto `data-aia-group`.
   * The core's scroll-arrow controller reads it to tell a new set of options
   * (rising in) from the same set re-rendered.
   */
  @Input() group?: string;

  /**
   * Explicit column template overrides the intrinsic auto-fit (inline wins).
   * The track string is built by the core so all three packages emit the same
   * one; a measured template (the two-column split) wins over the count.
   */
  get templateColumns(): string | null {
    if (this.template) return this.template;
    return this.cols ? optionsGridTemplateColumns(this.cols) : null;
  }

  @ViewChild("grid", { static: false }) gridRef?: ElementRef<HTMLDivElement>;

  /**
   * A new `scrollResetKey` means a different content group is being shown (e.g.
   * the next suggestion's options after a selection) — start it from the top
   * instead of inheriting the previous group's scroll offset.
   */
  ngOnChanges(changes: SimpleChanges): void {
    const change = changes["scrollResetKey"];
    if (!change || change.isFirstChange()) return;
    const grid = this.gridRef?.nativeElement;
    if (grid) grid.scrollTop = 0;
  }
}
