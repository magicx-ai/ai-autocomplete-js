/**
 * Delegated tap handling for the dropdown's repeated elements.
 *
 * iOS Safari decides whether a touch was a tap or a hover *after* the finger
 * lifts, and one of its tests is whether clickable content appeared while it
 * was deciding. An element inserted with a click / mousedown / mouseup
 * listener of its own counts as clickable content appearing; an element
 * inserted with only `cursor: pointer`, whose clicks a container listener
 * handles, does not — and stays every bit as tappable. Option rows, pills and
 * calendar cells are re-created on every response, so a response landing
 * during a tap on anything else (a theme's clear button, the submit arrow)
 * cancelled that tap. Hence: containers own the listeners, items carry none.
 * Verified on the iOS 18.2 Simulator, 2026-09-25 — see the lessons.md entry
 * "A response landing mid-tap cancels the tap".
 *
 * Listeners are installed once per container and read their context (the
 * callbacks, the current item list, the loading flag) from a slot that every
 * render overwrites, so a reused container never holds a stale closure. The
 * `handlers` object must therefore be the same for the container's lifetime:
 * define it once at module level and pass per-render data through `ctx`.
 */
export interface DelegatedHandlers<T> {
  /** Selector for the items the container speaks for. */
  itemSelector: string;
  onClick?: (item: HTMLElement, ctx: T, event: MouseEvent) => void;
  /**
   * The pointer entered an item. `mouseenter` doesn't bubble, so it is caught
   * in the capture phase and filtered to events targeted at an item itself.
   */
  onEnter?: (item: HTMLElement, ctx: T, event: MouseEvent) => void;
  /** The pointer left an item. Caught like `onEnter` — `mouseleave` doesn't bubble either. */
  onLeave?: (item: HTMLElement, ctx: T, event: MouseEvent) => void;
  /** Cancel the default of every mousedown inside — keeps focus in the editor. */
  preventMousedown?: boolean;
}

const contexts = new WeakMap<Element, unknown>();
const installed = new WeakSet<Element>();

export function delegate<T>(container: HTMLElement, handlers: DelegatedHandlers<T>, ctx: T): void {
  contexts.set(container, ctx);
  if (installed.has(container)) return;
  installed.add(container);

  const current = () => contexts.get(container) as T;
  const itemOf = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    const item = target.closest<HTMLElement>(handlers.itemSelector);
    return item && container.contains(item) ? item : null;
  };

  if (handlers.onClick) {
    container.addEventListener("click", (e) => {
      const item = itemOf(e.target);
      if (item) handlers.onClick?.(item, current(), e);
    });
  }
  if (handlers.onEnter) {
    container.addEventListener(
      "mouseenter",
      (e) => {
        const target = e.target;
        if (target instanceof HTMLElement && target.matches(handlers.itemSelector)) {
          handlers.onEnter?.(target, current(), e);
        }
      },
      true,
    );
  }
  if (handlers.onLeave) {
    container.addEventListener(
      "mouseleave",
      (e) => {
        const target = e.target;
        if (target instanceof HTMLElement && target.matches(handlers.itemSelector)) {
          handlers.onLeave?.(target, current(), e);
        }
      },
      true,
    );
  }
  if (handlers.preventMousedown) {
    container.addEventListener("mousedown", (e) => e.preventDefault());
  }
}

/** The item's index as stamped by its renderer, or -1. */
export function delegatedIndex(item: HTMLElement): number {
  return Number.parseInt(item.dataset.aiaIndex ?? "-1", 10);
}

/**
 * Force `el`'s first style resolution now, so that whatever makes it
 * clickable can be set *afterwards*.
 *
 * iOS's tap-or-hover pass judges an element the first time its style
 * resolves: inserted already clickable — a native `<button>` that is not
 * disabled, an `<a>` with an `href`, anything with a click listener — it is
 * "clickable content appearing" and cancels a tap in flight; inserted inert and
 * armed once it has a style, nothing is flagged, because a later change to an
 * already-visible element is not an appearance. Verified on the iOS 18.2
 * Simulator: a button appended disabled, flushed, then enabled in the same
 * task never cancelled a tap; the same button appended enabled always did.
 *
 * Callers insert the element inert, call this, then enable it / set its href
 * / attach its listener. Reading `offsetWidth` is the flush; the value is
 * discarded.
 */
export function settleBeforeArming(el: HTMLElement): void {
  void el.offsetWidth;
}
