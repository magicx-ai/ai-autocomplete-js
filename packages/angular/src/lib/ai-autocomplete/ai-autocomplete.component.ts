import { CommonModule, isPlatformBrowser } from "@angular/common";
import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  type ElementRef,
  EventEmitter,
  forwardRef,
  Input,
  inject,
  NgZone,
  type OnChanges,
  type OnDestroy,
  type OnInit,
  Output,
  PLATFORM_ID,
  type SimpleChanges,
  type TemplateRef,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import {
  type APIConfig,
  type AppearanceMode,
  type AutocompleteResult,
  buildSubmitResult,
  type CompletedParamState,
  type CoreOptions,
  type CurrencyOptions,
  extractPlainText,
  focusEditorFromTap,
  HANDOFF_NOT_HANDLED,
  ModeController,
  type OptionOverrides,
  type Product,
  type ProductImageFallback,
  type ProductsConfig,
  type ProductsLayout,
  setCursorOffset,
  uiStringsFor,
  watchEditorHeight,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteDropdownComponent } from "../ai-autocomplete-dropdown/ai-autocomplete-dropdown.component";
import { AIAutocompleteController } from "../controller/ai-autocomplete.controller";
import { AIAutocompleteEditorHostDirective } from "../internal/editor-host/editor-host.directive";
import { PillListComponent } from "../internal/pill-list/pill-list.component";
import { SubmitButtonComponent } from "../internal/submit-button/submit-button.component";

/**
 * Tier 1 component — `<ai-autocomplete>`. The Angular equivalent of React's
 * `<AIAutocomplete />`. Owns the contentEditable editor, inline pills, mode
 * controller, submit button slot, and an embedded
 * {@link AIAutocompleteController} that drives the dropdown.
 *
 * @public
 */
