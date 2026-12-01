import { attachProductRowWheel } from "../dom/productRowWheel";
import type { Product, ProductImageFallback, ProductsLayout } from "../shared-types";
import { productInitial } from "../utils/productInitial";
import { type UIStrings, uiStringsFor } from "../utils/uiStrings";
import { setBusy } from "./busyState";
import { settleBeforeArming } from "./delegatedEvents";
import { inPanelGhost } from "./ghost";
import { reconcileList } from "./reconcileList";
import { productImageSources, productPhotoFill } from "./shopifyImage";

/**
 * What makes a freshly built card clickable — its href and its click
 * listener — is applied only after the card has resolved a style
 * (settleBeforeArming): an `<a href>` or a click listener appearing under a
 * tap in flight cancels that tap on iOS.
 */
const currentProducts = new WeakMap<HTMLElement, Product>();
const pendingArm = new WeakMap<HTMLElement, () => void>();
const updateImageFallback = new WeakMap<HTMLElement, (mode: ProductImageFallback) => void>();

/**
 * Renders the dropdown's product strip: a labelled section holding a
 * horizontally scrolling row of product cards. Sits below the options grid and
 * above the footer, and renders only when there are products — the two halves
 * of the panel are independent, so an empty strip leaves no gap and an empty
 * options grid leaves the strip alone.
 *
 * Layout notes that are easy to get wrong (both cost the Shopify prototype a
 * round trip before this moved into the SDK):
 *
 * - The dropdown paints a background but never sets `color`, so anything here
 *   relying on `color: inherit` would pick up the *host page's* text colour —
 *   black text on a dark panel. Every text node in the strip resolves its
 *   colour through the same `--aia-option-*` chain the options use (see
 *   styles.css); none of it inherits.
 * - The options grid carries a deliberate negative bottom margin so the footer
 *   rides up over its reserved band. Whatever follows the grid inherits that
 *   pull. Rather than cancelling it from here, the dropdown is marked with
 *   `data-aia-has-products` and appearance.css zeroes the band at its source —
 *   with a strip in between, the footer no longer sits over the scrolling list
 *   and there is nothing to reserve.
 */
export function renderProductStrip(
  parent: HTMLElement,
  products: Product[],
  listboxId: string,
  onSelect: (product: Product) => void,
  onFocusChange: (focused: boolean) => void,
  layout: ProductsLayout = "row",
  imageFallback: ProductImageFallback = "image",
  strings: UIStrings = uiStringsFor(),
  onAddToCart?: (product: Product) => Promise<void>,
  showVendor = true,
  busyProductId: string | null = null,
): void {
  let section = parent.querySelector<HTMLElement>(".magicx-aia-products");

  if (products.length === 0) {
    section?.remove();
    return;
  }

  if (!section) {
    section = document.createElement("section");
    section.className = "magicx-aia-products";
    section.setAttribute("data-aia-products", "");
    // `group` is the one role a listbox accepts around a set of options, so
    // the strip stays inside the listbox without breaking its content model.
    section.setAttribute("role", "group");
    section.setAttribute("aria-labelledby", `${listboxId}-products-label`);

    const label = document.createElement("div");
    label.className = "magicx-aia-products-label";
    label.id = `${listboxId}-products-label`;
    // Layout hook: the scroll arrow centres itself on this row (scrollArrow.ts).
    label.setAttribute("data-aia-products-label", "");
    label.textContent = strings.products;

    const row = document.createElement("div");
    row.className = "magicx-aia-products-row";
    row.setAttribute("data-aia-products-row", "");
    // A mouse wheel over the row scrolls it sideways (productRowWheel.ts). The
    // row lives as long as the section, so the listener goes with the node.
    attachProductRowWheel(row);

    section.append(label, row);
    parent.appendChild(section);
  }

  // The layout is CSS keyed off this attribute — the same cards, stacked as
  // rows under `"list"` — so a change through `update()` is one attribute
  // write and the cards themselves are reused.
  section.setAttribute("data-aia-products-layout", layout);

  const label = section.querySelector<HTMLElement>(".magicx-aia-products-label");
  if (label && label.textContent !== strings.products) label.textContent = strings.products;

  const row = section.querySelector<HTMLElement>(".magicx-aia-products-row");
  if (!row) return;

  reconcileList(row, products, {
    // Price changes keep the card and its listeners, and so does switching
    // the vendor line on or off.
    keyOf: (product) => cardKey(product, Boolean(onAddToCart)),
    create: (product) =>
      buildCard(product, onSelect, onFocusChange, imageFallback, strings, onAddToCart),
    update: (el, product, i) => {
      currentProducts.set(el, product);
      updateVendor(el, showVendor ? product.vendor : undefined);
      updatePrice(el, product.price, product.compareAtPrice);
      el.id = `${listboxId}-product-${i}`;
      el.dataset.aiaIndex = String(i);
      updateImageFallback.get(el)?.(imageFallback);
      // The card whose selection is in progress shows a spinner over its
      // picture (styles.css). Selecting it again is ignored by the core.
      setBusy(el, "data-aia-product-state", product.id === busyProductId);
      const badge = el.querySelector<HTMLElement>(".magicx-aia-product-badge");
      if (badge && badge.textContent !== strings.soldOut) badge.textContent = strings.soldOut;
      const cart = el.querySelector<HTMLElement>(".magicx-aia-product-cart");
      if (cart) cart.setAttribute("aria-label", cartLabel(product, strings));
    },
  });
  settleBeforeArming(row);
  for (const card of row.querySelectorAll<HTMLElement>("[data-aia-product]")) {
    const arm = pendingArm.get(card);
    if (!arm) continue;
    pendingArm.delete(card);
    arm();
  }
}

