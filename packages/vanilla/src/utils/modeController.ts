import type { AppearanceMode } from "../shared-types";

export class ModeController {
  private mediaQuery: MediaQueryList | null = null;

  constructor(
    private container: HTMLElement,
    private mode: AppearanceMode = "auto",
    // Optional: invoked with the concrete resolved mode whenever it changes
    // (initial apply, setMode, or a prefers-color-scheme switch in "auto").
    // Lets a framework wrapper mirror the value into its own state — e.g. the
    // Angular component keeps an `[attr.data-mode]` binding in sync so the
    // attribute is also present during SSR, where this controller never runs.
    private onResolve?: (resolved: "light" | "dark") => void,
  ) {
    this.apply();
  }

  setMode(mode: AppearanceMode) {
    this.detachListener();
    this.mode = mode;
    this.apply();
  }

  destroy() {
    this.detachListener();
  }

  private apply() {
    if (this.mode === "auto") {
      this.mediaQuery ??= window.matchMedia("(prefers-color-scheme: dark)");
      this.mediaQuery.addEventListener("change", this.onSystemChange);
      this.setResolved(this.mediaQuery.matches ? "dark" : "light");
    } else {
      this.setResolved(this.mode);
    }
  }

  private onSystemChange = (e: MediaQueryListEvent) => {
    this.setResolved(e.matches ? "dark" : "light");
  };

  private setResolved(resolved: "light" | "dark") {
    this.container.dataset.mode = resolved;
    this.onResolve?.(resolved);
  }

  private detachListener() {
    this.mediaQuery?.removeEventListener("change", this.onSystemChange);
  }
}
