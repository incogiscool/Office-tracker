import { View } from "react-native";
import { formatClock, formatDuration } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { Card } from "../Card";
import { LiveTimer } from "../LiveTimer";
import { Txt } from "../Txt";

export interface StatusCardProps {
  inOffice: boolean;
  officeName?: string;
  /** Synthetic start so the timer shows today's running total. */
  timerSince?: string | null;
  todaySeconds: number;
  arrivedAt?: string | null;
  lastOut?: string | null;
  timeZone: string;
  paused: boolean;
}

export function StatusCard(p: StatusCardProps) {
  const t = useTheme();
  const inside = p.inOffice && !p.paused;
  return (
    <Card tone={inside ? "accent" : "default"} style={{ padding: t.spacing.xl, gap: t.spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: inside ? t.colors.success : p.paused ? t.colors.warning : t.colors.textFaint,
          }}
        />
        <Txt variant="micro" tone={inside ? "onAccent" : "muted"}>
          {p.paused ? "Tracking paused" : inside ? `In office${p.officeName ? ` · ${p.officeName}` : ""}` : "Not in office"}
        </Txt>
      </View>
      {inside && p.timerSince ? (
        <LiveTimer since={p.timerSince} every="second" variant="hero" tone="onAccent" />
      ) : (
        <Txt variant="hero" tone={inside ? "onAccent" : "default"}>
          {formatDuration(p.todaySeconds)}
        </Txt>
      )}
      <Txt tone={inside ? "onAccent" : "muted"} style={inside ? { opacity: 0.85 } : undefined}>
        {p.arrivedAt
          ? `Arrived ${formatClock(p.arrivedAt, p.timeZone)}${!inside && p.lastOut ? ` · left ${formatClock(p.lastOut, p.timeZone)}` : ""}`
          : p.paused
            ? "Resume tracking in Settings to log visits."
            : "No visit yet today. It starts on its own when you arrive."}
      </Txt>
    </Card>
  );
}
