/**
 * Open-panel motion:
 *
 * - When the panel's height changes while it stays open, it glides there over
 *   360ms on cubic-bezier(.32,.72,0,1) instead of jumping.
 * - When the question changes (a new leading pill) while it stays open, the
 *   old content stays on top as a ghost that fades to transparent with a 2px
 *   blur over 280ms, while the new content dissolves in (opacity 0 and a 2px
 *   blur to clear, 320ms after a 40ms beat) on the same soft ease.
 * - The new content's label arrives with the dissolve alone: its own entrance
 *   fade is cancelled for that render (see `dropEntranceFades`).
 * - While a request loads, the old content has already been fading out in
 *   place (`data-aia-loading`, 160ms). The ghost then starts from the opacity
 *   that fade had reached, never back at full, and when the fade has finished
 *   there is no ghost at all: the new content just dissolves in.
 *
 * Opening and closing are CSS (the `--visible` transition). This module only
 * runs between two open renders. All three packages call `settlePanelMorph`
 * after every commit of the dropdown, so the motion can't drift apart; it is a
 * no-op where Web Animations or layout are missing (jsdom) and under reduced
 * motion, `animations: false` or `optionsStyle: "classic"`.
 */

import { GLIDE_CONTENT_WIDTH_VAR, GLIDE_WIDTH_ATTR } from "../derive/optionsGridLayout";
import { PANEL_GHOST_CLASS } from "./ghost";
import { SCROLL_ARROW_ATTR } from "./scrollArrow";

const SOFT = "cubic-bezier(0.25, 0.1, 0.25, 1)";
const GLIDE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const PANEL_GLIDE_MS = 360;
export const PANEL_LEAVE_MS = 280;
export const PANEL_ENTER_MS = 320;
export const PANEL_ENTER_DELAY_MS = 40;
const BLUR = "blur(2px)";
/** The stylesheets' loading fade (`magicx-aia-loading-out`): 160ms, ease-in. */
export const PANEL_LOADING_FADE_MS = 160;
/** Below this the old content is as good as gone, so no ghost is shown. */
const GONE = 0.05;

/**
 * An option's press class in any of the three packages
 * (`magicx-aia-option--pressed`, React's hashed `pressed`,
 * `aia-suggestion-item-pressed`).
 */
const PRESSED_CLASS = /pressed/i;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Whether the live panel (ghost left out) is showing its loading fade. */
function isLoading(dropdown: HTMLElement): boolean {
  for (const el of dropdown.querySelectorAll("[data-aia-loading]")) {
    if (!el.closest(`.${PANEL_GHOST_CLASS}`)) return true;
  }
  return false;
}

/**
 * How visible the old content still is, 1 to 0, given when its loading fade
 * began (null: it never faded). Follows the stylesheets' ease-in closely
 * enough that the ghost picks up where the fade was.
 */
function opacityLeft(loadingSince: number | null): number {
  if (loadingSince === null) return 1;
  const progress = Math.min(1, Math.max(0, (now() - loadingSince) / PANEL_LOADING_FADE_MS));
  return 1 - progress ** 1.7;
}

/**
 * The panel's chrome rather than its content: the always-mounted scroll arrow
 * stays where it is through a question change, so it is neither copied into
 * the ghost nor dissolved in with the new rows (either would flash the
 * chevron on every step).
 */
function isChrome(el: Element): boolean {
  return el.hasAttribute(SCROLL_ARROW_ATTR);
}

interface MorphState {
  height: number;
  /** The panel's laid-out width; 0 where nothing is laid out (jsdom). */
  width: number;
  key: string | null;
  /** What the panel showed: see `signatureOf`. */
  signature: string;
  snapshot: HTMLElement | null;
  glide: Animation | null;
  /** When the content on show began its loading fade; null while it is not loading. */
  loadingSince: number | null;
  /** The content's own height when the glide's target was measured: see `contentHeightOf`. */
  contentHeight: number;
}

/**
 * The summed height of the panel's content (ghost and chrome left out). The
 * glide pins the panel's height but not its children's, so this moves when
 * the content lays out again mid-glide (the options grid taking its second
 * column), which leaves the glide heading for a height it no longer has.
 * A change detector, not the content's true height: margins and the panel's
 * own padding are left out, and they are the same on both reads. Outside the
 * viewport fit the stack keeps its own height while the glide grows (measured
 * on the demo: 336px of content all through a 250px to 358px glide).
 */