/**
 * Cards are focusable, so while the strip is hidden they would still be
 * reachable by Tab. `renderDropdown` calls this on the way out of a closed
 * render (which deliberately leaves the last content in place so the panel can
 * fade out) to take them back out of the tab order.
 *
 * The crossfade's frozen copy is skipped: its cards were taken out of the tab
 * order when it was made, and putting them back would let Tab reach a hidden
 * copy where `inert` is unsupported.
 */
export function setProductStripFocusable(root: HTMLElement, focusable: boolean): void {
  const cards = root.querySelectorAll<HTMLElement>("[data-aia-product], [data-aia-product-cart]");
  for (const card of cards) {
    if (!inPanelGhost(card)) card.tabIndex = focusable ? 0 : -1;
  }
}

/**
 * The vendor line above the title. Absent when the product names no vendor or
 * `showProductVendor` is off: no element at all, so the column gap can't
 * leave a hole for a box that isn't there.
 */
function updateVendor(card: HTMLElement, value: string | undefined): void {
  let vendor = card.querySelector<HTMLElement>(".magicx-aia-product-vendor");
  if (!value) {
    vendor?.remove();
    return;
  }
  if (!vendor) {
    vendor = document.createElement("span");
    vendor.className = "magicx-aia-product-vendor";
    card.querySelector(".magicx-aia-product-title")?.before(vendor);
  }
  if (vendor.textContent !== value) vendor.textContent = value;
}

/**
 * The price line: the price, then the struck price before a markdown when the
 * product has one. The struck price lives inside the price element so the two
 * share a line and wrap together on a narrow card.
 */
function updatePrice(
  card: HTMLElement,
  value: string | undefined,
  compareAt: string | undefined,
): void {
  let price = card.querySelector<HTMLElement>(".magicx-aia-product-price");
  if (!value) {
    price?.remove();
    return;
  }
  if (!price) {
    price = document.createElement("span");
    price.className = "magicx-aia-product-price";
    price.append(document.createTextNode(""));
    card.querySelector(".magicx-aia-product-title")?.after(price);
  }
  const amount = price.firstChild as Text;
  if (amount.data !== value) amount.data = value;

  let was = price.querySelector<HTMLElement>(".magicx-aia-product-compare-at");
  if (!compareAt) {
    was?.remove();
    return;
  }
  if (!was) {
    was = document.createElement("s");
    was.className = "magicx-aia-product-compare-at";
    price.append(was);
  }
  if (was.textContent !== compareAt) was.textContent = compareAt;
}

/** Records how much of the tile the photo fills, for the cart button's corner. */
function setPhotoFill(card: HTMLElement, fill: { x: number; y: number } | null): void {
  if (fill) {
    card.style.setProperty("--aia-product-photo-fill-x", String(fill.x));
    card.style.setProperty("--aia-product-photo-fill-y", String(fill.y));
  } else {
    card.style.removeProperty("--aia-product-photo-fill-x");
    card.style.removeProperty("--aia-product-photo-fill-y");
  }
}

