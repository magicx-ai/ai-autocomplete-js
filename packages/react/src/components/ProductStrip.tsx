import {
  attachProductRowWheel,
  productImageSources,
  productImageSrc,
  productInitial,
  productPhotoFill,
  type UIStrings,
  uiStringsFor,
} from "@magicx-eng/ai-autocomplete-vanilla";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Product, ProductImageFallback, ProductsLayout } from "../types";
import styles from "./ProductStrip.module.css";

interface ProductStripProps {
  products: Product[];
  /** Scopes the section label's id to the owning listbox. */
  listboxId: string;
  onSelect: (product: Product) => void;
  /**
   * The `id` of the product whose selection is in progress: its card shows a
   * spinner over its picture. Selecting it again is ignored by the core.
   */
  busyProductId?: string | null;
  /**
   * Set when the integration adds to cart: each card that is not sold out
   * draws a cart button, whose press calls this instead of `onSelect`.
   */
  onAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  /**
   * Focus moved into / out of the strip. The panel closes on blur by default
   * and the input blurs the moment a card takes focus, so the dropdown reports
   * focus as still-inside rather than shutting out from under the card.
   */
  onFocusChange?: (focused: boolean) => void;
  /**
   * True while a request is in flight: the strip fades out with the options
   * and back in when the response lands.
   */
  loading?: boolean;
  /**
   * False while the panel is fading out. The closed dropdown keeps rendering
   * its last content for the fade, and focusable cards inside it would still
   * answer Tab.
   */
  focusable?: boolean;
  /** How the cards lay out — a scrolling row, or stacked as full-width rows. Default: "row". */
  layout?: ProductsLayout;
  imageFallback?: ProductImageFallback;
  /** Whether the cards draw the vendor line above the title. Default: true. */
  showVendor?: boolean;
  /** The words of the widget language. Default: English. */
  strings?: UIStrings;
}

/**
 * The dropdown's product strip: a labelled section holding a horizontally
 * scrolling row of product cards. Sits below the options grid and above the
 * footer, and renders only when there are products — the panel's two halves
 * are independent, so an empty strip leaves no gap and an empty options grid
 * leaves the strip alone.
 *
 * Mirrors the vanilla core's `renderProductStrip` markup and class contract so
 * both packages theme identically. Two layout notes carried over from it:
 *
 * - The dropdown paints a background but never sets `color`, so anything here
 *   relying on `color: inherit` would pick up the *host page's* text colour.
 *   Every text node resolves its colour through the same `--aia-option-*`
 *   chain the options use (see ProductStrip.module.css).
 * - The options grid carries a negative bottom margin so the footer rides up
 *   over its reserved band; whatever follows the grid inherits that pull. The
 *   dropdown root is marked `data-aia-has-products` and appearance.css zeroes
 *   the band at its source rather than the strip cancelling it from here.
 */
export function ProductStrip({
  products,
  listboxId,
  onSelect,
  busyProductId = null,
  onAddToCart,
  onFocusChange,
  focusable = true,
  loading = false,
  layout = "row",
  imageFallback = "image",
  showVendor = true,
  strings = uiStringsFor(),
}: ProductStripProps) {
  const hasProducts = products.length > 0;
  const rowRef = useRef<HTMLDivElement>(null);

  // A mouse wheel over the row scrolls it sideways. Bound through the ref
  // rather than `onWheel`: React registers wheel listeners passively, so a
  // `preventDefault` from the prop would not keep the page still. The row
  // element is stable while there are products and unmounts with the section,
  // so the binding follows `hasProducts`.
  useEffect(() => {
    const row = rowRef.current;
    if (!hasProducts || !row) return;
    return attachProductRowWheel(row);
  }, [hasProducts]);

  if (!hasProducts) return null;

  const labelId = `${listboxId}-products-label`;

  return (
    // biome-ignore lint/a11y/useSemanticElements: the rule suggests <fieldset>, which groups form controls and drags in legend semantics and UA styling. `group` is the one role a listbox accepts around a set of options, so the explicit ARIA role is exactly the point.
    <section
      className={styles.section}
      data-aia-products=""
      data-aia-loading={loading ? "" : undefined}
      // The layout is CSS keyed off this attribute — the same cards, stacked
      // as rows under "list".
      data-aia-products-layout={layout}
      // `group` is the one role a listbox accepts around a set of options, so
      // the strip stays inside the listbox without breaking its content model.
      role="group"
      aria-labelledby={labelId}
    >
      {/* data-aia-products-label: the scroll arrow centres itself on this row. */}
      <div className={styles.label} id={labelId} data-aia-products-label="">
        {strings.products}
      </div>
      <div ref={rowRef} className={styles.row} data-aia-products-row="">
        {products.map((product, i) => (
          <ProductCard
            key={product.id}
            product={product}
            id={`${listboxId}-product-${i}`}
            onSelect={onSelect}
            busy={product.id === busyProductId}
            onAddToCart={onAddToCart}
            onFocusChange={onFocusChange}
            focusable={focusable}
            imageFallback={imageFallback}
            showVendor={showVendor}
            soldOut={strings.soldOut}
            addToCart={strings.addToCart}
          />
        ))}
      </div>
    </section>
  );
}

