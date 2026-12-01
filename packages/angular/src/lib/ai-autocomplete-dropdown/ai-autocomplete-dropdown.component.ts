import { CommonModule } from "@angular/common";
import {
  type AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  inject,
  NgZone,
  type OnChanges,
  type OnDestroy,
  type OnInit,
  type SimpleChanges,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  type AppearanceMode,
  attachScrollArrow,
  attachViewportFit,
  buildAttributionUrl,
  containScroll,
  type DateMonthView,
  type DateSelection,
  dateFloorFor,
  destroyPanelMorph,
  findMultiSelectDone,
  fitMultiSelectDone,
  getFooterHint,
  hasSkippablePill,
  isCalendarFormat,
  type LocationView,
  labelTraditionalAutocomplete,
  type Product,
  type ProductImageFallback,
  type ProductsLayout,
  queryLive,
  type ScrollArrowController,
  type Suggestion,
  type SuggestionOption,
  settlePanelMorph,
  syncPanelHug,
  type TimeView,
  type UIStrings,
  uiStringsFor,
  type ViewportFitController,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { BehaviorSubject, combineLatest, type Observable } from "rxjs";
import { map } from "rxjs/operators";
import type { AIAutocompleteController } from "../controller/ai-autocomplete.controller";
import { DateGridComponent } from "../internal/date-grid/date-grid.component";
import { ClusterComponent } from "../internal/layout/cluster.component";
import { StackComponent } from "../internal/layout/stack.component";
import { LocationFieldComponent } from "../internal/location-field/location-field.component";
import { PillListComponent } from "../internal/pill-list/pill-list.component";
import { ProductStripComponent } from "../internal/product-strip/product-strip.component";
import { SuggestionGridComponent } from "../internal/suggestion-grid/suggestion-grid.component";
import { TimeWheelComponent } from "../internal/time-wheel/time-wheel.component";

interface DropdownVm {
  pills: Suggestion[];
  options: SuggestionOption[];
  activeIndex: number;
  isActivePillSelected: boolean;
  isLoading: boolean;
  /** The loading skeleton is fading out before the response's options replace it. */
  skeletonExiting: boolean;
  showsPills: boolean;
  /** Whether the pillbar ends in the trailing "skip" button. */
  showsSkip: boolean;
  /**
   * Disabled state for the skip button: loading, or the post-selection window
   * where isLoading is suppressed but the core's skipActivePill() no-ops.
   */
  skipDisabled: boolean;
  /** Active pill's label, for the skip button's aria-label. */
  activePillLabel: string;
  showsOptions: boolean;
  /** Whether the calendar body renders in place of the options grid. */
  showsDateGrid: boolean;
  /** The month the calendar shows. Null unless `showsDateGrid`. */
  dateView: DateMonthView | null;
  /** What the calendar paints as answered — see the core's `dateSelectionFor`. */
  dateSelection: DateSelection;
  /** Whether the time wheel renders in place of the options grid. */
  showsTimeWheel: boolean;
  /** What the time wheel shows. Null unless `showsTimeWheel`. */
  timeView: TimeView | null;
  multiSelectView: { picked: string[] } | null;
  /** True for a location pill without options: the search field replaces the grid. */
  showsLocationField: boolean;
  /** What the location field shows. Null unless `showsLocationField`. */
  locationView: LocationView | null;
  /** Whether the widget has focus. */
  widgetFocused: boolean;
  /** True while a saved answer is re-edited: the location field then takes focus. */
  isReediting: boolean;
  showsFallbackSkeleton: boolean;
  isVisible: boolean;
  /** Product cards for the strip. Empty unless `products` is configured. */
  products: Product[];
  /** Whether the cards draw an add-to-cart button — the controller has a handler. */
  hasProductAddToCart: boolean;
  /** The product whose selection is in progress: its card shows a spinner. */
  busyProductId: string | null;
  /** Identity of the suggestion the options belong to — drives the grid's scroll reset. */
  groupKey: string;
  footerKey: string;
  footerHint: string;
  /** The words of the widget language. */
  strings: UIStrings;
  optionsPosition: "above" | "below";
  /** Whether option rows draw their `icon_svg` before the text. */
  showOptionIcons: boolean;
  /** Whether option rows draw their `image_url` as a thumbnail before the text. */
  showOptionImages: boolean;
  /** Whether option rows show their `item_count` at the trailing edge. */
  showOptionCounts: boolean;
}

/** The content-bearing fields of the view-model (everything but `isVisible`). */
type DropdownContent = Omit<DropdownVm, "isVisible">;

/**
 * Tier 2 dropdown component — the Angular equivalent of React's
 * `<AIAutocompleteDropdown />`. Renders the pillbar, options grid, and
 * loading skeleton based on the supplied controller's `dropdown$` snapshot.
 *
 * ```html
 * <ai-autocomplete-dropdown [controller]="ac"></ai-autocomplete-dropdown>
 * ```
 *
 * All actions (pill click, option select, option highlight) are forwarded to
 * the controller. Consumers who need to observe these events can subscribe
 * to the controller's per-field observables.
 *
 * @public
 */
@Component({
  selector: "ai-autocomplete-dropdown",
  standalone: true,
  imports: [
    CommonModule,
    PillListComponent,
    ProductStripComponent,
    SuggestionGridComponent,
    DateGridComponent,
    TimeWheelComponent,
    LocationFieldComponent,
    StackComponent,
    ClusterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./ai-autocomplete-dropdown.component.html",
  // The shared appearance layer carries the design tokens + box-sizing reset +
  // optionsPosition reversal, so a standalone dropdown (no Tier 1 component on
  // the page) is fully styled once `mode` is set.
  styleUrls: ["../shared/appearance.css", "./ai-autocomplete-dropdown.component.css"],
})
export class AIAutocompleteDropdownComponent
  implements OnInit, OnChanges, AfterViewChecked, OnDestroy
{
  /** The controller that owns the autocomplete state. Required. */
  @Input() controller!: AIAutocompleteController;
  /** Whether to render the pillbar above the options grid. Default: true. */
  @Input() showPills = true;
  /**
   * Whether the pillbar ends in a small "skip" button that dismisses the
   * active pill — same action as pressing → at the end of the input. It sits
   * at the header row's trailing edge, across from the parameter label; a
   * skip-only row (`showPills` false) holds it alone at that edge too.
   * Default: true. Hidden automatically during re-edit and while the fallback
   * skeleton renders.
   */
  @Input() showSkipButton = true;
  /**
   * Whether option rows draw their `icon_svg` before the text. Default: true.
   * Set to false to render option rows as text only.
   */
  @Input() showOptionIcons = true;
  /**
   * Whether option rows draw their `image_url` as a square thumbnail before
   * the text, in place of the icon. Default: true. Set to false to render
   * option rows without pictures.
   */
  @Input() showOptionImages = true;
  /**
   * Whether option rows show their `item_count` as a muted label at the
   * trailing edge ("12 items"). Default: true. Set to false to hide the counts.
   */
  @Input() showOptionCounts = true;
  /**
   * How the product strip lays its cards out: a horizontally scrolling row
   * (the default), or the same cards stacked as full-width rows.
   */
  @Input() productsLayout: ProductsLayout = "row";
  /** Missing/failed image fallback. Style initials with `[data-aia-product-initial]`. */
  @Input() productImageFallback: ProductImageFallback = "image";
  /** When true (default), product cards draw the product's `vendor` as a line above the title. Set to false when your product titles already name the brand, so a card does not show it twice. */
  @Input() showProductVendor = true;
  /** Optional CSS class applied to the dropdown root. */
  @Input() className?: string;
  /**
   * Color mode for a standalone dropdown. When set, the dropdown self-scopes the
   * design tokens to its own root (adds `magicx-aia` + `data-mode`), so it needs
   * no `.magicx-aia` wrapper. `"auto"` follows `prefers-color-scheme`. Leave it
   * unset when the dropdown sits inside a `.magicx-aia` ancestor (e.g. Tier 1).
   */
  @Input() mode?: AppearanceMode;
  /**
   * The widget language. Tier 1 passes its own `language`.
   * UI languages: en, es, fr, pt-BR, it, tr, id, pl, de, nl, sv, nb, da, fi, ja, ko, zh-CN and zh-TW.
   * Only this input selects the UI language. Unsupported languages use English.
   */
  @Input() language?: string;

  /** Concrete resolved mode, or null when `mode` is unset (inherit from ancestor). */
  resolvedMode: "light" | "dark" | null = null;
  private modeMql?: MediaQueryList;
  private modeListener?: () => void;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private releaseScroll?: () => void;

  /** Root class list — adds `magicx-aia` only when self-scoping via `mode`. */
  get rootClass(): string {
    let cls = "magicx-aia-dropdown";
    if (this.resolvedMode) cls += " magicx-aia";
    if (this.className) cls += ` ${this.className}`;
    return cls;
  }

  /** Fallback skeleton-bar widths used when loading with zero cached options. */
  readonly fallbackSkeletonBarWidths = [159, 119, 164];

  /** Accessible name of the "more below" scroll arrow. */
  get scrollArrowLabel(): string {
    return uiStringsFor(this.language).scrollArrow;
  }

  // The dropdown root and the arrow button live under the `*ngIf` on vm$, so
  // they come and go with it — hence non-static queries, re-read every check.
  @ViewChild("dropdownRoot", { static: false }) private dropdownRootRef?: ElementRef<HTMLElement>;
  @ViewChild("scrollArrow", { static: false })
  private scrollArrowRef?: ElementRef<HTMLButtonElement>;
  /** The grid the scroll-arrow controller is currently bound to. */
  private viewportFitBinding: { root: HTMLElement; controller: ViewportFitController } | null =
    null;
  private scrollArrowBinding: { grid: HTMLElement; controller: ScrollArrowController } | null =
    null;

  /**
   * Attribution/branding link URL for the footer, with a `utm_source` derived
   * from the embedding page's hostname (see {@link buildAttributionUrl}).
   */
  readonly brandHref = buildAttributionUrl();

  /**
   * View-model derived from the controller's `dropdown$`. Adds three booleans
   * (`showsPills`, `showsOptions`, `showsFallbackSkeleton`, `isVisible`) that
   * keep template-level logic to a property read per §19.6.
   *
   * Initialized once in `ngOnInit` — must NOT be a getter. A getter returns a
   * fresh `Observable` instance on every property read; with OnPush + `async`
   * pipe that means each change-detection cycle unsubscribes/resubscribes,
   * causing the `*ngIf="vm$ | async as vm"` root to briefly resolve `null`
   * and flicker the entire dropdown DOM.
   */
  vm$!: Observable<DropdownVm>;

  // Bridge for the @Input `showPills` into the reactive pipeline. Without this,
  // changing the input after init wouldn't trigger a new vm emission until the
  // next controller.dropdown$ tick — and we'd lose the showPills update entirely
  // if the controller is idle. Updated from ngOnChanges below.
  private readonly showPills$ = new BehaviorSubject<boolean>(true);
  // Same bridge, for `showSkipButton`.
  private readonly showSkipButton$ = new BehaviorSubject<boolean>(true);
  // Same bridge, for `showOptionIcons`.
  private readonly showOptionIcons$ = new BehaviorSubject<boolean>(true);
  // Same bridge, for `showOptionImages` and `showOptionCounts`.
  private readonly showOptionImages$ = new BehaviorSubject<boolean>(true);
  private readonly showOptionCounts$ = new BehaviorSubject<boolean>(true);
  // Same bridge, for `language`.
  private readonly language$ = new BehaviorSubject<string | undefined>(undefined);

  // Last content emitted while the dropdown was visible. Reused during the
  // close fade so the populated dropdown fades out as one — see initVm.
  private lastVisibleContent: DropdownContent | null = null;

  ngOnInit(): void {
    // Seed the input bridges from their resolved values at init time.
    this.showPills$.next(this.showPills);
    this.showSkipButton$.next(this.showSkipButton);
    this.showOptionIcons$.next(this.showOptionIcons);
    this.showOptionImages$.next(this.showOptionImages);
    this.showOptionCounts$.next(this.showOptionCounts);
    this.language$.next(this.language);
    this.applyMode();
    this.initVm();
    // Wheel/touch over the dropdown never scrolls the page behind it. On the
    // host, so it survives the *ngIf root coming and going; outside the zone,
    // so a wheel gesture doesn't run change detection on every event.
    this.zone.runOutsideAngular(() => {
      this.releaseScroll = containScroll(this.host.nativeElement);
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["showPills"]) {
      this.showPills$.next(this.showPills);
    }
    if (changes["showSkipButton"]) {
      this.showSkipButton$.next(this.showSkipButton);
    }
    if (changes["showOptionIcons"]) {
      this.showOptionIcons$.next(this.showOptionIcons);
    }
    if (changes["showOptionImages"]) {
      this.showOptionImages$.next(this.showOptionImages);
    }
    if (changes["showOptionCounts"]) {
      this.showOptionCounts$.next(this.showOptionCounts);
    }
    if (changes["language"]) {
      this.language$.next(this.language);
    }
    if (changes["mode"] && !changes["mode"].firstChange) {
      this.applyMode();
    }
    // Re-bind vm$ when the controller @Input is swapped (e.g. a multi-step form
    // toggling between controllers). Without this, vm$ stays subscribed to the
    // previous controller's dropdown$ — rendering stale options, or, if that
    // controller was destroy()-ed, receiving a completion that collapses the
    // dropdown permanently. Skip the first change: ngOnChanges fires before
    // ngOnInit, which owns the initial creation.
    if (changes["controller"] && !changes["controller"].firstChange && this.controller) {
      this.initVm();
    }
  }

  /**
   * The Done wrapper spans the panel but the button is only as wide as the
   * options, so commit only for a tap on the button itself, as vanilla and
   * React do. The listener stays on the wrapper because the button is
   * re-created and must carry none of its own.
   */
  onMultiDoneClick(event: Event, skipDisabled: boolean): void {
    if (skipDisabled) return;
    if (!(event.target as HTMLElement | null)?.closest("[data-aia-multi-done]")) return;
    this.controller.commitMultiSelect();
  }

  /**
   * Keep the core's "more below" arrow controller bound to whichever options
   * grid is currently rendered — the Angular analogue of React's
   * useScrollArrow. The controller owns the behaviour (measuring, visibility,
   * the page-scroll on click — see the core's scrollArrow.ts); this only hands
   * it the live elements after each view check, re-attaching when the grid
   * element is replaced and tearing down when there is no grid.
   */
  ngAfterViewChecked(): void {
    const done = findMultiSelectDone(this.host.nativeElement);
    if (done) {
      // Kept mounted, disabled, while the next step loads, so it fades out
      // with the options; armed (after a settle) once the panel is idle.
      // The dropdown root carries data-aia-loading while a request loads; keep Done disabled then.
      if (done.closest("[data-aia-loading]")) done.disabled = true;
      else if (done.disabled) {
        void done.offsetHeight;
        done.disabled = false;
      }
    }
    fitMultiSelectDone(this.host.nativeElement, done);
    const root = this.dropdownRootRef?.nativeElement;
    // The panel hugs its options (the core's panelHugWidth.ts), before the
    // viewport fit and the morph measure it.
    if (root) syncPanelHug(root);
    this.syncViewportFit();
    this.syncPanelMorph(root);
    const button = this.scrollArrowRef?.nativeElement;
    const grid = root ? queryLive<HTMLElement>(root, ".aia-grid[data-scroll]") : null;
    if (this.scrollArrowBinding && this.scrollArrowBinding.grid !== grid) {
      this.scrollArrowBinding.controller.destroy();
      this.scrollArrowBinding = null;
    }
    if (!root || !button || !grid) return;
    if (!this.scrollArrowBinding) {
      this.scrollArrowBinding = {
        grid,
        controller: attachScrollArrow({ dropdown: root, grid, button }),
      };
      return; // attach() runs the first update itself
    }
    this.scrollArrowBinding.controller.update();
  }

  ngOnDestroy(): void {
    if (this.morphRoot) destroyPanelMorph(this.morphRoot);
    this.morphRoot = null;
    this.teardownModeListener();
    this.releaseScroll?.();
    this.scrollArrowBinding?.controller.destroy();
    this.scrollArrowBinding = null;
    this.viewportFitBinding?.controller.destroy();
    this.viewportFitBinding = null;
  }

  private morphRoot: HTMLElement | null = null;

  /**
   * The open panel's height glide and question crossfade, shared with vanilla
   * and React (the core's panelMorph.ts). Keyed on the active pill's text, as
   * the other two packages key it. The crossfade's ghost is a node the core
   * appends to the root and removes itself; Angular's renderer never owns it.
   */
  private syncPanelMorph(root: HTMLElement | undefined): void {
    if (this.morphRoot && this.morphRoot !== root) destroyPanelMorph(this.morphRoot);
    this.morphRoot = root ?? null;
    if (!root) return;
    // The crossfade copy keeps the previous question's active pill; only the live panel counts.
    const pill = queryLive(root, "[data-aia-pill-active]");
    const key = pill?.textContent?.trim() || null;
    settlePanelMorph(root, key, {
      visible: root.classList.contains("magicx-aia-dropdown-visible"),
      anchorBottom: root.getAttribute("data-options-position") === "above",
    });
  }

  /**
   * Keep the open panel inside the visible viewport — above a phone's
   * keyboard — through the core's fit controller (see the core's
   * viewportFit.ts), which owns the measuring and the listeners. Re-measures
   * after each view check, re-attaching if the root element is replaced.
   */
  private syncViewportFit(): void {
    const root = this.dropdownRootRef?.nativeElement ?? null;
    if (this.viewportFitBinding && this.viewportFitBinding.root !== root) {
      this.viewportFitBinding.controller.destroy();
      this.viewportFitBinding = null;
    }
    if (!root) return;
    if (!this.viewportFitBinding) {
      this.viewportFitBinding = {
        root,
        // Outside the zone: its viewport and scroll listeners must not run
        // change detection on every scroll frame.
        controller: this.zone.runOutsideAngular(() =>
          attachViewportFit({
            dropdown: root,
            isOpen: () => root.classList.contains("magicx-aia-dropdown-visible"),
          }),
        ),
      };
      return; // attach() runs the first update itself
    }
    this.viewportFitBinding.controller.update();
  }

  /**
   * Resolve the `mode` input into `resolvedMode`. Unset → null (the dropdown
   * stays class-less and inherits from a `.magicx-aia` ancestor). `"auto"` reads
   * `prefers-color-scheme` and tracks it live via a media-query listener.
   */
  private applyMode(): void {
    this.teardownModeListener();
    if (this.mode === undefined) {
      this.resolvedMode = null;
      return;
    }
    if (this.mode === "light" || this.mode === "dark") {
      this.resolvedMode = this.mode;
      return;
    }
    // "auto"
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      this.resolvedMode = "light";
      return;
    }
    this.modeMql = window.matchMedia("(prefers-color-scheme: dark)");
    this.resolvedMode = this.modeMql.matches ? "dark" : "light";
    this.modeListener = () => {
      this.resolvedMode = this.modeMql?.matches ? "dark" : "light";
      this.cdr.markForCheck();
    };
    this.modeMql.addEventListener("change", this.modeListener);
  }

  private teardownModeListener(): void {
    if (this.modeMql && this.modeListener) {
      this.modeMql.removeEventListener("change", this.modeListener);
    }
    this.modeMql = undefined;
    this.modeListener = undefined;
  }

  /** Build the view-model stream from the current controller + showPills$. */
  private initVm(): void {
    this.vm$ = combineLatest([
      this.controller.dropdown$,
      this.showPills$,
      this.showSkipButton$,
      this.showOptionIcons$,
      this.showOptionImages$,
      this.showOptionCounts$,
      this.language$,
    ]).pipe(
      map(
        ([
          dd,
          showPills,
          showSkipButton,
          showOptionIcons,
          showOptionImages,
          showOptionCounts,
          language,
        ]) => {
          const activeSuggestion = dd.suggestions[0];
          const options = activeSuggestion?.options ?? [];
          const showsPills = showPills && (dd.pills.length > 0 || dd.isLoading);
          // The trailing "skip" button only makes sense next to a real,
          // skippable pill — never on the fallback skeleton bar, and never
          // during re-edit (the bar then shows an already answered param).
          // Deliberately NOT gated on showsPills: with pills rendered elsewhere
          // (pillPlacement "inline"/"hidden") the bar renders as a skip-only
          // row holding just the button. Hidden while the input is empty — the
          // footer hint doesn't advertise "→ to skip" until the user has typed,
          // so the pristine starting state stays free of the affordance too.
          const showsSkip =
            hasSkippablePill(dd.pills) && showSkipButton && !dd.isEditing && !dd.isInputEmpty;
          // Exactly one body renders. `options` above already holds the visible
          // month's cells when this is a date — the core swapped them in its
          // derive layer — so the two are the same list drawn two different
          // ways, and never both at once (two elements answering to the same
          // option id would break keyboard commit).
          //
          // A calendar is withheld while a request is in flight. The options
          // grid draws its cached options as skeleton rows for that window, but
          // a month of day cells has no skeleton form worth drawing — and a live
          // calendar over a loading pill bar invites an answer against
          // suggestions the response is about to replace. The fallback bars
          // stand in until it lands.
          const isDate = isCalendarFormat(dd.formatType ?? "options") && dd.dateView != null;
          const showsOptions = options.length > 0 && !isDate;
          const showsDateGrid = options.length > 0 && isDate && !dd.isLoading;
          // The time wheel and the location field are withheld while a request is
          // in flight, for the calendar's reasons above. Their pills have no
          // options by design, so it is the format — not the option count — that
          // says they show.
          const showsTimeWheel = dd.formatType === "time" && dd.timeView != null && !dd.isLoading;
          const showsLocationField =
            dd.formatType === "location" && dd.locationView != null && !dd.isLoading;
          const showsFallbackSkeleton =
            dd.isLoading &&
            !showsOptions &&
            !showsDateGrid &&
            !showsTimeWheel &&
            !showsLocationField;
          // Either half is enough to keep the panel up: products render with no
          // suggestions, suggestions render with no products.
          const isVisible =
            dd.isOpen &&
            (showsOptions ||
              showsDateGrid ||
              showsTimeWheel ||
              showsLocationField ||
              showsPills ||
              dd.isLoading ||
              dd.products.length > 0);

          // While closing, reuse the last visible content so the populated
          // dropdown fades out as one. Otherwise the pills/options vanish the
          // instant the state empties (e.g. skipping the last pill with →),
          // leaving the always-present footer alone for a flash of a footer-only
          // "no options" box mid-fade. Only `isVisible` tracks live state to
          // drive the opacity transition.
          if (!isVisible && this.lastVisibleContent) {
            return { ...this.lastVisibleContent, widgetFocused: false, isVisible: false };
          }

          const optionHighlighted =
            dd.activeIndex >= 0 && Boolean(options[dd.activeIndex]?.is_tappable);
          const strings = uiStringsFor(language);
          const pills = labelTraditionalAutocomplete(dd.pills, strings.keepTyping);
          const { key: footerKey, hint: footerHint } = getFooterHint(
            optionHighlighted,
            dd.isInputEmpty,
            strings,
          );
          const content: DropdownContent = {
            pills,
            options,
            activeIndex: dd.activeIndex,
            isActivePillSelected: dd.isActivePillSelected,
            isLoading: dd.isLoading,
            skeletonExiting: Boolean(dd.skeletonExiting),
            showsPills,
            showsSkip,
            skipDisabled: dd.isLoading || Boolean(dd.inSelectionAnimation),
            activePillLabel: pills[0]?.text ?? "",
            showsOptions,
            showsDateGrid,
            dateView: dd.dateView ?? null,
            dateSelection: {
              selectedIso: dd.selectedDateIso ?? null,
              selectedRange: dd.selectedDateRange ?? null,
              rangeStart: dd.dateRangeStart ?? null,
              floor: dateFloorFor(dd.formatType, dd.dateRangeStart),
              references: dd.dateReferences ?? [],
            },
            showsTimeWheel,
            timeView: dd.timeView ?? null,
            multiSelectView: dd.multiSelectView ?? null,
            showsLocationField,
            locationView: dd.locationView ?? null,
            widgetFocused: Boolean(dd.isFocused),
            isReediting: Boolean(dd.isReediting),
            showsFallbackSkeleton,
            products: dd.products,
            hasProductAddToCart: Boolean(dd.hasProductAddToCart),
            busyProductId: dd.busyProductId ?? null,
            groupKey: activeSuggestion
              ? `${activeSuggestion.parameter} ${activeSuggestion.text}`
              : "",
            footerKey,
            footerHint,
            strings,
            optionsPosition: dd.optionsPosition,
            showOptionIcons,
            showOptionImages,
            showOptionCounts,
          };
          if (isVisible) this.lastVisibleContent = content;
          return { ...content, isVisible };
        },
      ),
    );
  }

  trackByWidth = (_: number, w: number): number => w;

  onPillClick(index: number): void {
    this.controller.setActivePill(index);
  }

  onSkip(): void {
    this.controller.skipActivePill();
  }

  onSelect(option: SuggestionOption): void {
    this.controller.selectOption(option);
  }

  onCommitSelect(option: SuggestionOption): void {
    this.controller.selectOption(option, { commit: true });
  }

  onPreviousMonth(): void {
    this.controller.showPreviousMonth();
  }

  onNextMonth(): void {
    this.controller.showNextMonth();
  }

  onTimeChange(minutes: number): void {
    this.controller.setTime(minutes);
  }

  onTimeCommit(): void {
    this.controller.commitTime();
  }

  onLocationQuery(query: string): void {
    this.controller.setLocationQuery(query);
  }

  onLocationMove(delta: number): void {
    this.controller.moveLocationHighlight(delta);
  }

  onLocationAnswer(index: number | undefined): void {
    this.controller.commitLocation(index);
  }

  /** The field taking focus blurs the input, which must not close the panel it lives in. */
  onLocationFocusChange(focused: boolean): void {
    this.controller.setLocationFieldFocused(focused);
  }

  onHighlight(index: number): void {
    this.controller.setActiveDropdownIndex(index);
  }

  // A hover highlight ends with the hover — see the core's `clearHighlight`.
  onUnhighlight(index: number): void {
    this.controller.clearHighlight(index);
  }

  onProductSelect(product: Product): void {
    this.controller.selectProduct(product);
  }

  /**
   * The strip's cart buttons. A stable arrow reading the current controller,
   * so the strip's input doesn't change on every pass.
   */
  readonly addProductToCart = (product: Product): Promise<void> =>
    this.controller.addProductToCart(product);

  /**
   * A card taking focus blurs the editor, which would otherwise close the
   * panel out from under the card the user just tabbed to.
   */
  onProductFocusChange(focused: boolean): void {
    this.controller.setFocused(focused);
  }

  preventBlur(event: Event): void {
    // Prevent the editor from losing focus when interacting with the dropdown.
    event.preventDefault();
  }
}
