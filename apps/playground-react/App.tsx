import type { AutocompleteResult, OptionOverrides } from "@magicx-eng/ai-autocomplete-react";
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-react";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { demoProducts } from "./demoProducts";
import { buildGlassScrollbarThumb } from "./glassBackground";
import "./checkmark.css";

type PillPlacement = "inline" | "dropdown" | "hidden";
type OptionsPosition = "above" | "below";
type BgType = "solid" | "glass";
/**
 * Where the product strip's cards come from: the items the `/suggest`
 * response reports (the SDK default), the in-memory demo catalogue wired
 * through a custom `products` config, or no strip at all.
 */
type ProductSource = "server" | "demo" | "off";
const PRODUCT_SOURCE_LABELS: Record<ProductSource, string> = {
  server: "Server items",
  demo: "Demo catalogue",
  off: "Off",
};

// Runtime-injected options, keyed by the custom field's name exactly as typed
// in Edit Logic — "pizza_type" stays "pizza_type", "pizza type" stays
// "pizza type". Add entries here to test option injection against your product.
// Option previews (dev only, see optionPreview.ts) need a picture big enough to compare.
const OPTION_PREVIEW_STYLE = (
  import.meta.env.VITE_OPTION_PREVIEW ? { "--aia-option-image-size": "96px" } : {}
) as React.CSSProperties;

const OPTION_OVERRIDES: OptionOverrides = {
  "pizza type": () => [
    { text: "Margherita", icon: "🍕", is_tappable: true, kind: null },
    { text: "Pepperoni", icon: "🍕", is_tappable: true, kind: null },
    { text: "Quattro Formaggi", icon: "🍕", is_tappable: true, kind: null },
    { text: "Hawaiian", icon: "🍕", is_tappable: true, kind: null },
    { text: "Veggie Supreme", icon: "🍕", is_tappable: true, kind: null },
    { text: "BBQ Chicken", icon: "🍕", is_tappable: true, kind: null },
  ],
  "pasta type": () => [
    { text: "Spaghetti Carbonara", icon: "🍝", is_tappable: true, kind: null },
    { text: "Penne Arrabbiata", icon: "🍝", is_tappable: true, kind: null },
    { text: "Fettuccine Alfredo", icon: "🍝", is_tappable: true, kind: null },
    { text: "Lasagna", icon: "🍝", is_tappable: true, kind: null },
    { text: "Pesto Linguine", icon: "🍝", is_tappable: true, kind: null },
  ],
  "order type": () => [
    { text: "Delivery", icon: "🛵", is_tappable: true, kind: null },
    { text: "Pickup", icon: "🛍️", is_tappable: true, kind: null },
    { text: "Dine-in", icon: "🍽️", is_tappable: true, kind: null },
  ],
};

// --- Color vars (light/dark per mode) ---

const COLOR_VAR_NAMES = [
  "--aia-written-text-color",
  "--aia-pill-color",
  "--aia-pill-bg",
  "--aia-option-color",
  "--aia-option-color-selected",
] as const;

type ColorVarName = (typeof COLOR_VAR_NAMES)[number];
type ModeColors = Record<ColorVarName, { light: string; dark: string }>;

function defaultModeColors(): ModeColors {
  return {
    "--aia-written-text-color": { light: "#000000", dark: "#ffffff" },
    "--aia-pill-color": { light: "#333539", dark: "#b0b0b0" },
    "--aia-pill-bg": { light: "#bdbdbd", dark: "#bdbdbd" },
    "--aia-option-color": { light: "#1a1b1d", dark: "#e7e7e7" },
    "--aia-option-color-selected": { light: "#000000", dark: "#ffffff" },
  };
}

// --- App ---

