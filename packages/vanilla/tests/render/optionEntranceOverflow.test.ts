import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The option rows' entrance rise must not run on the grid cell itself. A
 * transformed box extends its scroll container's scrollable area, so cells
 * rising from below made the options grid overflow for the length of the
 * entrance whenever nothing under the grid absorbed it (product strip,
 * optionsPosition="above"): a scrollbar flashed in and out and the second
 * column shifted sideways by its width (playground, 2026-09-15). The rise
 * therefore runs on the inner content, inside a cell that clips its overflow.
 *
 * The fade must not run on the cell either. The cell is the tappable element,
 * and iOS Safari drops a tap on an element whose own opacity is mid-animation:
 * its tap-or-hover pass counts the change as content changing under the
 * finger, fires the hover events (the row highlights) and never the click
 * (iOS 18.2 Simulator, 2026-09-24 — a tap on a row at opacity 0.84 was
 * dropped; the same tap with the fade on the inner span went through, and so
 * did a tap on the pill bar's native <button> mid-fade). So the whole entrance
 * runs on the inner content and the cell animates nothing.
 *
 * The parity test pins that the three copies agree; this pins the split.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

/** Body of the rule whose selector list is exactly `selector` (at column 0 —
 *  the indented `cell,\n  content` list inside the reduced-motion block is
 *  skipped). */
function rule(css: string, selector: string): string {
  const flat = `\n${css.replace(/\/\*[\s\S]*?\*\//g, "")}`;
  const start = flat.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`no rule for selector: ${selector}`);
  return flat.slice(start, flat.indexOf("}", start));
}

/** Bodies of every rule whose selector list is exactly `selector`. */
function rules(css: string, selector: string): string[] {
  const flat = `\n${css.replace(/\/\*[\s\S]*?\*\//g, "")}`;
  const out: string[] = [];
  for (
    let at = flat.indexOf(`\n${selector} {`);
    at !== -1;
    at = flat.indexOf(`\n${selector} {`, at + 1)
  ) {
    out.push(flat.slice(at, flat.indexOf("}", at)));
  }
  return out;
}

const COPIES = [
  {
    name: "vanilla",
    css: read("packages/vanilla/src/styles.css"),
    cell: ".magicx-aia-option",
    content: ".magicx-aia-option-content",
    rise: "magicx-aia-optionRiseIn",
    fade: "magicx-aia-optionFadeIn",
    highlighted: ".magicx-aia-option--highlighted",
  },
  {
    name: "react",
    css: read("packages/react/src/components/SuggestionItem.module.css"),
    cell: ".item",
    content: ".content",
    rise: "riseIn",
    fade: "fadeIn",
    highlighted: ".highlighted",
  },
  {
    name: "angular",
    css: read("packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css"),
    cell: ".aia-suggestion-item",
    content: ".aia-suggestion-content",
    rise: "aiaSuggestionRiseIn",
    fade: "aiaSuggestionFadeIn",
    highlighted: ".aia-suggestion-item-highlighted",
  },
];

describe.each(
  COPIES,
)("$name: the entrance rise stays out of the grid's scrollable area", (copy) => {
  it("the cell clips its overflow instead of letting it show", () => {
    const cell = rule(copy.css, copy.cell);
    expect(cell).toContain("overflow: clip;");
    expect(cell).not.toContain("overflow: visible;");
  });

  it("the cell animates nothing; both the rise and the fade run on the inner content", () => {
    const cell = rule(copy.css, copy.cell);
    expect(cell).not.toContain(copy.rise);
    // A tap on a row whose own opacity is animating never becomes a click on
    // iOS Safari, so the row must not carry the fade (or any animation).
    expect(cell).not.toContain(copy.fade);
    expect(cell).not.toMatch(/animation(-[a-z]+)?:/);
    const content = rule(copy.css, copy.content).replace(/\s+/g, " ");
    expect(content).toContain(`animation: ${copy.rise} 340ms cubic-bezier(0.2, 0.8, 0.2, 1) both,`);
    expect(content).toContain(`, ${copy.fade} 340ms cubic-bezier(0.2, 0.8, 0.2, 1) both;`);
    expect(content).toContain("animation-delay: var(--aia-option-enter-delay, 0ms);");
  });

  it("each entrance keyframe also moves a property Chrome paints normally", () => {
    // Regression: after a pick with the pointer off the panel, an option could
    // stay invisible until it was hovered. Chrome runs an animation of only
    // opacity or transform apart from normal painting, and a row still running
    // one when the panel's dissolve ended stayed on its first frame. A keyframe
    // that also moves `outline-offset` keeps the entrance with normal painting.
    const flat = copy.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
    for (const name of [copy.rise, copy.fade]) {
      const frames = flat.match(new RegExp(`@keyframes ${name} \\{ from \\{([^}]*)\\}`));
      expect(frames?.[1], name).toContain("outline-offset: 0.5px;");
    }
  });

  it("the live-match step back never changes the row's own opacity", () => {
    // Same iOS rule: the dimming is a filter on the inner content.
    for (const body of rules(copy.css, copy.cell)) {
      expect(body).not.toMatch(/opacity/);
    }
    expect(copy.css).toMatch(
      new RegExp(`${copy.content.replace(".", "\\.")} \\{\\s*filter: opacity\\(0\\.42\\);`),
    );
  });

  it("the live-match dim spares the keyboard-highlighted row", () => {
    const flat = copy.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
    const dim = flat.match(/\[role="listbox"\]:has\([^{]*\{ filter: opacity\(0\.42\); \}/);
    expect(dim?.[0]).toContain(`:not(${copy.highlighted})`);
  });

  it("reduced motion also stops the live-match transitions", () => {
    const flat = copy.css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
    const blocks = flat.split("@media (prefers-reduced-motion: reduce)").slice(1);
    expect(
      blocks.some(
        (b) => b.includes(copy.content) && b.split("}}")[0].includes("transition-duration: 0s"),
      ),
    ).toBe(true);
  });

  it("the fade starts from fully transparent (it is safe to now that it is off the row)", () => {
    expect(copy.css).toMatch(new RegExp(`@keyframes ${copy.fade} \\{\\s*from \\{\\s*opacity: 0;`));
  });

  it("reduced motion collapses the content's rise too", () => {
    expect(copy.css).toMatch(
      new RegExp(`prefers-reduced-motion: reduce\\) \\{[^}]*${copy.content.replace(".", "\\.")}`),
    );
  });
});
