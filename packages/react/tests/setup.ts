import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// The empty box's hint repeats the starting options' words over the input
// (aria-hidden); text queries look for the options themselves.
configure({ defaultIgnore: "script, style, [data-aia-hint-el], [data-aia-hint-el] *" });

// Mock window.matchMedia for ModeController (jsdom doesn't implement it)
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

// Mock ResizeObserver for SuggestionGrid scroll-fade detection (jsdom doesn't implement it)
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
