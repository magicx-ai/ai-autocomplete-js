/**
 * Marks a control busy or back at rest: a state attribute the stylesheet draws
 * the spinner from, and `aria-busy`. The control stays enabled and keeps
 * focus; whoever handles its press ignores it while busy.
 */
export function setBusy(el: HTMLElement, stateAttribute: string, busy: boolean): void {
  if (busy) {
    if (el.getAttribute(stateAttribute) !== "busy") el.setAttribute(stateAttribute, "busy");
    if (el.getAttribute("aria-busy") !== "true") el.setAttribute("aria-busy", "true");
  } else if (el.hasAttribute(stateAttribute)) {
    el.removeAttribute(stateAttribute);
    el.removeAttribute("aria-busy");
  }
}
