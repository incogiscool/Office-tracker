import * as Haptics from "expo-haptics";
import { Pressable, ScrollView, View } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface PillProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: "default" | "success" | "warning" | "danger";
}

/** Small rounded tag; pressable when `onPress` is set. */
export function Pill({ label, selected, onPress, tone = "default" }: PillProps) {
  const t = useTheme();
  const c = t.colors;
  const toneBg = { default: c.surfaceAlt, success: c.successSoft, warning: c.warningSoft, danger: c.dangerSoft }[tone];
  const toneFg = { default: c.textMuted, success: c.success, warning: c.warning, danger: c.danger }[tone];
  const bg = selected ? c.accent : toneBg;
  const fg = selected ? c.onAccent : toneFg;
  const body = (
    <View style={{ backgroundColor: bg, borderRadius: t.radii.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
      <Txt variant="caption" style={{ color: fg, fontWeight: "700" }}>
        {label}
      </Txt>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {body}
    </Pressable>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** iOS-style segmented control. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", backgroundColor: t.colors.surfaceAlt, borderRadius: t.radii.md, padding: 3 }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: t.radii.md - 3,
              alignItems: "center",
              backgroundColor: active ? t.colors.surface : "transparent",
              shadowColor: "#000",
              shadowOpacity: active ? 0.08 : 0,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Txt variant="caption" tone={active ? "default" : "muted"} style={{ fontWeight: "700" }}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Horizontally scrolling row of choice pills. */
export function PillPicker<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
      {options.map((o) => (
        <Pill key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </ScrollView>
  );
}