function contentHeightOf(dropdown: HTMLElement): number {
  let height = 0;
  for (const child of Array.from(dropdown.children) as HTMLElement[]) {
    if (child.classList.contains(PANEL_GHOST_CLASS) || isChrome(child)) continue;
    height += child.offsetHeight || 0;
  }
  return height;
}

const states = new WeakMap<HTMLElement, MorphState>();

/** A computed style's left and right border widths. */
function horizontalBorders(style: CSSStyleDeclaration): number {
  return (
    (Number.parseFloat(style.borderLeftWidth) || 0) +
    (Number.parseFloat(style.borderRightWidth) || 0)
  );
}

/** The panel's own horizontal padding and borders, which its content sits inside. */
function horizontalChrome(dropdown: HTMLElement): number {
  const style = (dropdown.ownerDocument.defaultView ?? window).getComputedStyle(dropdown);
  return (
    (Number.parseFloat(style.paddingLeft) || 0) +
    (Number.parseFloat(style.paddingRight) || 0) +
    (Number.parseFloat(style.borderLeftWidth) || 0) +
    (Number.parseFloat(style.borderRightWidth) || 0)
  );
}

/** The glide whose target width `data-aia-glide-width` holds. */
const glideWidthOwner = new WeakMap<HTMLElement, Animation>();

function motionAllowed(dropdown: HTMLElement, enabled: boolean): boolean {
  if (!enabled || typeof dropdown.animate !== "function") return false;
  if (dropdown.closest('[data-animations="off"]')) return false;
  // The classic options box keeps the old motion: no glide, no crossfade.
  if (dropdown.closest('[data-aia-options-style="classic"]')) return false;
  const view = dropdown.ownerDocument.defaultView;
  const mq = view?.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
  return !mq?.matches;
}

/**
 * A cheap fingerprint of what the panel shows: its elements and their text,
 * ghost left out. A render that only moves the highlight, the caret or focus
 * leaves it unchanged, so the settle can keep a running glide and the last
 * snapshot instead of starting over.
 */
function signatureOf(dropdown: HTMLElement, key: string | null): string {
  let elements = 0;
  let text = "";
  for (const child of Array.from(dropdown.children)) {
    if (child.classList.contains(PANEL_GHOST_CLASS)) continue;
    elements += 1 + child.getElementsByTagName("*").length;
    text += `${child.textContent ?? ""}\u0000`;
  }
  return `${key ?? ""}\u0001${elements}\u0001${text}`;
}

function isPressed(el: Element): boolean {
  return Array.from(el.classList).some((name) => PRESSED_CLASS.test(name));
}

/**
 * Whether a row on show is pressed. A press changes no text, so the signature
 * misses it: a copy taken before the tap would fade out un-pressed, which is
 * why a pressed panel always takes a fresh copy.
 */
function hasLivePress(dropdown: HTMLElement): boolean {
  return Array.from(dropdown.querySelectorAll("*")).some(
    (el) => isPressed(el) && !el.closest(`.${PANEL_GHOST_CLASS}`),
  );
}

/**
 * A pick stays pressed until its options leave (siblings at 0.35), so the
 * copy that fades them out must look the same: dropping the class alone would
 * brighten the siblings for the whole fade, the second jump after a tap. The
 * pressed row's look is copied from the live row; its siblings get the dim.
 */
function bakePressLook(dropdown: HTMLElement, ghost: HTMLElement): void {
  const live = Array.from(dropdown.querySelectorAll("*")).filter(
    (el) => isPressed(el) && !el.closest(`.${PANEL_GHOST_CLASS}`),
  );
  if (live.length === 0) return;
  const copies = Array.from(ghost.querySelectorAll<HTMLElement>("*")).filter(isPressed);
  const view = dropdown.ownerDocument.defaultView;
  copies.forEach((copy, i) => {
    const source = live[i];
    if (source && view) {
      const look = view.getComputedStyle(source);
      copy.style.backgroundColor = look.backgroundColor;
      copy.style.color = look.color;
      copy.style.fontWeight = look.fontWeight;
      copy.setAttribute(PRESS_BAKED_ATTR, "");
    }
    for (const sibling of Array.from(copy.parentElement?.children ?? [])) {
      if (sibling !== copy && sibling instanceof HTMLElement) {
        sibling.style.opacity = "0.35";
        sibling.setAttribute(PRESS_BAKED_ATTR, "");
      }
    }
  });
}