@Component({
  selector: "ai-autocomplete",
  standalone: true,
  imports: [
    CommonModule,
    AIAutocompleteDropdownComponent,
    AIAutocompleteEditorHostDirective,
    PillListComponent,
    SubmitButtonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./ai-autocomplete.component.html",
  styleUrls: ["./ai-autocomplete.component.css"],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      useExisting: forwardRef(() => AIAutocompleteComponent),
      multi: true,
    },
  ],
})
export class AIAutocompleteComponent
  implements OnInit, AfterViewInit, OnChanges, OnDestroy, ControlValueAccessor
{
  // === Inputs (mirrors React's AIAutocompleteProps) ===

  @Input() apiConfig?: APIConfig;
  /**
   * Optional user context. Include whatever you know about the user — a
   * profile, preferences, workspace, anything — to personalize suggested
   * parameters and options to them. Bind a stable reference; the same swap
   * rule that applies to `apiConfig` applies here.
   */
  @Input() additionalContext?: Record<string, unknown>;
  /**
   * BCP 47 language tag (e.g. `"es"`), sent with every suggestion request.
   * Default: the browser language (`navigator.language`), else `"en-US"`.
   */
  @Input() language?: string;
  /** Sends currency context with suggestions when the code and a finite positive rate are set. */
  @Input() currency?: CurrencyOptions;
  /**
   * Your product id. When set, what the dropdown offers before anything is
   * typed is read from a cacheable URL for your product, with no credential,
   * instead of a suggestion request; it falls back to a suggestion request
   * when it cannot be read.
   */
  @Input() productId?: string;
  /**
   * Stable id for this visitor, kept by the host across page loads. Rides on
   * telemetry events so searches can be joined to what the visitor does
   * afterwards. Must be a UUID v4; omit to send none. A function is called
   * only once the server has funnel telemetry on.
   */
  @Input() visitorId?: string | (() => string | undefined);
  /**
   * Whether the visitor allowed analytics: `true`, `false`, or a function
   * returning either, or `undefined` while they have not answered. Once
   * allowed, and while the feature is enabled for your account, a site that
   * passes no `visitorId` gets one kept in the first-party cookie `aia_vid`
   * (a UUID v4, one year, renewed on use). Declined, that cookie is removed.
   * Omit it and the SDK never touches the cookie. Ignored when `visitorId` is
   * passed.
   */
  @Input() analyticsConsent?: boolean | (() => boolean | undefined);
  @Input() optionOverrides?: OptionOverrides;
  @Input() maskCompletedText = false;
  @Input() columns?: number;
  /** Where unfilled pills render. Default: "dropdown". */
  @Input() pillPlacement: "inline" | "dropdown" | "hidden" = "dropdown";
  /** Color mode. "auto" follows prefers-color-scheme. Default: "auto". */
  @Input() mode: AppearanceMode = "auto";
  @Input() optionsPosition: "above" | "below" = "below";
  @Input() animations = true;
  /**
   * The options box's look and motion. Default `"floating"`: no stroke, sized
   * to the text, and it dissolves in where it sits and glides between
   * questions. `"classic"` brings back the earlier stroke, size and motion:
   * it unfolds out of the input with a stroke, at full size. The new header
   * layout stays.
   */
  @Input() optionsStyle: "floating" | "classic" = "floating";
  @Input() dropdownTrigger?: "auto" | "manual" | "hidden";
  @Input() closeDropdownOnBlur?: boolean;
  /** Whether a pick puts focus in the input. Default `"auto"`: on a desktop, not on a touch device. */
  @Input() focusInputOnSelect?: "auto" | "always" | "never";
  /** `false` requests and shows nothing while the input is empty; typed text works as usual. Default: true. */
  @Input() startingState?: boolean;
  @Input() prependPlaceholder?: boolean;
  @Input() showNonTappableOptions?: boolean;
  /**
   * When true, a plain question of two or more options past the starting
   * state leads with an All option; picking it skips the question. Default false.
   */
  @Input() allOption?: boolean;
  /**
   * When true (default), a location parameter without options searches the
   * server's location search as the user types in its field. Set to false to
   * take typed text only.
   */
  @Input() locationSearch?: boolean;
  /**
   * When true (default), the dropdown's pill bar ends in a small "skip" button
   * that dismisses the active pill — same action as pressing → at the end of
   * the input. Set to false to hide it. When pills render elsewhere
   * (`pillPlacement: "inline"` / `"hidden"`) the bar renders as a skip-only
   * row holding just the button. Hidden while the input is empty — it appears
   * alongside the footer's "→ to skip" hint once the user has typed.
   */
  @Input() showSkipButton = true;
  /** When true (default), an option that carries an `icon_svg` draws its icon before its text in the dropdown. Set to false to render option rows as text only. */
  @Input() showOptionIcons = true;
  /** When true (default), an option that carries an `image_url` draws it as a square thumbnail before its text in the dropdown (in place of its `icon_svg`). Set to false to render option rows without pictures. */
  @Input() showOptionImages = true;
  /** When true (default), an option that carries an `item_count` shows it as a muted label at the row's trailing edge ("12 items"). Set to false to hide the counts. */
  @Input() showOptionCounts = true;
  /**
   * How the product strip lays its cards out. `"row"` (the default) is a
   * horizontally scrolling shelf of cards. `"list"` stacks the same cards as
   * full-width rows — thumbnail on the left, title, vendor and price on the
   * right — for results that read as a list (courses, listings, documents)
   * rather than products on a shelf; the column scrolls vertically inside
   * `--aia-product-list-max-height`.
   */
  @Input() productsLayout: ProductsLayout = "row";
  /** Missing/failed image fallback. Style initials with `[data-aia-product-initial]`. */
  @Input() productImageFallback: ProductImageFallback = "image";
  /** When true (default), product cards draw the product's `vendor` as a line above the title. Set to false when your product titles already name the brand, so a card does not show it twice. */
  @Input() showProductVendor = true;
  /** When true (default), a completed chip in the input draws the icon of the option that answered it. Set to false to render chips as text only. */
  @Input() showChipIcons = true;
  /** When true (default), a completed chip in the input draws the picture (`image_url`) of the option that answered it, in place of its icon. Set to false to render chips without pictures. */
  @Input() showChipImages = true;
  /** When true, every chip in the input (completed, or identified by the server in typed text) ends in a small, faint "×" that removes the chip in one tap (the same result as Backspace at the chip's trailing edge). Default: false. */
  @Input() showChipRemove = false;
  /** Focus the editor on mount. Default: true. */
  @Input() autoFocus = true;
  /** Controlled-mode text value. */
  @Input() value?: string;
  /** Controlled-mode completed params. */
  @Input() completedParams?: CompletedParamState[];
  /**
   * When true (default), the dropdown renders a horizontal row of product
   * cards below the options grid whenever it has products to show: by default
   * the items the `/suggest` response reports as matching the query, or the
   * results of a custom `products` search. Set to false to render no strip
   * and run no custom search.
   */
  @Input() showProducts = true;
  /**
   * When true (default), a submit and a product card tap show that they took
   * while the page they open loads: the submit controls and the tapped card
   * show a spinner, and a repeat of the same tap is ignored until it is over
   * (a promise the handler returned settles, the input changes, the shopper
   * presses or types somewhere else, the page is shown again from the
   * back/forward cache, or 8 seconds pass). Set to false to turn
   * all of it off: nothing is marked, and every press emits.
   */
  @Input() submitProgress = true;
  /**
   * When true, a submit (Enter, the submit button) whose `custom_fields` do
   * not answer the submitted query first gets the full answer for it, then
   * emits `submitted` with that answer's `custom_fields`. The submit shows as
   * in progress while it waits, a second submit is ignored, and typing,
   * tapping or pressing elsewhere cancels it without emitting. After
   * `submitAnswerTimeoutMs`, or when the request fails, `submitted` emits
   * once with no `custom_fields` key: treat a missing block as "no filters
   * known". Default: false, where `submitted` emits at once and a block that
   * does not answer the query is marked `custom_fields_stale: true`.
   */
  @Input() awaitAnswerOnSubmit = false;
  /** The longest a submit waits for its answer, in milliseconds. Default: 2500. */
  @Input() submitAnswerTimeoutMs?: number;
  /**
   * Custom source for the product strip. Omit it and the strip shows the
   * items the `/suggest` response itself reports as matching the query, with
   * no extra request. Set it and the dropdown is fed by your own search
   * endpoint on the SDK's existing fetch cadence instead; the server's items
   * are then not rendered.
   *
   * Bind a stable reference (a component field, not an inline object literal):
   * a new object on each change-detection pass reads as a swapped integration
   * and clears the current cards — the same rule that already applies to
   * `apiConfig` and `optionOverrides`.
   */
  @Input() products?: ProductsConfig;
  @Input() mapProducts?: CoreOptions["mapProducts"];
  /**
   * Adds a product to the cart from its card. When set, every card that isn't
   * sold out (`available: false`) shows an add-to-cart button in the bottom
   * right corner of its image; when unset, no card has one. Pressing the button
   * calls this, not `productSelect`, and the panel stays open. The SDK never
   * touches a cart itself.
   *
   * An input rather than an output because its result matters: return a
   * promise to have the button show progress. It carries
   * `data-aia-cart-state="adding"` until the promise settles, then `"added"`
   * if it resolved. `"added"` stays until the card's product changes; pressing
   * again adds another unit (adding → added again). A rejection puts the
   * button back at rest.
   */
  @Input() onProductAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Custom submit button. Pass a `<ng-template>` to replace the default arrow
   * button. Pass `null` to render no button. Default (`undefined`) renders
   * the built-in arrow.
   */
  @Input() submitButton?: TemplateRef<unknown> | null;
  /**
   * When true (default), the editor is cleared and a new session starts after
   * `submitted` emits — on Enter and on the submit button. Set to false to
   * leave the query in place: when the handler navigates away, a cleared field
   * flashes empty until the next page paints. Call `reset()` yourself when you
   * want a fresh session.
   */
  @Input() resetOnSubmit = true;

  // === Outputs ===

  /** Called on Enter or submit-button click. */
  @Output() readonly submitted = new EventEmitter<AutocompleteResult>();
  /**
   * Fires after every successful suggestion round-trip with the structured
   * query as the SDK now understands it — the same `AutocompleteResult` shape
   * `submitted` carries, so you can mirror the query as it is built (a live
   * preview, a draft, analytics) without waiting for submit. Fires once per
   * applied response, including the initial request on init (an empty
   * result); never for a failed, aborted or superseded request.
   */
  @Output() readonly resultChange = new EventEmitter<AutocompleteResult>();
  @Output() readonly errored = new EventEmitter<Error>();
  @Output() readonly valueChange = new EventEmitter<string>();
  @Output() readonly completedParamsChange = new EventEmitter<CompletedParamState[]>();
  @Output() readonly focused = new EventEmitter<void>();
  @Output() readonly blurred = new EventEmitter<void>();
  /**
   * Emitted when the user activates a product card. The SDK does not
   * navigate — you decide what a selection means. Modifier / middle clicks are
   * left to the browser (cmd-click still opens a tab) and don't emit.
   */
  @Output() readonly productSelect = new EventEmitter<Product>();

  // === View refs ===

  @ViewChild("container", { static: true }) containerRef!: ElementRef<HTMLDivElement>;
  @ViewChild("editor", { static: false }) editorRef?: ElementRef<HTMLDivElement>;
  @ViewChild("pillContainer") pillContainerRef?: ElementRef<HTMLSpanElement>;
  @ViewChild("editorArea", { static: true }) editorAreaRef!: ElementRef<HTMLDivElement>;
  private stopEditorHeight?: () => void;

  // === Public state for the template ===

  controller!: AIAutocompleteController;
  /**
   * Concrete light/dark value bound to `[attr.data-mode]`. Seeded in ngOnInit
   * so the attribute is present during SSR (where ModeController, gated behind
   * isPlatformBrowser in ngAfterViewInit, never runs). On the browser the
   * ModeController's resolve callback keeps this in sync — so its runtime
   * prefers-color-scheme updates and this binding always agree (no clobber).
   */
  resolvedMode: "light" | "dark" = "dark";

  // === Internal ===

  private modeController?: ModeController;
  private resizeObserver?: ResizeObserver;
  private onChangeFn: (value: string) => void = noop;
  private onTouchedFn: () => void = noop;
  // Holds a value written by Reactive Forms before ngOnInit ran. Reactive
  // Forms can call writeValue() during dynamic form construction (e.g. when
  // a FormControl already holds a value at the moment the directive is
  // created). We stash the value here and flush it in ngOnInit *after*
  // the controller exists — otherwise the editor renders empty even though
  // the form had a value. `undefined` means "no pending write".
  private pendingWriteValue: string | undefined;

  // §16.9: prefer `inject()` over constructor-parameter DI for components.
  private readonly platformId = inject(PLATFORM_ID);
  private readonly zone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    // Seed before the browser guard so SSR renders a concrete data-mode.
    this.resolvedMode = resolveInitialMode(this.mode);
    if (!isPlatformBrowser(this.platformId)) return;

    this.controller = new AIAutocompleteController({
      apiConfig: this.apiConfig,
      additionalContext: this.additionalContext,
      language: this.language,
      currency: this.currency,
      productId: this.productId,
      visitorId: this.visitorId,
      analyticsConsent: this.analyticsConsent,
      optionOverrides: this.optionOverrides,
      maskCompletedText: this.maskCompletedText,
      columns: this.columns,
      dropdownTrigger: this.dropdownTrigger,
      optionsPosition: this.optionsPosition,
      closeDropdownOnBlur: this.closeDropdownOnBlur,
      focusInputOnSelect: this.focusInputOnSelect,
      startingState: this.startingState,
      prependPlaceholder: this.prependPlaceholder,
      showNonTappableOptions: this.showNonTappableOptions,
      allOption: this.allOption,
      locationSearch: this.locationSearch,
      showProducts: this.showProducts,
      submitProgress: this.submitProgress,
      awaitAnswerOnSubmit: this.awaitAnswerOnSubmit,
      submitAnswerTimeoutMs: this.submitAnswerTimeoutMs,
      source: "full-sdk",
      products: this.products,
      mapProducts: this.mapProducts,
      value: this.value,
      completedParams: this.completedParams,
      onSubmit: (result) => this.handleSubmit(result),
      onResult: (result) => this.resultChange.emit(result),
      onError: (error) => this.errored.emit(error),
      onChange: (text) => {
        this.valueChange.emit(text);
        this.onChangeFn(text);
      },
      onParamsChange: (params) => this.completedParamsChange.emit(params),
      onFocus: () => this.focused.emit(),
      // Registered whatever is bound to the output, so say when nothing is:
      // a tap that opens nothing must not be marked in progress.
      onProductSelect: (product) =>
        this.productSelect.observed
          ? this.productSelect.emit(product)
          : (HANDOFF_NOT_HANDLED as unknown as undefined),
      onProductAddToCart: this.onProductAddToCart,
      onBlur: () => {
        this.blurred.emit();
        this.onTouchedFn();
      },
      setCursor: (offset) => {
        const editor = this.editorRef?.nativeElement;
        if (!editor) return;
        editor.focus();
        setCursorOffset(editor, offset);
      },
    });

    if (this.pendingWriteValue !== undefined) {
      this.controller.setValue(this.pendingWriteValue);
      this.pendingWriteValue = undefined;
    }
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // ModeController writes `data-mode` to the element it's given. The CSS
    // selectors are scoped to `.magicx-aia[data-mode="..."]` — which lives on
    // the inner `<div class="magicx-aia magicx-aia-container" #container>`,
    // NOT the host `<ai-autocomplete>` element. The resolve callback mirrors
    // the value into `resolvedMode` so the `[attr.data-mode]` binding stays in
    // lockstep with ModeController — the binding handles SSR, ModeController
    // handles runtime prefers-color-scheme switches, and because they always
    // agree neither clobbers the other.
    this.modeController = new ModeController(
      this.containerRef.nativeElement,
      this.mode,
      (resolved) => {
        this.resolvedMode = resolved;
        this.cdr.markForCheck();
      },
    );

    // A new line opens smoothly instead of popping in (see watchEditorHeight).
    this.zone.runOutsideAngular(() => {
      this.stopEditorHeight = watchEditorHeight(this.editorAreaRef.nativeElement);
    });

    // Pill-wrap detection — when the pill list wraps below the editor's last
    // line, drop its 8px left margin via a data attribute the CSS keys off.
    // Mirrors the React component's useLayoutEffect.
    if (typeof ResizeObserver !== "undefined") {
      this.zone.runOutsideAngular(() => {
        this.resizeObserver = new ResizeObserver(() => this.measurePillWrap());
        const editor = this.editorRef?.nativeElement;
        if (editor) this.resizeObserver.observe(editor);
      });
      this.measurePillWrap();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.controller) return;
    // `SimpleChanges` is `{ [key: string]: SimpleChange }`, so per
    // `noPropertyAccessFromIndexSignature` each key lookup uses bracket
    // notation — this keeps the strictness contract that the rest of the
    // workspace enforces.
    // Controlled-mode propagation
    if (changes["value"] && this.value !== undefined) {
      this.controller.setValue(this.value);
    }
    if (changes["completedParams"] && this.completedParams !== undefined) {
      this.controller.setCompletedParams(this.completedParams);
    }
    // Reactive options
    if (
      changes["apiConfig"] ||
      changes["additionalContext"] ||
      changes["language"] ||
      changes["currency"] ||
      changes["productId"] ||
      changes["visitorId"] ||
      changes["analyticsConsent"] ||
      changes["optionOverrides"] ||
      changes["dropdownTrigger"] ||
      changes["optionsPosition"] ||
      changes["closeDropdownOnBlur"] ||
      changes["focusInputOnSelect"] ||
      changes["startingState"] ||
      changes["prependPlaceholder"] ||
      changes["showNonTappableOptions"] ||
      changes["allOption"] ||
      changes["locationSearch"] ||
      changes["showProducts"] ||
      changes["submitProgress"] ||
      changes["awaitAnswerOnSubmit"] ||
      changes["submitAnswerTimeoutMs"] ||
      changes["products"] ||
      changes["mapProducts"]
    ) {
      this.controller.update({
        apiConfig: this.apiConfig,
        additionalContext: this.additionalContext,
        language: this.language,
        currency: this.currency,
        productId: this.productId,
        visitorId: this.visitorId,
        analyticsConsent: this.analyticsConsent,
        optionOverrides: this.optionOverrides,
        dropdownTrigger: this.dropdownTrigger,
        optionsPosition: this.optionsPosition,
        closeDropdownOnBlur: this.closeDropdownOnBlur,
        focusInputOnSelect: this.focusInputOnSelect,
        startingState: this.startingState,
        prependPlaceholder: this.prependPlaceholder,
        showNonTappableOptions: this.showNonTappableOptions,
        allOption: this.allOption,
        locationSearch: this.locationSearch,
        showProducts: this.showProducts,
        submitProgress: this.submitProgress,
        awaitAnswerOnSubmit: this.awaitAnswerOnSubmit,
        submitAnswerTimeoutMs: this.submitAnswerTimeoutMs,
        // Same reference on an unrelated change is a no-op in the core; only a
        // genuinely swapped (or removed) integration clears the strip.
        products: this.products,
        mapProducts: this.mapProducts,
      });
    }
    if (changes["onProductAddToCart"]) {
      this.controller.update({ onProductAddToCart: this.onProductAddToCart });
    }
    if (changes["mode"]) {
      // Keep the binding correct even when ModeController doesn't exist yet
      // (SSR / pre-ngAfterViewInit). On the browser, setMode triggers the
      // resolve callback which sets the same value.
      this.resolvedMode = resolveInitialMode(this.mode);
      this.modeController?.setMode(this.mode);
    }
  }

  ngOnDestroy(): void {
    this.stopEditorHeight?.();
    this.resizeObserver?.disconnect();
    this.modeController?.destroy();
    this.controller?.destroy();
  }

  // === Imperative API (exposed on the component instance via @ViewChild) ===

  /** Programmatically focus the editor. */
  focus(): void {
    this.editorRef?.nativeElement.focus();
  }

  /** Programmatically blur the editor. */
  blur(): void {
    this.editorRef?.nativeElement.blur();
  }

  /**
   * Runs mapProducts synchronously on the shown items again without a request.
   * Keeps the same cards while updating their content.
   * Does nothing without mapProducts or with a custom products integration.
   */
  refreshProducts(): void {
    this.controller?.refreshProducts();
  }

  /** Clear all state, rotate session, and re-fetch. */
  reset(): void {
    this.controller?.reset();
  }

  /**
   * Ends whatever is in progress, a submit or a product selection, at once:
   * call it when the work your `(submitted)` / `(productSelect)` handler
   * started is done and the shopper is still on the page. An output cannot
   * return a promise, so this is how a handler says it is finished.
   */
  endSubmitProgress(): void {
    this.controller?.endSubmitProgress();
  }

  /** The search in progress, or `undefined` until the feature is enabled for your account. */
  getSearchId(): string | undefined {
    return this.controller?.getSearchId();
  }

  /** The visitor id the events carry right now, or `undefined` while there is none. */
  getVisitorId(): string | undefined {
    return this.controller?.getVisitorId();
  }

  /** Reads `analyticsConsent` again now, after the visitor changes their choice. */
  refreshAnalyticsConsent(): void {
    this.controller?.refreshAnalyticsConsent();
  }

  /**
   * Skip the active pill — same action as the dropdown's skip button / →.
   * Lets a consumer who hides the built-in button (`showSkipButton=false`)
   * drive skipping from their own UI.
   */
  skipActivePill(): void {
    this.controller?.skipActivePill();
  }

  /** Switch color mode at runtime. */
  setMode(mode: AppearanceMode): void {
    this.mode = mode;
    this.resolvedMode = resolveInitialMode(mode);
    this.modeController?.setMode(mode);
    this.cdr.markForCheck();
  }

  // === Template helpers ===

  /**
   * 'default' → render the built-in arrow button.
   * 'custom'  → project the consumer-supplied TemplateRef.
   * 'hidden'  → no button.
   */
  get submitButtonState(): "default" | "custom" | "hidden" {
    if (this.submitButton === null) return "hidden";
    if (this.submitButton === undefined) return "default";
    return "custom";
  }

  /** Narrowed accessor for *ngTemplateOutlet — never undefined. */
  /** The default submit button's name, in the widget language. */
  get submitLabel(): string {
    return uiStringsFor(this.language).submit;
  }

  get customSubmitTemplate(): TemplateRef<unknown> | null {
    return this.submitButton ?? null;
  }

  get showInlinePills(): boolean {
    return this.pillPlacement === "inline";
  }

  get showDropdownPills(): boolean {
    return this.pillPlacement === "dropdown";
  }

  /**
   * `true` when there's something to submit — driven by current segments
   * and completed params. Read off the live editor via the controller state.
   */
  canSubmit(state: { segments: { length: number }; completedParams: { length: number } }): boolean {
    return state.segments.length > 0 || state.completedParams.length > 0;
  }

  onWrapperClick(event: MouseEvent): void {
    // Clicking a pill should activate it without stealing focus elsewhere.
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-aia-pill]")) return;
    // Tapping a location chip re-opens the location field, which takes focus
    // during the tap; the click that ends the tap must not take it back.
    if (document.activeElement?.closest("[data-aia-location]")) return;
    const editor = this.editorRef?.nativeElement;
    if (editor) focusEditorFromTap(editor);
  }

  onSubmitButtonClick(event: MouseEvent): void {
    event.stopPropagation();
    this.handleSubmitFromUserAction();
  }

  onSubmitSlotClick(event: MouseEvent): void {
    event.stopPropagation();
    this.handleSubmitFromUserAction();
  }

  onSelectPill(index: number): void {
    this.controller.setActivePill(index);
  }

  // === ControlValueAccessor ===

  writeValue(value: string | null): void {
    const next = value ?? "";
    if (!this.controller) {
      // Reactive Forms can call writeValue() before ngOnInit creates the
      // controller (dynamic form construction, or a FormControl that already
      // had a value at directive-creation time). Buffer the value; ngOnInit
      // flushes it as soon as the controller exists.
      this.pendingWriteValue = next;
      return;
    }
    this.controller.setValue(next);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChangeFn = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(_disabled: boolean): void {
    // The contentEditable host doesn't have a native disabled attribute. For
    // v0.1 we accept the call so Angular's forms layer doesn't throw, but
    // the editor stays interactive. A future enhancement can toggle
    // contentEditable + ARIA disabled here.
  }

  // === Submit flow ===

  /**
   * Called by the controller's onSubmit callback (which fires from the
   * keyboard controller on Enter). Reads the live editor text — same trick
   * the React component uses — so the emitted query reflects whatever's in
   * the DOM right now, not a possibly-stale state snapshot.
   */
  // `answered` is the core's own result for the submit: its catalog report
  // answers the query, or is left out or marked, where the report in state is
  // the last response's and may be an earlier query's.
  // `fromButton`: the SDK records an Enter submit itself before it calls back
  // here; a click on our own button never passes through it.
  private handleSubmit(answered: AutocompleteResult, fromButton = false): void {
    const editor = this.editorRef?.nativeElement;
    if (!editor) return;
    const text = extractPlainText(editor);
    const state = this.controller.getState();
    const params = this.completedParams ?? state.completedParams;
    const result = buildSubmitResult(text, params, state.skippedParams, {
      identifiedParams: state.identifiedParams,
      isReady: state.isReady,
      customFields: answered.custom_fields ?? null,
      customFieldsStale: answered.custom_fields_stale === true,
    });
    if (fromButton) this.controller.recordSubmit(result);
    this.submitted.emit(result);
    // The core marks Enter's submit in progress itself; the button's is
    // marked here (a no-op when the handler already did, with its own
    // promise). Not when the reset below follows: nothing would show, so
    // nothing is written only to be taken back.
    if (fromButton && !this.resetOnSubmit) this.controller.holdSubmit();
    if (this.resetOnSubmit) this.controller.reset();
  }

  private handleSubmitFromUserAction(): void {
    const state = this.controller.getState();
    if (!this.canSubmit(state)) return;
    // A submit already in progress: this press is the same submit again.
    // (The core ignores a second Enter itself.)
    if (state.isSubmitting) return;
    if (this.awaitAnswerOnSubmit) {
      // The core calls back for Enter once the answer to the submit arrived;
      // the button waits for it here. Null: the shopper changed the input
      // while it waited.
      void this.controller.awaitSubmitResult().then((answered) => {
        if (answered) this.handleSubmit(answered, true);
      });
      return;
    }
    this.controller.prepareSubmit();
    // Use the same handler for button clicks and Enter.
    this.handleSubmit(this.controller.getResult(), true);
  }

  private measurePillWrap(): void {
    const container = this.pillContainerRef?.nativeElement;
    const editor = this.editorRef?.nativeElement;
    if (!container || !editor) return;
    const inner = container.firstElementChild as HTMLElement | null;
    if (!inner) return;
    // Wrap detection: the pill row's top vs the editor's bottom. When the
    // pills sit on (or above) the editor's last line they're NOT wrapped —
    // keep the 8px margin so they don't butt against typed text or the
    // placeholder. This handles the empty-editor + placeholder case
    // naturally: the placeholder still occupies the editor's line box.
    const cRect = inner.getBoundingClientRect();
    const eRect = editor.getBoundingClientRect();
    const wrapped = cRect.top >= eRect.bottom - 2;
    this.zone.run(() => {
      if (wrapped) container.setAttribute("data-aia-pill-wrapped", "");
      else container.removeAttribute("data-aia-pill-wrapped");
    });
  }
}

function noop(): void {
  // Default no-op for CVA callbacks.
}

/**
 * Resolve a concrete light/dark value from the configured mode. Used to seed
 * the `data-mode` attribute synchronously (including during SSR, where
 * ModeController never runs). On the server `window` is undefined → defaults
 * to "dark" (matches the vanilla/React behavior).
 */
function resolveInitialMode(mode: AppearanceMode): "light" | "dark" {
  if (mode !== "auto") return mode;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
