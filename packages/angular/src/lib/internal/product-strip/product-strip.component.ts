import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  type ElementRef,
  EventEmitter,
  Input,
  inject,
  type OnChanges,
  type OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  attachProductRowWheel,
  type Product,
  type ProductImageFallback,
  type ProductsLayout,
  productImageSources,
  productInitial,
  productPhotoFill,
  type UIStrings,
  uiStringsFor,
} from "@magicx-eng/ai-autocomplete-vanilla";

type CartState = "adding" | "added";

/**
 * What makes a card's product "the same" for its cart button: every field
 * vanilla's `cardKey` rebuilds the card on. A price-only change keeps it.
 */
function cartIdentity(product: Product): string {
  return [product.id, product.title, product.url, product.imageUrl, product.vendor]
    .map((field) => field ?? "")
    .join("\0");
}

/**
 * Internal product strip rendered below the dropdown's options grid. Mirrors
 * `packages/react/src/components/ProductStrip.tsx` and the vanilla core's
 * `renderProductStrip`, so all three packages emit the same structure and
 * theme identically.
 *
 * Two layout notes carried over from the vanilla implementation:
 *
 * - The dropdown paints a background but never sets `color`, so anything here
 *   relying on `color: inherit` would pick up the *host page's* text colour —
 *   black text on a dark panel. Every text node resolves its colour through
 *   the same `--aia-option-*` chain the options use.
 * - The options grid carries a negative bottom margin so the footer rides up
 *   over its reserved band, and whatever follows the grid inherits that pull.
 *   The dropdown root is marked `data-aia-has-products` and the appearance
 *   layer zeroes the band at its source rather than the strip cancelling it
 *   from here.
 *
 * @internal
 */
@Component({
  selector: "aia-product-strip",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: "./product-strip.component.html",
  styleUrls: ["./product-strip.component.css"],
})
export class ProductStripComponent implements OnDestroy, OnChanges {
  @Input() products: Product[] = [];
  /** Scopes the section label's id to the owning listbox. */
  @Input() listboxId = "";
  /**
   * False while the panel is fading out. The closed dropdown keeps rendering
   * its last content for the fade, and focusable cards inside it would still
   * answer Tab.
   */
  @Input() focusable = true;
  /** How the cards lay out — a scrolling row, or stacked as full-width rows. Default: "row". */
  @Input() layout: ProductsLayout = "row";
  @Input() imageFallback: ProductImageFallback = "image";
  /** Whether the cards draw the vendor line above the title. Default: true. */
  @Input() showVendor = true;
  /** The words of the widget language. Default: English. */
  @Input() strings: UIStrings = uiStringsFor();
  /** True while a request is in flight: the strip fades out with the options. */
  @Input() loading = false;
  /**
   * The `id` of the product whose selection is in progress: its card shows a
   * spinner over its picture. Selecting it again is ignored by the core.
   */
  @Input() busyProductId: string | null = null;
  /**
   * Set when the integration adds to cart: each card that is not sold out
   * draws a cart button, whose press calls this instead of emitting `select`.
   */
  @Input() addToCart: ((product: Product) => void | PromiseLike<unknown>) | null = null;
  readonly initial = productInitial;
  /**
   * Per product id, the `src`s that failed to load: a card moves on to the
   * next source (a Shopify thumbnail falls back to the original) and shows its
   * placeholder once none is left.
   */
  private readonly failedImages = new Map<string, string[]>();
  /** Per product id, the `src` that last finished loading; its tile drops the fill. */
  private readonly loadedImages = new Map<string, string>();

  ngOnChanges(): void {
    const sources = new Map(
      this.products.map((product) => [product.id, productImageSources(product.imageUrl)]),
    );
    for (const [id, failed] of this.failedImages) {
      const current = sources.get(id) ?? [];
      if (!failed.every((src) => current.includes(src))) this.failedImages.delete(id);
    }
    // A card whose product changed, left the strip or lost its button puts the
    // button back at rest — what rebuilding the card does in vanilla.
    const byId = new Map(this.products.map((product) => [product.id, product]));
    for (const [id, cart] of this.carts) {
      const product = byId.get(id);
      if (!product || !this.hasCart(product) || cartIdentity(product) !== cart.identity) {
        this.carts.delete(id);
      }
    }
  }

  imageSource(product: Product): string | null {
    const failed = this.failedImages.get(product.id) ?? [];
    return productImageSources(product.imageUrl).find((src) => !failed.includes(src)) ?? null;
  }

  /** Whether the card's photo has loaded, so the placeholder fill steps aside. */
  imageLoaded(product: Product): boolean {
    const src = this.imageSource(product);
    return src !== null && this.loadedImages.get(product.id) === src;
  }

