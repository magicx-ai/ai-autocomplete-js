import {
  extractPlainText,
  getCursorOffset,
  hasFocusWithinRoot,
  setCursorOffset,
} from "../dom/cursorUtils";
import { documentOf } from "../dom/roots";
import type { Segment } from "../shared-types";
import { optionImageSrc } from "./optionDetails";
import { sanitizeOptionIconSvg } from "./optionIcon";
import { syncPlaceholder } from "./placeholderTypewriter";
import { type StartingHintOption, syncStartingHint } from "./startingHint";

// Horizontal padding (px, per side) applied to a completed-param chip by the
// stylesheets. Kept here so the tracking compensation below stays in step with
// it — change both together.
const CHIP_PADDING_X = 6;
// Never tighten past this (px per character gap); a crushed chip reads worse
// than a slightly-wide one, so keep the compensation subtle.
const MAX_TRACKING = 0.3;

/**
 * Negative letter-spacing that offsets a chip's horizontal padding, so a
 * recognized phrase occupies about the same width as the same words in plain
 * text (no reflow when text becomes a chip). letter-spacing adds one gap per
 * character; spreading the 2×padding across them cancels it, clamped so short
 * chips aren't over-tightened.
 */
function chipTracking(textLength: number): string {
  if (textLength <= 0) return "0px";
  const perChar = Math.min(MAX_TRACKING, (2 * CHIP_PADDING_X) / textLength);
  return `${(-perChar).toFixed(3)}px`;
}

/**
 * Per chip picture src, the tile width (as an em length) that fits the loaded
 * picture exactly. Chips are rebuilt on every edit around them, and a fresh
 * tile has to know at once that its picture is already loaded — otherwise the
 * placeholder fill would flash back on each keystroke.
 */
const chipImageFits = new Map<string, string>();

/**
 * Marks a chip's picture tile loaded once its picture has loaded, and narrows
 * the tile to a tall picture's own width so the tile's radius rounds the
 * picture. The tile is a background, not an <img> (see below), so a hidden
 * probe <img> carries the load event; the browser serves both from one fetch.
 */
function watchChipImage(tile: HTMLElement, src: string, doc: Document): void {
  const known = chipImageFits.get(src);
  if (known !== undefined) {
    tile.style.setProperty("--aia-chip-image-fit", known);
    tile.setAttribute("data-aia-image-loaded", "");
    return;
  }
  const probe = doc.createElement("img");
  probe.setAttribute("referrerpolicy", "no-referrer");
  probe.onload = () => {
    if (!tile.isConnected) return;
    tile.setAttribute("data-aia-image-loaded", "");
    // The tile's height is the chip's content height, which depends on the
    // font, so it is measured rather than assumed, and stored in em so it
    // follows the chip's font size. Unmeasurable (not laid out): the tile
    // keeps its square width and the picture stays contained in it.
    const height = tile.getBoundingClientRect().height;
    const fontSize = Number.parseFloat(getComputedStyle(tile).fontSize);
    if (!(height > 0 && fontSize > 0 && probe.naturalWidth > 0 && probe.naturalHeight > 0)) {
      return;
    }
    const fit = `${((height / fontSize) * (probe.naturalWidth / probe.naturalHeight)).toFixed(3)}em`;
    chipImageFits.set(src, fit);
    tile.style.setProperty("--aia-chip-image-fit", fit);
  };
  probe.src = src;
}

interface RenderEditableArgs {
  input: HTMLElement;
  segments: Segment[];
  newParamId: string | null;
  /** When set, the matching `<strong>` is decorated with the editing class. */
  editingParamId: string | null;
  placeholderText: string;
  /**
   * The store's focus flag. No longer read: the caret is restored whenever the
   * editor holds DOM focus, since this flag can lag it. Kept so callers in the
   * React and Angular packages stay compatible.
   * @deprecated Not read; DOM focus decides whether the caret is restored.
   */
  isFocused?: boolean;
  /** Whether completed chips draw the icon of the option that answered them. Default: true. */
  showChipIcons?: boolean;
  /** Whether completed chips draw the picture of the option that answered them, in place of the icon. Default: true. */
  showChipImages?: boolean;
  /**
   * The starting question's options. While the box is empty and there are at
   * least two, the placeholder's lead word cycles through the first three of
   * them (see startingHint.ts). Omitted or empty: the plain placeholder.
   */
  hintOptions?: readonly StartingHintOption[];
  /** Chips whose removal finds items when the search found none. They carry `magicx-aia-segment--blocking`. */
  blockingParamIds?: readonly string[];
  /** Whether chips (completed and identified) end in a faint "×" that removes them. Default: false. */
  showChipRemove?: boolean;
}

