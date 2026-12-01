import { buildGlassScrollbarThumb } from "./glass-background";
import { COLOR_VAR_NAMES, type ModeColors } from "./theme";

export type PillPlacement = "inline" | "dropdown" | "hidden";
export type OptionsPosition = "above" | "below";
export type DropdownTrigger = "auto" | "manual" | "hidden";
export type BgType = "glass" | "solid";
/**
 * Where the product strip's cards come from: the items the `/suggest`
 * response reports (the SDK default), the in-memory demo catalogue wired
 * through a custom `products` config, or no strip at all.
 */
export type ProductSource = "server" | "demo" | "off";

/**
 * Build the "Copy CSS" payload: a self-contained snippet a consumer can paste
 * into their stylesheet that reproduces the current playground state. Mirrors
 * the React playground's `generateCSS` line-for-line.
 */
export function generateCSS(
  modeColors: ModeColors,
  writtenTextFontSize: string,
  pillFontSize: string,
  optionFontSize: string,
  bgType: BgType,
  dropdownBgColor: { light: string; dark: string },
): string {
  const lines: string[] = [".my-autocomplete {"];

  if (writtenTextFontSize && writtenTextFontSize !== "14px")
    lines.push(`  --aia-written-text-font-size: ${writtenTextFontSize};`);
  if (pillFontSize && pillFontSize !== "14px")
    lines.push(`  --aia-pill-font-size: ${pillFontSize};`);
  if (optionFontSize && optionFontSize !== "14px")
    lines.push(`  --aia-option-font-size: ${optionFontSize};`);
  if (lines.length === 1) lines.push("  /* font sizes use defaults (14px / 14px / 14px) */");
  lines.push("}");

  // Light mode
  const lightLines: string[] = [];
  for (const name of COLOR_VAR_NAMES) {
    const val = modeColors[name].light;
    if (val) lightLines.push(`  ${name}: ${val};`);
  }
  if (lightLines.length > 0) {
    lines.push("");
    lines.push(`.my-autocomplete[data-mode="light"] {`);
    lines.push(...lightLines);
    lines.push("}");
  }

  // Dark mode
  const darkLines: string[] = [];
  for (const name of COLOR_VAR_NAMES) {
    const val = modeColors[name].dark;
    if (val) darkLines.push(`  ${name}: ${val};`);
  }
  if (darkLines.length > 0) {
    lines.push("");
    lines.push(`.my-autocomplete[data-mode="dark"] {`);
    lines.push(...darkLines);
    lines.push("}");
  }

  // Dropdown bg — emit per-mode rules
  for (const m of ["light", "dark"] as const) {
    const color = dropdownBgColor[m];
    if (bgType === "solid") {
      lines.push("");
      lines.push(`.my-autocomplete[data-mode="${m}"] [data-aia-dropdown] {`);
      lines.push(`  background: ${color || "#0b0247"};`);
      lines.push("  box-shadow: none;");
      lines.push("  backdrop-filter: none;");
      if (color) lines.push(`  --aia-scrollbar-thumb: ${buildGlassScrollbarThumb(color)};`);
      lines.push("}");
    } else {
      const bgLayer = color || "transparent";
      lines.push("");
      lines.push(`.my-autocomplete[data-mode="${m}"] [data-aia-dropdown] {`);
      lines.push("  background: transparent;");
      lines.push("  box-shadow:");
      lines.push("    hsla(0, 0%, 100%, 1) -3.2px -3.2px 3.2px -3.2px inset,");
      lines.push("    hsla(0, 0%, 100%, 1) 6.4px 6.4px 1.6px -8px inset,");
      lines.push(`    ${bgLayer} -6.4px 6.4px 1.6px -8px inset,`);
      lines.push(`    ${bgLayer} 6.4px -6.4px 1.6px -8px inset,`);
      lines.push("    hsla(0, 0%, 100%, 0.15) -1.6px 0px 0px -1.6px inset,");
      lines.push("    hsla(0, 0%, 100%, 0.15) 0px -1.6px 0px -1.6px inset,");
      lines.push("    hsla(0, 0%, 100%, 0.3) 0px 1.6px 0px 0px inset,");
      lines.push("    hsla(0, 0%, 100%, 0.3) 1.6px 0px 0px 0px inset,");
      lines.push("    inset 0 0 30px 5px hsla(0, 0%, 0%, 0.05),");
      lines.push("    hsla(0, 0%, 0%, 0.08) 0px 0px 30px 2px;");
      lines.push("  backdrop-filter: blur(30px);");
      if (color) lines.push(`  --aia-scrollbar-thumb: ${buildGlassScrollbarThumb(color)};`);
      lines.push("}");
    }
  }

  return lines.join("\n");
}

/**
 * Build the "Copy Props" payload — the Angular template snippet equivalent of
 * React's `generateProps`. Uses Angular's attribute-binding syntax so users
 * can paste directly into their template.
 */
export function generateProps(
  pillPlacement: PillPlacement,
  mode: "light" | "dark",
  optionsPosition: OptionsPosition,
  animations: boolean,
  dropdownTrigger: DropdownTrigger,
): string {
  const props: string[] = [];
  if (mode !== "dark") props.push(`  mode="${mode}"`);
  if (pillPlacement !== "inline") props.push(`  pillPlacement="${pillPlacement}"`);
  if (optionsPosition !== "below") props.push(`  optionsPosition="${optionsPosition}"`);
  if (!animations) props.push(`  [animations]="false"`);
  if (dropdownTrigger !== "auto") props.push(`  dropdownTrigger="${dropdownTrigger}"`);

  if (props.length === 0) {
    return '<ai-autocomplete\n  class="my-autocomplete"\n  (submitted)="handleSubmit($event)"\n></ai-autocomplete>';
  }
  return `<ai-autocomplete\n  class="my-autocomplete"\n${props.join("\n")}\n  (submitted)="handleSubmit($event)"\n></ai-autocomplete>`;
}
