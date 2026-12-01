/**
 * Types the starting-state placeholder into the input one character at a
 * time instead of popping it in whole.
 *
 * The timing: ~33 ms per character, no
 * caret, a brief hold on word boundaries; when the phrase changes the old
 * one fades out (~120 ms), the field sits empty for a beat (~50 ms), then the
 * new phrase types in from nothing. Characters appear at full opacity — the
 * only fade is the outgoing phrase.
 *
 * Shared by every package: vanilla, React and Angular all render the
 * placeholder through `renderEditableContent`, which hands the target text
 * to `syncPlaceholder` below. The typed prefix lives in `data-placeholder`
 * (the stylesheets render it via `::before`), so nothing enters the
 * contentEditable's DOM and the core's notion of the placeholder — which
 * drives Tab-to-accept and prefix-typing suppression — stays the full phrase
 * at all times.
 */

/** Delay between characters. */
export const PLACEHOLDER_TYPE_MS = 33;
/** Extra hold after a word boundary (space / hyphen). */
export const PLACEHOLDER_WORD_PAUSE_MS = 70;
/** Fade-out of the outgoing phrase — must match `--aia-placeholder-fade` in the stylesheets. */
export const PLACEHOLDER_FADE_OUT_MS = 120;
/** Empty beat between the fade-out and the next phrase typing in. */
export const PLACEHOLDER_SWAP_GAP_MS = 50;

/** Set on the input while the outgoing phrase fades; the stylesheets fade `::before` on it. */
export const PLACEHOLDER_LEAVING_ATTR = "data-aia-placeholder-leaving";

interface TypewriterState {
  /** The phrase being typed (or shown). */
  target: string;
  /** How many characters of `target` are on screen. */
  shown: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const states = new WeakMap<HTMLElement, TypewriterState>();

function clearTimer(state: TypewriterState): void {
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

/**
 * Whether the host has switched motion off — the SDK's own
 * `animations: false` (`data-animations="off"` on the `.magicx-aia` root) or
 * the OS-level reduced-motion preference. Either way the placeholder appears
 * whole, exactly as it did before the typewriter existed.
 */
function motionDisabled(input: HTMLElement): boolean {
  if (input.closest('[data-animations="off"]')) return true;
  const view = input.ownerDocument?.defaultView;
  return Boolean(view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function show(input: HTMLElement, state: TypewriterState, count: number): void {
  state.shown = count;
  input.dataset.placeholder = state.target.slice(0, count);
}

function typeNext(input: HTMLElement, state: TypewriterState): void {
  state.timer = null;
  // The element was torn down mid-phrase (unmount / destroy): stop quietly.
  if (!input.isConnected) return;
  if (state.shown >= state.target.length) return;
  show(input, state, state.shown + 1);
  if (state.shown >= state.target.length) return;
  const justTyped = state.target[state.shown - 1];
  const pause = justTyped === " " || justTyped === "-" ? PLACEHOLDER_WORD_PAUSE_MS : 0;
  state.timer = setTimeout(() => typeNext(input, state), PLACEHOLDER_TYPE_MS + pause);
}

function startTyping(input: HTMLElement, state: TypewriterState): void {
  show(input, state, 0);
  state.timer = setTimeout(() => typeNext(input, state), PLACEHOLDER_TYPE_MS);
}

/**
 * Bring the input's rendered placeholder in line with `text`.
 *
 * - `""` (no placeholder, or the input has content): remove it at once. The
 *   user's own typing must never wait on an animation.
 * - A phrase the input isn't showing yet: type it in. If a different phrase
 *   is currently on screen, fade that one out first, then type the new one
 *   from nothing.
 * - The phrase already targeted: no-op, so unrelated re-renders never restart
 *   or stutter a phrase mid-type.
 *
 * Idempotent and safe to call on every render.
 */
export function syncPlaceholder(input: HTMLElement, text: string): void {
  const state = states.get(input);

  if (text === "") {
    if (state) {
      clearTimer(state);
      states.delete(input);
    }
    input.removeAttribute(PLACEHOLDER_LEAVING_ATTR);
    delete input.dataset.placeholder;
    return;
  }

  if (state?.target === text) return;

  if (motionDisabled(input)) {
    if (state) clearTimer(state);
    input.removeAttribute(PLACEHOLDER_LEAVING_ATTR);
    states.set(input, { target: text, shown: text.length, timer: null });
    input.dataset.placeholder = text;
    return;
  }

  const next: TypewriterState = { target: text, shown: 0, timer: null };
  const outgoing = state && state.shown > 0 ? state : null;
  if (state) clearTimer(state);
  states.set(input, next);

  if (outgoing) {
    // Fade the old phrase out where it stands, then clear and type the new one.
    input.setAttribute(PLACEHOLDER_LEAVING_ATTR, "");
    next.timer = setTimeout(() => {
      next.timer = null;
      input.removeAttribute(PLACEHOLDER_LEAVING_ATTR);
      if (!input.isConnected) return;
      startTyping(input, next);
    }, PLACEHOLDER_FADE_OUT_MS + PLACEHOLDER_SWAP_GAP_MS);
    return;
  }

  input.removeAttribute(PLACEHOLDER_LEAVING_ATTR);
  startTyping(input, next);
}

/** Test / teardown hook: drop any pending timer for this input. */
export function cancelPlaceholderTypewriter(input: HTMLElement): void {
  const state = states.get(input);
  if (!state) return;
  clearTimer(state);
  states.delete(input);
}
