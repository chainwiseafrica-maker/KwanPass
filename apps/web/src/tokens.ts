/** Palette shared with styles.css ("Daylight Kente", docs/DESIGN.md). Each value is asserted in ui.test.tsx. */
export const palette = {
  bg: "#eef1ea",
  surface: "#ffffff",
  card: "#f7f9f5",
  ink: "#0f2a1f",
  muted: "#4a5d54",
  gold: "#8a6400",
  kente: "#f2b705",
  link: "#0a6b47",
  button: "#0a6b47",
  buttonInk: "#ffffff",
  danger: "#b8202b",
  dangerInk: "#ffffff",
  pass: "#fbf6e6",
  passBg: "#0d3b2a",
  okInk: "#0b4d33",
  okBg: "#e3f4ea",
  badInk: "#7a1018",
  badBg: "#fde8e8",
  warnInk: "#5c4300",
  warnBg: "#fff4cc",
  tierGold: "#5c3e0c",
  tierGoldInk: "#fff6de",
  tierSilver: "#d5dde6",
  tierSilverInk: "#1a232c",
  tierPlatinum: "#e7eef4",
  tierPlatinumInk: "#15202a",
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
