// Clocked design system: palettes, spacing, radii, type scale. Use `useTheme()` in components.
import { useColorScheme, type TextStyle } from "react-native";

const light = {
  bg: "#F6F5FB",
  surface: "#FFFFFF",
  surfaceAlt: "#EFEDF7",
  border: "#E3E0EE",
  text: "#17142A",
  textMuted: "#6E6987",
  textFaint: "#A19DB5",
  accent: "#6C4CF5",
  accentSoft: "#ECE7FF",
  onAccent: "#FFFFFF",
  success: "#1FB86A",
  successSoft: "#DDF6E8",
  warning: "#E59A12",
  warningSoft: "#FCF0D6",
  danger: "#E5484D",
  dangerSoft: "#FDE4E4",
  fire: "#FF7A1A",
  heat: ["#ECEAF3", "#D6CCFD", "#A893FA", "#7C5CF6", "#5634D6"] as readonly [string, string, string, string, string],
};

const dark: typeof light = {
  bg: "#0E0C18",
  surface: "#1A1728",
  surfaceAlt: "#252136",
  border: "#2E2A42",
  text: "#F4F2FC",
  textMuted: "#A6A1BF",
  textFaint: "#6D6886",
  accent: "#8B71FF",
  accentSoft: "#2A2350",
  onAccent: "#FFFFFF",
  success: "#33D17F",
  successSoft: "#15382A",
  warning: "#F2B33D",
  warningSoft: "#3A2E14",
  danger: "#FF6369",
  dangerSoft: "#3D1C20",
  fire: "#FF8C3A",
  heat: ["#221E33", "#3B2F78", "#5A43B8", "#7C5CF6", "#A893FA"] as const,
};

export type Colors = typeof light;

export const palettes = { light, dark };

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radii = { sm: 8, md: 12, lg: 18, xl: 26, pill: 999 } as const;

export const typeScale = {
  hero: { fontSize: 44, lineHeight: 50, fontWeight: "800", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  display: { fontSize: 32, lineHeight: 38, fontWeight: "800", letterSpacing: -0.5 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: "700" },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof typeScale;

export const medals = {
  1: { color: "#F5C542", emoji: "🥇" },
  2: { color: "#B8C1CC", emoji: "🥈" },
  3: { color: "#D98C4A", emoji: "🥉" },
} as const;

/** Background colours for emoji avatars, picked by hashing the user id. */
export const avatarColors = [
  "#FFD6A5",
  "#FDFFB6",
  "#CAFFBF",
  "#9BF6FF",
  "#A0C4FF",
  "#BDB2FF",
  "#FFC6FF",
  "#FFADAD",
] as const;

export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return avatarColors[Math.abs(h) % avatarColors.length];
}

export interface Theme {
  dark: boolean;
  colors: Colors;
  spacing: typeof spacing;
  radii: typeof radii;
  type: typeof typeScale;
}

const lightTheme: Theme = { dark: false, colors: light, spacing, radii, type: typeScale };
const darkTheme: Theme = { dark: true, colors: dark, spacing, radii, type: typeScale };

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? darkTheme : lightTheme;
}
