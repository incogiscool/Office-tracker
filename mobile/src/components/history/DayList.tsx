import { View } from "react-native";
import { dayLabel, formatClock, formatDuration } from "@/lib/format";
import type { DayRow } from "@/lib/types";
import { useTheme } from "@/lib/theme";
import { Txt } from "../Txt";

function DayItem({ d, today, timeZone }: { d: DayRow; today: string; timeZone: string }) {
  const t = useTheme();
  const out = d.last_out ? formatClock(d.last_out, timeZone) : d.day === today ? "now" : "—";
  const flags = `${d.edited ? " ✏️" : ""}${d.auto_closed ? " ⚠️" : ""}`;
  return (
    <View
      accessible
      accessibilityLabel={`${dayLabel(d.day, today)}, ${formatDuration(d.seconds)}${d.edited ? ", edited" : ""}${d.auto_closed ? ", auto-closed" : ""}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: t.spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: t.colors.border,
        gap: t.spacing.md,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">
          {dayLabel(d.day, today)}
          {flags}
        </Txt>
        <Txt variant="caption" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
          {formatClock(d.first_in, timeZone)} → {out} ({formatDuration(d.seconds)})
        </Txt>
      </View>
      <Txt variant="bodyStrong" tone="accent" style={{ fontVariant: ["tabular-nums"] }}>
        {d.points} pts
      </Txt>
    </View>
  );
}

export function DayList({ days, today, timeZone }: { days: DayRow[]; today: string; timeZone: string }) {
  const sorted = [...days].sort((a, b) => (a.day < b.day ? 1 : -1));
  return (
    <View>
      {sorted.map((d) => (
        <DayItem key={d.day} d={d} today={today} timeZone={timeZone} />
      ))}
      <Txt variant="caption" tone="faint" style={{ marginTop: 8 }}>
        ✏️ edited by hand · ⚠️ closed automatically (exit was missed)
      </Txt>
    </View>
  );
}
