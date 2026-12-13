import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Share, View } from "react-native";
import { api } from "@/lib/api";
import { friendlyError } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";

const USES = 10;
const DAYS = 14;

export function InviteSection({ groupName }: { groupName: string }) {
  const t = useTheme();
  const invite = useMutation({
    mutationFn: () => api.createInvite(USES, DAYS),
    onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  });
  const code = invite.data;

  const share = () => {
    if (!code) return;
    void Share.share({
      message: `Join "${groupName}" on Clocked 🏆 Open the app and enter invite code ${code}`,
    });
  };

  return (
    <Card style={{ gap: t.spacing.md, alignItems: "center" }}>
      {code ? (
        <>
          <Txt variant="micro" tone="muted">
            Invite code
          </Txt>
          <Txt
            variant="display"
            selectable
            accessibilityLabel={`Invite code ${code.split("").join(" ")}`}
            style={{ letterSpacing: 6, fontVariant: ["tabular-nums"] }}
          >
            {code}
          </Txt>
          <Txt variant="caption" tone="muted" align="center">
            Works {USES} times for {DAYS} days.
          </Txt>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            <Button title="Share" icon="📤" onPress={share} />
            <Button title="New code" variant="secondary" loading={invite.isPending} onPress={() => invite.mutate()} />
          </View>
        </>
      ) : (
        <>
          <Txt tone="muted" align="center">
            Make a code and send it to friends. They enter it after signing in.
          </Txt>
          <Button title="Make invite code" icon="🎟️" loading={invite.isPending} onPress={() => invite.mutate()} />
        </>
      )}
      {invite.error ? (
        <Txt variant="caption" tone="danger">
          {friendlyError(invite.error)}
        </Txt>
      ) : null}
    </Card>
  );
}
