import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { Txt } from "@/components/Txt";
import { ApiError, api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

export default function CreateGroup() {
  const t = useTheme();
  const { beginSetup, finishSetup, refreshContext } = useSession();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = name.trim().length >= 1 && name.trim().length <= 40;

  async function create() {
    setBusy(true);
    setError(null);
    beginSetup();
    try {
      // Timezone defaults to Asia/Dubai; the owner can change it (and work days) in Admin.
      await api.createGroup(name.trim());
      await refreshContext();
      router.replace("/onboarding/location");
    } catch (e) {
      finishSetup();
      if (e instanceof ApiError && e.code === "already_in_group") {
        setError("You're already in a group.");
        await refreshContext();
      } else setError(e instanceof Error ? e.message : "Couldn't create the group. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ flex: 1, padding: t.spacing.xl, gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <Txt variant="display">Start a group</Txt>
          <Txt tone="muted">
            You'll be the owner: you set the office location, work days and invite codes in Admin.
          </Txt>
        </View>
        <View style={{ flexDirection: "row" }}>
          <TextField
            label="Group name"
            value={name}
            onChangeText={setName}
            placeholder="Marina crew"
            maxLength={40}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => ok && void create()}
          />
        </View>
        {error && <Txt tone="danger">{error}</Txt>}
        <Button title="Create group" size="lg" disabled={!ok || busy} loading={busy} onPress={() => void create()} />
      </View>
    </KeyboardAvoidingView>
  );
}
