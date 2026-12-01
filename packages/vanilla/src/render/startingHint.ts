import { sanitizeOptionIconSvg } from "./optionIcon";

/**
 * The empty box's hint: the placeholder's lead-in ("Find")
 * followed by the first three starting options, one at a time ("Find a jacket"
 * → "Find a gift idea" → "Find trending sneakers"). The option's noun
 * carries its icon. The change is a word swap: words both lines share stay
 * where they are (sliding if they must move); only the words that change
 * dissolve, blur(2px) + fade, 280 ms out and 320 ms in.
 *
 * The hint is a non-editable sibling laid over the input, never a child of
 * the contentEditable, so the editable's DOM and the core's notion of the
 * placeholder (Tab-to-accept, prefix-typing suppression) are unchanged. While
 * it shows, `data-aia-hint` on the input hides the `::before` placeholder.
 */

export interface StartingHintOption {
  text: string;
  icon_svg?: string;
}

/** How long each option holds before the next swaps in. */
export const HINT_HOLD_MS = 2600;
/** Options the hint cycles through. */
export const HINT_MAX_OPTIONS = 3;
export const HINT_ATTR = "data-aia-hint";
export const HINT_CLASS = "magicx-aia-hint";
/** Marks the hint element itself, so stylesheets (React's CSS modules
 * included) can reach it without a class name. */
export const HINT_EL_ATTR = "data-aia-hint-el";

/* The hint's look lives inline, so all three packages (React's hashed CSS
 * modules included) draw it the same; a host restyles it through
 * --aia-hint-color / --aia-hint-font-weight / --aia-hint-icon-opacity. */
const HINT_STYLE: Partial<CSSStyleDeclaration> = {
  position: "absolute",
  pointerEvents: "none",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  color: "var(--aia-hint-color, #999)",
  userSelect: "none",
};

const OUT_MS = 280;
const IN_MS = 320;
const SLIDE_MS = 380;
const EASE = "cubic-bezier(0.25, 0.1, 0.25, 1)";
const ARTICLES = new Set(["a", "an", "the", "some", "my"]);

interface Token {
  key: string;
  text: string;
  icon: string | null;
}

interface HintState {
  key: string;
  lead: string;
  options: StartingHintOption[];
  index: number;
  el: HTMLElement;
  timer: ReturnType<typeof setInterval> | null;
  resize: ResizeObserver | null;
}

const states = new WeakMap<HTMLElement, HintState>();

