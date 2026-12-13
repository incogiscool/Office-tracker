import { View } from "react-native";
import { TITLE_ORDER, TITLES } from "@/lib/format";
import type { TitleRow } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { Card } from "../Card";
import { Txt } from "../Txt";

export function TitlesCard({ titles, myId }: { titles: TitleRow[]; myId?: string }) {
  const t = useTheme();
  return (
    <Card style={{ gap: t.spacing.md }}>
      {TITLE_ORDER.map((id) => {
        const meta = TITLES[id];
        const holders = titles.filter((r) => r.title === id);
        return (
          <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
            <Txt style={{ fontSize: 26, lineHeight: 32 }}>{meta.emoji}</Txt>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{meta.name}</Txt>
              <Txt variant="caption" tone="muted">
                {meta.description}
              </Txt>
            </View>
            {holders.length === 0 ? (
              <Txt variant="caption" tone="faint">
                Up for grabs
              </Txt>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "45%" }}>
                <View style={{ flexDirection: "row" }}>
                  {holders.slice(0, 3).map((h, i) => (
                    <View key={h.user_id} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                      <Avatar emoji={h.avatar_emoji} seed={h.user_id} size={28} />
                    </View>
                  ))}
                </View>
                <Txt variant="caption" numberOfLines={1} style={{ flexShrink: 1, fontWeight: "700" }}>
                  {holders.map((h) => (h.user_id === myId ? "You" : h.name)).join(", ")}
                </Txt>
              </View>
            )}
          </View>
        );
      })}
    </Card>
  );
}
