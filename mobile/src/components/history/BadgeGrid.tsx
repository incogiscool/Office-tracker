import { View } from "react-native";
import { BADGE_ORDER } from "@/lib/format";
import type { BadgeRow } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { BadgeChip } from "../BadgeChip";

export function BadgeGrid({ badges }: { badges: BadgeRow[] }) {
  const t = useTheme();
  const earned = new Map(badges.map((b) => [b.badge, b.earned_at]));
  const order = [...BADGE_ORDER].sort((a, b) => Number(earned.has(b)) - Number(earned.has(a)));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
      {order.map((b) => (
        <BadgeChip key={b} badge={b} earnedAt={earned.get(b)} locked={!earned.has(b)} />
      ))}
    </View>
  );
}