const PRESS_BAKED_ATTR = "data-aia-press-baked";

/**
 * A press the hold timer releases (nothing replaced it) must leave the stored
 * copy too: otherwise a slow next question fades out a copy still showing the
 * pick, a pressed look the live panel no longer has. The baked values replaced
 * whatever the copy had, so they are blanked rather than restored.
 */
export function clearPanelMorphPressLook(dropdown: HTMLElement | null | undefined): void {
  const snapshot = dropdown ? states.get(dropdown)?.snapshot : null;
  if (!snapshot) return;
  for (const el of Array.from(snapshot.querySelectorAll<HTMLElement>(`[${PRESS_BAKED_ATTR}]`))) {
    el.style.opacity = "";
    el.style.backgroundColor = "";
    el.style.color = "";
    el.style.fontWeight = "";
    el.removeAttribute(PRESS_BAKED_ATTR);
  }
}

/**
 * A frozen, inert copy of the panel's content, for the leaving ghost. The
 * stylesheets freeze its CSS motion (`.magicx-aia-panel-ghost *`), so the
 * rows' entrance does not replay in the copy.
 */
function snapshotOf(dropdown: HTMLElement): HTMLElement {
  const ghost = dropdown.ownerDocument.createElement("div");
  ghost.className = PANEL_GHOST_CLASS;
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  for (const child of Array.from(dropdown.children)) {
    if (child.classList.contains(PANEL_GHOST_CLASS) || isChrome(child)) continue;
    ghost.appendChild(child.cloneNode(true));
  }
  bakePressLook(dropdown, ghost);
  // Nothing in the ghost may answer a tap or a screen reader: drop ids, roles,
  // aria-* and links' targets, and disable its buttons (inert and the
  // stylesheets' pointer-events: none already cover it; this holds where inert
  // is unsupported). The data-aia-* hooks stay, since the panel's CSS keys on
  // them (active pill, loaded images) and the copy must look like what it
  // replaces.
  for (const el of [ghost, ...Array.from(ghost.querySelectorAll<HTMLElement>("*"))]) {
    el.removeAttribute("id");
    el.removeAttribute("role");
    el.removeAttribute("tabindex");
    // The press class goes (the panel's own rule, `:has(pressed)`, would
    // otherwise dim every new option under the ghost); bakePressLook has
    // already written its look inline, so the copy still shows the pick.
    for (const name of Array.from(el.classList)) {
      if (PRESSED_CLASS.test(name)) el.classList.remove(name);
    }
    if (el.tagName === "A") el.removeAttribute("href");
    if (el.tagName === "BUTTON") (el as HTMLButtonElement).disabled = true;
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.startsWith("aria-") && attr.name !== "aria-hidden")
        el.removeAttribute(attr.name);
    }
  }
  return ghost;
}

/**
 * `leaveFrom` is how visible the old content still was (1 unless it was
 * fading out while loading). The ghost starts there; once the old content is
 * gone, no ghost is shown and only the new content dissolves in.
 */
function crossfade(
  dropdown: HTMLElement,
  ghost: HTMLElement,
  anchorBottom: boolean,
  leaveFrom: number,
  width: number,
): void {
  for (const old of Array.from(dropdown.children)) {
    if (old.classList.contains(PANEL_GHOST_CLASS)) old.remove();
  }
  const fresh = (Array.from(dropdown.children) as HTMLElement[]).filter((el) => !isChrome(el));
  if (leaveFrom > GONE) leave(dropdown, ghost, anchorBottom, leaveFrom, width);
  for (const el of fresh) {
    dropEntranceFades(el);
    el.animate(
      [
        { opacity: 0, filter: BLUR },
        { opacity: 1, filter: "blur(0px)" },
      ],
      { duration: PANEL_ENTER_MS, delay: PANEL_ENTER_DELAY_MS, easing: SOFT, fill: "backwards" },
    );
  }
}

