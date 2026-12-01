/** Marks a chip's remove "×" (see renderEditable); the value is the param id. */
export const CHIP_REMOVE_SELECTOR = "[data-aia-chip-remove]";

/** How far (px) a finger may travel between down and up and still count as a tap. */
export const CHIP_REMOVE_TAP_SLOP = 10;

function removeHit(editable: HTMLElement, target: EventTarget | null): HTMLElement | null {
  const node = target as Node | null;
  if (!node || node.nodeType === undefined) return null;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  const hit = el?.closest<HTMLElement>(CHIP_REMOVE_SELECTOR) ?? null;
  return hit && editable.contains(hit) ? hit : null;
}

/** A press that began on a "×". `pending` while a touch has yet to lift. */
type Press = { id: string | undefined; x: number; y: number; pending: boolean };

/**
 * Wires the chips' remove "×" (`showChipRemove`) on an editor: one set of
 * delegated listeners on the editable, shared by the vanilla, React and
 * Angular editors, so the "×" elements carry no listener of their own. Attach
 * it only while the option is on.
 *
 * A mouse removes the chip on `pointerdown`. A finger or pen removes it on
 * `pointerup`, and only when it lifts on the same "×" within
 * `CHIP_REMOVE_TAP_SLOP` of where it landed, so a touch that drifts off or is
 * cancelled removes nothing.
 *
 * The press is cancelled so it neither moves the caret into the chip (which
 * would re-open it) nor takes focus; on iOS that takes the `touchstart` too.
 * Removing the chip re-renders the editor, so the rest of the same press
 * (`mousedown`, `click`) lands on whatever now sits under the pointer; those
 * are cancelled as well. Only that press: its `click`, or the next
 * `pointerdown`, ends it.
 *
 * Returns a cleanup that removes the listeners.
 */
export function attachChipRemove(
  editable: HTMLElement,
  removeParam: (paramId: string) => void,
): () => void {
  let press: Press | null = null;
  // Set by a cleanup that came while a press was live: the listeners leave when that press ends.
  let detached = false;
  const onPointerDown = (e: Event) => {
    // A new press: whatever was left of the last one is over.
    press = null;
    if (detached) {
      removeListeners();
      return;
    }
    const pe = e as PointerEvent;
    if (pe.button) return;
    const hit = removeHit(editable, e.target);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    const id = hit.dataset.aiaChipRemove;
    const pending = pe.pointerType === "touch" || pe.pointerType === "pen";
    press = { id, x: pe.clientX, y: pe.clientY, pending };
    if (!pending && id) removeParam(id);
  };
  const onPointerUp = (e: Event) => {
    if (!press?.pending) return;
    press.pending = false;
    const pe = e as PointerEvent;
    if (Math.hypot(pe.clientX - press.x, pe.clientY - press.y) > CHIP_REMOVE_TAP_SLOP) return;
    // A touch is captured by the element it landed on, so the event's target
    // does not say where the finger lifted; the point does.
    const root = editable.getRootNode() as Document | ShadowRoot;
    const under = root.elementFromPoint?.(pe.clientX, pe.clientY) ?? e.target;
    const id = removeHit(editable, under)?.dataset.aiaChipRemove;
    if (id && id === press.id) removeParam(id);
  };
  const onPointerCancel = () => {
    if (press) press.pending = false;
  };
  const onFollowUp = (e: Event) => {
    if (!press && !removeHit(editable, e.target)) return;
    if (e.cancelable) e.preventDefault();
    if (e.type !== "click") return;
    // The click ends the press. Nothing else may read it as a tap on a chip.
    e.stopImmediatePropagation();
    press = null;
    if (detached) removeListeners();
  };
  const capture = { capture: true } as const;
  const active = { capture: true, passive: false } as const;
  editable.addEventListener("pointerdown", onPointerDown, capture);
  editable.addEventListener("pointerup", onPointerUp, capture);
  editable.addEventListener("pointercancel", onPointerCancel, capture);
  editable.addEventListener("touchstart", onFollowUp, active);
  editable.addEventListener("mousedown", onFollowUp, capture);
  editable.addEventListener("click", onFollowUp, capture);
  const removeListeners = () => {
    editable.removeEventListener("pointerdown", onPointerDown, capture);
    editable.removeEventListener("pointerup", onPointerUp, capture);
    editable.removeEventListener("pointercancel", onPointerCancel, capture);
    editable.removeEventListener("touchstart", onFollowUp, active);
    editable.removeEventListener("mousedown", onFollowUp, capture);
    editable.removeEventListener("click", onFollowUp, capture);
  };
  // Removing the last chip that draws a × can detach the listeners inside that same press. The rest of the press
  // (mousedown, click) must still be cancelled, so the cleanup waits for the press to end.
  return () => {
    if (press) {
      detached = true;
      return;
    }
    removeListeners();
  };
}
