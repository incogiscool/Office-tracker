import { Stack } from "expo-router";
import { useTheme } from "@/lib/theme";

export default function OnboardingLayout() {
  const t = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerTitle: "",
        headerShadowVisible: false,
        headerTintColor: t.colors.accent,
        headerStyle: { backgroundColor: t.colors.bg },
        contentStyle: { backgroundColor: t.colors.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="join" />
      <Stack.Screen name="create" />
      {/* After joining there's no going back to the group step. */}
      <Stack.Screen name="location" options={{ headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="notifications" options={{ headerBackVisible: false, gestureEnabled: false }} />
    </Stack>
  );
}
