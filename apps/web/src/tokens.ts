/** Palette shared with styles.css. Each value is asserted in tokens.test.ts. */
export const palette = {
  bg: "#07140e",
  surface: "#10241b",
  card: "#143026",
  ink: "#f4f7f4",
  muted: "#c5ddd2",
  gold: "#f3d48a",
  link: "#b6f3d4",
  button: "#34c784",
  buttonInk: "#042116",
  danger: "#ff8d9a",
  dangerInk: "#2a0a10",
  pass: "#f6f1e4",
  passBg: "#0b5232",
  okInk: "#e7fff3",
  okBg: "#123d2a",
  badInk: "#ffe4e8",
  badBg: "#3d1820",
} as const;

/** WCAG contrast ratio between two #rrggbb colors. */
export function contrastRatio(foreground: string, background: string): number {
  const channel = (hex: string, index: number) => {
    const value = parseInt(hex.replace("#", "").slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) =>
    0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 2) + 0.0722 * channel(hex, 4);
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}
