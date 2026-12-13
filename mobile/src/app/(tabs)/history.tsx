import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BadgeGrid } from "@/components/history/BadgeGrid";
import { AddVisitSheet } from "@/components/history/AddVisitSheet";
import { DayList } from "@/components/history/DayList";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Heatmap } from "@/components/Heatmap";
import { Screen, Section } from "@/components/Screen";
import { StatRow, StatTile } from "@/components/StatTile";
import { EmptyState, ErrorState, Loading } from "@/components/States";
import { Txt } from "@/components/Txt";
import { api } from "@/lib/api";
import { addDays, dayLabel, formatDuration, startOfIsoWeek, todayIn } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

const WEEKS = 12;

export default function HistoryScreen() {
  const t = useTheme();
  const { context } = useSession();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<{ day: string; seconds: number } | null>(null);
  const tz = context?.group?.timezone ?? "Asia/Dubai";
  const today = todayIn(tz);
  const from = addDays(startOfIsoWeek(today), -7 * (WEEKS - 1));
  const myId = context?.profile.id;
  const enabled = !!context?.group;

  const stats = useQuery({ queryKey: ["myStats"], queryFn: api.myStats, enabled });
  const days = useQuery({ queryKey: ["myDays", from, today], queryFn: () => api.myDays(from, today), enabled });
  const badges = useQuery({ queryKey: ["badges", myId], queryFn: () => api.badges(), enabled: enabled && !!myId });

  if (!context) return <Loading />;
  if (!context.group) {
    return (
      <Screen title="History">
        <EmptyState emoji="📅" title="No group yet" message="Join a group to start your history." />
      </Screen>
    );
  }

  const refreshing = stats.isRefetching || days.isRefetching || badges.isRefetching;
  const onRefresh = () => {
    void stats.refetch();
    void days.refetch();
    void badges.refetch();
  };

  return (
    <Screen title="History" refreshing={refreshing} onRefresh={onRefresh}>
      {stats.isPending ? (
        <Loading />
      ) : stats.error ? (
        <ErrorState error={stats.error} onRetry={() => stats.refetch()} compact />
      ) : (
        <StatRow>
          <StatTile emoji="🔥" label="Streak" value={`${stats.data.streak}`} hint={`best ${stats.data.best_streak}`} />
          <StatTile emoji="🏅" label="Best day" value={formatDuration(stats.data.best_day_seconds)} />
          <StatTile emoji="🗓️" label="Month" value={formatDuration(stats.data.month_seconds)} />
          <StatTile emoji="⏳" label="All time" value={formatDuration(stats.data.total_seconds)} />
        </StatRow>
      )}

      <Section title={`Last ${WEEKS} weeks`}>
        <Card style={{ gap: t.spacing.sm }}>
          {days.isPending ? (
            <Loading />
          ) : days.error ? (
            <ErrorState error={days.error} onRetry={() => days.refetch()} compact />
          ) : (
            <>
              <Heatmap
                days={days.data}
                endDay={today}
                weeks={WEEKS}
                onPressDay={(day, seconds) => setPicked({ day, seconds })}
              />
              <Txt variant="caption" tone="muted">
                {picked
                  ? `${dayLabel(picked.day, today)}: ${picked.seconds > 0 ? formatDuration(picked.seconds) : "no visit"}`
                  : "Tap a day to see its hours."}
              </Txt>
            </>
          )}
        </Card>
      </Section>

      <Section title="Badges">
        {badges.isPending ? (
          <Loading />
        ) : badges.error ? (
          <ErrorState error={badges.error} onRetry={() => badges.refetch()} compact />
        ) : (
          <BadgeGrid badges={badges.data} />
        )}
      </Section>

      <Section
        title="Days"
        right={<Button title="Add missed visit" icon="✏️" size="sm" variant="secondary" onPress={() => setAdding(true)} />}
      >
        {days.isPending ? null : days.error ? null : days.data.length === 0 ? (
          <EmptyState emoji="🌱" title="No visits yet" message="Your days in the office will show up here." />
        ) : (
          <DayList days={days.data} today={today} timeZone={tz} />
        )}
      </Section>

      <AddVisitSheet
        visible={adding}
        onClose={() => setAdding(false)}
        offices={context.offices}
        timeZone={tz}
        today={today}
      />
    </Screen>
  );
}
