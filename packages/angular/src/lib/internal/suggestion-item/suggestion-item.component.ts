import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  inject,
  type OnDestroy,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import { DomSanitizer, type SafeHtml } from "@angular/platform-browser";
import {
  clearPanelMorphPressLook,
  formatOptionCount,
  highlightParts,
  isMultiSelectToggleTap,
  optionImageSources,
  optionLabel,
  type SuggestionOption,
  sanitizeOptionIconSvg,
  type TextPart,
} from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Internal single-option cell used inside the suggestion grid. Mirrors
 * `packages/react/src/components/SuggestionItem.tsx`. Handles:
 *
 * - Tappable vs non-tappable cursor + hover styling
 * - Pressed-state compress animation (170ms, single-flight)
 * - Keyboard activation (Enter/Space)
 * - ARIA `role="option"` + `aria-selected` for the listbox pattern
 * - Loading skeleton when `loading=true`
 * - Server-provided icon (`icon_svg`), allowlisted through the core's
 *   `sanitizeOptionIconSvg` before it is bound as HTML
 * - Server-provided picture (`image_url`) as a square thumbnail in place of
 *   the icon, and item count (`item_count`) at the row's trailing edge
 *
 * @internal
 */
/** Longest a pick keeps its press look when no new question replaces it. */
const PRESS_HOLD_MS = 2000;

/**
 * A second pick of the same row this soon is the same tap landing twice
 * (a fast double click): ignored, so it can't answer the next question with
 * this row's option. Matches the core's selection animation window, which
 * vanilla's grid gates on; a later tap (say after a failed request) works.
 */
const REPEAT_PICK_MS = 170;

@Component({
  selector: "aia-suggestion-item",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./suggestion-item.component.html",
  styleUrls: ["./suggestion-item.component.css"],
})
export class SuggestionItemComponent implements OnDestroy {
  @Input() option!: SuggestionOption;
  @Input() checked?: boolean;
  @Input() isHighlighted = false;
  @Input() id = "";
  @Input() loading = false;
  /** Whether to draw the option's `icon_svg` before its text. Default: true. */
  @Input() showIcon = true;
  /** Whether to draw the option's `image_url` as a thumbnail before its text, in place of the icon. Default: true. */
  @Input() showImage = true;
  /** Whether to show the option's `item_count` at the row's trailing edge. Default: true. */
  @Input() showCount = true;
  /** Fade this option's text toward its bottom edge (last visible row of a scrollable grid). */
  @Input() scrollHint = false;
  /**
   * Start delay of this row's entrance animation (ms) — each row rises in a
   * beat after the one nearer the input. Captured once, on first render, so a
   * later change-detection pass can't restart a row mid-rise.
   */
  @Input() set enterDelayMs(value: number) {
    if (this.enterDelay === null) this.enterDelay = value;
  }
  /**
   * The captured delay; `null` until the first `enterDelayMs` binding lands.
   * The template binds it to `--aia-option-enter-delay` (the core's
   * OPTION_ENTER_DELAY_VAR), which the stylesheet's entrance rule reads.
   */
  enterDelay: number | null = null;

  @Output() readonly select = new EventEmitter<SuggestionOption>();
  /**
   * A multi_select row was clicked on its text rather than its checkbox:
   * answer with the option right away instead of only ticking it.
   */
  @Output() readonly commitSelect = new EventEmitter<SuggestionOption>();
  /** The pointer entered this row. Carries the mouse event, as `unhighlight` does. */
  @Output() readonly highlight = new EventEmitter<MouseEvent>();
  /**
   * The pointer left this row. The owner clears the highlight if it is still
   * on this row: a hover highlight ends with the hover, so Enter afterwards
   * submits instead of picking a row the pointer is no longer on.
   */
  @Output() readonly unhighlight = new EventEmitter<MouseEvent>();

  pressed = false;

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private pressedTimer: ReturnType<typeof setTimeout> | undefined;
  private iconSource: string | undefined;
  private iconSafe: SafeHtml | null = null;
  /**
   * The `src`s that failed to load: the row moves on to the next source (a
   * Shopify thumbnail falls back to the original), and the tile keeps its
   * placeholder fill once none is left.
   */
  private failedSrcs: readonly string[] = [];
  /** The `src` that last finished loading; the tile drops its fill for it. */
  private loadedSrc: string | null = null;

  /** The label split so the typed fragment's match can be drawn in bold. */
  get parts(): TextPart[] {
    return highlightParts(this.label, this.option.matchedText);
  }

  /** `parts` is rebuilt on every check, so its nodes are kept by position. */
  trackByIndex(index: number): number {
    return index;
  }

  /** The option's text. `icon` is the icon's name and is never shown as text. */
  get label(): string {
    return optionLabel(this.option);
  }

