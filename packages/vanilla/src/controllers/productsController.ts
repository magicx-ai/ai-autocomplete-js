import type { CustomFieldsReport, Product, ProductsConfig } from "../shared-types";
import type { Store } from "../state";
import type { CoreOptions, CoreState } from "../types";
import { resolveLanguage } from "../utils/api";
import { productsFromCustomFields } from "../utils/matchedItems";

/**
 * Drives the dropdown's product strip from one of two sources.
 *
 * **The `/suggest` response** (the default): every response either carries the
 * items the query narrowed the catalog to (`custom_fields.items`) or carries
 * nothing, and the strip mirrors that — {@link forResponse} maps the block
 * into the same store write that lands the response's suggestions, so cards
 * and options describe one narrowing and never disagree about which query
 * they answer.
 *
 * **A custom integration** (`opts.products`): the consumer's own search owns
 * the strip and the server's items are not rendered. Deliberately owns **no
 * timer and no AbortController of its own**. Every run is kicked off by
 * {@link FetchController} from inside the one request it was already making,
 * and rides that request's debounce, abort signal and version counter. A
 * second scheduler here would drift out of step with `/suggest` (the
 * prototype ran its own 180ms debounce alongside it and the two could
 * desynchronise) — so if you ever need products to refresh on some other
 * trigger, widen the existing scheduler rather than adding one here.
 *
 * Failure is silent by contract: a rejected fetch or a throwing transform
 * clears the strip, logs at most once per instance, and never touches
 * `isLoading` / `error` — those belong to the suggestions half, which must be
 * completely unaffected.
 */
export class ProductsController {
  /**
   * Per-instance, not module-level: two autocompletes on one page have two
   * integrations, and one's transient failure must not permanently silence
   * the diagnostic for the other's genuinely broken transform.
   */
  private hasLoggedError = false;
  private hasLoggedMapperError = false;

  constructor(
    private store: Store<CoreState>,
    private getConfig: () => ProductsConfig | undefined,
    /** `opts.showProducts !== false`. Off, neither source writes a card. */
    private isEnabled: () => boolean = () => true,
    private getLanguage: () => string | undefined = () => undefined,
    private getMapper: () => CoreOptions["mapProducts"] = () => undefined,
  ) {}

  /**
   * The strip's contents for a `/suggest` response about to be committed, or
   * `undefined` to leave `products` as it is because the strip is not the
   * server's to fill — a custom integration owns it and writes it from
   * {@link run}.
   *
   * Consulted from inside the fetch controller's final write rather than
   * after it, so the cards land in the same notification as the suggestions.
   */
  forResponse(report: CustomFieldsReport | null): Product[] | undefined {
    if (!this.isEnabled()) return [];
    if (this.getConfig()) return undefined;
    const products = productsFromCustomFields(report, resolveLanguage(this.getLanguage()));
    const mapper = this.getMapper();
    if (!mapper) return products;
    try {
      const mapped = mapper(products, report?.items.matched ?? []);
      if (Array.isArray(mapped)) return mapped;
    } catch (err) {
      if (!this.hasLoggedMapperError) {
        this.hasLoggedMapperError = true;
        // biome-ignore lint/suspicious/noConsole: one-time mapper diagnostic
        console.warn("[Intent-1] mapProducts failed. The original cards are shown.", err);
      }
    }
    return products;
  }

  /**
   * Run one product search alongside an outbound `/suggest` request.
   *
   * @param query    what the user has typed. Empty queries never reach the
   *                 integration — the strip just clears.
   * @param signal   the suggest request's signal; aborted when a newer query
   *                 supersedes this one.
   * @param isCurrent staleness check bound to the same fetch version the
   *                 suggest request uses, so an out-of-order response is
   *                 dropped rather than rendered.
   */
  async run(query: string, signal: AbortSignal, isCurrent: () => boolean): Promise<void> {
    // A hidden strip runs no search: `resync` already emptied it, and the
    // response's own items are dropped by `forResponse`.
    if (!this.isEnabled()) return;
    const config = this.getConfig();
    // No integration: the server's items fill the strip when the response
    // lands (`forResponse`); nothing to do at request time.
    if (!config) return;

    if (query.trim().length === 0) {
      this.clear(isCurrent);
      return;
    }

    // Three guards, not one: `isCurrent` catches a newer query that already
    // went out, `signal.aborted` catches an integration that resolved instead
    // of rejecting after we cancelled it, and `owns` catches the strip having
    // been taken away from this search while it was in flight — `update()`
    // hid it or swapped the integration, and `resync` already settled what it
    // shows. Neither of the first two notices that: a config change bumps no
    // fetch version and aborts no request.
    const stale = () => signal.aborted || !isCurrent() || !this.owns(config);

    try {
      const raw = await config.fetch(query, signal);
      if (stale()) return;

      const mapped = config.transform(raw);
      const list = Array.isArray(mapped) ? mapped : [];
      const products = config.limit != null ? list.slice(0, config.limit) : list;
      if (stale()) return;
      this.commit(products);
    } catch (err) {
      // An abort is the SDK cancelling its own request — not a failure, and
      // the newer run owns the strip from here.
      if (signal.aborted || isAbortError(err)) return;
      this.logOnce(err);
      if (stale()) return;
      this.clear(isCurrent);
    }
  }

  /** Whether `config` is still the integration the strip belongs to. */
  private owns(config: ProductsConfig): boolean {
    return this.isEnabled() && this.getConfig() === config;
  }

  /**
   * Re-derive the strip after `update()` changed its source. A swapped or
   * newly set integration clears the strip — the next fetch repopulates it
   * from the new config, since the previous one's cards no longer describe
   * anything. A removed integration hands the strip back to the server's
   * items, which are already in the store, so they show at once. A hidden
   * strip empties.
   */
  resync(): void {
    const products = this.forResponse(this.store.get().customFields);
    this.commit(products ?? []);
  }

  refresh(): void {
    if (this.getConfig()) return;
    const products = this.forResponse(this.store.get().customFields);
    if (products !== undefined) this.commit(products);
  }

  private clear(isCurrent: () => boolean): void {
    if (!isCurrent()) return;
    this.commit([]);
  }

  /** Skip no-op writes so an unchanged strip doesn't churn subscribers. */
  private commit(products: Product[]): void {
    if (products.length === 0 && this.store.get().products.length === 0) return;
    this.store.set({ products });
  }

  private logOnce(err: unknown): void {
    if (this.hasLoggedError) return;
    this.hasLoggedError = true;
    // biome-ignore lint/suspicious/noConsole: one-time integration diagnostic
    console.warn(
      "[Intent-1] products.fetch/transform failed — the product strip is hidden. Later failures on this instance are not logged.",
      err,
    );
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}
