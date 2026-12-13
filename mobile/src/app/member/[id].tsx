import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { BadgeGrid } from "@/components/history/BadgeGrid";
import { Card } from "@/components/Card";
import { avgInOut, LeaderboardRow } from "@/components/LeaderboardRow";
import { Pill } from "@/components/Pill";
import { Screen, Section } from "@/components/Screen";
import { StatRow, StatTile } from "@/components/StatTile";
import { EmptyState, ErrorState, Loading } from "@/components/States";
import { Txt } from "@/components/Txt";
import { api } from "@/lib/api";
import { formatDuration, PERIOD_LONG } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import type { Period } from "@/lib/types";

export default function MemberScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { context } = useSession();
  const enabled = !!id && !!context?.group;
  const week = useQuery({ queryKey: ["leaderboard", "week"], queryFn: () => api.leaderboard("week"), enabled });
  const all = useQuery({ queryKey: ["leaderboard", "all"], queryFn: () => api.leaderboard("all"), enabled });
  const badges = useQuery({ queryKey: ["badges", id], queryFn: () => api.badges(id), enabled });

  const weekRow = week.data?.find((r) => r.user_id === id);
  const allRow = all.data?.find((r) => r.user_id === id);
  const person = weekRow ?? allRow;
  const isMe = id === context?.profile.id;
  const refreshing = week.isRefetching || all.isRefetching || badges.isRefetching;

  const header = <Stack.Screen options={{ title: person?.name ?? "Member", headerShown: true, headerBackTitle: "Back" }} />;

  if (week.isPending || all.isPending) {
    return (
      <>
        {header}
        <Loading />
      </>
    );
  }
  const err = week.error ?? all.error;
  if (err || !person) {
    return (
      <Screen safeTop={false}>
        {header}
        {err ? (
          <ErrorState error={err} onRetry={() => void Promise.all([week.refetch(), all.refetch()])} />
        ) : (
          <EmptyState emoji="🕵️" title="Not in your group" message="This person isn't on your board any more." />
        )}
      </Screen>
    );
  }

  const periods: [Period, typeof weekRow][] = [
    ["week", weekRow],
    ["all", allRow],
  ];

  return (
    <Screen
      safeTop={false}
      refreshing={refreshing}
      onRefresh={() => void Promise.all([week.refetch(), all.refetch(), badges.refetch()])}
    >
      {header}
      <View style={{ alignItems: "center", gap: t.spacing.sm, paddingTop: t.spacing.md }}>
        <Avatar emoji={person.avatar_emoji} seed={person.user_id} size={88} online={person.is_in} />
        <Txt variant="title">
          {person.name}
          {isMe ? " (you)" : ""}
        </Txt>
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          {person.is_in ? <Pill label="In the office" tone="success" /> : null}
          {person.paused ? <Pill label="paused" tone="warning" /> : null}
          {person.streak > 0 ? <Pill label={`🔥 ${person.streak} day streak`} /> : null}
        </View>
      </View>

      {periods.map(([p, row]) =>
        row ? (
          <Section key={p} title={PERIOD_LONG[p]}>
            <Card padded={false} style={{ paddingVertical: t.spacing.xs }}>
              <LeaderboardRow row={row} rank={row.rank} isMe={isMe} />
            </Card>
            <StatRow>
              <StatTile label="Hours" value={formatDuration(row.seconds)} hint={`${row.days} days`} />
              <StatTile label="In → out" value={avgInOut(row) ?? "—"} hint="average" />
            </StatRow>
            <StatRow>
              <StatTile emoji="🐓" label="First in" value={`${row.first_in_count}×`} />
              <StatTile emoji="🦉" label="Last out" value={`${row.last_out_count}×`} />
              <StatTile emoji="⭐" label="Points" value={`${row.points}`} />
            </StatRow>
          </Section>
        ) : null,
      )}

      <Section title="Badges">
        {badges.isPending ? (
          <Loading />
        ) : badges.error ? (
          <ErrorState error={badges.error} onRetry={() => badges.refetch()} compact />
        ) : (
          <BadgeGrid badges={badges.data} />
        )}
      </Section>
    </Screen>
  );
}