/**
 * Cancels the entrance fade of each live pill in content that is about to
 * dissolve in. The dissolve already brings the label in, and a label still
 * running its own opacity animation when the dissolve around it ends was
 * dropped from the screen by Chrome for about 270ms (the whole label gone in
 * one frame and back in one, options and skip untouched). It showed on the
 * first pick of the demo, the only one where the two ran together.
 *
 * A cancelled CSS animation stays cancelled until its `animation-name`
 * changes, so the next loading fade and the fade back in after it still run.
 * A loading pill is left alone: its fade-out is the loading look.
 */
function dropEntranceFades(content: HTMLElement): void {
  for (const pill of content.querySelectorAll<HTMLElement>("[data-aia-pill]")) {
    if (pill.hasAttribute("data-aia-loading") || typeof pill.getAnimations !== "function") continue;
    for (const animation of pill.getAnimations()) animation.cancel();
  }
}

function leave(
  dropdown: HTMLElement,
  ghost: HTMLElement,
  anchorBottom: boolean,
  leaveFrom: number,
  width: number,
): void {
  const style = (dropdown.ownerDocument.defaultView ?? window).getComputedStyle(dropdown);
  ghost.style.cssText = [
    "position:absolute",
    "left:0",
    // The copy keeps the width it was drawn at: squeezed into a narrower new
    // panel, its rows would wrap a letter per line while it fades. `width` is
    // the panel's border box and the copy sits in its padding box, so the
    // borders come off (React's and Angular's panels have one).
    width > 0 ? `width:${width - horizontalBorders(style)}px` : "right:0",
    anchorBottom ? "bottom:0" : "top:0",
    `padding:${style.padding}`,
    "pointer-events:none",
    "box-sizing:border-box",
  ].join(";");
  dropdown.appendChild(ghost);
  ghost
    .animate(
      [
        { opacity: leaveFrom, filter: "blur(0px)" },
        { opacity: 0, filter: BLUR },
      ],
      // A ghost that is already part-way out has less far to go.
      { duration: PANEL_LEAVE_MS * leaveFrom, easing: SOFT, fill: "forwards" },
    )
    .finished.then(
      () => ghost.remove(),
      () => ghost.remove(),
    );
}

/**
 * The panel's identity for crossfading: the leading pill's text. A new value
 * while the panel stays open is a new question.
 */
export function panelMorphKey(
  pills: ReadonlyArray<{ text?: string } | null | undefined>,
): string | null {
  const text = pills[0]?.text;
  return text == null || text === "" ? null : text;
}

/**
 * Call after every render of the dropdown, with the leading pill's key and
 * whether the panel is open.
 * `anchorBottom` is true when the panel sits above the input (it grows up).
 */