function cartLabel(product: Product, strings: UIStrings): string {
  return `${strings.addToCart}: ${product.title}`;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** A cart with a plus, and the check that replaces it once the add lands. */
function cartIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const paths: [string, string][] = [
    [
      "magicx-aia-product-cart-glyph",
      "M2 3h2.2l2.4 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.5L21 8H6",
    ],
    ["magicx-aia-product-cart-glyph", "M13.5 6.5v-4M11.5 4.5h4"],
    ["magicx-aia-product-cart-check", "M5 12.5l4.5 4.5L19 7.5"],
    ["magicx-aia-product-cart-spinner", "M12 4a8 8 0 1 0 8 8"],
  ];
  for (const [className, d] of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("class", className);
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  for (const cx of ["9", "17.5"]) {
    const wheel = document.createElementNS(SVG_NS, "circle");
    wheel.setAttribute("class", "magicx-aia-product-cart-glyph");
    wheel.setAttribute("cx", cx);
    wheel.setAttribute("cy", "20");
    wheel.setAttribute("r", "1.3");
    svg.appendChild(wheel);
  }
  return svg;
}

/**
 * The card's add-to-cart button. A child of the card rather than of the media
 * tile, which is aria-hidden; the stylesheet lifts it over the tile's bottom
 * right corner. A `role="button"` span, not a <button>: the card is an <a>,
 * and interactive content inside an anchor is invalid HTML (React warns about
 * it in development). Its press never reaches the card, so it never selects.
 */
function buildCartButton(
  card: HTMLElement,
  product: Product,
  onAddToCart: (product: Product) => Promise<void>,
  onFocusChange: (focused: boolean) => void,
  strings: UIStrings,
): { el: HTMLElement; arm: () => void } {
  const cart = document.createElement("span");
  cart.className = "magicx-aia-product-cart";
  cart.setAttribute("data-aia-product-cart", "");
  cart.setAttribute("role", "button");
  cart.setAttribute("aria-label", cartLabel(product, strings));
  cart.tabIndex = 0;
  cart.appendChild(cartIcon());

  // Once an add resolves the check stays until the card is rebuilt (its
  // product changed); another press adds again and lands on the check again.
  const press = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    if (cart.getAttribute("data-aia-cart-state") === "adding") return;
    cart.setAttribute("data-aia-cart-state", "adding");
    cart.setAttribute("aria-busy", "true");
    onAddToCart(currentProducts.get(card) ?? product).then(
      () => {
        cart.removeAttribute("aria-busy");
        cart.setAttribute("data-aia-cart-state", "added");
      },
      () => {
        cart.removeAttribute("aria-busy");
        cart.removeAttribute("data-aia-cart-state");
      },
    );
  };

  // Keys never reach the card, whose own Enter / Space would select it.
  cart.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    press(e);
  });
  cart.addEventListener("focus", () => onFocusChange(true));
  cart.addEventListener("blur", (e) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (next?.closest("[data-aia-dropdown]")) return;
    onFocusChange(false);
  });

  // The click listener waits for the card's arming, like the card's own.
  return { el: cart, arm: () => cart.addEventListener("click", press) };
}

// Whether the card draws a cart button is part of its identity: a handler
// that comes or goes rebuilds the cards with or without one.
function cardKey(product: Product, hasCart: boolean): string {
  return [
    hasCart ? "cart" : "",
    product.id,
    product.title,
    product.url,
    product.imageUrl,
    product.vendor,
    product.available === false ? "sold-out" : "",
  ]
    .map((field) => field ?? "")
    .join("\0");
}

