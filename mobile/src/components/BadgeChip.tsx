import { View } from "react-native";
import { BADGES, longDate } from "@/lib/format";
import type { BadgeId } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface BadgeChipProps {
  badge: BadgeId;
  /** YYYY-MM-DD when earned; omit with `locked`. */
  earnedAt?: string | null;
  locked?: boolean;
}

/** Badge tile for a grid: emoji, name, and earned date or description. */
export function BadgeChip({ badge, earnedAt, locked }: BadgeChipProps) {
  const t = useTheme();
  const meta = BADGES[badge];
  return (
    <View
      accessible
      accessibilityLabel={`${meta.name}${locked ? ", locked" : ""}. ${meta.description}`}
      style={{
        width: "31%",
        flexGrow: 1,
        alignItems: "center",
        padding: t.spacing.md,
        gap: 4,
        borderRadius: t.radii.md,
        backgroundColor: locked ? t.colors.surfaceAlt : t.colors.accentSoft,
        borderWidth: 1,
        borderColor: locked ? t.colors.border : t.colors.accent,
        opacity: locked ? 0.6 : 1,
      }}
    >
      <Txt style={{ fontSize: 30, lineHeight: 36, opacity: locked ? 0.35 : 1 }}>{locked ? "🔒" : meta.emoji}</Txt>
      <Txt variant="caption" align="center" style={{ fontWeight: "700" }} numberOfLines={1}>
        {meta.name}
      </Txt>
      <Txt variant="caption" tone="muted" align="center" numberOfLines={2} style={{ fontSize: 11, lineHeight: 14 }}>
        {locked || !earnedAt ? meta.description : longDate(earnedAt)}
      </Txt>
    </View>
  );
}

/** Small inline badge emoji row (used in leaderboard/member headers). */
export function BadgeEmojis({ badges }: { badges: BadgeId[] }) {
  if (badges.length === 0) return null;
  return <Txt variant="caption">{badges.map((b) => BADGES[b].emoji).join(" ")}</Txt>;
}
