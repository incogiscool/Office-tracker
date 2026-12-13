import { router } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Txt } from "@/components/Txt";
import { type LocationPermission, PRIVACY_COPY, requestPermissions } from "@/lib/geofence";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

const POINTS = [
  { emoji: "📍", text: "Your phone watches a circle around the office and wakes Clocked only when you cross it." },
  { emoji: "🔒", text: "No coordinates leave your phone. The server only hears “arrived” or “left”, with the time." },
  { emoji: "⏸️", text: "Pause any time in Settings. Others see “paused”, nothing more." },
];

export default function LocationStep() {
  const t = useTheme();
  const { context } = useSession();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LocationPermission | null>(null);
  const noOffices = (context?.offices.length ?? 0) === 0;
  const isOwner = context?.group?.role === "owner";

  async function allow() {
    setBusy(true);
    try {
      const p = await requestPermissions();
      setResult(p);
      if (p.level === "always") router.replace("/onboarding/notifications");
    } finally {
      setBusy(false);
    }
  }

  const next = () => router.replace("/onboarding/notifications");

  return (
    <ScrollView contentContainerStyle={{ padding: t.spacing.xl, gap: t.spacing.xl }}>
      <View style={{ gap: t.spacing.sm }}>
        <Txt variant="display">Automatic check-in</Txt>
        <Txt variant="bodyStrong">{PRIVACY_COPY}</Txt>
      </View>

      <Card>
        <View style={{ gap: t.spacing.lg }}>
          {POINTS.map((p) => (
            <View key={p.emoji} style={{ flexDirection: "row", gap: t.spacing.md }}>
              <Txt style={{ fontSize: 22, lineHeight: 28 }}>{p.emoji}</Txt>
              <Txt tone="muted" style={{ flex: 1 }}>
                {p.text}
              </Txt>
            </View>
          ))}
        </View>
      </Card>

      <Card tone="alt">
        <View style={{ gap: t.spacing.xs }}>
          <Txt variant="heading">Choose “Always Allow”</Txt>
          <Txt tone="muted">
            iOS asks twice. Pick “Allow While Using App” first, then “Change to Always Allow” — that's what lets
            Clocked notice arrivals with the app closed.
          </Txt>
        </View>
      </Card>

      {noOffices && (
        <Txt tone="muted">
          {isOwner
            ? "Your group has no office yet — add it in Admin after this and tracking starts on its own."
            : "Your group has no office set yet. Tracking starts once the owner adds one."}
        </Txt>
      )}

      {result && result.level !== "always" && (
        <Card tone="alt">
          <View style={{ gap: t.spacing.sm }}>
            <Txt variant="heading">
              {result.level === "whenInUse" ? "Manual check-in only" : "Location is off"}
            </Txt>
            <Txt tone="muted">
              {result.level === "whenInUse"
                ? "With “While Using” Clocked can't notice you arriving or leaving, so you'll check in and out by hand on the Today tab. You can switch to “Always” in Settings any time."
                : "Clocked can't check you in automatically. You can still check in and out by hand, or turn location on in Settings."}
            </Txt>
            <Button title="Open Settings" variant="secondary" onPress={() => void Linking.openSettings()} />
          </View>
        </Card>
      )}

      <View style={{ gap: t.spacing.md }}>
        {result == null ? (
          <Button title="Allow location" size="lg" loading={busy} onPress={() => void allow()} />
        ) : (
          <Button title="Continue" size="lg" onPress={next} />
        )}
        {result == null && <Button title="Not now — I'll check in by hand" variant="ghost" onPress={next} />}
      </View>
    </ScrollView>
  );
}