/**
 * Renders text segments into the contentEditable input. Completed params are
 * emitted as `<strong data-seg="completed">` runs carrying the
 * `magicx-aia-segment--completed` class, which the stylesheets restyle as
 * inline pills (rounded chips). The tag stays a plain editable `<strong>` — the
 * caret system counts its text as part of the editable plain text, so it must
 * NOT become non-editable. The unfilled-suggestion pills are NOT rendered here;
 * they live as a sibling element so the editable's subtree never contains
 * non-editable children. See renderInput.ts for the pill list placement.
 *
 * Skips rebuilds when the segment key is unchanged so an in-flight reveal
 * animation isn't interrupted by unrelated state churn.
 */
export function renderEditableContent(args: RenderEditableArgs) {
  renderSegments(args);
  markBlockingChips(args.input, args.blockingParamIds ?? []);
}

/**
 * Greys out the chips that empty the search and gives each a "×", in place, so a
 * report that names a chip never rebuilds the editor (a rebuilt chip under a
 * finger cancels the tap on iOS). A chip that already draws its "×"
 * (showChipRemove) keeps that one.
 */
function markBlockingChips(input: HTMLElement, blockingParamIds: readonly string[]) {
  for (const strong of input.querySelectorAll<HTMLElement>("strong[data-param-id]")) {
    const paramId = strong.dataset.paramId ?? "";
    const blocking = blockingParamIds.includes(paramId);
    strong.classList.toggle("magicx-aia-segment--blocking", blocking);
    // Children, not `:scope >`: see the lessons.md entries on `:scope >` selectors.
    const children = Array.from(strong.children);
    const added = children.find((child) => child.hasAttribute("data-aia-blocking-remove"));
    if (!blocking) {
      added?.remove();
      continue;
    }
    if (children.some((child) => child.hasAttribute("data-aia-chip-remove"))) continue;
    const remove = chipRemoveMark(documentOf(input), paramId);
    remove.dataset.aiaBlockingRemove = "";
    strong.appendChild(remove);
  }
}