function buildCard(
  product: Product,
  onSelect: (product: Product) => void,
  onFocusChange: (focused: boolean) => void,
  imageFallback: ProductImageFallback,
  strings: UIStrings,
  onAddToCart?: (product: Product) => Promise<void>,
): HTMLElement {
  // A real <a href> rather than a <div>: it keeps the browser's own link
  // affordances — cmd/ctrl-click for a new tab, middle-click, right-click →
  // "copy link address", and a visible target on hover. `role="option"`
  // overrides how assistive tech announces it, which is the right call inside
  // a listbox; the deliberate trade is that AT no longer calls it a link.
  const card = document.createElement("a");
  card.className = "magicx-aia-product";
  card.setAttribute("data-aia-product", "");
  card.setAttribute("role", "option");
  card.setAttribute("aria-selected", "false");
  // No `url`, no `href` — the card is still activatable via the handlers
  // below, and a bare <a> is what "nothing to open elsewhere" looks like. The
  // href itself is set by the arming step after insertion (pendingArm).
  card.tabIndex = 0;

  const media = document.createElement("span");
  media.className = "magicx-aia-product-media";
  // A styling hook that reads the same in every package (the class does not).
  media.setAttribute("data-aia-product-media", "");
  media.setAttribute("aria-hidden", "true");
  const sources = productImageSources(product.imageUrl);
  const src = sources[0];
  let hasImage = Boolean(src);
  const showFallback = () => {
    media.replaceChildren();
    media.removeAttribute("data-aia-image-loaded");
    media.toggleAttribute("data-aia-product-placeholder", imageFallback === "image");
    media.toggleAttribute("data-aia-product-initial", imageFallback === "initial");
    if (imageFallback === "initial") media.textContent = productInitial(product.title);
  };
  updateImageFallback.set(card, (mode) => {
    if (mode === imageFallback) return;
    imageFallback = mode;
    if (!hasImage) showFallback();
  });
  if (src) {
    const img = document.createElement("img");
    // A thumbnail that fails to load falls back to the original; when that
    // fails too, the card shows its placeholder. Until the photo loads the
    // tile keeps its fill; once it does the fill steps aside.
    let attempt = 0;
    img.onload = () => {
      media.setAttribute("data-aia-image-loaded", "");
      setPhotoFill(card, productPhotoFill(img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => {
      const next = sources[++attempt];
      if (next) {
        img.src = next;
        return;
      }
      hasImage = false;
      setPhotoFill(card, null);
      showFallback();
    };
    img.className = "magicx-aia-product-image";
    img.src = src;
    // The title is already in the card's accessible name; repeating it on the
    // image would have a screen reader read it twice.
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    media.appendChild(img);
  } else {
    showFallback();
  }
  card.appendChild(media);

  const body = document.createElement("span");
  body.className = "magicx-aia-product-body";

  // Every field but the title is optional, so absent ones produce no element
  // at all — the column gap can't leave a hole for a box that isn't there.
  // The vendor and the price are added by the update that follows every build
  // (updateVendor, updatePrice).
  const title = document.createElement("span");
  title.className = "magicx-aia-product-title";
  title.textContent = product.title;
  body.appendChild(title);

  // In the text column rather than the aria-hidden media tile, so the card's
  // accessible name says it; the stylesheet lifts it over the image.
  if (product.available === false) {
    card.setAttribute("data-aia-product-sold-out", "");
    const badge = document.createElement("span");
    badge.className = "magicx-aia-product-badge";
    badge.textContent = strings.soldOut;
    body.appendChild(badge);
  }

  card.appendChild(body);

  // A sold-out product can't be added, so its card has no button at all.
  const cart =
    onAddToCart && product.available !== false
      ? buildCartButton(card, product, onAddToCart, onFocusChange, strings)
      : null;
  if (cart) {
    card.setAttribute("data-aia-product-has-cart", "");
    card.appendChild(cart.el);
  }

  pendingArm.set(card, () => {
    cart?.arm();
    if (product.url) card.href = product.url;
    card.addEventListener("click", (e) => {
      // Let the browser keep the clicks that mean "open this somewhere else" —
      // intercepting them would be the one thing an <a> was chosen for. Those
      // are navigations the user asked for explicitly, so they don't emit.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onSelect(currentProducts.get(card) ?? product);
    });
  });

  card.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onSelect(currentProducts.get(card) ?? product);
  });

  // The panel closes on blur (default `closeDropdownOnBlur`), and the input
  // blurs the moment focus lands on a card. Report focus as still-inside so
  // tabbing into the strip doesn't shut the panel out from under it.
  card.addEventListener("focus", () => onFocusChange(true));
  card.addEventListener("blur", (e) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (next?.closest("[data-aia-dropdown]")) return;
    onFocusChange(false);
  });

  return card;
}
