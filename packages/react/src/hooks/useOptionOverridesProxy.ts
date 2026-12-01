import type { OptionOverride, OptionOverrides } from "@magicx-eng/ai-autocomplete-vanilla";
import { useRef } from "react";

export interface OptionOverridesProxy {
  /**
   * Stable record to hand the core. Its identity changes only when the SET of
   * overridden types changes, so `update()` sees a swap — and re-asks the pill
   * on screen — for a real change, never for a re-render.
   */
  overrides: OptionOverrides | undefined;
  /** The overridden types, joined — the only change worth an `update()` call. */
  key: string;
}

/**
 * Forwards `optionOverrides` to the core through a **stable proxy**.
 *
 * Consumers write the record inline, so the object and every function in it
 * get a fresh identity on each render. Handing that to the core would look
 * like a swapped record on every render, and the core answers a swap by
 * abandoning the ask in flight and asking again — with an inline record that
 * is a re-ask per render, and each answer re-renders. So calls go through a
 * ref instead, exactly as the hook's `on*` callbacks and `products` do: the
 * function the core calls is always the latest one rendered.
 *
 * The proxy is rebuilt only when the set of types changes, which is the one
 * change the core has to hear about (a pill of a newly overridden type may be
 * on screen).
 */
export function useOptionOverridesProxy(
  optionOverrides: OptionOverrides | undefined,
): OptionOverridesProxy {
  const liveRef = useRef(optionOverrides);
  liveRef.current = optionOverrides;

  const key = Object.keys(optionOverrides ?? {})
    .sort()
    .join("\u0000");
  const proxyRef = useRef<{ key: string; overrides: OptionOverrides | undefined }>({
    key: "\u0001",
    overrides: undefined,
  });
  if (proxyRef.current.key !== key) {
    const overrides: OptionOverrides = {};
    for (const type of Object.keys(optionOverrides ?? {})) {
      const forward: OptionOverride = (query, signal, suggestion) => {
        const fn = liveRef.current?.[type];
        // Unreachable while the type is overridden; an empty answer keeps a
        // torn-down entry on the path the core already treats as "no options".
        return fn ? fn(query, signal, suggestion) : [];
      };
      overrides[type] = forward;
    }
    proxyRef.current = { key, overrides: optionOverrides ? overrides : undefined };
  }
  return { overrides: proxyRef.current.overrides, key };
}