function renderSegments(args: RenderEditableArgs) {
  const { input, segments, newParamId, editingParamId, placeholderText } = args;
  const showChipIcons = args.showChipIcons ?? true;
  const showChipImages = args.showChipImages ?? true;
  const showChipRemove = args.showChipRemove ?? false;

  const empty = segments.length === 0;
  input.dataset.aiaEmpty = empty ? "true" : "false";
  // The placeholder types itself in (and clears instantly) — see
  // placeholderTypewriter.ts. `data-placeholder` holds the typed prefix.
  syncPlaceholder(input, empty ? placeholderText : "");
  syncStartingHint(input, empty, placeholderText, args.hintOptions ?? []);

  // Icons only exist in the chip when they are on, so the toggle re-keys too.
  // A completed chip is built once per render pass, icon included, so a chip
  // whose icon changed under the same text must key differently. The icon
  // name stands in for the markup when there is one — the server maps each
  // name to one SVG — and the markup itself keys a nameless icon. The picture
  // keys the same way, on the src the chip would draw. An identified chip
  // carries its param id (on the chip, and on its × when shown), so a new id
  // under the same words (the span re-read as another parameter) redraws it.
  const segKey = segments
    .map((s) =>
      s.type === "completed"
        ? `${s.type}:${s.value}\u0001${showChipIcons ? (s.param.icon ?? s.param.icon_svg ?? "") : ""}\u0001${showChipImages ? (optionImageSrc(s.param.image_url) ?? "") : ""}\u0001${showChipRemove ? "x" : ""}`
        : s.type === "identified"
          ? `${s.type}:${s.value}\u0001${s.param.id}\u0001${showChipRemove ? "x" : ""}`
          : `${s.type}:${s.value}`,
    )
    .join("\0");
  const lastSegKey = input.dataset.segKey ?? "";
  const lastNewParamId = input.dataset.newParamId ?? "";
  const lastEditingParamId = input.dataset.editingParamId ?? "";
  if (
    segKey === lastSegKey &&
    (newParamId ?? "") === lastNewParamId &&
    (editingParamId ?? "") === lastEditingParamId
  ) {
    return;
  }
  if (segKey === lastSegKey) {
    // Same content; only which chip is newly revealed or being re-edited
    // changed (the reveal ends NEW_PARAM_SHIMMER_MS after every pick, a
    // re-edit starts or stops). Restyle the chips in place. Rebuilding here
    // used to insert fresh chips into the editable field, and on iOS
    // clickable content appearing while a finger is down cancels that tap —
    // 650ms after each pick, whatever the user happened to be tapping
    // (see delegatedEvents.ts and the lessons.md entry). Only the chip
    // classes depend on these two ids.
    input.dataset.newParamId = newParamId ?? "";
    input.dataset.editingParamId = editingParamId ?? "";
    for (const strong of input.querySelectorAll<HTMLElement>("strong[data-param-id]")) {
      const id = strong.dataset.paramId;
      const isNew = strong.dataset.seg === "completed" && id === newParamId;
      strong.classList.toggle("magicx-aia-shimmer-revealed", isNew);
      strong.classList.toggle("magicx-aia-shimmer-sweep", isNew);
      strong.classList.toggle("magicx-aia-segment--editing", id === editingParamId);
    }
    return;
  }

  // An IME composing a syllable writes into one text node. Replacing that node
  // drops the syllable, and the next keystroke lands at the front of the text.
  const composing =
    input.getAttribute("data-aia-composing") === "true" ? composingTail(input, segments) : null;
  if (composing === "unsafe") return;

  // Only a caret the editor actually holds is restored. Setting a selection
  // inside a contentEditable focuses it (Chrome), so restoring one while
  // focus sits elsewhere in the widget — the location field, a product card —
  // would pull focus back into the editor. DOM focus decides, not the store's
  // `isFocused`: that flag can lag the DOM (a product card's blur clears it,
  // React applies it a render late), and skipping the restore while the editor
  // really holds the caret collapses the caret to the front, so each keystroke
  // lands at index 0 and typing comes out reversed.
  const editorHasFocus = hasFocusWithinRoot(input);
  const savedOffset = editorHasFocus && !composing ? getCursorOffset(input) : null;
  input.dataset.segKey = segKey;
  input.dataset.newParamId = newParamId ?? "";
  input.dataset.editingParamId = editingParamId ?? "";

  const doc = documentOf(input);
  const frag = doc.createDocumentFragment();
  let newLength = 0;
  for (const seg of segments) {
    newLength += seg.value.length;
    if (seg.type === "completed") {
      const strong = doc.createElement("strong");
      strong.dataset.seg = "completed";
      strong.dataset.paramId = seg.param.id;
      const isNew = seg.param.id === newParamId;
      const isEditing = seg.param.id === editingParamId;
      const classes = ["magicx-aia-segment", "magicx-aia-segment--completed"];
      if (isNew) classes.push("magicx-aia-shimmer-revealed", "magicx-aia-shimmer-sweep");
      if (isEditing) classes.push("magicx-aia-segment--editing");
      strong.className = classes.join(" ");
      strong.style.letterSpacing = chipTracking(seg.value.length);
      // The picked option's picture, drawn as a small tile in place of the
      // icon (a chip never leads with two visuals). It is the background of
      // an empty inline span rather than an <img>: an <img> is an atomic
      // inline, and a line may break between one and the text after it, which
      // left the tile orphaned at the end of one line with the chip's text on
      // the next. An empty inline with padding offers no break opportunity, so
      // the tile and the first word always share a line. A picture that fails
      // to load simply leaves the placeholder fill; one that loads drops it
      // (watchChipImage). Like the icon's wrapper
      // below, the tile opts out of contentEditable so it contributes zero
      // characters to every caret offset. The src is `optionImageSrc`'s
      // serialised URL, so it carries no quote that could end the url().
      const imageSrc = showChipImages ? optionImageSrc(seg.param.image_url) : null;
      if (imageSrc) {
        const image = doc.createElement("span");
        image.className = "magicx-aia-segment-image";
        image.setAttribute("contenteditable", "false");
        image.setAttribute("aria-hidden", "true");
        image.style.setProperty("--aia-chip-image", `url("${imageSrc}")`);
        watchChipImage(image, imageSrc, doc);
        strong.appendChild(image);
        strong.dataset.aiaImage = "";
      }
      // The picked option's icon, allowlisted before it touches the DOM. Its
      // wrapper opts out of contentEditable so the caret walker skips it: the
      // chip's own text node stays the only text inside the <strong>, and the
      // glyph contributes zero characters to every offset.
      const iconHtml =
        !imageSrc && showChipIcons && seg.param.icon_svg
          ? sanitizeOptionIconSvg(seg.param.icon_svg)
          : null;
      if (iconHtml) {
        const icon = doc.createElement("span");
        icon.className = "magicx-aia-segment-icon";
        icon.setAttribute("contenteditable", "false");
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = iconHtml;
        strong.appendChild(icon);
        if (seg.param.icon) strong.dataset.aiaIcon = seg.param.icon;
      }
      strong.appendChild(doc.createTextNode(seg.value));
      if (showChipRemove) strong.appendChild(chipRemoveMark(doc, seg.param.id));
      frag.appendChild(strong);
    } else if (seg.type === "identified") {
      // Identified spans reuse the completed styling class (by design: no
      // distinct styling) and carry data-seg="identified" so consumers can
      // tell the two apart. The click handler deliberately matches BOTH kinds
      // now — the core decides what a tap means, and a span it recognises as a
      // date opens the calendar.
      const strong = doc.createElement("strong");
      strong.dataset.seg = "identified";
      strong.dataset.paramId = seg.param.id;
      const identifiedClasses = ["magicx-aia-segment", "magicx-aia-segment--completed"];
      // Same in-progress affordance a re-edited param gets: while the calendar
      // is open for this span, it should look picked rather than idle.
      if (seg.param.id === editingParamId) identifiedClasses.push("magicx-aia-segment--editing");
      strong.className = identifiedClasses.join(" ");
      strong.style.letterSpacing = chipTracking(seg.value.length);
      strong.textContent = seg.value;
      // Identified chips look the same as completed ones, so they get the same "×".
      if (showChipRemove) strong.appendChild(chipRemoveMark(doc, seg.param.id));
      frag.appendChild(strong);
    } else {
      frag.appendChild(doc.createTextNode(seg.value));
    }
  }
  if (composing) {
    // Keep only the composing syllable in the IME's node, and draw the rest before it.
    composing.node.deleteData(0, composing.node.data.length - composing.syllable.length);
    for (const child of Array.from(input.childNodes)) if (child !== composing.node) child.remove();
    input.insertBefore(frag, composing.node);
    input.dataset.aiaTextLength = String(newLength + composing.syllable.length);
    return;
  }
  input.replaceChildren(frag);
  input.dataset.aiaTextLength = String(newLength);

  if (savedOffset != null) {
    // Restore the caret to where the browser left it (clamped to the new
    // text length). Callers that need the caret at a specific position
    // (e.g. Tab-on-placeholder, edit-mode replacement) schedule their own
    // `setCursorOffset` via `queueMicrotask` after the store mutation.
    setCursorOffset(input, Math.max(0, Math.min(savedOffset, newLength)));
  } else if (editorHasFocus) {
    // The editor has focus but its caret could not be read (an engine that
    // reports a shadow-tree selection only as its host, with no
    // `getComposedRanges()` to see through it — iOS before 17). Rebuilding the
    // content just collapsed the live selection to the front of the editor,
    // so the next keystroke would land at index 0 and typing would come out
    // reversed. The end of the text is where a caret that was typing sits;
    // never leave a focused editor at zero.
    setCursorOffset(input, newLength);
  }
}

