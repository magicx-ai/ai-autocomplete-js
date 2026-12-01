/** Length of a scripted scroll of the options list (the arrow's page, a keyboard step). */
export const SCRIPTED_SCROLL_MS = 240;

/** Whether motion is off for `el`: the widget's own switch, or the user's system setting. */
export function motionDisabled(el: HTMLElement): boolean {
  if (el.closest('[data-animations="off"]')) return true;
  const view = el.ownerDocument?.defaultView;
  return Boolean(view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Scroll `box` by `delta` over SCRIPTED_SCROLL_MS with an ease-out, driven by
 * requestAnimationFrame. Not `scrollBy({ behavior: "smooth" })`: that is a
 * hint the browser may ignore (embedded/headless Chromes and some settings
 * drop it entirely), and a click that does nothing is worse than one that
 * jumps. Jumps when motion is off, there is no frame clock, or the document
 * is hidden (browsers pause rAF there, and a scroll that never lands is a bug).
 *
 * Returns a function that stops the scroll where it is; `onDone` is then not
 * called. Stopping a scroll that has landed does nothing.
 */
export function animateScrollBy(
  box: HTMLElement,
  delta: number,
  view: Window | null,
  onDone: () => void,
): () => void {
  const from = box.scrollTop;
  const raf = view?.requestAnimationFrame;
  const hidden = box.ownerDocument?.visibilityState === "hidden";
  if (!raf || hidden || motionDisabled(box)) {
    box.scrollTop = from + delta;
    onDone();
    return () => {};
  }
  let stopped = false;
  const start = view.performance?.now?.() ?? Date.now();
  const now = () => view.performance?.now?.() ?? Date.now();
  const step = () => {
    if (stopped) return;
    const t = Math.min(1, (now() - start) / SCRIPTED_SCROLL_MS);
    const eased = 1 - (1 - t) * (1 - t); // ease-out-quad, matching the rows' rise
    box.scrollTop = from + delta * eased;
    if (t < 1) raf.call(view, step);
    else onDone();
  };
  raf.call(view, step);
  return () => {
    stopped = true;
  };
}
