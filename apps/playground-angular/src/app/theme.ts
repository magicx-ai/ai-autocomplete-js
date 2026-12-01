export interface PanelTheme {
  title: string;
  label: string;
  inputBg: string;
  inputText: string;
  panelBg: string;
  panelBorder: string;
  toggleActiveBg: string;
  swatchBorder: string;
}

export const DARK_THEME: PanelTheme = {
  title: "#ffffff",
  label: "#b0b0b0",
  inputBg: "#191a1b",
  inputText: "#ffffff",
  panelBg: "rgba(255, 255, 255, 0.04)",
  panelBorder: "#333539",
  toggleActiveBg: "#191a1b",
  swatchBorder: "rgba(255, 255, 255, 0.15)",
};

export const LIGHT_THEME: PanelTheme = {
  title: "#1a1a1a",
  label: "#6b7280",
  inputBg: "#e5e7eb",
  inputText: "#1a1a1a",
  panelBg: "rgba(0, 0, 0, 0.03)",
  panelBorder: "#d1d5db",
  toggleActiveBg: "#1a1a1a",
  swatchBorder: "rgba(0, 0, 0, 0.15)",
};

export type ColorVarName =
  | "--aia-written-text-color"
  | "--aia-pill-color"
  | "--aia-pill-bg"
  | "--aia-option-color"
  | "--aia-option-color-selected";

export const COLOR_VAR_NAMES: ColorVarName[] = [
  "--aia-written-text-color",
  "--aia-pill-color",
  "--aia-pill-bg",
  "--aia-option-color",
  "--aia-option-color-selected",
];

export type ModeColors = Record<ColorVarName, { light: string; dark: string }>;

export function defaultModeColors(): ModeColors {
  return {
    "--aia-written-text-color": { light: "#000000", dark: "#ffffff" },
    "--aia-pill-color": { light: "#333539", dark: "#b0b0b0" },
    "--aia-pill-bg": { light: "#bdbdbd", dark: "#bdbdbd" },
    "--aia-option-color": { light: "#505050", dark: "#b0b0b0" },
    "--aia-option-color-selected": { light: "#000000", dark: "#ffffff" },
  };
}
