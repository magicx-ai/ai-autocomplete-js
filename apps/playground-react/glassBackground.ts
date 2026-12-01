interface HSL {
  h: number;
  s: number;
  l: number;
}

function hexToHsl(hex: string): HSL {
  const clean = hex.replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/**
 * Derive a scrollbar thumb color from a base dropdown background color.
 * Shifts lightness away from the base so the thumb stays visible regardless
 * of whether the dropdown is light or dark.
 */
export function buildGlassScrollbarThumb(color: string): string {
  const { l } = hexToHsl(color);
  const dir = l <= 50 ? 1 : -1;
  const thumb = clamp(l + dir * 40);
  return `hsla(0, 0%, ${thumb}%, 0.5)`;
}
