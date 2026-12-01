import "jest-preset-angular/setup-jest";

// jsdom's `crypto` global lacks `randomUUID` (Node 19+ ships it natively, but
// jsdom's shim doesn't). The vanilla core uses it for opaque session IDs;
// uniqueness is the only requirement for tests, so a counter is sufficient.
let uuidCounter = 0;
const stubRandomUUID = (): `${string}-${string}-${string}-${string}-${string}` => {
  uuidCounter++;
  const hex = uuidCounter.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}` as const;
};
if (
  typeof globalThis.crypto === "undefined" ||
  typeof globalThis.crypto.randomUUID !== "function"
) {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { ...(globalThis.crypto ?? {}), randomUUID: stubRandomUUID },
  });
}

// jsdom doesn't implement window.matchMedia — required by the vanilla core's
// ModeController on construction (full mode) and by media-query-based feature
// detection paths.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

// jsdom doesn't implement ResizeObserver — used by the React layer's pill-wrap
// detector and by the editor host directive (Tier 1).
class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  MockResizeObserver as unknown as typeof ResizeObserver;