  /**
   * The picture's `src`, or `null` when the row draws none: images off, no
   * `image_url`, or one that is not an http(s) URL. A picture stands in for
   * the icon — a row never leads with two visuals.
   */
  get imageSrc(): string | null {
    const sources = this.imageSources;
    return (
      sources.find((src) => !this.failedSrcs.includes(src)) ?? sources[sources.length - 1] ?? null
    );
  }

  /** Whether every source of the picture failed to load (the tile's fill stays). */
  get imageFailed(): boolean {
    const sources = this.imageSources;
    return sources.length > 0 && sources.every((src) => this.failedSrcs.includes(src));
  }

  /** Whether the shown picture has loaded, so the placeholder fill steps aside. */
  get imageLoaded(): boolean {
    return !this.imageFailed && this.imageSrc !== null && this.loadedSrc === this.imageSrc;
  }

  onImageLoad(src: string): void {
    this.loadedSrc = src;
    this.cdr.markForCheck();
  }

  onImageError(): void {
    const src = this.imageSrc;
    if (src !== null && !this.failedSrcs.includes(src)) this.failedSrcs = [...this.failedSrcs, src];
    this.cdr.markForCheck();
  }

  /**
   * The pictures the All row's tile shows together (appearance.css lays out
   * `data-aia-collage`), or none for any other row, which shows one.
   */
  get collage(): string[] {
    if (!this.showImage) return [];
    const sources = (this.option.imageCollage ?? [])
      .map((url) => optionImageSources(url)[0])
      .filter((src): src is string => src !== undefined);
    return sources.length > 1 ? sources : [];
  }

  collageLoaded = false;

  onCollageLoad(): void {
    this.collageLoaded = true;
    this.cdr.markForCheck();
  }

  onCollageError(event: Event): void {
    (event.target as HTMLImageElement).hidden = true;
  }

  private get imageSources(): string[] {
    return this.showImage ? optionImageSources(this.option.image_url) : [];
  }

  /**
   * The count as printed ("1,284"), or `null` when the row shows none. The
   * unit word after it is the stylesheet's (`--aia-option-count-unit`).
   */
  get countLabel(): string | null {
    return this.showCount ? formatOptionCount(this.option.item_count) : null;
  }

  /**
   * The option's icon as bindable HTML, or `null` when it has none (or its
   * markup failed the allowlist). Angular's own HTML sanitizer strips `<svg>`
   * wholesale, so the core's allowlisted output is marked trusted instead —
   * it is never the server's raw string. Recomputed only when the markup
   * changes; the getter runs on every OnPush check.
   */
  get iconHtml(): SafeHtml | null {
    const svg = this.showIcon && !this.imageSrc ? this.option.icon_svg : undefined;
    if (svg !== this.iconSource) {
      this.iconSource = svg;
      const html = svg ? sanitizeOptionIconSvg(svg) : null;
      this.iconSafe = html ? this.sanitizer.bypassSecurityTrustHtml(html) : null;
    }
    return this.iconSafe;
  }

  ngOnDestroy(): void {
    if (this.pressedTimer !== undefined) clearTimeout(this.pressedTimer);
  }

  private lastPick = Number.NEGATIVE_INFINITY;

  /** `event` is the click that picked the row; a key press passes none. */
  onSelect(event?: MouseEvent): void {
    if (this.loading || !this.option.is_tappable) return;
    const row = event?.currentTarget;
    const commit =
      this.checked !== undefined &&
      event !== undefined &&
      row instanceof HTMLElement &&
      !isMultiSelectToggleTap(row, row.querySelector(".aia-checkbox"), event);
    const tick = this.checked !== undefined && !commit;
    if (!tick) {
      const now = performance.now();
      if (now - this.lastPick < REPEAT_PICK_MS) return;
      this.lastPick = now;
    }
    if (commit) this.commitSelect.emit(this.option);
    else this.select.emit(this.option);
    // A tick that waits for Done changes only the checkbox. A pick holds the
    // press look until the next question replaces this row (trackBy carries
    // the question), so the other rows stay dim while the answer loads; the
    // timer only releases a press nothing replaces.
    if (tick) return;
    this.pressed = true;
    this.cdr.markForCheck();
    if (this.pressedTimer !== undefined) clearTimeout(this.pressedTimer);
    this.pressedTimer = setTimeout(() => {
      this.pressed = false;
      this.cdr.markForCheck();
      clearPanelMorphPressLook(this.host.nativeElement.closest<HTMLElement>("[data-aia-dropdown]"));
    }, PRESS_HOLD_MS);
  }

  onMouseEnter(event: MouseEvent): void {
    if (this.loading || !this.option.is_tappable) return;
    this.highlight.emit(event);
  }

  onMouseLeave(event: MouseEvent): void {
    this.unhighlight.emit(event);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (this.loading || !this.option.is_tappable) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.onSelect();
    }
  }
}
