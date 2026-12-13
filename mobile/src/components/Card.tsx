import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/lib/theme";

export interface CardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Default true: inner padding. */
  padded?: boolean;
  tone?: "default" | "accent" | "alt";
  onPress?: () => void;
  accessibilityLabel?: string;
}

export function Card({ children, style, padded = true, tone = "default", onPress, accessibilityLabel }: CardProps) {
  const t = useTheme();
  const bg = tone === "accent" ? t.colors.accent : tone === "alt" ? t.colors.surfaceAlt : t.colors.surface;
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: t.radii.lg,
    padding: padded ? t.spacing.lg : 0,
    borderWidth: tone === "default" ? 1 : 0,
    borderColor: t.colors.border,
    overflow: "hidden",
  };
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}
