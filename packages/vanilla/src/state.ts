export type Listener<S> = (next: S, prev: S) => void;

// Runaway-cascade backstop for the notification drain, set far above any real
// chain of reconcilers.
const MAX_DRAIN = 10_000;

export interface Store<S> {
  get: () => S;
  set: (patch: Partial<S> | ((s: S) => Partial<S>)) => void;
  subscribe: (listener: Listener<S>) => () => void;
}

export function createStore<S>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<Listener<S>>();
  // Notifications awaiting delivery, as (next, prev) pairs. A `set` called
  // from inside a listener applies to `state` immediately — `get()` is never
  // stale — but its notification is QUEUED rather than delivered inline.
  // Delivering it inline would finish the whole listener set for the newer
  // state and then resume the outer loop, handing every listener registered
  // after the caller a `next` that has already been superseded. Draining in
  // order instead means each listener sees a monotonic chain of pairs
  // (S0→S1, then S1→S2), so a stale snapshot can never arrive last and
  // overwrite a decision made on newer state.
  //
  // One knock-on: a throw from a downstream listener now surfaces at the
  // OUTERMOST set() rather than at the nested one, so a listener can no
  // longer try/catch around its own set() to contain a downstream failure.
  const pending: [next: S, prev: S][] = [];
  let notifying = false;
  return {
    get: () => state,
    set: (patch) => {
      const resolved = typeof patch === "function" ? patch(state) : patch;
      const prev = state;
      state = { ...state, ...resolved };
      pending.push([state, prev]);
      if (notifying) return;
      notifying = true;
      try {
        let drained = 0;
        for (let entry = pending.shift(); entry; entry = pending.shift()) {
          // A listener that sets unconditionally used to blow the stack with a
          // RangeError, since delivery recursed. The drain loop is flat, so the
          // same bug would spin forever and freeze the tab instead. Keep the
          // failure loud and bounded. Legitimate cascades settle in 2-3 hops.
          if (++drained > MAX_DRAIN) {
            pending.length = 0;
            throw new Error(
              `createStore: notifications did not settle after ${MAX_DRAIN} deliveries — a listener is likely calling set() on every notification`,
            );
          }
          const [next, previous] = entry;
          for (const l of listeners) l(next, previous);
        }
      } catch (err) {
        // A throwing listener aborts delivery, as it always has. Drop what's
        // still queued rather than replaying it later against a state it no
        // longer describes.
        pending.length = 0;
        throw err;
      } finally {
        notifying = false;
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Narrows set() to Partial<I> only — derived fields are read-only on the
// store. Callbacks still receive I & D so they can branch on derived state.
export interface DerivedStore<I, D> {
  get: () => I & D;
  set: (patch: Partial<I> | ((s: I & D) => Partial<I>)) => void;
  subscribe: (listener: Listener<I & D>) => () => void;
  /**
   * Compute the full (inputs + derived) state as if `patch` were applied to the
   * current inputs, WITHOUT mutating the store or notifying subscribers. Lets a
   * caller read derived fields that depend on a pending write (e.g. the filtered
   * options for a not-yet-committed pill reorder) so it can fold the result back
   * into a single `set()` — avoiding an intermediate notification that would
   * render a stale value.
   */
  peek: (patch: Partial<I>) => I & D;
}

// Wrap an input-only store with lazily-computed derived fields; cache invalidates on each set.
export function createDerivedStore<I extends object, D extends object>(
  base: Store<I>,
  derive: (inputs: I) => D,
): DerivedStore<I, D> {
  let cachedInputs: I | undefined;
  let cachedDerived: D | undefined;

  const deriveCached = (inputs: I): D => {
    if (inputs !== cachedInputs) {
      cachedInputs = inputs;
      cachedDerived = derive(inputs);
    }
    return cachedDerived as D;
  };

  return {
    get: () => {
      const inputs = base.get();
      return { ...inputs, ...deriveCached(inputs) } as I & D;
    },
    set: (patch) => {
      // For function-form patches, materialize the full (inputs + derived) state
      // so the callback sees the same shape that `get()` returns — otherwise
      // `s.filteredOptions` etc. would be undefined at runtime despite type-checking.
      if (typeof patch === "function") {
        base.set((inputs) => {
          const full = { ...inputs, ...deriveCached(inputs) } as I & D;
          return patch(full);
        });
      } else {
        base.set(patch);
      }
    },
    // Derive on raw `derive` (not the cached path) so a hypothetical peek never
    // pollutes the single-slot memo with inputs that were never committed.
    peek: (patch) => {
      const inputs = { ...base.get(), ...patch } as I;
      return { ...inputs, ...derive(inputs) } as I & D;
    },
    // `prev` order intentional: prev for this notification was last notification's
    // `next` and is still in the single-slot cache → free hit. Computing `next`
    // after warms the cache for the next notification's prev.
    subscribe: (listener) =>
      base.subscribe((next, prev) => {
        const prevFull = { ...prev, ...deriveCached(prev) } as I & D;
        const nextFull = { ...next, ...deriveCached(next) } as I & D;
        listener(nextFull, prevFull);
      }),
  };
}
