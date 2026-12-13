import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, View } from "react-native";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { Avatar } from "../Avatar";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Pill";
import { ErrorState, Loading } from "../States";
import { Txt } from "../Txt";

export function MembersSection({ myId }: { myId: string }) {
  const t = useTheme();
  const qc = useQueryClient();
  const members = useQuery({ queryKey: ["members"], queryFn: api.listMembers });
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(userId),
    onSuccess: () =>
      Promise.all(
        [["members"], ["leaderboard"], ["whoIsIn"], ["titles"]].map((queryKey) => qc.invalidateQueries({ queryKey })),
      ),
    onError: (e) => Alert.alert("Couldn't remove", friendlyError(e)),
  });

  if (members.isPending) return <Loading />;
  if (members.error) return <ErrorState error={members.error} onRetry={() => members.refetch()} compact />;

  const confirm = (userId: string, name: string) =>
    Alert.alert(`Remove ${name}?`, "They leave the board. They can rejoin with a new invite code.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(userId) },
    ]);

  return (
    <Card padded={false}>
      {members.data.map((m, i) => (
        <View
          key={m.user_id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: t.spacing.md,
            padding: t.spacing.md,
            borderTopWidth: i === 0 ? 0 : 1,
            borderTopColor: t.colors.border,
          }}
        >
          <Avatar emoji={m.avatar_emoji} seed={m.user_id} size={36} />
          <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {m.name}
            {m.user_id === myId ? " (you)" : ""}
          </Txt>
          {m.role === "owner" ? (
            <Pill label="owner" />
          ) : (
            <Button
              title="Remove"
              size="sm"
              variant="danger"
              loading={remove.isPending && remove.variables === m.user_id}
              onPress={() => confirm(m.user_id, m.name)}
            />
          )}
        </View>
      ))}
    </Card>
  );
}
