import type { Product, ProductsConfig } from "@magicx-eng/ai-autocomplete-angular";

/**
 * A stand-in for a real platform integration (Shopify, etc.) so the product
 * strip can be exercised by hand without credentials: an in-memory catalogue,
 * a simulated round-trip that honours the SDK's abort signal, and a `transform`
 * that maps a deliberately platform-shaped payload onto `Product`.
 *
 * The catalogue intentionally covers every optional-field combination — no
 * image, no price, no vendor, and a long title — since those are what the card
 * layout has to reflow around.
 */
interface FakeApiNode {
  gid: string;
  name: string;
  handle: string;
  image?: { url: string } | null;
  amount?: string;
  brand?: string;
  soldOut?: boolean;
}

const CATALOGUE: FakeApiNode[] = [
  {
    gid: "gid://demo/1",
    name: "Merino Wool Runner",
    handle: "merino-wool-runner",
    image: { url: swatch("#3b5bdb") },
    amount: "$120.00",
    brand: "Northbound",
  },
  {
    gid: "gid://demo/2",
    soldOut: true,
    name: "Trail Runner SWT",
    handle: "trail-runner-swt",
    image: { url: swatch("#0ca678") },
    amount: "$138.00",
    brand: "Northbound",
  },
  // No image — the placeholder tile.
  { gid: "gid://demo/3", name: "Canvas Tote", handle: "canvas-tote", amount: "$45.00" },
  // No price.
  {
    gid: "gid://demo/4",
    name: "Everyday Crew Sock",
    handle: "everyday-crew-sock",
    image: { url: swatch("#f08c00") },
    brand: "Northbound",
  },
  // Long title, no vendor — the two-line clamp.
  {
    gid: "gid://demo/5",
    name: "Limited Edition Waterproof Insulated Winter Boot",
    handle: "winter-boot",
    image: { url: swatch("#e03131") },
    amount: "$249.00",
  },
  {
    gid: "gid://demo/6",
    name: "Rain Shell",
    handle: "rain-shell",
    image: { url: swatch("#7048e8") },
    amount: "$210.00",
    brand: "Fieldwork",
  },
  {
    gid: "gid://demo/7",
    name: "Wool Beanie",
    handle: "wool-beanie",
    image: { url: swatch("#1098ad") },
    amount: "$38.00",
    brand: "Fieldwork",
  },
  {
    gid: "gid://demo/8",
    name: "Leather Belt",
    handle: "leather-belt",
    image: { url: swatch("#845ef7") },
    amount: "$68.00",
    brand: "Fieldwork",
  },
];

/** A solid-colour data URI so the demo needs no network for images. */
function swatch(color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const demoProducts: ProductsConfig = {
  fetch: (query, signal) =>
    new Promise((resolve, reject) => {
      // A believable round-trip, cancelled the moment the SDK supersedes it.
      const timer = setTimeout(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = CATALOGUE.filter((node) =>
          words.some((word) => `${node.name} ${node.brand ?? ""}`.toLowerCase().includes(word)),
        );
        // Fall back to the whole catalogue so there is always something to look
        // at while typing an unrelated query.
        resolve({ data: { products: { nodes: matches.length > 0 ? matches : CATALOGUE } } });
      }, 250);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      });
    }),

  transform: (raw): Product[] => {
    const nodes = (raw as { data: { products: { nodes: FakeApiNode[] } } }).data.products.nodes;
    return nodes.map((node) => ({
      id: node.gid,
      title: node.name,
      url: `https://demo.myshopify.com/products/${node.handle}`,
      imageUrl: node.image?.url ?? null,
      price: node.amount,
      vendor: node.brand,
      ...(node.soldOut && { available: false }),
    }));
  },

  limit: 8,
};
