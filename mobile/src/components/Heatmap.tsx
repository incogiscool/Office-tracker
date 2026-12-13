import { Pressable, View } from "react-native";
import { addDays, formatDuration, startOfIsoWeek, weekdayShort } from "@/lib/format";
import type { DayRow } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Txt } from "./Txt";

export interface HeatmapProps {
  days: DayRow[];
  /** Last day shown (usually today), YYYY-MM-DD. */
  endDay: string;
  weeks?: number;
  onPressDay?: (day: string, seconds: number) => void;
}

/** Level 0–4 for a day's hours. */
export function heatLevel(seconds: number): 0 | 1 | 2 | 3 | 4 {
  const h = seconds / 3600;
  if (h <= 0) return 0;
  if (h < 4) return 1;
  if (h < 8) return 2;
  if (h < 10) return 3;
  return 4;
}

/** GitHub-style calendar: columns are ISO weeks (Mon top), cells coloured by hours. */
export function Heatmap({ days, endDay, weeks = 12, onPressDay }: HeatmapProps) {
  const t = useTheme();
  const byDay = new Map(days.map((d) => [d.day, d.seconds]));
  const firstMonday = addDays(startOfIsoWeek(endDay), -7 * (weeks - 1));
  const gap = 3;
  const cols = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(firstMonday, w * 7 + d)),
  );
  return (
    <View style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: "row", gap }}>
        <View style={{ gap, marginRight: 2 }}>
          {[1, 2, 3, 4, 5, 6, 7].map((dow) => (
            <View key={dow} style={{ flex: 1, justifyContent: "center", minHeight: 14 }}>
              <Txt variant="caption" tone="faint" style={{ fontSize: 9, lineHeight: 11 }}>
                {dow % 2 === 1 ? weekdayShort(dow).slice(0, 1) : ""}
              </Txt>
            </View>
          ))}
        </View>
        {cols.map((col, w) => (
          <View key={w} style={{ flex: 1, gap }}>
            {col.map((day) => {
              const future = day > endDay;
              const secs = byDay.get(day) ?? 0;
              const color = future ? "transparent" : t.colors.heat[heatLevel(secs)];
              return (
                <Pressable
                  key={day}
                  disabled={future || !onPressDay}
                  onPress={() => onPressDay?.(day, secs)}
                  accessibilityLabel={`${day}: ${formatDuration(secs)}`}
                  style={{
                    aspectRatio: 1,
                    borderRadius: 3,
                    backgroundColor: color,
                    borderWidth: day === endDay ? 1.5 : 0,
                    borderColor: t.colors.accent,
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
        <Txt variant="caption" tone="faint" style={{ fontSize: 11 }}>
          0h
        </Txt>
        {t.colors.heat.map((c, i) => (
          <View key={i} style={{ width: 11, height: 11, borderRadius: 2, backgroundColor: c }} />
        ))}
        <Txt variant="caption" tone="faint" style={{ fontSize: 11 }}>
          10h+
        </Txt>
      </View>
    </View>
  );
}
