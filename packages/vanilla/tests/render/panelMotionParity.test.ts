import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The open panel's close timing and its leaving ghost are written once per
 * dropdown stylesheet (vanilla, React, Angular), and the "no close delay with
 * animations off" rule once per appearance copy that has the animations-off
 * block. This pins every copy to the same rules, so one cannot drift.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (file: string) =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ");

const DROPDOWNS = [
  { name: "vanilla", css: read("packages/vanilla/src/styles.css"), root: ".magicx-aia-dropdown" },
  {
    name: "react",
    css: read("packages/react/src/AIAutocompleteDropdown.module.css"),
    root: ".dropdown",
  },
  {
    name: "angular",
    css: read(
      "packages/angular/src/lib/ai-autocomplete-dropdown/ai-autocomplete-dropdown.component.css",
    ),
    root: ".magicx-aia-dropdown",
  },
];

const APPEARANCES = [
  { name: "vanilla", css: read("packages/vanilla/src/appearance.css") },
  { name: "react", css: read("packages/react/src/appearance.css") },
  {
    name: "angular (Tier 1)",
    css: read("packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css"),
  },
];

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string | null {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return null;
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open)).trim();
}

describe.each(DROPDOWNS)("$name dropdown stylesheet: panel motion", ({ css, root }) => {
  it("waits 220ms before the close fade, so typing never blinks the panel", () => {
    expect(rule(css, root)).toContain(
      "transition: opacity 280ms cubic-bezier(0.25, 0.1, 0.25, 1) 220ms, filter 280ms cubic-bezier(0.25, 0.1, 0.25, 1) 220ms, visibility 0s linear 500ms;",
    );
  });

  it("drops the close delay under reduced motion", () => {
    // The reduced-motion rule whose selector list names the dropdown itself.
    const blocks = css.split("@media (prefers-reduced-motion: reduce) {").slice(1);
    const own = blocks
      .map((b) => b.slice(0, b.indexOf("}") + 1))
      .find((b) =>
        b
          .slice(0, b.indexOf("{"))
          .split(",")
          .some((sel) => sel.trim() === root),
      );
    expect(own).toBeDefined();
    expect(own).toContain("transition-delay: 0s;");
  });

  it("freezes the leaving ghost's own CSS motion and keeps it from catching taps", () => {
    const ghost =
      root === ".dropdown"
        ? ".dropdown :global(.magicx-aia-panel-ghost), .dropdown :global(.magicx-aia-panel-ghost *)"
        : ".magicx-aia-dropdown .magicx-aia-panel-ghost, .magicx-aia-dropdown .magicx-aia-panel-ghost *";
    expect(rule(css, ghost)).toBe(
      "animation: none !important; transition: none !important; pointer-events: none !important;",
    );
  });
});

describe.each(APPEARANCES)("$name appearance: animations off", ({ css }) => {
  it("drops every transition delay, so a closing panel does not linger", () => {
    const off = rule(
      css,
      ':where(.magicx-aia[data-animations="off"]) *, :where(.magicx-aia[data-animations="off"]) *::before, :where(.magicx-aia[data-animations="off"]) *::after',
    );
    expect(off).toContain("transition-delay: 0s !important;");
  });
});

const CLASSIC = ':where([data-aia-options-style="classic"])';

describe.each(DROPDOWNS)("$name dropdown stylesheet: classic options box", ({ css, root }) => {
  const scope = root === ".dropdown" ? `:global(${CLASSIC})` : CLASSIC;

  it("unfolds out of the input with a stroke, as before the floating box", () => {
    const closed = rule(css, `${scope} ${root}`);
    expect(closed).toContain(
      "border: 1px solid var(--aia-dropdown-border, rgba(231, 231, 231, 0.5));",
    );
    expect(closed).toContain("transform: scaleY(var(--aia-dropdown-reveal-scale, 0.02));");
    expect(closed).toContain(
      "transition: opacity 400ms cubic-bezier(0.4, 0, 0.2, 1), transform 0s 400ms, visibility 0s linear 400ms;",
    );
    expect(closed).toContain("filter: none;");
  });

  it("keeps reduced motion winning over the classic transitions", () => {
    const blocks = css.split("@media (prefers-reduced-motion: reduce) {").slice(1);
    const own = blocks
      .map((b) => b.slice(0, b.indexOf("}") + 1))
      .find((b) => b.slice(0, b.indexOf("{")).includes(`${scope} ${root}`));
    expect(own).toBeDefined();
    expect(own).toContain("transition-duration: 0s;");
    expect(own).toContain("transition-delay: 0s;");
  });
});

// Vanilla's Done row shares one rule with the product strip and See all,
// pinned in AIAutocomplete.seeAllResults.test.ts; the wrappers each write their own.
describe.each([
  { ...DROPDOWNS[1], out: "multiActionsLoadingOut", into: "multiActionsFadeIn" },
  { ...DROPDOWNS[2], out: "aiaMultiActionsLoadingOut", into: "aiaMultiActionsFadeIn" },
])("$name dropdown stylesheet: Done row loading fade", ({ css, root, out, into }) => {
  it("fades the multi-select Done row out while the next answer loads", () => {
    expect(rule(css, `${root}[data-aia-loading] [data-aia-multi-actions]`)).toBe(
      `pointer-events: none; animation: ${out} 160ms ease-in forwards;`,
    );
  });

  it("fades the Done row back in when the answer arrives", () => {
    expect(rule(css, `${root}:not([data-aia-loading]) [data-aia-multi-actions]`)).toBe(
      `animation: ${into} 160ms ease-out;`,
    );
  });
});

const GLIDE_APPEARANCES = [
  ...APPEARANCES,
  { name: "angular (shared)", css: read("packages/angular/src/lib/shared/appearance.css") },
];

describe.each(GLIDE_APPEARANCES)("$name appearance: glide", ({ css }) => {
  it("lays the content out at the width the panel lands at while it glides", () => {
    expect(
      rule(
        css,
        "[data-aia-dropdown][data-aia-glide-width] > :not(.magicx-aia-panel-ghost):not([data-aia-scroll-arrow])",
      ),
    ).toBe(
      "min-width: var(--aia-glide-content-width, auto); max-width: var(--aia-glide-content-width, none);",
    );
  });
});
