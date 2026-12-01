import type { WidgetRoot } from "./dom/roots";

/**
 * Roots that already carry the SDK stylesheet. Per-root, not a module-global
 * flag: a page can mount one widget in the light DOM and another inside a
 * shadow root, and a global "already injected" boolean would style whichever
 * mounted first and leave the other bare.
 */
const styledRoots = new WeakSet<WidgetRoot>();

/**
 * One constructable stylesheet per document — the CSS is parsed once and every
 * shadow root on the page adopts that same object. A `CSSStyleSheet` belongs to
 * the document that constructed it (adopting one across documents throws),
 * hence the map.
 */
const sheets = new WeakMap<Document, CSSStyleSheet>();

function isDocument(root: WidgetRoot): root is Document {
  return root.nodeType === Node.DOCUMENT_NODE;
}

function documentOfRoot(root: WidgetRoot): Document {
  return isDocument(root) ? root : root.ownerDocument;
}

/** The shared sheet for `doc`, or null where constructable stylesheets aren't supported. */
function constructableSheet(doc: Document): CSSStyleSheet | null {
  const cached = sheets.get(doc);
  if (cached) return cached;
  // Construct through the document's own view: a sheet built from another
  // realm's constructor can't be adopted here.
  const Ctor = doc.defaultView?.CSSStyleSheet;
  if (typeof Ctor !== "function") return null;
  try {
    const sheet = new Ctor();
    if (typeof sheet.replaceSync !== "function") return null;
    sheet.replaceSync(STYLES);
    sheets.set(doc, sheet);
    return sheet;
  } catch {
    // Older engines expose the constructor but reject `new` on it.
    return null;
  }
}

/** Append the `<style>` copy of the stylesheet to `host`, unless one is already there. */
function appendStyleElement(doc: Document, host: ParentNode): void {
  // A second copy of the bundle on the page injects its own <style>; one
  // stylesheet per root is enough, and this is the dedupe the module-global
  // flag used to do (globally, which is the bug the per-root guard replaces).
  if (host.querySelector("style[data-magicx-aia]")) return;
  const style = doc.createElement("style");
  style.setAttribute("data-magicx-aia", "");
  style.textContent = STYLES;
  host.appendChild(style);
}

/**
 * Inject core + appearance CSS into a root. Idempotent per root.
 *
 * `root` is the document or shadow root the widget was mounted into — a
 * stylesheet in `document.head` does not cross a shadow boundary, so a widget
 * inside a shadow root has to be styled from that root. Defaults to the
 * document for callers with no element to derive a root from.
 *
 * Shadow roots adopt a single constructable stylesheet (parsed once, however
 * many roots adopt it). The document keeps the `<style>` element it has always
 * had: adopted sheets sort *after* every `<style>`/`<link>` in the document, so
 * moving light-DOM consumers onto one would quietly promote the SDK's rules
 * above any consumer stylesheet injected after mount (a CSS-in-JS runtime, a
 * lazily loaded chunk) that currently overrides them on source order.
 */
export function injectStyles(root?: WidgetRoot | null) {
  if (typeof document === "undefined") return;
  const target = root ?? document;
  if (styledRoots.has(target)) return;

  const doc = documentOfRoot(target);
  if (isDocument(target)) {
    const host = target.head ?? target.documentElement;
    if (!host) return;
    appendStyleElement(doc, host);
    styledRoots.add(target);
    return;
  }

  const sheet = constructableSheet(doc);
  const adopted = target.adoptedStyleSheets;
  if (sheet && Array.isArray(adopted)) {
    if (!adopted.includes(sheet)) {
      // Reassign rather than push: the array is frozen in older Chromium.
      target.adoptedStyleSheets = [...adopted, sheet];
    }
  } else {
    appendStyleElement(doc, target);
  }
  styledRoots.add(target);
}

// Replaced at build time by tsup.config.core.ts / vitest.config.ts
declare const __MAGICX_AC_STYLES__: string;
const STYLES = __MAGICX_AC_STYLES__;
