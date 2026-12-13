import { Text, type TextProps } from "react-native";
import { useTheme, type Colors, type TypeVariant } from "@/lib/theme";

type Tone = "default" | "muted" | "faint" | "accent" | "success" | "warning" | "danger" | "onAccent";

const toneKey: Record<Tone, keyof Colors> = {
  default: "text",
  muted: "textMuted",
  faint: "textFaint",
  accent: "accent",
  success: "success",
  warning: "warning",
  danger: "danger",
  onAccent: "onAccent",
};

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  align?: "left" | "center" | "right";
}

/** Themed text: `<Txt variant="title" tone="muted">`. */
export function Txt({ variant = "body", tone = "default", align, style, ...rest }: TxtProps) {
  const t = useTheme();
  return (
    <Text
      {...rest}
      style={[t.type[variant], { color: t.colors[toneKey[tone]] as string }, align && { textAlign: align }, style]}
    />
  );
}
