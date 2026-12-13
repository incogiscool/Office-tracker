import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { View } from "react-native";
import { Button } from "@/components/Button";
import { Banner, Screen, Section } from "@/components/Screen";
import { StatRow, StatTile } from "@/components/StatTile";
import { EmptyState, ErrorState, Loading } from "@/components/States";
import { StatusCard } from "@/components/today/StatusCard";
import { TitlesCard } from "@/components/today/TitlesCard";
import { useManualCheck } from "@/components/today/useManualCheck";
import { WhoIsIn } from "@/components/today/WhoIsIn";
import { api } from "@/lib/api";
import { formatDuration, todayIn } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

const HEALTH_WEEK_SECONDS = 60 * 3600;

export default function TodayScreen() {
  const t = useTheme();
  const { context, refreshContext } = useSession();
  const focused = useIsFocused();
  const refetchInterval = focused ? 60_000 : false;
  const tz = context?.group?.timezone ?? "Asia/Dubai";
  const today = todayIn(tz);
  const myId = context?.profile.id;
  const offices = context?.offices ?? [];
  const paused = !!context?.profile.paused_at;
  const enabled = !!context?.group;

  const who = useQuery({ queryKey: ["whoIsIn"], queryFn: api.whoIsIn, refetchInterval, enabled });
  const titles = useQuery({ queryKey: ["titles"], queryFn: api.todayTitles, refetchInterval, enabled });
  const stats = useQuery({ queryKey: ["myStats"], queryFn: api.myStats, refetchInterval, enabled });
  const day = useQuery({
    queryKey: ["myDays", today, today],
    queryFn: () => api.myDays(today, today),
    refetchInterval,
    enabled,
  });
  const { checkIn, checkOut, busy } = useManualCheck(offices);

  if (!context) return <Loading label="Loading…" />;
  if (!context.group) {
    return (
      <Screen title="Today">
        <EmptyState emoji="👋" title="You're not in a group yet" message="Join with an invite code to start the board." />
      </Screen>
    );
  }

  const me = who.data?.find((r) => r.user_id === myId);
  const todayRow = day.data?.find((d) => d.day === today);
  const todaySeconds = todayRow?.seconds ?? 0;
  // Running total: today's seconds at fetch time, then counting on.
  const timerSince = me
    ? todayRow
      ? new Date(day.dataUpdatedAt - todaySeconds * 1000).toISOString()
      : me.entered_at
    : null;

  const refreshing = who.isRefetching || titles.isRefetching || stats.isRefetching || day.isRefetching;
  const onRefresh = () => {
    void refreshContext();
    void who.refetch();
    void titles.refetch();
    void stats.refetch();
    void day.refetch();
  };

  return (
    <Screen title="Today" subtitle={context.group.name} refreshing={refreshing} onRefresh={onRefresh}>
      {paused ? (
        <Banner
          emoji="⏸️"
          text="Tracking is paused. Others see you as paused. Tap to resume in Settings."
          onPress={() => router.push("/settings")}
        />
      ) : null}

      {who.error ? (
        <ErrorState error={who.error} onRetry={() => who.refetch()} compact />
      ) : (
        <StatusCard
          inOffice={!!me}
          officeName={offices.length > 1 ? me?.office_name : undefined}
          timerSince={timerSince}
          todaySeconds={todaySeconds}
          arrivedAt={todayRow?.first_in ?? me?.entered_at}
          lastOut={todayRow?.last_out}
          timeZone={tz}
          paused={paused}
        />
      )}

      {!paused && who.data ? (
        me ? (
          <Button
            title="Check out"
            icon="👋"
            variant="secondary"
            size="lg"
            loading={busy === "out"}
            onPress={() => checkOut(me.office_id)}
          />
        ) : (
          <Button title="Check in" icon="📍" size="lg" loading={busy === "in"} onPress={checkIn} />
        )
      ) : null}

      {stats.data && stats.data.week_seconds > HEALTH_WEEK_SECONDS ? (
        <Banner
          emoji="🌿"
          tone="success"
          text={`${formatDuration(stats.data.week_seconds)} this week. Rest counts too: points stop at 12 h a day.`}
        />
      ) : null}

      <Section title="Who's in now">
        {who.isPending ? (
          <Loading />
        ) : who.error ? null : (
          <WhoIsIn rows={who.data} myId={myId} timeZone={tz} showOffice={offices.length > 1} />
        )}
      </Section>

      <Section title="Today's titles">
        {titles.isPending ? (
          <Loading />
        ) : titles.error ? (
          <ErrorState error={titles.error} onRetry={() => titles.refetch()} compact />
        ) : (
          <TitlesCard titles={titles.data} myId={myId} />
        )}
      </Section>

      <Section title="You">
        {stats.isPending ? (
          <Loading />
        ) : stats.error ? (
          <ErrorState error={stats.error} onRetry={() => stats.refetch()} compact />
        ) : (
          <View style={{ gap: t.spacing.sm }}>
            <StatRow>
              <StatTile emoji="🔥" label="Streak" value={`${stats.data.streak}`} hint={`best ${stats.data.best_streak}`} />
              <StatTile emoji="⏱️" label="Week" value={formatDuration(stats.data.week_seconds)} />
              <StatTile emoji="⭐" label="Points" value={`${stats.data.week_points}`} hint="this week" />
            </StatRow>
          </View>
        )}
      </Section>
    </Screen>
  );
}