interface ProductCardProps {
  product: Product;
  id: string;
  onSelect: (product: Product) => void;
  busy: boolean;
  onAddToCart?: (product: Product) => void | PromiseLike<unknown>;
  onFocusChange?: (focused: boolean) => void;
  focusable: boolean;
  imageFallback: ProductImageFallback;
  showVendor: boolean;
  soldOut: string;
  addToCart: string;
}

function ProductCard({
  product,
  id,
  onSelect,
  busy,
  onAddToCart,
  onFocusChange,
  focusable,
  imageFallback,
  showVendor,
  soldOut,
  addToCart,
}: ProductCardProps) {
  // A sold-out product can't be added, so its card has no button at all.
  const hasCart = Boolean(onAddToCart) && product.available !== false;
  // How much of the tile the photo fills, so the cart button sits inside the
  // photo's own corner (productPhotoFill). Null until it loads.
  const [photoFill, setPhotoFill] = useState<{ x: number; y: number } | null>(null);
  const handleBlur = (e: { relatedTarget: EventTarget | null }) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (next?.closest("[data-aia-dropdown]")) return;
    onFocusChange?.(false);
  };
  const handleClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    // Let the browser keep the clicks that mean "open this somewhere else" —
    // intercepting them would defeat the point of rendering an <a>. Those are
    // navigations the user asked for explicitly, so they don't emit.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelect(product);
  };

  return (
    // A real <a href> rather than a <div>: it keeps the browser's own link
    // affordances — cmd/ctrl-click for a new tab, middle-click, right-click →
    // "copy link address". `role="option"` overrides how assistive tech
    // announces it, which is correct inside a listbox; the deliberate trade is
    // that AT no longer calls it a link.
    <a
      id={id}
      className={styles.card}
      data-aia-product=""
      data-aia-product-sold-out={product.available === false ? "" : undefined}
      data-aia-product-has-cart={hasCart ? "" : undefined}
      data-aia-product-state={busy ? "busy" : undefined}
      aria-busy={busy ? true : undefined}
      role="option"
      aria-selected={false}
      style={
        photoFill
          ? ({
              "--aia-product-photo-fill-x": String(photoFill.x),
              "--aia-product-photo-fill-y": String(photoFill.y),
            } as CSSProperties)
          : undefined
      }
      href={product.url}
      tabIndex={focusable ? 0 : -1}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onSelect(product);
      }}
      onFocus={() => onFocusChange?.(true)}
      onBlur={handleBlur}
    >
      <ProductMedia
        key={productImageSrc(product.imageUrl) ?? ""}
        sources={productImageSources(product.imageUrl)}
        title={product.title}
        fallback={imageFallback}
        onPhotoFill={setPhotoFill}
      />
      {/* Every field but the title is optional, so absent ones render no
          element at all — the column gap can't leave a hole for a box that
          isn't there. */}
      <span className={styles.body}>
        {showVendor && product.vendor ? (
          <span className={styles.vendor}>{product.vendor}</span>
        ) : null}
        <span className={styles.title}>{product.title}</span>
        {product.price ? (
          <span className={styles.price}>
            {product.price}
            {product.compareAtPrice ? (
              <s className={styles.compareAt}>{product.compareAtPrice}</s>
            ) : null}
          </span>
        ) : null}
        {/* In the text column rather than the aria-hidden media tile, so the
            card's accessible name says it; the stylesheet lifts it over the
            image. */}
        {product.available === false ? <span className={styles.badge}>{soldOut}</span> : null}
      </span>
      {hasCart && onAddToCart ? (
        <CartButton
          // A changed product (anything but its price — vanilla's `cardKey`)
          // remounts the button, which puts an "added" check back at rest.
          key={cartIdentity(product)}
          product={product}
          label={`${addToCart}: ${product.title}`}
          focusable={focusable}
          onAddToCart={onAddToCart}
          onFocus={() => onFocusChange?.(true)}
          onBlur={handleBlur}
        />
      ) : null}
    </a>
  );
}

/**
 * What makes a card's product "the same" for its cart button: every field
 * vanilla's `cardKey` rebuilds the card on. A price-only change keeps it.
 */
function cartIdentity(product: Product): string {
  return [product.id, product.title, product.url, product.imageUrl, product.vendor]
    .map((field) => field ?? "")
    .join("\0");
}

