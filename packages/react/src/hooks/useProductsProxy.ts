import type { ProductsConfig } from "@magicx-eng/ai-autocomplete-vanilla";
import { useRef } from "react";

export interface ProductsProxy {
  /**
   * Stable object to hand the core. Identity never changes for the lifetime of
   * the hook, so `update()` never mistakes a re-render for a swapped
   * integration. `undefined` while the consumer hasn't configured `products` —
   * the core must see exactly that to stay completely inert.
   */
  config: ProductsConfig | undefined;
  /**
   * Whether `products` is configured. The only products change worth an
   * `update()` call, and therefore the only sane effect dependency: everything
   * else is picked up live through the proxy.
   */
  enabled: boolean;
}

/**
 * Forwards a `products` config to the core through a **stable proxy**.
 *
 * Consumers write the config inline (`products={{ fetch, transform }}`), so the
 * object and its function members get a fresh identity on every render. Handing
 * that straight to the core would look like a swapped integration on each
 * keystroke and clear the strip — so calls are forwarded through a ref instead,
 * exactly as the hook's `on*` callbacks already are. `limit` is a **getter**
 * because it's a value rather than a function: without one it would freeze at
 * whatever the first render passed.
 *
 * Note the trade this makes deliberately: identity can no longer distinguish
 * "same integration, new object literal" from "genuinely different
 * integration", so swapping one live config for another does NOT clear the
 * previous integration's cards — they're replaced when the next request lands.
 * Documented on the `products` prop.
 */
export function useProductsProxy(products: ProductsConfig | undefined): ProductsProxy {
  const productsRef = useRef(products);
  productsRef.current = products;

  const proxyRef = useRef<ProductsConfig | null>(null);
  if (proxyRef.current === null) {
    proxyRef.current = {
      fetch: (query, signal) => {
        const config = productsRef.current;
        // Unreachable while configured; a rejected promise (rather than a
        // throw) keeps the failure on the path the core already treats as
        // "silent failure" if the config is torn down mid-flight.
        if (!config) return Promise.reject(new Error("products config removed"));
        return config.fetch(query, signal);
      },
      transform: (raw) => productsRef.current?.transform(raw) ?? [],
      get limit() {
        return productsRef.current?.limit;
      },
    };
  }

  const enabled = products !== undefined;
  return { config: enabled ? proxyRef.current : undefined, enabled };
}
