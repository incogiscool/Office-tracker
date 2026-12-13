import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface StatTileProps {
  label: string;
  value: string;
  emoji?: string;
  hint?: string;
}

export function StatTile({ label, value, emoji, hint }: StatTileProps) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ""}`}
      style={{
        flex: 1,
        minWidth: 96,
        backgroundColor: t.colors.surface,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.md,
        gap: 2,
      }}
    >
      <Txt variant="micro" tone="muted">
        {emoji ? `${emoji} ${label}` : label}
      </Txt>
      <Txt variant="title" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Txt>
      {hint ? (
        <Txt variant="caption" tone="faint">
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

/** Wrapping row of StatTiles. */
export function StatRow({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>{children}</View>;
}