  onImageLoad(product: Product, src: string, event?: Event): void {
    this.loadedImages.set(product.id, src);
    const img = event?.target as HTMLImageElement | null;
    const fill = img ? productPhotoFill(img.naturalWidth, img.naturalHeight) : null;
    if (fill) this.photoFills.set(product.id, fill);
    else this.photoFills.delete(product.id);
  }

  onImageError(product: Product): void {
    const src = this.imageSource(product);
    if (src) this.failedImages.set(product.id, [...(this.failedImages.get(product.id) ?? []), src]);
    // The next source, or the placeholder, fills the tile until it loads.
    this.photoFills.delete(product.id);
  }

  /** Per product id, how much of the tile the loaded photo fills (productPhotoFill). */
  private readonly photoFills = new Map<string, { x: number; y: number }>();

  /**
   * The card's photo-fill custom properties, which put the cart button inside
   * the photo's own corner. Null until the photo loads.
   */
  photoFillStyle(product: Product): Record<string, string> | null {
    const fill = this.photoFills.get(product.id);
    // Only the photo on screen counts: a changed or removed image drops it.
    if (!fill || !this.imageLoaded(product)) return null;
    return {
      "--aia-product-photo-fill-x": String(fill.x),
      "--aia-product-photo-fill-y": String(fill.y),
    };
  }

  @Output() readonly select = new EventEmitter<Product>();
  /**
   * Focus moved into / out of the strip. The panel closes on blur by default
   * and the editor blurs the moment a card takes focus, so the dropdown
   * reports focus as still-inside rather than shutting out from under the card
   * the user just tabbed to.
   */
  @Output() readonly focusChange = new EventEmitter<boolean>();

  private detachWheel: (() => void) | null = null;
  private readonly cdr = inject(ChangeDetectorRef);
  /**
   * Per product id, the cart button's state while it isn't at rest, with the
   * product identity it belongs to and the press that set it (a settle from an
   * earlier press, or for a card since reset, is dropped).
   */
  private readonly carts = new Map<string, { state: CartState; identity: string; press: object }>();
  private destroyed = false;

  /**
   * A mouse wheel over the row scrolls it sideways. The row sits inside the
   * section's `*ngIf`, so the query fires with the element as products arrive
   * and with `undefined` as they go; the binding follows it either way.
   */
  @ViewChild("row")
  set row(ref: ElementRef<HTMLElement> | undefined) {
    this.detachWheel?.();
    this.detachWheel = ref ? attachProductRowWheel(ref.nativeElement) : null;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.detachWheel?.();
    this.detachWheel = null;
  }

  /** A sold-out product can't be added, so its card has no button at all. */
  hasCart(product: Product): boolean {
    return this.addToCart !== null && product.available !== false;
  }

  cartState(product: Product): CartState | null {
    return this.carts.get(product.id)?.state ?? null;
  }

  onCartKeyDown(event: KeyboardEvent, product: Product): void {
    // Keys never reach the card, whose own Enter / Space would select it.
    if (event.key !== "Enter" && event.key !== " ") return;
    this.onCartPress(event, product);
  }

  /**
   * Mirrors vanilla's `buildCartButton` press: adding → added, or rest on a
   * rejection. The check stays until the product changes; another press adds again.
   */
  onCartPress(event: Event, product: Product): void {
    event.preventDefault();
    event.stopPropagation();
    const handler = this.addToCart;
    if (!handler || this.cartState(product) === "adding") return;
    const id = product.id;
    const press = {};
    this.carts.set(id, { state: "adding", identity: cartIdentity(product), press });
    this.cdr.markForCheck();
    let pending: PromiseLike<unknown>;
    try {
      pending = Promise.resolve(handler(product));
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      () => this.settleCart(id, press, "added"),
      () => this.settleCart(id, press, null),
    );
  }

  private settleCart(id: string, press: object, state: CartState | null): void {
    const cart = this.carts.get(id);
    if (this.destroyed || cart?.press !== press) return;
    if (state) cart.state = state;
    else this.carts.delete(id);
    this.cdr.markForCheck();
  }

  get labelId(): string {
    return `${this.listboxId}-products-label`;
  }

  cardId(index: number): string {
    return `${this.listboxId}-product-${index}`;
  }

  trackByProduct = (_: number, product: Product): string => product.id;

  onClick(event: MouseEvent, product: Product): void {
    // Let the browser keep the clicks that mean "open this somewhere else" —
    // intercepting them would defeat the point of rendering an <a>. Those are
    // navigations the user asked for explicitly, so they don't emit.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    this.select.emit(product);
  }

  onKeyDown(event: KeyboardEvent, product: Product): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    this.select.emit(product);
  }

  onCardFocus(): void {
    this.focusChange.emit(true);
  }

  onCardBlur(event: FocusEvent): void {
    const next = event.relatedTarget as HTMLElement | null;
    if (next?.closest("[data-aia-dropdown]")) return;
    this.focusChange.emit(false);
  }
}
