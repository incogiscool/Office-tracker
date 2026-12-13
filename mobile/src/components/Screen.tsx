import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface ScreenProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Add top safe-area inset (tabs without a header). Default true. */
  safeTop?: boolean;
}

/** Scrollable screen body with a large title and pull-to-refresh. */
export function Screen({ children, title, subtitle, right, refreshing = false, onRefresh, safeTop = true }: ScreenProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      contentContainerStyle={{
        paddingTop: (safeTop ? insets.top : 0) + t.spacing.md,
        paddingBottom: t.spacing.xxxl,
        paddingHorizontal: t.spacing.lg,
        gap: t.spacing.lg,
      }}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.accent} /> : undefined
      }
    >
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: t.spacing.md }}>
          <View style={{ flex: 1 }}>
            <Txt variant="display" accessibilityRole="header">
              {title}
            </Txt>
            {subtitle ? <Txt tone="muted">{subtitle}</Txt> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </ScrollView>
  );
}

/** Section heading with an optional right-hand action. */
export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Txt variant="micro" tone="muted" accessibilityRole="header">
          {title}
        </Txt>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Coloured notice strip. */
export function Banner({
  emoji,
  text,
  tone = "warning",
  onPress,
}: {
  emoji: string;
  text: string;
  tone?: "warning" | "success" | "danger" | "accent";
  onPress?: () => void;
}) {
  const t = useTheme();
  const c = t.colors;
  const bg = { warning: c.warningSoft, success: c.successSoft, danger: c.dangerSoft, accent: c.accentSoft }[tone];
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      disabled={!onPress}
      onPress={onPress}
      style={{ flexDirection: "row", gap: t.spacing.sm, alignItems: "center", backgroundColor: bg, borderRadius: t.radii.md, padding: t.spacing.md }}
    >
      <Txt>{emoji}</Txt>
      <Txt variant="caption" style={{ flex: 1 }}>
        {text}
      </Txt>
      {onPress ? <Txt tone="muted">›</Txt> : null}
    </Pressable>
  );
}
