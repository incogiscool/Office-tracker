import * as Haptics from "expo-haptics";
import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "md" | "lg" | "sm";
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({ title, onPress, variant = "primary", size = "md", loading, disabled, icon, style }: ButtonProps) {
  const t = useTheme();
  const c = t.colors;
  const bg = { primary: c.accent, secondary: c.accentSoft, danger: c.dangerSoft, ghost: "transparent" }[variant];
  const fg = { primary: c.onAccent, secondary: c.accent, danger: c.danger, ghost: c.accent }[variant];
  const height = { sm: 34, md: 46, lg: 56 }[size];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [
        {
          height,
          paddingHorizontal: size === "sm" ? t.spacing.md : t.spacing.xl,
          borderRadius: t.radii.pill,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: t.spacing.sm,
          opacity: off ? 0.5 : pressed ? 0.8 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Txt variant={size === "lg" ? "heading" : size === "sm" ? "caption" : "bodyStrong"} style={{ color: fg }}>
          {icon ? `${icon}  ${title}` : title}
        </Txt>
      )}
    </Pressable>
  );
}