type CartState = "adding" | "added" | null;

/**
 * The card's add-to-cart button. A child of the card rather than of the media
 * tile, which is aria-hidden; the stylesheet lifts it over the tile's bottom
 * right corner. A `role="button"` span, not a <button>: the card is an <a>,
 * and interactive content inside an anchor is invalid HTML (React's
 * validateDOMNesting warns about it). Its press never reaches the card, so it
 * never selects. Mirrors vanilla's `buildCartButton`.
 */
function CartButton({
  product,
  label,
  focusable,
  onAddToCart,
  onFocus,
  onBlur,
}: {
  product: Product;
  label: string;
  focusable: boolean;
  onAddToCart: (product: Product) => void | PromiseLike<unknown>;
  onFocus: () => void;
  onBlur: (e: { relatedTarget: EventTarget | null }) => void;
}) {
  const [state, setState] = useState<CartState>(null);
  // The press guard reads a ref, not the state: a second click landing before
  // the re-render must still see "adding".
  const stateRef = useRef<CartState>(null);
  // The latest product, so a price change mid-flight adds what the card shows.
  const productRef = useRef(product);
  productRef.current = product;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const set = (next: CartState) => {
    stateRef.current = next;
    if (mounted.current) setState(next);
  };

  const press = (e: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (stateRef.current === "adding") return;
    set("adding");
    let pending: PromiseLike<unknown>;
    try {
      pending = Promise.resolve(onAddToCart(productRef.current));
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      // The check stays until the product changes; another press adds again.
      () => set("added"),
      () => set(null),
    );
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: the button sits inside the card's <a>, and a <button> there is invalid HTML that React's validateDOMNesting warns about — hence the explicit role on a span.
    <span
      className={styles.cart}
      data-aia-product-cart=""
      data-aia-cart-state={state ?? undefined}
      aria-busy={state === "adding" ? true : undefined}
      role="button"
      aria-label={label}
      tabIndex={focusable ? 0 : -1}
      onClick={press}
      // Keys never reach the card, whose own Enter / Space would select it.
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        press(e);
      }}
      onFocus={(e) => {
        // The card's own onFocus would report the same thing again.
        e.stopPropagation();
        onFocus();
      }}
      onBlur={(e) => {
        e.stopPropagation();
        onBlur(e);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          className={styles.cartGlyph}
          d="M2 3h2.2l2.4 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.5L21 8H6"
        />
        <path className={styles.cartGlyph} d="M13.5 6.5v-4M11.5 4.5h4" />
        <path className={styles.cartCheck} d="M5 12.5l4.5 4.5L19 7.5" />
        <path className={styles.cartSpinner} d="M12 4a8 8 0 1 0 8 8" />
        <circle className={styles.cartGlyph} cx="9" cy="20" r="1.3" />
        <circle className={styles.cartGlyph} cx="17.5" cy="20" r="1.3" />
      </svg>
    </span>
  );
}

function ProductMedia({
  sources,
  title,
  fallback,
  onPhotoFill,
}: {
  /** URLs to try in order: the thumbnail, then the original. */
  sources: string[];
  title: string;
  fallback: ProductImageFallback;
  /** How much of the tile the loaded photo fills; null once none can load. */
  onPhotoFill: (fill: { x: number; y: number } | null) => void;
}) {
  // How many sources have failed to load; the card shows the next one, and
  // its placeholder once none is left. Keyed by the parent on the first src.
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  const hasImage = Boolean(src);
  // The src that last finished loading: once it is the one shown, the tile's
  // placeholder fill steps aside.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const showInitial = !hasImage && fallback === "initial";
  // Keyed on the first source, so a changed or removed image remounts this
  // tile: the old photo's fill goes with it, and the new one's load sets its own.
  useEffect(() => () => onPhotoFill(null), [onPhotoFill]);
  return (
    <span
      className={styles.media}
      // A styling hook that reads the same in every package (the class does not).
      data-aia-product-media=""
      aria-hidden="true"
      data-aia-product-placeholder={!hasImage && !showInitial ? "" : undefined}
      data-aia-product-initial={showInitial ? "" : undefined}
      data-aia-image-loaded={hasImage && loadedSrc === src ? "" : undefined}
    >
      {hasImage ? (
        <img
          className={styles.image}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            setLoadedSrc(src);
            onPhotoFill(
              productPhotoFill(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight),
            );
          }}
          onError={() => {
            // The last source failing leaves the placeholder, which fills the tile.
            if (failed + 1 >= sources.length) onPhotoFill(null);
            setFailed((count) => count + 1);
          }}
        />
      ) : null}
      {showInitial ? productInitial(title) : null}
    </span>
  );
}
