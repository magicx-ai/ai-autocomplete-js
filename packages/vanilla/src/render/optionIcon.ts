const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The only elements an option icon may contain: plain vector drawing. No
 * `<script>`, `<foreignObject>`, `<use>` (external references), `<image>`,
 * `<a>`, `<style>`, `<text>`, animation or filter elements.
 */
const ALLOWED_ELEMENTS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "rect",
]);

/**
 * Attributes never kept: event handlers, anything that references a URL or
 * another node (`href`, `xlink:href`, and `xml:base`, which would rebase any
 * relative reference under it), inline `style` (which can load resources
 * through `url()`), any presentation attribute — `fill`, `stroke`,
 * `clip-path`, `mask`, `filter` — whose `url()` points outside the document,
 * and `id` / `name`, so an icon can never shadow a page element (the
 * keyboard controller finds option rows by id).
 */
function isDisallowedAttribute(name: string, value: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith("on") ||
    lower.includes("href") ||
    lower === "style" ||
    lower === "xml:base" ||
    lower === "id" ||
    lower === "name" ||
    /^\s*javascript:/i.test(value) ||
    /url\s*\(\s*['"]?\s*[^#'"\s)]/i.test(value)
  );
}

/**
 * Paint attributes an icon carries are also written onto the element's own
 * `style`. A presentation attribute has no specificity, so a page's
 * `svg { fill: currentColor }` or `path { stroke: red }` — a type selector —
 * would repaint the icon; an inline declaration outranks every selector. Only
 * a value that is plainly a paint is copied — a keyword, a hex or
 * `rgb()` / `hsl()` colour, a number — never one carrying a `url()`, which is
 * what inline `style` is stripped to keep out in the first place.
 */
const HARDENED_ATTRIBUTES = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill-rule",
  "clip-rule",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
];
const PLAIN_PAINT = /^[a-zA-Z0-9#.,%\s()-]+$/;

function hardenPaint(el: Element): void {
  const declarations: string[] = [];
  for (const name of HARDENED_ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (value === null || !PLAIN_PAINT.test(value) || /url\s*\(/i.test(value)) continue;
    declarations.push(`${name}: ${value.trim()}`);
  }
  if (declarations.length > 0) el.setAttribute("style", declarations.join("; "));
}

function scrub(el: Element): void {
  for (const attr of Array.from(el.attributes)) {
    if (isDisallowedAttribute(attr.name, attr.value)) el.removeAttribute(attr.name);
  }
  hardenPaint(el);
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as Element;
      if (!ALLOWED_ELEMENTS.has(childEl.localName) || childEl.namespaceURI !== SVG_NS) {
        childEl.remove();
      } else {
        scrub(childEl);
      }
    } else {
      // Text (indentation between elements, comments): nothing in the
      // allowlist renders text, and a stray text node inside an editable
      // chip would count as characters for the caret. Drop them all.
      child.remove();
    }
  }
}

/**
 * Reduces an option's `icon_svg` markup to plain vector drawing before it is
 * inserted into the dropdown. The icons come from the server, but
 * markup landing in a consumer's page is a trust boundary, so every
 * icon is parsed and filtered through an allowlist rather than inserted raw:
 * only the elements in `ALLOWED_ELEMENTS` survive, stripped of any attribute
 * that could run script or fetch a resource. The root is marked
 * `aria-hidden` / non-focusable — the option's text is its accessible name.
 *
 * Returns the serialized `<svg>` to insert, or `null` when the markup is not
 * a well-formed SVG document (or the environment has no `DOMParser`, as in
 * server rendering), in which case the option renders without an icon.
 */
export function sanitizeOptionIconSvg(markup: string): string | null {
  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") return null;
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || root.namespaceURI !== SVG_NS) return null;
  if (doc.getElementsByTagName("parsererror").length > 0) return null;
  scrub(root);
  root.setAttribute("aria-hidden", "true");
  root.setAttribute("focusable", "false");
  return new XMLSerializer().serializeToString(root);
}

/**
 * The text an option row shows: its `text`, alone. `icon` is the icon's name
 * (`"apple"`), an identifier for `data-aia-icon` and consumer CSS, never
 * display text — so it is not prefixed to the option, whether `icon_svg`
 * came with it, failed to draw, or was switched off. A row whose icon cannot
 * draw shows the text by itself rather than the icon's name.
 */
export function optionLabel(option: { text: string; icon?: string; icon_svg?: string }): string {
  return option.text;
}
