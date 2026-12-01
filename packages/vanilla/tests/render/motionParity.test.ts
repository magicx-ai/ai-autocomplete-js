import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The typing and chip motion is written three times (vanilla, React, Angular
 * stylesheets). This pins that every copy carries the same timings, so one
 * copy can't drift from the others.
 */
const ROOT = path.resolve(__dirname, "../../../..");
const read = (...files: string[]) =>
  files
    .map((f) => fs.readFileSync(path.join(ROOT, f), "utf8"))
    .join("\n")
    .replace(/\s+/g, " ");

const COPIES = [
  {
    name: "vanilla",
    css: read("packages/vanilla/src/styles.css"),
  },
  {
    name: "react",
    css: read(
      "packages/react/src/AIAutocomplete.module.css",
      "packages/react/src/components/SubmitButton.module.css",
      "packages/react/src/components/SuggestionItem.module.css",
    ),
  },
  {
    name: "angular",
    css: read(
      "packages/angular/src/lib/ai-autocomplete/ai-autocomplete.component.css",
      "packages/angular/src/lib/internal/submit-button/submit-button.component.css",
      "packages/angular/src/lib/internal/suggestion-item/suggestion-item.component.css",
    ),
  },
];

const SHARED = [
  // word → chip
  "ChipForm 300ms ease both",
  "TileGrow 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
  "TileSpring 380ms cubic-bezier(0.3, 1.5, 0.5, 1) both",
  "TileFade 200ms ease both",
  "ImageGrow 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
  // live match
  "transition: filter 180ms ease;",
  "filter: opacity(0.42);",
  // text box growth
  "transition: height 340ms cubic-bezier(0.2, 0.8, 0.2, 1);",
  // ready
  ":where([data-aia-ready]:not(:disabled))",
  "transform: scale(1.08);",
];

describe.each(COPIES)("$name: typing and chip motion", (copy) => {
  it.each(SHARED)("carries %s", (needle) => {
    expect(copy.css).toContain(needle);
  });
});
