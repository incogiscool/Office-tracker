import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { formatClock } from "@/lib/format";
import type { WhoIsInRow } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { EmptyState } from "../States";
import { Txt } from "../Txt";

export function WhoIsIn({
  rows,
  myId,
  timeZone,
  showOffice,
}: {
  rows: WhoIsInRow[];
  myId?: string;
  timeZone: string;
  showOffice: boolean;
}) {
  const t = useTheme();
  if (rows.length === 0) {
    return <EmptyState emoji="🪑" title="Nobody's in yet" message="Be the first and grab Early Bird." />;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.md }}>
      {rows.map((r) => (
        <Pressable
          key={r.user_id}
          accessibilityRole="button"
          accessibilityLabel={`${r.name}, in ${r.office_name}`}
          onPress={() => router.push(`/member/${r.user_id}`)}
          style={({ pressed }) => ({ alignItems: "center", width: 72, gap: 4, opacity: pressed ? 0.7 : 1 })}
        >
          <Avatar emoji={r.avatar_emoji} seed={r.user_id} size={54} online />
          <Txt variant="caption" numberOfLines={1} style={{ fontWeight: "700" }}>
            {r.user_id === myId ? "You" : r.name}
          </Txt>
          <View>
            <Txt variant="caption" tone="muted" numberOfLines={1} align="center" style={{ fontSize: 11 }}>
              {r.entered_at ? `since ${formatClock(r.entered_at, timeZone)}` : "in"}
              {showOffice ? `\n${r.office_name}` : ""}
            </Txt>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
