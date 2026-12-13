import { Pressable, View } from "react-native";
import type { SortKey } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/types";
import { medals, useTheme } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { metricFor } from "../LeaderboardRow";
import { Txt } from "../Txt";

export interface PodiumEntry {
  row: LeaderboardRow;
  rank: number | null;
}

const HEIGHTS = { 1: 96, 2: 72, 3: 56 } as const;

/** Top-3 podium: 2nd, 1st, 3rd from left to right. */
export function Podium({
  entries,
  sort,
  myId,
  onPress,
}: {
  entries: PodiumEntry[];
  sort: SortKey;
  myId?: string;
  onPress: (userId: string) => void;
}) {
  const t = useTheme();
  const order = [entries[1], entries[0], entries[2]].filter((e): e is PodiumEntry => !!e);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: t.spacing.sm }}>
      {order.map((e) => {
        const place = (e.rank != null && e.rank <= 3 ? e.rank : 3) as 1 | 2 | 3;
        const m = metricFor(e.row, sort);
        const first = place === 1;
        return (
          <Pressable
            key={e.row.user_id}
            accessibilityRole="button"
            accessibilityLabel={`${place}. ${e.row.name}, ${m.value} ${m.label}`}
            onPress={() => onPress(e.row.user_id)}
            style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 6, opacity: pressed ? 0.75 : 1 })}
          >
            {first ? <Txt style={{ fontSize: 22, lineHeight: 26 }}>👑</Txt> : null}
            <Avatar
              emoji={e.row.avatar_emoji}
              seed={e.row.user_id}
              size={first ? 68 : 54}
              online={e.row.is_in}
              ringColor={medals[place].color}
            />
            <Txt variant="bodyStrong" numberOfLines={1} align="center">
              {e.row.user_id === myId ? "You" : e.row.name}
              {e.row.edited ? " ✏️" : ""}
            </Txt>
            <View
              style={{
                width: "100%",
                height: HEIGHTS[place],
                borderTopLeftRadius: t.radii.md,
                borderTopRightRadius: t.radii.md,
                backgroundColor: first ? t.colors.accent : t.colors.accentSoft,
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
              }}
            >
              <Txt style={{ fontSize: 22, lineHeight: 26 }}>{medals[place].emoji}</Txt>
              <Txt variant="heading" tone={first ? "onAccent" : "accent"} style={{ fontVariant: ["tabular-nums"] }}>
                {m.value}
              </Txt>
              <Txt variant="caption" tone={first ? "onAccent" : "muted"} style={{ fontSize: 11, lineHeight: 13 }}>
                {m.label}
              </Txt>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