/**
 * The text node an IME composes in, and the syllable it holds beyond the
 * committed text. Null when the editor shows only the committed text, so a
 * redraw loses nothing. "unsafe" when the syllable is not at the end of the
 * last text node: the redraw then waits until the composition ends.
 */
function composingTail(
  input: HTMLElement,
  segments: Segment[],
): { node: Text; syllable: string } | null | "unsafe" {
  const committed = segments.map((s) => s.value).join("");
  const shown = extractPlainText(input);
  if (shown === committed) return null;
  if (!shown.startsWith(committed)) return "unsafe";
  const syllable = shown.slice(committed.length);
  const node = input.lastChild;
  // nodeType, not instanceof: the editor can live in another window (an iframe).
  if (node?.nodeType !== Node.TEXT_NODE || !(node as Text).data.endsWith(syllable)) return "unsafe";
  return { node: node as Text, syllable };
}

/**
 * A faint "×" after a chip's text that removes the chip in one tap. Like the
 * chip icon, it opts out of contentEditable so it adds no characters to any
 * caret offset. It carries no listener: attachChipRemove handles the press on
 * the editable. Hidden from assistive tech, which could not activate it:
 * Backspace at the chip's end is the keyboard path.
 */
function chipRemoveMark(doc: Document, paramId: string): HTMLElement {
  const remove = doc.createElement("span");
  remove.className = "magicx-aia-segment-remove";
  remove.setAttribute("contenteditable", "false");
  remove.setAttribute("aria-hidden", "true");
  remove.dataset.aiaChipRemove = paramId;
  remove.innerHTML =
    '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5"/></svg>';
  return remove;
}
