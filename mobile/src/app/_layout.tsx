import "@/lib/crypto-polyfill";
// Registers the background geofence task (must be imported at module load, before any screen).
import "@/lib/geofence";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/Button";
import { Txt } from "@/components/Txt";
import { configureNotifications } from "@/lib/push";
import { SessionProvider, useSession } from "@/lib/session";
import { supabaseConfigured } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { useTrackingSync } from "@/lib/useTrackingSync";

configureNotifications();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000 },
  },
});

export default function RootLayout() {
  if (!supabaseConfigured) return <NotConfigured />;
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <Gate />
      </SessionProvider>
    </QueryClientProvider>
  );
}

function Gate() {
  const s = useSession();
  const t = useTheme();
  useTrackingSync();

  if (!s.ready || (s.session && s.contextLoading)) {
    return (
      <View style={[styles.center, { backgroundColor: t.colors.bg }]}>
        <ActivityIndicator color={t.colors.accent} />
      </View>
    );
  }

  if (s.session && !s.context) {
    return (
      <View style={[styles.center, { backgroundColor: t.colors.bg, gap: t.spacing.lg }]}>
        <Txt variant="title" align="center">
          Couldn't reach Clocked
        </Txt>
        <Txt tone="muted" align="center">
          {s.contextError?.message ?? "Check your connection and try again."}
        </Txt>
        <Button title="Try again" onPress={() => void s.refreshContext()} />
        <Button title="Sign out" variant="ghost" onPress={() => void s.signOut()} />
      </View>
    );
  }

  const signedIn = s.session != null;
  const hasGroup = s.context?.group != null;
  const inApp = signedIn && hasGroup && !s.setupPending;
  const isOwner = s.context?.group?.role === "owner";

  return (
    <>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: t.colors.bg },
          headerTintColor: t.colors.accent,
          headerStyle: { backgroundColor: t.colors.bg },
          headerTitleStyle: { color: t.colors.text },
        }}
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !inApp}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={inApp}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="member/[id]" options={{ headerShown: true, title: "" }} />
          <Stack.Protected guard={isOwner}>
            <Stack.Screen name="admin" options={{ headerShown: true, title: "Admin" }} />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </>
  );
}

function NotConfigured() {
  return (
    <ScrollView contentContainerStyle={styles.notConfigured}>
      <Text style={styles.ncTitle}>Supabase isn't configured</Text>
      <Text style={styles.ncBody}>
        Set these in <Text style={styles.mono}>mobile/.env</Text> (or the EAS environment) and restart
        the bundler:
      </Text>
      <Text style={[styles.mono, styles.ncCode]}>
        EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co{"\n"}EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJ…
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  notConfigured: { flexGrow: 1, justifyContent: "center", padding: 32, gap: 16, backgroundColor: "#F6F5FB" },
  ncTitle: { fontSize: 22, fontWeight: "700", color: "#17142A" },
  ncBody: { fontSize: 16, lineHeight: 22, color: "#17142A" },
  ncCode: { backgroundColor: "#EFEDF7", padding: 12, borderRadius: 8, color: "#17142A" },
  mono: { fontFamily: "Menlo", fontSize: 13 },
});
