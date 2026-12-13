import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Txt } from "@/components/Txt";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignIn() {
  const t = useTheme();
  const { signInWithApple, sendEmailCode, verifyEmailCode } = useSession();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<null | "apple" | "send" | "verify">(null);
  const [error, setError] = useState<string | null>(null);
  const [showEmail, setShowEmail] = useState(Platform.OS !== "ios");
  const [email, setEmail] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    AppleAuthentication.isAvailableAsync()
      .then(setAppleAvailable)
      .catch(() => setAppleAvailable(false));
  }, []);

  async function run(kind: "apple" | "send" | "verify", fn: () => Promise<unknown>) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const input = [
    styles.input,
    { backgroundColor: t.colors.surface, borderColor: t.colors.border, color: t.colors.text },
  ];

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.colors.bg }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.body, { gap: t.spacing.xl }]}>
          <View style={{ gap: t.spacing.sm }}>
            <Txt style={styles.logo}>⏱️</Txt>
            <Txt variant="display">Clocked</Txt>
            <Txt tone="muted">
              Your crew's office leaderboard. Clocked notices when you arrive and leave the office — nothing
              else.
            </Txt>
          </View>

          <View style={{ gap: t.spacing.md }}>
            {appleAvailable && (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={
                  t.dark
                    ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                    : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                }
                cornerRadius={28}
                style={styles.apple}
                onPress={() => {
                  if (busy) return;
                  void run("apple", signInWithApple);
                }}
              />
            )}

            {!showEmail ? (
              <Button title="Use email instead" variant="ghost" onPress={() => setShowEmail(true)} />
            ) : codeSentTo == null ? (
              <View style={{ gap: t.spacing.sm }}>
                <TextInput
                  style={input}
                  placeholder="you@example.com"
                  placeholderTextColor={t.colors.textFaint}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  value={email}
                  onChangeText={setEmail}
                  returnKeyType="send"
                  onSubmitEditing={() => EMAIL_RE.test(email.trim()) && void sendCode()}
                />
                <Button
                  title="Email me a code"
                  variant={appleAvailable ? "secondary" : "primary"}
                  loading={busy === "send"}
                  disabled={!EMAIL_RE.test(email.trim()) || busy != null}
                  onPress={() => void sendCode()}
                />
              </View>
            ) : (
              <View style={{ gap: t.spacing.sm }}>
                <Txt tone="muted">Enter the code we sent to {codeSentTo}.</Txt>
                <TextInput
                  style={[input, styles.code]}
                  placeholder="123456"
                  placeholderTextColor={t.colors.textFaint}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={code}
                  onChangeText={setCode}
                  autoFocus
                />
                <Button
                  title="Sign in"
                  loading={busy === "verify"}
                  disabled={code.trim().length < 6 || busy != null}
                  onPress={() => void run("verify", () => verifyEmailCode(codeSentTo, code))}
                />
                <Button
                  title="Use a different email"
                  variant="ghost"
                  onPress={() => {
                    setCodeSentTo(null);
                    setCode("");
                    setError(null);
                  }}
                />
              </View>
            )}

            {error && (
              <Txt tone="danger" align="center">
                {error}
              </Txt>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  async function sendCode() {
    const addr = email.trim().toLowerCase();
    await run("send", async () => {
      await sendEmailCode(addr);
      setCodeSentTo(addr);
    });
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { flex: 1, justifyContent: "center", padding: 24 },
  logo: { fontSize: 56, lineHeight: 64 },
  apple: { height: 52, width: "100%" },
  input: { height: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  code: { letterSpacing: 6, fontSize: 22, textAlign: "center" },
});