export function settlePanelMorph(
  dropdown: HTMLElement,
  key: string | null,
  opts: { visible: boolean; enabled?: boolean; anchorBottom?: boolean },
): void {
  const visible = opts.visible;
  const allowed = motionAllowed(dropdown, opts.enabled ?? true);
  const prev = states.get(dropdown);

  if (!visible || !allowed) {
    // A closing panel keeps its content and size through the fade, so a running
    // glide is left to land: cancelling it would finish the height change in one
    // frame while the panel is still opaque. Height 0 makes the glide inert for
    // the fit. With motion off, nothing should be moving, so it stops.
    if (!allowed) prev?.glide?.cancel();
    states.set(dropdown, {
      height: 0,
      width: 0,
      key: visible ? key : null,
      signature: "",
      snapshot: null,
      glide: allowed ? (prev?.glide ?? null) : null,
      loadingSince: null,
      contentHeight: 0,
    });
    return;
  }

  const signature = signatureOf(dropdown, key);
  // The loading fade restarts only when loading does: a render in the middle
  // of it keeps the time it began.
  const loadingSince = isLoading(dropdown) ? (prev?.loadingSince ?? now()) : null;
  // Nothing on show changed (a highlight, the caret, focus, a change-detection
  // pass) while a glide runs: leave it alone. Cancelling here would restart a
  // fresh 360ms ease from mid-flight on every render, so it never lands.
  if (prev && prev.height > 0 && prev.glide && prev.signature === signature) {
    prev.loadingSince = loadingSince;
    // A tap during the glide: retake the copy so it leaves showing the press.
    if (prev.snapshot && hasLivePress(dropdown)) prev.snapshot = snapshotOf(dropdown);
    return;
  }

  // Mid-glide the panel is pinned at its animated height: start from what is
  // on screen, then cancel to read the height the new content wants. That
  // includes a glide still landing after a close (height 0), so a panel that
  // reopens inside the close beat glides on instead of jumping while opaque.
  const landing = panelMorphGlide(dropdown);
  const shownRect = dropdown.getBoundingClientRect();
  const shown = shownRect.height;
  prev?.glide?.cancel();
  const targetRect = dropdown.getBoundingClientRect();
  const target = targetRect.height;
  const targetWidth = targetRect.width || 0;
  let glide: Animation | null = null;

  const from = prev ? (landing ? shown : prev.height) : 0;
  const fromWidth = prev ? (landing ? shownRect.width || 0 : prev.width) : 0;
  if (prev && from > 0) {
    // A close drops the snapshot, so a reopen never crossfades.
    if (key !== prev.key && prev.snapshot)
      crossfade(
        dropdown,
        prev.snapshot,
        opts.anchorBottom ?? false,
        opacityLeft(prev.loadingSince),
        fromWidth,
      );
    glide = startGlide(
      dropdown,
      { height: from, width: fromWidth },
      { height: target, width: targetWidth },
    );
  }

  // The copy is only ever used for a crossfade, which needs a leading pill to
  // change from: a panel without one keeps none. Unchanged content keeps the
  // copy it already has rather than cloning the subtree again.
  let snapshot: HTMLElement | null = null;
  if (key !== null) {
    const reusable =
      prev &&
      prev.signature === signature &&
      prev.snapshot &&
      !prev.snapshot.isConnected &&
      !hasLivePress(dropdown);
    snapshot = reusable ? (prev.snapshot as HTMLElement) : snapshotOf(dropdown);
  }
  states.set(dropdown, {
    height: target,
    width: targetWidth,
    key,
    signature,
    snapshot,
    glide,
    loadingSince,
    contentHeight: glide ? contentHeightOf(dropdown) : 0,
  });
}

interface PanelSize {
  height: number;
  /** 0 where nothing is laid out (jsdom): the width is then left out of the glide. */
  width: number;
}

/**
 * Glides the panel from one size to another, or returns null when neither
 * changes. A narrower or wider question glides its width too, so the panel
 * never jumps under the leaving copy.
 */
function startGlide(dropdown: HTMLElement, from: PanelSize, to: PanelSize): Animation | null {
  const widthChanges = from.width > 0 && to.width > 0 && Math.abs(from.width - to.width) > 1;
  if (Math.abs(from.height - to.height) <= 1 && !widthChanges) return null;
  const frames = widthChanges
    ? [
        { height: `${from.height}px`, width: `${from.width}px` },
        { height: `${to.height}px`, width: `${to.width}px` },
      ]
    : [{ height: `${from.height}px` }, { height: `${to.height}px` }];
  const glide = dropdown.animate(frames, { duration: PANEL_GLIDE_MS, easing: GLIDE });
  // A grid measuring its columns mid-glide plans for where the width lands.
  // The attribute belongs to the glide that set it: a later width glide takes
  // it over, and the owner clears it once it lands or is cancelled.
  if (widthChanges) {
    dropdown.setAttribute(GLIDE_WIDTH_ATTR, String(to.width));
    // The new content is laid out at the width it lands at either way, so it
    // never reflows under the glide: widening, the panel (which clips) reveals
    // it as it opens; narrowing, it starts no wider than it ends, instead of
    // squeezing a few pixels per frame and jumping as each line rewraps.
    dropdown.style.setProperty(
      GLIDE_CONTENT_WIDTH_VAR,
      `${to.width - horizontalChrome(dropdown)}px`,
    );
    glideWidthOwner.set(dropdown, glide);
  }
  const release = () => {
    if (glideWidthOwner.get(dropdown) !== glide) return;
    glideWidthOwner.delete(dropdown);
    dropdown.removeAttribute(GLIDE_WIDTH_ATTR);
    dropdown.style.removeProperty(GLIDE_CONTENT_WIDTH_VAR);
  };
  glide.finished.then(() => {
    release();
    const s = states.get(dropdown);
    if (s?.glide !== glide) return;
    s.glide = null;
    // A closed panel's height 0 says it has nothing to glide from: a glide
    // landing during the close fade leaves it so, or a reopen would glide.
    if (s.height <= 0) return;
    // The next glide starts from the height the panel landed at, which can
    // differ from the target (the viewport fit capping it mid-glide): starting
    // from the stale target would jump the panel back to it first.
    const landed = dropdown.getBoundingClientRect();
    if (landed.height > 0) s.height = landed.height;
    if (landed.width > 0) s.width = landed.width;
  }, release);
  return glide;
}

