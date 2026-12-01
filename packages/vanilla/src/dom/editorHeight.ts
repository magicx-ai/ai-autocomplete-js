/**
 * Animated growth for the editor box.
 *
 * A box sized by its content jumps when a line is added, and CSS cannot
 * transition `height: auto`. So the editor's height is set explicitly to its
 * content's height on every change, and the stylesheets transition `height`
 * (EDITOR_GROW_MS, cubic-bezier(.2,.8,.2,1)) — a new line opens smoothly
 * instead of popping in. The editor still clips and scrolls past its
 * `max-height` cap; the measurement respects that cap.
 *
 * Reduced motion and `animations: false` zero the transition in CSS, so the
 * height still tracks the content, just without the slide.
 */

/** Duration of the editor's height transition — mirrors the stylesheets. */
export const EDITOR_GROW_MS = 340;

/**
 * Keeps `editor`'s explicit height equal to its content's height, measuring on
 * every content change and again EDITOR_GROW_MS later (a chip forming around a
 * word widens it over that long and can push a word onto the next line).
 * Returns a function that stops watching and hands the height back to CSS.
 */
export function watchEditorHeight(editor: HTMLElement): () => void {
  const view = editor.ownerDocument.defaultView;
  if (!view || typeof view.MutationObserver !== "function") return () => {};

  const measure = () => {
    if (!editor.isConnected) return;
    // Where the box is now (mid-transition included), then where the content
    // wants it: clearing the inline height lets the stylesheet's own sizing
    // (min-height, max-height cap) answer.
    const from = editor.style.height ? editor.getBoundingClientRect().height : 0;
    editor.style.height = "";
    const to = editor.getBoundingClientRect().height;
    // Not laid out (hidden, or no layout engine): leave the height to CSS.
    if (to === 0) return;
    // First measure, or no visible change: settle without animating.
    if (from === 0 || Math.abs(to - from) < 0.5) {
      editor.style.height = `${to}px`;
      return;
    }
    editor.style.height = `${from}px`;
    // Flush, so the transition starts from `from` rather than from auto.
    editor.getBoundingClientRect();
    editor.style.height = `${to}px`;
  };

  // Content can re-wrap with no mutation and no width change: a webfont
  // swapping in, a chip's picture loading, a theme changing the font size.
  // So the editor's children are watched for size changes too (re-observed
  // as they change), and image loads and font loading trigger a measure.
  // The editor itself is compared by width only: its height is the one this
  // watcher writes.
  let width = -1;
  const resizes =
    typeof view.ResizeObserver === "function"
      ? new view.ResizeObserver((entries) => {
          for (const entry of entries) {
            if (entry.target !== editor) {
              measure();
              return;
            }
          }
          const w = editor.getBoundingClientRect().width;
          if (Math.abs(w - width) < 0.5) return;
          width = w;
          measure();
        })
      : null;
  const observeChildren = () => {
    for (const child of Array.from(editor.children)) resizes?.observe(child);
  };

  let settle = 0;
  const onChange = () => {
    observeChildren();
    measure();
    view.clearTimeout(settle);
    settle = view.setTimeout(measure, EDITOR_GROW_MS);
  };

  const mutations = new view.MutationObserver(onChange);
  mutations.observe(editor, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-placeholder", "data-aia-empty"],
  });
  resizes?.observe(editor);
  observeChildren();
  // `load` doesn't bubble, so it is caught in the capture phase.
  editor.addEventListener("load", onChange, true);
  let stopped = false;
  editor.ownerDocument.fonts?.ready.then(() => {
    if (!stopped) measure();
  });
  measure();

  return () => {
    stopped = true;
    editor.removeEventListener("load", onChange, true);
    mutations.disconnect();
    resizes?.disconnect();
    view.clearTimeout(settle);
    editor.style.height = "";
  };
}