function getSystemMode(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function App() {
  // Behavior settings
  const [pillPlacement, setPillPlacement] = useState<PillPlacement>("dropdown");
  const [mode, setMode] = useState<"light" | "dark">(getSystemMode);
  const [optionsPosition, setOptionsPosition] = useState<OptionsPosition>("below");
  const [animations, setAnimations] = useState(true);
  const [productSource, setProductSource] = useState<ProductSource>("server");
  // The catalog report (`custom_fields`) the latest response carried — read
  // off `onResult`, which fires after every applied response.
  const [catalogReport, setCatalogReport] = useState<AutocompleteResult["custom_fields"]>();
  const [showOptionIcons, setShowOptionIcons] = useState(true);
  const [showChipIcons, setShowChipIcons] = useState(true);
  const [showOptionImages, setShowOptionImages] = useState(true);
  const [showChipImages, setShowChipImages] = useState(true);
  const [showChipRemove, setShowChipRemove] = useState(false);
  const [showOptionCounts, setShowOptionCounts] = useState(true);
  const [dropdownTrigger, setDropdownTrigger] = useState<"auto" | "manual" | "hidden">("auto");
  const [bgType, setBgType] = useState<BgType>("solid");

  // Single-value settings (shared between modes)
  const [writtenTextFontSize, setWrittenTextFontSize] = useState("16px");
  const [pillFontSize, setPillFontSize] = useState("16px");
  const [optionFontSize, setOptionFontSize] = useState("16px");
  // The word after an option's item count ("items"); blank for the number alone.
  const [countUnit, setCountUnit] = useState("items");
  const [dropdownBgColor, setDropdownBgColor] = useState<{ light: string; dark: string }>({
    light: "#ffffff",
    dark: "#000000",
  });

  // Per-mode color settings
  const [modeColors, setModeColors] = useState<ModeColors>(defaultModeColors);

  const [showCheckmark, setShowCheckmark] = useState(false);
  const checkmarkTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previewRef = useRef<HTMLDivElement>(null);
  const styleRef = useRef<HTMLStyleElement | null>(null);

  useEffect(() => {
    return () => clearTimeout(checkmarkTimerRef.current);
  }, []);

  // Apply single-value CSS vars (font sizes) on .magicx-aia
  useEffect(() => {
    const el = previewRef.current?.querySelector<HTMLElement>(".magicx-aia");
    if (!el) return;

    const vars: Record<string, string> = {
      "--aia-written-text-font-size": writtenTextFontSize,
      "--aia-pill-font-size": pillFontSize,
      "--aia-option-font-size": optionFontSize,
    };

    for (const [key, value] of Object.entries(vars)) {
      if (value) {
        el.style.setProperty(key, value);
      } else {
        el.style.removeProperty(key);
      }
    }
    // A CSS string token: quoted, and set even when blank (blank = no unit).
    el.style.setProperty("--aia-option-count-unit", JSON.stringify(countUnit));
  }, [writtenTextFontSize, pillFontSize, optionFontSize, countUnit]);

  // Apply bgType + bgColor to dropdown container
  useEffect(() => {
    const dropdown = previewRef.current?.querySelector<HTMLElement>("[data-aia-dropdown]");
    if (!dropdown) return;
    const activeColor = dropdownBgColor[mode];
    if (bgType === "solid") {
      // Solid is the library default. Retint through --aia-surface rather than
      // painting `background` directly: the surface token is what the footer's
      // hint / branding fills read, so an inline background would leave them
      // showing the theme's color instead of the picked one.
      dropdown.removeAttribute("data-aia-surface");
      if (activeColor) {
        dropdown.style.setProperty("--aia-surface", activeColor);
      } else {
        dropdown.style.removeProperty("--aia-surface");
      }
      dropdown.style.removeProperty("--aia-dropdown-bg");
    } else {
      // Glass: opt into the frosted surface and feed the picked color to the
      // bg-tinted shadow layers.
      dropdown.setAttribute("data-aia-surface", "glass");
      dropdown.style.removeProperty("--aia-surface");
      if (activeColor) {
        dropdown.style.setProperty("--aia-dropdown-bg", activeColor);
      } else {
        dropdown.style.removeProperty("--aia-dropdown-bg");
      }
    }
    if (activeColor) {
      dropdown.style.setProperty("--aia-scrollbar-thumb", buildGlassScrollbarThumb(activeColor));
    } else {
      dropdown.style.removeProperty("--aia-scrollbar-thumb");
    }
  }, [bgType, dropdownBgColor, mode]);

  // Inject <style> for mode-scoped color overrides
  useEffect(() => {
    if (!styleRef.current) {
      styleRef.current = document.createElement("style");
      document.head.appendChild(styleRef.current);
    }
    let lightRules = "";
    let darkRules = "";
    for (const name of COLOR_VAR_NAMES) {
      const { light, dark } = modeColors[name];
      if (light) lightRules += `  ${name}: ${light};\n`;
      if (dark) darkRules += `  ${name}: ${dark};\n`;
    }
    let css = "";
    if (lightRules) css += `.magicx-aia[data-mode="light"] {\n${lightRules}}\n`;
    if (darkRules) css += `.magicx-aia[data-mode="dark"] {\n${darkRules}}\n`;
    styleRef.current.textContent = css;
    return () => {
      if (styleRef.current) {
        styleRef.current.remove();
        styleRef.current = null;
      }
    };
  }, [modeColors]);

  const handleSubmit = useCallback((result: AutocompleteResult) => {
    // biome-ignore lint/suspicious/noConsole: playground only
    console.log("Submitted:", result);
    setShowCheckmark(true);
    clearTimeout(checkmarkTimerRef.current);
    checkmarkTimerRef.current = setTimeout(() => setShowCheckmark(false), 3000);
  }, []);

  const updateColor = useCallback(
    (name: ColorVarName, modeKey: "light" | "dark", value: string) => {
      setModeColors((prev) => ({
        ...prev,
        [name]: { ...prev[name], [modeKey]: value },
      }));
    },
    [],
  );

  const isLight = mode === "light";
  const theme = useTheme(mode);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        background: isLight ? "#f1f5f9" : "#0B0247",
        fontFamily: "'Inter', sans-serif",
        transition: "background 0.3s",
      }}
    >
      {/* Left 80%: preview — input vertically centered */}
      <div
        style={{
          width: "70%",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: "1028px",
            maxWidth: "80%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            paddingBottom: "140px",
          }}
        >
          <div style={{ marginBottom: "36px" }}>
            <p
              style={{
                color: isLight ? "#64748b" : "#fff",
                fontSize: "19px",
                lineHeight: "30px",
                margin: "0 0 12px 3px",
                transition: "color 0.3s",
              }}
            >
              Intent-1
            </p>
          </div>
          <div ref={previewRef} style={{ position: "relative", ...OPTION_PREVIEW_STYLE }}>
            <AIAutocomplete
              // Start unfocused so clicking into the box demonstrates the
              // panel expanding open (the SDK default autoFocus would open it
              // before anyone is looking).
              autoFocus={false}
              onSubmit={handleSubmit}
              optionOverrides={OPTION_OVERRIDES}
              pillPlacement={pillPlacement}
              mode={mode}
              optionsPosition={optionsPosition}
              animations={animations}
              dropdownTrigger={dropdownTrigger}
              apiConfig={{
                // Public key (pk_v1_...) sent as a Bearer token — the SDK default.
                endpoint: import.meta.env.VITE_API_ENDPOINT,
                apiKey: import.meta.env.VITE_API_KEY,
                appIdentifier: import.meta.env.VITE_APP_IDENTIFIER,
              }}
              closeDropdownOnBlur={true}
              showNonTappableOptions={false}
              showProducts={productSource !== "off"}
              products={productSource === "demo" ? demoProducts : undefined}
              onResult={(result) => setCatalogReport(result.custom_fields)}
              showOptionIcons={showOptionIcons}
              showChipIcons={showChipIcons}
              showOptionImages={showOptionImages}
              showChipImages={showChipImages}
              showChipRemove={showChipRemove}
              showOptionCounts={showOptionCounts}
              onProductSelect={(product) => {
                // The SDK deliberately does not navigate — the integration decides.
                // biome-ignore lint/suspicious/noConsole: playground only
                console.log("Product selected:", product);
              }}
            />
            <div className={`checkmark ${showCheckmark ? "visible" : ""}`}>
              <svg
                width="72"
                height="72"
                viewBox="0 0 24 24"
                fill="none"
                role="img"
                aria-label="Success"
              >
                <circle cx="12" cy="12" r="12" fill="#34C759" />
                <path
                  d="M7 12.5l3.5 3.5L17 9"
                  stroke="#000"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="checkmark-path"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Right 20%: settings panel */}
      <div
        style={{
          width: "30%",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0px",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            ...panelStyle,
            width: "100%",
            maxWidth: "340px",
            maxHeight: "95vh",
            overflowY: "auto",
            background: theme.panelBg,
            borderColor: theme.panelBorder,
            transition: "background 0.3s, border-color 0.3s",
          }}
        >
          {/* Color mode */}
          <SectionTitle theme={theme}>Mode</SectionTitle>
          <ModeToggle value={mode} onChange={setMode} theme={theme} />

          {/* Written Text */}
          <SectionTitle theme={theme}>Written text</SectionTitle>
          <SettingRow label="Font size" theme={theme}>
            <PillInput
              value={writtenTextFontSize}
              onChange={setWrittenTextFontSize}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Font color" theme={theme}>
            <ColorPillInput
              value={modeColors["--aia-written-text-color"][mode]}
              onChange={(v) => updateColor("--aia-written-text-color", mode, v)}
              theme={theme}
            />
          </SettingRow>

          {/* Parameter Pills */}
          <SectionTitle theme={theme}>Parameter pills</SectionTitle>
          <SettingRow label="Show" theme={theme}>
            <Dropdown
              value={
                pillPlacement === "inline"
                  ? "In-line"
                  : pillPlacement === "dropdown"
                    ? "In-dropdown"
                    : "Don't show"
              }
              options={["In-line", "In-dropdown", "Don't show"]}
              onChange={(v) =>
                setPillPlacement(
                  v === "In-line" ? "inline" : v === "In-dropdown" ? "dropdown" : "hidden",
                )
              }
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Font size" theme={theme}>
            <PillInput value={pillFontSize} onChange={setPillFontSize} theme={theme} />
          </SettingRow>
          <SettingRow label="Font color" theme={theme}>
            <ColorPillInput
              value={modeColors["--aia-pill-color"][mode]}
              onChange={(v) => updateColor("--aia-pill-color", mode, v)}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Bg color" theme={theme}>
            <ColorPillInput
              value={modeColors["--aia-pill-bg"][mode]}
              onChange={(v) => updateColor("--aia-pill-bg", mode, v)}
              theme={theme}
            />
          </SettingRow>

          {/* Dropdown Options */}
          <SectionTitle theme={theme}>Dropdown options</SectionTitle>
          <SettingRow label="Show" theme={theme}>
            <Dropdown
              value={
                dropdownTrigger === "auto"
                  ? "Auto"
                  : dropdownTrigger === "manual"
                    ? "On pill tap"
                    : "Don't show"
              }
              options={["Auto", "On pill tap", "Don't show"]}
              onChange={(v) =>
                setDropdownTrigger(
                  v === "Auto" ? "auto" : v === "On pill tap" ? "manual" : "hidden",
                )
              }
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Position" theme={theme}>
            <Dropdown
              value={optionsPosition === "below" ? "Below" : "Above"}
              options={["Below", "Above"]}
              onChange={(v) => setOptionsPosition(v === "Below" ? "below" : "above")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Bg type" theme={theme}>
            <Dropdown
              value={bgType === "glass" ? "Glass" : "Solid"}
              options={["Glass", "Solid"]}
              onChange={(v) => setBgType(v === "Glass" ? "glass" : "solid")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Bg color" theme={theme}>
            <ColorPillInput
              value={dropdownBgColor[mode]}
              onChange={(v) => setDropdownBgColor((prev) => ({ ...prev, [mode]: v }))}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Font size" theme={theme}>
            <PillInput value={optionFontSize} onChange={setOptionFontSize} theme={theme} />
          </SettingRow>
          <SettingRow label="Font color" theme={theme}>
            <ColorPillInput
              value={modeColors["--aia-option-color"][mode]}
              onChange={(v) => updateColor("--aia-option-color", mode, v)}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Font color (selected)" theme={theme}>
            <ColorPillInput
              value={modeColors["--aia-option-color-selected"][mode]}
              onChange={(v) => updateColor("--aia-option-color-selected", mode, v)}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Option icons" theme={theme}>
            <Dropdown
              value={showOptionIcons ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowOptionIcons(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Chip icons" theme={theme}>
            <Dropdown
              value={showChipIcons ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowChipIcons(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Option images" theme={theme}>
            <Dropdown
              value={showOptionImages ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowOptionImages(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Chip images" theme={theme}>
            <Dropdown
              value={showChipImages ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowChipImages(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Chip remove ×" theme={theme}>
            <Dropdown
              value={showChipRemove ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowChipRemove(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Item counts" theme={theme}>
            <Dropdown
              value={showOptionCounts ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setShowOptionCounts(v === "On")}
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Count unit" theme={theme}>
            <PillInput
              value={countUnit}
              onChange={setCountUnit}
              placeholder="items"
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Product strip" theme={theme}>
            <Dropdown
              value={PRODUCT_SOURCE_LABELS[productSource]}
              options={Object.values(PRODUCT_SOURCE_LABELS)}
              onChange={(v) =>
                setProductSource(
                  (Object.keys(PRODUCT_SOURCE_LABELS) as ProductSource[]).find(
                    (key) => PRODUCT_SOURCE_LABELS[key] === v,
                  ) ?? "server",
                )
              }
              theme={theme}
            />
          </SettingRow>
          <SettingRow label="Catalog report" theme={theme}>
            <span style={{ fontSize: "12px", color: theme.label, lineHeight: 1.4 }}>
              {catalogReport
                ? `${catalogReport.items.total} matching, ${catalogReport.items.matched.length} listed · applied ${catalogReport.applied_filters.length}, dropped ${catalogReport.dropped_filters.length}`
                : "none on the latest response"}
            </span>
          </SettingRow>
          <SettingRow label="Animation" theme={theme}>
            <Dropdown
              value={animations ? "On" : "Off"}
              options={["On", "Off"]}
              onChange={(v) => setAnimations(v === "On")}
              theme={theme}
            />
          </SettingRow>

          {/* Copy buttons */}
          <div style={{ display: "flex", gap: "8px", marginTop: "24px" }}>
            <CopyButton
              label="Copy CSS"
              theme={theme}
              getText={() =>
                generateCSS(
                  modeColors,
                  writtenTextFontSize,
                  pillFontSize,
                  optionFontSize,
                  countUnit,
                  bgType,
                  dropdownBgColor,
                )
              }
            />
            <CopyButton
              label="Copy Props"
              theme={theme}
              getText={() =>
                generateProps(pillPlacement, mode, optionsPosition, animations, dropdownTrigger)
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Code generation ---

function generateCSS(
  modeColors: ModeColors,
  writtenTextFontSize: string,
  pillFontSize: string,
  optionFontSize: string,
  countUnit: string,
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
  if (countUnit !== "items") lines.push(`  --aia-option-count-unit: ${JSON.stringify(countUnit)};`);
  if (lines.length === 1) lines.push("  /* font sizes use defaults (14px / 14px / 14px) */");
  lines.push("}");

  // Light mode colors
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

  // Dark mode colors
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
      // Solid is the library default — only emit an override when a custom
      // dropdown color is picked.
      if (color) {
        lines.push("");
        lines.push(`.my-autocomplete[data-mode="${m}"] [data-aia-dropdown] {`);
        lines.push(`  background: ${color};`);
        lines.push(`  --aia-scrollbar-thumb: ${buildGlassScrollbarThumb(color)};`);
        lines.push("}");
      }
    } else {
      // Glass: emit the full shadow stack so the snippet stands alone.
      const bgLayer = color || "transparent";
      lines.push("");
      lines.push(`.my-autocomplete[data-mode="${m}"] [data-aia-dropdown] {`);
      lines.push("  background: transparent;");
      lines.push("  border: none;");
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
      if (color) {
        lines.push(`  --aia-scrollbar-thumb: ${buildGlassScrollbarThumb(color)};`);
      }
      lines.push("}");
    }
  }

  return lines.join("\n");
}

function generateProps(
  pillPlacement: PillPlacement,
  mode: string,
  optionsPosition: OptionsPosition,
  animations: boolean,
  dropdownTrigger: "auto" | "manual" | "hidden",
): string {
  const props: string[] = [];
  if (mode !== "auto") props.push(`  mode="${mode}"`);
  if (pillPlacement !== "inline") props.push(`  pillPlacement="${pillPlacement}"`);
  if (optionsPosition !== "below") props.push(`  optionsPosition="${optionsPosition}"`);
  if (!animations) props.push("  animations={false}");
  if (dropdownTrigger !== "auto") props.push(`  dropdownTrigger="${dropdownTrigger}"`);

  if (props.length === 0)
    return '<AIAutocomplete\n  className="my-autocomplete"\n  onSubmit={handleSubmit}\n/>';
  return `<AIAutocomplete\n  className="my-autocomplete"\n${props.join("\n")}\n  onSubmit={handleSubmit}\n/>`;
}

function CopyButton({
  label,
  theme,
  getText,
}: {
  label: string;
  theme: PanelTheme;
  getText: () => string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const handleClick = () => {
    navigator.clipboard.writeText(getText());
    setCopied(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      style={{
        flex: 1,
        padding: "10px 0",
        fontSize: "13px",
        fontFamily: "Inter, sans-serif",
        fontWeight: 500,
        border: `1px solid ${theme.panelBorder}`,
        borderRadius: "999px",
        background: copied ? theme.toggleActiveBg : "transparent",
        color: copied ? "#fff" : theme.label,
        cursor: "pointer",
        transition: "all 0.2s",
      }}
    >
      {copied ? "Copied!" : label}
    </button>
  );
}

// --- Panel theme ---

interface PanelTheme {
  title: string;
  label: string;
  inputBg: string;
  inputText: string;
  panelBg: string;
  panelBorder: string;
  toggleActiveBg: string;
  swatchBorder: string;
}

const DARK_THEME: PanelTheme = {
  title: "#ffffff",
  label: "#b0b0b0",
  inputBg: "#191a1b",
  inputText: "#ffffff",
  panelBg: "rgba(255, 255, 255, 0.04)",
  panelBorder: "#333539",
  toggleActiveBg: "#191a1b",
  swatchBorder: "rgba(255, 255, 255, 0.15)",
};

const LIGHT_THEME: PanelTheme = {
  title: "#1a1a1a",
  label: "#6b7280",
  inputBg: "#e5e7eb",
  inputText: "#1a1a1a",
  panelBg: "rgba(0, 0, 0, 0.03)",
  panelBorder: "#d1d5db",
  toggleActiveBg: "#1a1a1a",
  swatchBorder: "rgba(0, 0, 0, 0.15)",
};

function useTheme(mode: "light" | "dark"): PanelTheme {
  return mode === "light" ? LIGHT_THEME : DARK_THEME;
}

// --- Reusable components (Figma-matched) ---

function SectionTitle({ children, theme }: { children: React.ReactNode; theme: PanelTheme }) {
  return (
    <p
      style={{
        color: theme.title,
        fontSize: "16px",
        fontWeight: 600,
        margin: "24px 0 12px",
        fontFamily: "Inter, sans-serif",
        transition: "color 0.3s",
      }}
    >
      {children}
    </p>
  );
}

function SettingRow({
  label,
  children,
  theme,
}: {
  label: string;
  children: React.ReactNode;
  theme: PanelTheme;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "16px", marginBottom: "10px" }}>
      <span
        style={{
          flex: 1,
          color: theme.label,
          fontSize: "14px",
          fontFamily: "Inter, sans-serif",
          transition: "color 0.3s",
        }}
      >
        {label}
      </span>
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  );
}

function PillInput({
  value,
  onChange,
  theme,
}: {
  value: string;
  onChange: (v: string) => void;
  theme: PanelTheme;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
      style={{ ...pillInputStyle, background: theme.inputBg, color: theme.inputText }}
    />
  );
}

function ColorPillInput({
  value,
  onChange,
  theme,
}: {
  value: string;
  onChange: (v: string) => void;
  theme: PanelTheme;
}) {
  const display = value.replace(/^#/, "").toUpperCase();
  return (
    <div style={{ position: "relative" }}>
      <input
        type="text"
        value={display}
        onChange={(e) => {
          const raw = e.target.value.replace(/^#/, "");
          onChange(raw.length > 0 ? `#${raw}` : "");
        }}
        placeholder="000000"
        spellCheck={false}
        style={{ ...pillInputStyle, background: theme.inputBg, color: theme.inputText }}
      />
      <input
        type="color"
        value={value || "#000000"}
        onChange={(e) => onChange(e.target.value)}
        style={{
          position: "absolute",
          right: "10px",
          top: "50%",
          transform: "translateY(-50%)",
          width: "20px",
          height: "20px",
          padding: 0,
          border: "none",
          background: "transparent",
          cursor: "pointer",
          opacity: 0,
        }}
      />
      <div
        style={{
          position: "absolute",
          right: "10px",
          top: "50%",
          transform: "translateY(-50%)",
          width: "16px",
          height: "16px",
          borderRadius: "4px",
          background: value || "#000",
          border: `1px solid ${theme.swatchBorder}`,
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

function ModeToggle({
  value,
  onChange,
  theme,
}: {
  value: "light" | "dark";
  onChange: (v: "light" | "dark") => void;
  theme: PanelTheme;
}) {
  const inactiveColor = theme.label;
  return (
    <div
      style={{
        display: "flex",
        borderRadius: "999px",
        border: `2px solid ${theme.panelBorder}`,
        overflow: "hidden",
        marginBottom: "10px",
        transition: "border-color 0.3s",
      }}
    >
      <button
        type="button"
        onClick={() => onChange("dark")}
        style={{
          flex: 1,
          padding: "10px 0",
          fontSize: "14px",
          fontFamily: "Inter, sans-serif",
          border: "none",
          borderRadius: "999px",
          cursor: "pointer",
          background: value === "dark" ? theme.toggleActiveBg : "transparent",
          color: value === "dark" ? "#fff" : inactiveColor,
          transition: "background 0.2s, color 0.2s",
        }}
      >
        Dark
      </button>
      <button
        type="button"
        onClick={() => onChange("light")}
        style={{
          flex: 1,
          padding: "10px 0",
          fontSize: "14px",
          fontFamily: "Inter, sans-serif",
          border: "none",
          borderRadius: "999px",
          cursor: "pointer",
          background: value === "light" ? theme.toggleActiveBg : "transparent",
          color: value === "light" ? "#fff" : inactiveColor,
          transition: "background 0.2s, color 0.2s",
        }}
      >
        Light
      </button>
    </div>
  );
}

function Dropdown({
  value,
  options,
  onChange,
  theme,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  theme: PanelTheme;
}) {
  return (
    <div style={{ position: "relative" }}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...dropdownStyle, background: theme.inputBg, color: theme.inputText }}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
      <svg
        style={{
          position: "absolute",
          right: "14px",
          top: "50%",
          transform: "translateY(-50%)",
          pointerEvents: "none",
        }}
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        role="img"
        aria-label="chevron"
      >
        <path
          d="M3 4.5L6 7.5L9 4.5"
          stroke="#b0b0b0"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

// --- Styles ---

const panelStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.04)",
  borderRadius: "16px",
  padding: "20px 24px 24px",
  border: "1px solid var(--Stroke, #333539)",
};

const pillInputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 16px",
  fontSize: "14px",
  fontFamily: "Inter, sans-serif",
  background: "#191a1b",
  border: "none",
  borderRadius: "999px",
  color: "#fff",
  outline: "none",
};

const dropdownStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 36px 10px 16px",
  fontSize: "14px",
  fontFamily: "Inter, sans-serif",
  background: "#191a1b",
  border: "none",
  borderRadius: "999px",
  color: "#fff",
  outline: "none",
  cursor: "pointer",
  appearance: "none",
  WebkitAppearance: "none",
};