/**
 * The panel's running height glide, or null. While one runs the panel's
 * height is the animated one, not the height its content settles at. Only a
 * running (or about to run) animation counts: a finished, cancelled (idle) or
 * paused one pins nothing.
 */
export function panelMorphGlide(dropdown: HTMLElement): Animation | null {
  const glide = states.get(dropdown)?.glide ?? null;
  return glide && (glide.playState === "running" || glide.pending) ? glide : null;
}

/**
 * The height a running glide is heading for (what the last settle measured
 * once the old glide was cancelled), or null when none runs. Anything that
 * compares the panel's height against the space it has (the viewport fit)
 * reads this mid-glide instead of the animated height it is passing through.
 */
export function panelMorphTargetHeight(dropdown: HTMLElement): number | null {
  if (!panelMorphGlide(dropdown)) return null;
  // A glide still landing after a close (height 0) has no target to fit to.
  const height = states.get(dropdown)?.height ?? 0;
  return height > 0 ? height : null;
}

/**
 * Record a height the panel took without a render: the viewport fit capping
 * it (a keyboard opening) or lifting the cap. The next glide then starts from
 * the height on screen, not the one the last settle saw. A running glide owns
 * the height (the same running-or-pending test as `panelMorphGlide`), and a
 * panel not yet settled has nothing to glide from, so both are left alone.
 */
export function notePanelMorphHeight(dropdown: HTMLElement, height: number): void {
  const s = states.get(dropdown);
  if (s && s.height > 0 && !panelMorphGlide(dropdown) && height > 0) s.height = height;
}

/**
 * Steer a running glide to a size the panel took without a render of the
 * dropdown: the hug fit (panelHugWidth) giving it a new width (`widthChanged`),
 * or the options grid laying its rows out again in two columns, which changes
 * the content's height. The glide aimed at the size before that, so it glides
 * on from where it is to the new one instead of snapping there when it lands.
 * With no glide running nothing is recorded: the fit runs before the settle
 * in the same render, which still has to read the size the panel had.
 */
export function notePanelMorphResize(
  dropdown: HTMLElement,
  { widthChanged }: { widthChanged: boolean },
): void {
  const s = states.get(dropdown);
  if (!s || s.height <= 0) return;
  const running = panelMorphGlide(dropdown);
  if (!running) return;
  // Unchanged content leaves the glide alone: React and Angular call this
  // after every render, and restarting the ease each time would never land.
  // A panel the viewport fit caps (`data-aia-fit`, viewportFit.ts, which
  // imports this module) stretches its scrolling stack to the animated
  // height, so its content height moves with the glide itself: only a new
  // width steers it.
  if (!widthChanged) {
    if (dropdown.hasAttribute("data-aia-fit")) return;
    if (Math.abs(contentHeightOf(dropdown) - s.contentHeight) <= 1) return;
  }
  const shown = dropdown.getBoundingClientRect();
  running.cancel();
  const target = dropdown.getBoundingClientRect();
  s.width = target.width || 0;
  s.height = target.height;
  s.glide = startGlide(
    dropdown,
    { height: shown.height, width: shown.width || 0 },
    { height: target.height, width: s.width },
  );
  s.contentHeight = s.glide ? contentHeightOf(dropdown) : 0;
}

/** Forget a destroyed dropdown. */
export function destroyPanelMorph(dropdown: HTMLElement): void {
  states.get(dropdown)?.glide?.cancel();
  states.delete(dropdown);
}
