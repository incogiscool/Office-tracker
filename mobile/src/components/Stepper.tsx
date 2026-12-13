import * as Haptics from "expo-haptics";
import { Pressable, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface StepperProps {
  label: string;
  /** Rendered value, e.g. "08:45". */
  display: string;
  onDecrement: () => void;
  onIncrement: () => void;
  canDecrement?: boolean;
  canIncrement?: boolean;
  /** Optional bigger jumps (e.g. ±1 h). */
  onBigDecrement?: () => void;
  onBigIncrement?: () => void;
}

function StepButton({ label, onPress, disabled }: { label: string; onPress?: () => void; disabled?: boolean }) {
  const t = useTheme();
  if (!onPress) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({
        minWidth: 40,
        height: 36,
        paddingHorizontal: 8,
        borderRadius: t.radii.sm,
        backgroundColor: t.colors.surfaceAlt,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Txt variant="bodyStrong" tone="accent">
        {label}
      </Txt>
    </Pressable>
  );
}

export function Stepper(p: StepperProps) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
      <Txt variant="bodyStrong" style={{ flex: 1 }}>
        {p.label}
      </Txt>
      <StepButton label="−−" onPress={p.onBigDecrement} disabled={p.canDecrement === false} />
      <StepButton label="−" onPress={p.onDecrement} disabled={p.canDecrement === false} />
      <Txt variant="heading" style={{ minWidth: 64, textAlign: "center", fontVariant: ["tabular-nums"] }}>
        {p.display}
      </Txt>
      <StepButton label="+" onPress={p.onIncrement} disabled={p.canIncrement === false} />
      <StepButton label="++" onPress={p.onBigIncrement} disabled={p.canIncrement === false} />
    </View>
  );
}
