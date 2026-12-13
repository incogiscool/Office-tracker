import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { Button } from "@/components/Button";
import { Txt } from "@/components/Txt";
import { ApiError, api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

// Invite codes: 6 chars from A-Z2-9 without I, O, 0, 1.
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

export default function JoinGroup() {
  const t = useTheme();
  const { beginSetup, finishSetup, refreshContext } = useSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    beginSetup();
    try {
      await api.joinGroup(code);
      await refreshContext();
      router.replace("/onboarding/location");
    } catch (e) {
      finishSetup();
      if (e instanceof ApiError && e.code === "invalid_code") setError("That code doesn't work. It may have expired.");
      else if (e instanceof ApiError && e.code === "already_in_group") {
        setError("You're already in a group.");
        await refreshContext();
      } else setError(e instanceof Error ? e.message : "Couldn't join. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ flex: 1, padding: t.spacing.xl, gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <Txt variant="display">Join your crew</Txt>
          <Txt tone="muted">Ask whoever runs your group for the 6-character invite code.</Txt>
        </View>
        <TextInput
          value={code}
          onChangeText={(s) => setCode(clean(s))}
          placeholder="ABC234"
          placeholderTextColor={t.colors.textFaint}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          maxLength={6}
          returnKeyType="go"
          onSubmitEditing={() => CODE_RE.test(code) && void join()}
          accessibilityLabel="Invite code"
          style={[
            t.type.display,
            {
              textAlign: "center",
              letterSpacing: 8,
              color: t.colors.text,
              backgroundColor: t.colors.surface,
              borderColor: error ? t.colors.danger : t.colors.border,
              borderWidth: 1,
              borderRadius: t.radii.lg,
              paddingVertical: t.spacing.lg,
            },
          ]}
        />
        {error && <Txt tone="danger">{error}</Txt>}
        <Button title="Join" size="lg" disabled={!CODE_RE.test(code) || busy} loading={busy} onPress={() => void join()} />
      </View>
    </KeyboardAvoidingView>
  );
}