function motionDisabled(input: HTMLElement): boolean {
  if (input.closest('[data-animations="off"]')) return true;
  const view = input.ownerDocument?.defaultView;
  return Boolean(view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** "Find a gift idea" with lead "Find" → Find / a / gift idea (with its icon). */
export function hintTokens(option: StartingHintOption, lead: string): Token[] {
  let rest = option.text.trim();
  const leadWord = lead.trim();
  const out: Token[] = [];
  if (leadWord && rest.toLowerCase().startsWith(`${leadWord.toLowerCase()} `)) {
    rest = rest.slice(leadWord.length + 1).trim();
  }
  // A lead-in that ends with an article ("Find a") gives way to the option's
  // own ("an apple", "some flowers"), so the line never reads "Find a apple".
  const leadWords = leadWord ? leadWord.split(/\s+/) : [];
  let leadArticle: string | null = null;
  if (leadWords.length > 1 && ARTICLES.has(leadWords[leadWords.length - 1].toLowerCase())) {
    leadArticle = leadWords.pop() ?? null;
  }
  const leadHead = leadWords.join(" ");
  if (leadHead) out.push({ key: `w:${leadHead.toLowerCase()}`, text: leadHead, icon: null });
  let optionArticle: string | null = null;
  const [first, ...others] = rest.split(/\s+/);
  if (others.length && first && ARTICLES.has(first.toLowerCase())) {
    optionArticle = first;
    rest = others.join(" ");
  }
  const article = optionArticle ?? leadArticle;
  if (article) out.push({ key: `w:${article.toLowerCase()}`, text: article, icon: null });
  const icon = option.icon_svg ? sanitizeOptionIconSvg(option.icon_svg) : null;
  out.push({ key: `c:${icon ?? ""}:${rest}`, text: rest, icon });
  return out;
}

function wordEl(doc: Document, t: Token): HTMLElement {
  const span = doc.createElement("span");
  span.className = `${HINT_CLASS}__word`;
  span.dataset.key = t.key;
  span.style.display = "inline-block";
  if (t.icon) {
    const icon = doc.createElement("span");
    icon.className = `${HINT_CLASS}__icon`;
    Object.assign(icon.style, {
      display: "inline-flex",
      width: "1em",
      height: "1em",
      marginRight: "0.25em",
      verticalAlign: "-0.125em",
      opacity: "var(--aia-hint-icon-opacity, 0.7)",
    });
    icon.innerHTML = t.icon;
    const svg = icon.querySelector("svg");
    if (svg) {
      svg.style.width = "100%";
      svg.style.height = "100%";
    }
    span.appendChild(icon);
  }
  span.appendChild(doc.createTextNode(t.text));
  return span;
}

function animate(
  el: HTMLElement,
  frames: Keyframe[],
  opts: KeyframeAnimationOptions,
): Animation | null {
  return typeof el.animate === "function" ? el.animate(frames, opts) : null;
}

/** Lays the hint over the input's first line of content. */
function place(input: HTMLElement, el: HTMLElement): void {
  const view = input.ownerDocument?.defaultView;
  if (!view) return;
  const cs = view.getComputedStyle(input);
  const px = (v: string) => Number.parseFloat(v) || 0;
  const left = input.offsetLeft + px(cs.borderLeftWidth) + px(cs.paddingLeft);
  const top = input.offsetTop + px(cs.borderTopWidth) + px(cs.paddingTop);
  // The input may shrink to its content (the placeholder), so the room the
  // hint has runs to the edge of the box around it, not the input's own edge.
  const own = input.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
  const box = input.offsetParent instanceof HTMLElement ? input.offsetParent.clientWidth - left : 0;
  const width = Math.max(own, box);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  if (width > 0) el.style.maxWidth = `${width}px`;
  el.style.font = cs.font;
  el.style.lineHeight = cs.lineHeight;
  el.style.letterSpacing = cs.letterSpacing;
  el.style.fontWeight = "var(--aia-hint-font-weight, 300)";
}

/** Renders `tokens` into the hint, animating from what it shows now. */
function render(state: HintState, tokens: Token[], animated: boolean, first: boolean): void {
  const { el } = state;
  const doc = el.ownerDocument;
  const current = new Map<string, HTMLElement>();
  for (const child of Array.from(el.children) as HTMLElement[]) {
    if (child.dataset.leaving === undefined && child.dataset.key)
      current.set(child.dataset.key, child);
  }
  const before = new Map<string, number>();
  for (const [key, child] of current) before.set(key, child.offsetLeft);

  const nextKeys = new Set(tokens.map((t) => t.key));
  // Words leaving: pin them where they stand, then dissolve them.
  for (const [key, child] of current) {
    if (nextKeys.has(key)) continue;
    if (!animated) {
      child.remove();
      continue;
    }
    child.dataset.leaving = "";
    child.style.position = "absolute";
    child.style.left = `${before.get(key) ?? 0}px`;
    child.style.top = `${child.offsetTop}px`;
    const anim = animate(
      child,
      [
        { opacity: 1, filter: "blur(0)" },
        { opacity: 0, filter: "blur(2px)" },
      ],
      { duration: OUT_MS, easing: EASE, fill: "forwards" },
    );
    if (anim) anim.onfinish = () => child.remove();
    else child.remove();
  }

  // Lay the next line out: kept words reused in place, new ones created.
  const leaving = Array.from(el.children).filter(
    (c) => (c as HTMLElement).dataset.leaving !== undefined,
  );
  const ordered: Node[] = [];
  tokens.forEach((t, i) => {
    if (i > 0) ordered.push(doc.createTextNode(" "));
    ordered.push(current.get(t.key) ?? wordEl(doc, t));
  });
  el.replaceChildren(...ordered, ...leaving);

  if (!animated) return;
  const placed = new Map<string, HTMLElement>();
  for (const node of ordered) {
    if (node instanceof HTMLElement && node.dataset.key) placed.set(node.dataset.key, node);
  }
  let n = 0;
  for (const t of tokens) {
    const child = placed.get(t.key);
    if (!child) continue;
    if (!current.has(t.key)) {
      animate(
        child,
        [
          { opacity: 0, filter: "blur(2px)" },
          { opacity: 1, filter: "blur(0)" },
        ],
        {
          duration: IN_MS,
          delay: first ? 80 * n++ : 180 + 60 * n++,
          easing: EASE,
          fill: "backwards",
        },
      );
    } else {
      const was = before.get(t.key) ?? child.offsetLeft;
      const dx = was - child.offsetLeft;
      if (Math.abs(dx) > 0.5) {
        animate(child, [{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
          duration: SLIDE_MS,
          easing: EASE,
        });
      }
    }
  }
}

function stop(input: HTMLElement): void {
  const state = states.get(input);
  if (!state) return;
  if (state.timer !== null) clearInterval(state.timer);
  state.resize?.disconnect();
  state.el.remove();
  states.delete(input);
  input.removeAttribute(HINT_ATTR);
  input.removeAttribute("aria-placeholder");
}

/**
 * Bring the empty box's hint in line with `lead` and `options`.
 *
 * Shows only while the box is empty (`empty`) and the starting question has
 * at least two options; otherwise removes the hint and leaves the plain
 * placeholder. With motion off (`animations: false` or reduced motion) the
 * hint holds on the first option. Idempotent and safe to call on every render.
 */
export function syncStartingHint(
  input: HTMLElement,
  empty: boolean,
  lead: string,
  options: readonly StartingHintOption[],
): void {
  const shown = options.filter((o) => o.text.trim() !== "").slice(0, HINT_MAX_OPTIONS);
  const parent = input.parentElement;
  if (!empty || shown.length < 2 || !parent) {
    stop(input);
    return;
  }
  const key = `${lead}\u0000${shown.map((o) => `${o.text}\u0001${o.icon_svg ?? ""}`).join("\u0000")}`;
  const existing = states.get(input);
  if (existing && existing.key === key && existing.el.isConnected) {
    place(input, existing.el);
    return;
  }
  stop(input);

  const doc = input.ownerDocument;
  const el = doc.createElement("span");
  el.className = HINT_CLASS;
  el.setAttribute(HINT_EL_ATTR, "");
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, HINT_STYLE);
  parent.insertBefore(el, input);
  input.setAttribute(HINT_ATTR, "");
  // The ::before placeholder is hidden and the hint is aria-hidden, so name
  // the empty field for assistive tech while the hint shows.
  if (lead.trim()) input.setAttribute("aria-placeholder", lead.trim());
  place(input, el);
  // Re-place on resize, zoom or a late web font (with motion off there is no
  // timer to do it).
  const view = doc.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null;
  const resize = view?.ResizeObserver
    ? new view.ResizeObserver(() => {
        if (el.isConnected) place(input, el);
      })
    : null;
  resize?.observe(parent);

  const still = motionDisabled(input);
  const state: HintState = { key, lead, options: shown, index: 0, el, timer: null, resize };
  states.set(input, state);
  render(state, hintTokens(shown[0], lead), !still, true);
  if (still) return;

  state.timer = setInterval(() => {
    if (!input.isConnected || !el.isConnected) {
      stop(input);
      return;
    }
    // A background tab shows no hint; pick up where it left off on return.
    if (input.ownerDocument?.hidden) return;
    state.index = (state.index + 1) % state.options.length;
    place(input, el);
    render(state, hintTokens(state.options[state.index], state.lead), true, false);
  }, HINT_HOLD_MS);
}

/** Test / teardown hook: remove the hint and its timer for this input. */
export function cancelStartingHint(input: HTMLElement): void {
  stop(input);
}

/**
 * The hint's options from the actionable suggestions: the first question's
 * tappable options (a traditional-autocomplete answer is not a question).
 */
export function startingHintOptions(
  suggestions: readonly {
    parameter: string;
    type?: { kind?: string };
    options?: readonly (StartingHintOption & { is_tappable?: boolean })[];
  }[],
): StartingHintOption[] {
  const question = suggestions.find((s) => s.type?.kind !== "traditional_autocomplete");
  return (question?.options ?? [])
    .filter((o) => o.is_tappable !== false)
    .map((o) => ({ text: o.text, icon_svg: o.icon_svg }));
}
