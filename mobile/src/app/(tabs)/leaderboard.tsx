import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Podium } from "@/components/board/Podium";
import { Card } from "@/components/Card";
import { LeaderboardRow } from "@/components/LeaderboardRow";
import { PillPicker, SegmentedControl } from "@/components/Pill";
import { Screen } from "@/components/Screen";
import { EmptyState, ErrorState, Loading } from "@/components/States";
import { Txt } from "@/components/Txt";
import { api } from "@/lib/api";
import { PERIOD_LABELS, PERIODS, SORT_LABELS, sortLeaderboard, type SortKey } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import type { Period } from "@/lib/types";

const SORTS: SortKey[] = ["points", "hours", "in", "out", "streak"];
const periodOptions = PERIODS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }));
const sortOptions = SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }));

export default function LeaderboardScreen() {
  const t = useTheme();
  const { context } = useSession();
  const focused = useIsFocused();
  const [period, setPeriod] = useState<Period>("week");
  const [sort, setSort] = useState<SortKey>("points");
  const myId = context?.profile.id;

  const board = useQuery({
    queryKey: ["leaderboard", period],
    queryFn: () => api.leaderboard(period),
    refetchInterval: focused ? 60_000 : false,
    enabled: !!context?.group,
  });

  const sorted = board.data ? sortLeaderboard(board.data, sort) : [];
  const hasActivity = sorted.some((e) => e.row.seconds > 0);
  const showPodium = hasActivity && sorted.length >= 3 && sorted.slice(0, 3).every((e) => e.rank != null);
  const rest = showPodium ? sorted.slice(3) : sorted;
  const open = (id: string) => router.push(`/member/${id}`);

  return (
    <Screen title="Board" refreshing={board.isRefetching} onRefresh={() => board.refetch()}>
      <View style={{ gap: t.spacing.md }}>
        <SegmentedControl options={periodOptions} value={period} onChange={setPeriod} />
        <PillPicker options={sortOptions} value={sort} onChange={setSort} />
      </View>

      {!context?.group ? (
        <EmptyState emoji="🏆" title="No group yet" message="Join a group to see the board." />
      ) : board.isPending ? (
        <Loading />
      ) : board.error ? (
        <ErrorState error={board.error} onRetry={() => board.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState emoji="🪑" title="Nobody here yet" message="Invite friends from the admin screen." />
      ) : (
        <>
          {!hasActivity ? (
            <EmptyState
              emoji="⏳"
              title="No hours yet"
              message={period === "today" ? "The day is young. First in takes Early Bird." : "Nobody has logged time in this period."}
            />
          ) : null}
          {showPodium ? <Podium entries={sorted.slice(0, 3)} sort={sort} myId={myId} onPress={open} /> : null}
          {rest.length > 0 ? (
            <Card padded={false} style={{ paddingVertical: t.spacing.xs }}>
              {rest.map((e) => (
                <LeaderboardRow
                  key={e.row.user_id}
                  row={e.row}
                  rank={e.rank}
                  sort={sort}
                  isMe={e.row.user_id === myId}
                  onPress={() => open(e.row.user_id)}
                />
              ))}
            </Card>
          ) : null}
          <Txt variant="caption" tone="faint" align="center">
            10 pts per full hour (max 12 h/day) · +15 first in · +15 last out · streak bonus on 4 h+ days. ✏️ = edited
          </Txt>
        </>
      )}
    </Screen>
  );
}
