const KEY_ATTR = "data-aia-key";

export interface ReconcileOptions<T> {
  keyOf: (item: T, index: number) => string;
  create: (item: T, index: number) => HTMLElement;
  update?: (el: HTMLElement, item: T, index: number) => void;
}

// Keyed DOM reconcile — reuses/repositions/removes `data-aia-key` children; unkeyed children untouched.
export function reconcileList<T>(
  parent: Element,
  items: readonly T[],
  opts: ReconcileOptions<T>,
): HTMLElement[] {
  const existing = new Map<string, HTMLElement>();
  for (const child of Array.from(parent.children)) {
    const key = child.getAttribute(KEY_ATTR);
    if (key != null) existing.set(key, child as HTMLElement);
  }

  const used = new Set<string>();
  const result: HTMLElement[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const key = opts.keyOf(item, i);
    used.add(key);
    let el = existing.get(key);
    if (!el) {
      el = opts.create(item, i);
      el.setAttribute(KEY_ATTR, key);
    }
    opts.update?.(el, item, i);
    if (parent.children[i] !== el) {
      parent.insertBefore(el, parent.children[i] ?? null);
    }
    result.push(el);
  }

  for (const [key, el] of existing) {
    if (!used.has(key)) el.remove();
  }

  return result;
}
