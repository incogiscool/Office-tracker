import { Pressable, View } from "react-native";
import { formatDuration, minutesToClock, type SortKey } from "@/lib/format";
import type { LeaderboardRow as Row } from "@/lib/types";
import { medals, useTheme } from "@/lib/theme";
import { Avatar } from "./Avatar";
import { Pill } from "./Pill";
import { Txt } from "./Txt";

/** "08:47 → 19:12", "hidden" (times hidden by the member), or null when there are no days. */
export function avgInOut(row: Row): string | null {
  if (row.avg_in_minutes != null || row.avg_out_minutes != null) {
    const a = row.avg_in_minutes != null ? minutesToClock(row.avg_in_minutes) : "—";
    const b = row.avg_out_minutes != null ? minutesToClock(row.avg_out_minutes) : "—";
    return `${a} → ${b}`;
  }
  return row.days > 0 ? "hidden" : null;
}

/** Big right-hand value for the active sort. */
export function metricFor(row: Row, sort: SortKey): { value: string; label: string } {
  switch (sort) {
    case "points":
      return { value: String(row.points), label: "pts" };
    case "hours":
      return { value: formatDuration(row.seconds), label: "in office" };
    case "in":
      return { value: row.avg_in_minutes != null ? minutesToClock(row.avg_in_minutes) : "—", label: "avg in" };
    case "out":
      return { value: row.avg_out_minutes != null ? minutesToClock(row.avg_out_minutes) : "—", label: "avg out" };
    case "streak":
      return { value: `${row.streak}`, label: "day streak" };
  }
}

export function RankMark({ rank }: { rank: number | null }) {
  const t = useTheme();
  if (rank != null && rank >= 1 && rank <= 3) {
    return <Txt style={{ fontSize: 24, lineHeight: 30 }}>{medals[rank as 1 | 2 | 3].emoji}</Txt>;
  }
  return (
    <Txt variant="bodyStrong" tone="muted" style={{ fontVariant: ["tabular-nums"], minWidth: t.spacing.xl }} align="center">
      {rank ?? "–"}
    </Txt>
  );
}

export interface LeaderboardRowProps {
  row: Row;
  rank: number | null;
  sort?: SortKey;
  isMe?: boolean;
  onPress?: () => void;
}

export function LeaderboardRow({ row, rank, sort = "points", isMe, onPress }: LeaderboardRowProps) {
  const t = useTheme();
  const metric = metricFor(row, sort);
  const times = avgInOut(row);
  const sub = [sort === "hours" ? `${row.points} pts` : formatDuration(row.seconds), times].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${rank ?? "unranked"}. ${row.name}, ${metric.value} ${metric.label}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: t.spacing.md,
        paddingVertical: t.spacing.md,
        paddingHorizontal: t.spacing.md,
        borderRadius: t.radii.md,
        backgroundColor: isMe ? t.colors.accentSoft : pressed ? t.colors.surfaceAlt : "transparent",
      })}
    >
      <View style={{ width: 30, alignItems: "center" }}>
        <RankMark rank={rank} />
      </View>
      <Avatar emoji={row.avatar_emoji} seed={row.user_id} size={42} online={row.is_in} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Txt variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {row.name}
            {isMe ? " (you)" : ""}
          </Txt>
          {row.edited ? <Txt accessibilityLabel="Edited">✏️</Txt> : null}
          {row.streak > 0 ? (
            <Txt variant="caption" style={{ color: t.colors.fire, fontWeight: "700" }}>
              🔥{row.streak}
            </Txt>
          ) : null}
          {row.paused ? <Pill label="paused" tone="warning" /> : null}
        </View>
        <Txt variant="caption" tone="muted" numberOfLines={1}>
          {sub}
        </Txt>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Txt variant="heading" style={{ fontVariant: ["tabular-nums"] }}>
          {metric.value}
        </Txt>
        <Txt variant="caption" tone="faint">
          {metric.label}
        </Txt>
      </View>
    </Pressable>
  );
}
