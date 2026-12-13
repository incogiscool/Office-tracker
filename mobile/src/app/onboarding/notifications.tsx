import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Txt } from "@/components/Txt";
import { registerForPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

export default function NotificationsStep() {
  const t = useTheme();
  const { finishSetup } = useSession();
  const [busy, setBusy] = useState(false);

  async function enable() {
    setBusy(true);
    try {
      await registerForPush({ prompt: true });
    } finally {
      setBusy(false);
      finishSetup(); // the auth gate moves on to the app
    }
  }

  return (
    <View style={{ flex: 1, padding: t.spacing.xl, gap: t.spacing.xl }}>
      <View style={{ gap: t.spacing.sm }}>
        <Txt variant="display">Stay in the race</Txt>
        <Txt tone="muted">Optional. Get a nudge when someone passes you on the board, plus a Friday recap.</Txt>
      </View>
      <Card>
        <View style={{ gap: t.spacing.md }}>
          <Txt>🏁 “Sara just passed you on the weekly board”</Txt>
          <Txt>🏋️ “You're 40 min from Iron Man today”</Txt>
          <Txt>📊 Friday weekly recap</Txt>
        </View>
      </Card>
      <View style={{ flex: 1 }} />
      <View style={{ gap: t.spacing.md }}>
        <Button title="Turn on notifications" size="lg" loading={busy} onPress={() => void enable()} />
        <Button title="Not now" variant="ghost" disabled={busy} onPress={finishSetup} />
      </View>
    </View>
  );
}
