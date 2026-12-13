import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { Txt } from "@/components/Txt";
import { api } from "@/lib/api";
import { EmojiPicker, NAME_MAX, validName } from "@/lib/profile-fields";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

const DEFAULT_NAME = "New player";

export default function OnboardingProfile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { context, userId, refreshContext, signOut } = useSession();
  const profile = context?.profile;
  const [name, setName] = useState(profile?.name && profile.name !== DEFAULT_NAME ? profile.name : "");
  const [emoji, setEmoji] = useState(profile?.avatar_emoji ?? "🙂");
  const [busy, setBusy] = useState<null | "join" | "create">(null);
  const [error, setError] = useState<string | null>(null);

  async function next(target: "join" | "create") {
    setBusy(target);
    setError(null);
    try {
      await api.updateProfile({ name: name.trim(), avatar_emoji: emoji });
      await refreshContext();
      router.push(target === "join" ? "/onboarding/join" : "/onboarding/create");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const ok = validName(name);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: t.colors.bg }}
        contentContainerStyle={{
          paddingTop: insets.top + t.spacing.xl,
          paddingBottom: insets.bottom + t.spacing.xl,
          paddingHorizontal: t.spacing.xl,
          gap: t.spacing.xl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: t.spacing.sm }}>
          <Txt variant="display">Who are you?</Txt>
          <Txt tone="muted">This is how you show up on the board.</Txt>
        </View>

        <View style={{ alignItems: "center" }}>
          <Avatar emoji={emoji} seed={userId ?? "me"} size={88} />
        </View>

        <View style={{ flexDirection: "row" }}>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Sara"
            maxLength={NAME_MAX}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="givenName"
            returnKeyType="done"
          />
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <Txt variant="micro" tone="muted">
            Avatar
          </Txt>
          <EmojiPicker value={emoji} onChange={setEmoji} />
        </View>

        {error && <Txt tone="danger">{error}</Txt>}

        <View style={{ gap: t.spacing.md }}>
          <Button
            title="Join with a code"
            size="lg"
            disabled={!ok || busy != null}
            loading={busy === "join"}
            onPress={() => void next("join")}
          />
          <Button
            title="Create a group"
            variant="secondary"
            size="lg"
            disabled={!ok || busy != null}
            loading={busy === "create"}
            onPress={() => void next("create")}
          />
          <Button title="Sign out" variant="ghost" size="sm" onPress={() => void signOut()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
