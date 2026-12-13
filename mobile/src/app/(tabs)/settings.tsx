import Constants from "expo-constants";
import { router } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, Linking, Switch, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { SegmentedControl } from "@/components/Pill";
import { Screen, Section } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { Txt } from "@/components/Txt";
import { ApiError, api } from "@/lib/api";
import {
  type LocationPermission,
  PRIVACY_COPY,
  permissionState,
  requestPermissions,
  syncGeofences,
} from "@/lib/geofence";
import { EmojiPicker, NAME_MAX, validName } from "@/lib/profile-fields";
import { type PushPermission, pushPermission, registerForPush } from "@/lib/push";
import { readQueue } from "@/lib/queue";
import { resetLocalTracking, useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import type { Visibility } from "@/lib/types";
import { useAppForeground } from "@/lib/useAppForeground";

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export default function Settings() {
  const t = useTheme();
  const { context, userId, refreshContext, signOut } = useSession();
  const profile = context?.profile;
  const group = context?.group;
  const offices = context?.offices ?? [];
  const paused = profile?.paused_at != null;
  const isOwner = group?.role === "owner";

  // ---- profile ----
  const [name, setName] = useState(profile?.name ?? "");
  const [emoji, setEmoji] = useState(profile?.avatar_emoji ?? "🙂");
  const [pickEmoji, setPickEmoji] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  useEffect(() => {
    if (!profile) return;
    setName(profile.name);
    setEmoji(profile.avatar_emoji);
  }, [profile?.name, profile?.avatar_emoji]);
  const profileDirty = !!profile && (name.trim() !== profile.name || emoji !== profile.avatar_emoji);

  async function saveProfile() {
    setSavingProfile(true);
    try {
      await api.updateProfile({ name: name.trim(), avatar_emoji: emoji });
      await refreshContext();
      setPickEmoji(false);
    } catch (e) {
      Alert.alert("Couldn't save", errorText(e));
    } finally {
      setSavingProfile(false);
    }
  }

  // ---- visibility / pause ----
  const [busy, setBusy] = useState<null | "visibility" | "pause" | "leave" | "delete" | "signout">(null);

  async function setVisibility(v: Visibility) {
    setBusy("visibility");
    try {
      await api.updateProfile({ visibility: v });
      await refreshContext();
    } catch (e) {
      Alert.alert("Couldn't change visibility", errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function setPaused(next: boolean) {
    setBusy("pause");
    try {
      await api.setPaused(next);
      await syncGeofences(offices, next).catch(() => undefined);
      await refreshContext();
    } catch (e) {
      Alert.alert(next ? "Couldn't pause" : "Couldn't resume", errorText(e));
    } finally {
      setBusy(null);
    }
  }

  // ---- device status ----
  const [loc, setLoc] = useState<LocationPermission | null>(null);
  const [push, setPush] = useState<PushPermission | null>(null);
  const [queued, setQueued] = useState(0);
  const loadDevice = useCallback(async () => {
    const [l, p, q] = await Promise.all([
      permissionState().catch(() => null),
      pushPermission().catch(() => null),
      readQueue().catch(() => []),
    ]);
    setLoc(l);
    setPush(p);
    setQueued(q.length);
  }, []);
  useEffect(() => {
    void loadDevice();
  }, [loadDevice]);
  useAppForeground(() => void loadDevice());

  async function fixLocation() {
    if (!loc) return;
    const canPrompt =
      loc.servicesEnabled && (loc.level === "undetermined" || (loc.level === "whenInUse" && loc.canAskAgain));
    if (canPrompt) {
      const p = await requestPermissions();
      setLoc(p);
      if (p.level === "always") {
        await syncGeofences(offices, paused).catch(() => undefined);
        return;
      }
      if (p.level !== loc.level) return;
    }
    // iOS won't ask again: only Settings can change it.
    await Linking.openSettings();
  }

  async function togglePush(on: boolean) {
    if (!on || push === "denied") {
      Alert.alert(
        on ? "Notifications are off" : "Turn off notifications",
        on ? "Allow notifications for Clocked in iOS Settings." : "You can turn Clocked's notifications off in iOS Settings.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }
    await registerForPush({ prompt: true });
    await loadDevice();
  }

  // ---- group / account ----
  function confirmLeave() {
    Alert.alert(
      `Leave ${group?.name ?? "the group"}?`,
      "Your visits stay on your account, but you'll drop off this group's board. You can join again with a new code.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            setBusy("leave");
            try {
              await api.leaveGroup();
              await resetLocalTracking();
              await refreshContext();
            } catch (e) {
              Alert.alert(
                "Couldn't leave",
                e instanceof ApiError && e.code === "owner_cannot_leave"
                  ? "You own this group. Remove the other members in Admin first."
                  : errorText(e),
              );
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  }

  function confirmDelete() {
    Alert.alert(
      "Delete your account?",
      "This permanently deletes your profile and every visit. It can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setBusy("delete");
            try {
              await api.deleteAccount();
              await signOut();
            } catch (e) {
              Alert.alert(
                "Couldn't delete",
                e instanceof ApiError && e.code === "owner_cannot_leave"
                  ? "You own a group with other members. Remove them in Admin first."
                  : errorText(e),
              );
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  }

  const locLabel: Record<LocationPermission["level"], string> = {
    always: "Always — automatic check-in is on",
    whenInUse: "While Using — manual check-in only",
    denied: "Off — manual check-in only",
    undetermined: "Not set up yet",
    unavailable: "Not available on this device",
  };
  const locOk = loc?.level === "always" && loc.servicesEnabled;
  const version = Constants.expoConfig?.version ?? "–";

  return (
    <Screen title="Settings" onRefresh={() => void refreshContext().then(loadDevice)}>
      <Section title="Profile">
        <Card>
          <View style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
              <Card
                padded={false}
                tone="alt"
                onPress={() => setPickEmoji((v) => !v)}
                accessibilityLabel="Change avatar"
                style={{ borderRadius: 32 }}
              >
                <Avatar emoji={emoji} seed={userId ?? "me"} size={56} />
              </Card>
              <TextField
                label="Name"
                value={name}
                onChangeText={setName}
                maxLength={NAME_MAX}
                autoCapitalize="words"
                returnKeyType="done"
                error={name.length > 0 && !validName(name) ? "1–30 characters" : null}
              />
            </View>
            {pickEmoji && <EmojiPicker value={emoji} onChange={setEmoji} />}
            {profileDirty && (
              <Button
                title="Save"
                size="sm"
                loading={savingProfile}
                disabled={!validName(name)}
                onPress={() => void saveProfile()}
              />
            )}
          </View>
        </Card>
      </Section>

      <Section title="What others see">
        <Card>
          <View style={{ gap: t.spacing.md }}>
            <SegmentedControl<Visibility>
              options={[
                { value: "times", label: "Times + hours" },
                { value: "totals", label: "Hours only" },
              ]}
              value={profile?.visibility ?? "times"}
              onChange={(v) => void setVisibility(v)}
            />
            <Txt variant="caption" tone="muted">
              {profile?.visibility === "totals"
                ? "Others see how long you were in (e.g. 10h 25m), but not when you arrived or left."
                : "Others see when you arrived and left (e.g. 08:47 → 19:12) as well as your hours."}
            </Txt>
          </View>
        </Card>
      </Section>

      <Section title="Tracking">
        <Card>
          <View style={{ gap: t.spacing.lg }}>
            <Row
              title="Pause tracking"
              detail={
                paused
                  ? "Paused. Others see “paused”. Arrivals and exits aren't counted."
                  : "Stops all check-ins until you turn it back on."
              }
              right={
                <Switch
                  value={paused}
                  disabled={busy === "pause"}
                  onValueChange={(v) => void setPaused(v)}
                  trackColor={{ true: t.colors.warning }}
                />
              }
            />
            <Row
              title="Location"
              detail={
                loc
                  ? loc.servicesEnabled
                    ? locLabel[loc.level]
                    : "Location Services are off for this phone"
                  : "Checking…"
              }
              right={
                locOk ? (
                  <Txt tone="success">✓</Txt>
                ) : loc && loc.level !== "unavailable" ? (
                  <Button title="Fix" size="sm" variant="secondary" onPress={() => void fixLocation()} />
                ) : null
              }
            />
            {offices.length === 0 && (
              <Txt variant="caption" tone="muted">
                No office set yet{isOwner ? " — add one in Admin." : "."}
              </Txt>
            )}
            {queued > 0 && (
              <Txt variant="caption" tone="muted">
                {queued} {queued === 1 ? "event" : "events"} waiting to sync.
              </Txt>
            )}
            <Txt variant="caption" tone="faint">
              {PRIVACY_COPY}
            </Txt>
          </View>
        </Card>
      </Section>

      <Section title="Notifications">
        <Card>
          <Row
            title="Push notifications"
            detail={
              push === "unavailable"
                ? "Not available on this device"
                : "Overtakes, close calls for daily titles, Friday recap."
            }
            right={
              <Switch
                value={push === "granted"}
                disabled={push == null || push === "unavailable"}
                onValueChange={(v) => void togglePush(v)}
                trackColor={{ true: t.colors.accent }}
              />
            }
          />
        </Card>
      </Section>

      {group && (
        <Section title="Group">
          <Card>
            <View style={{ gap: t.spacing.md }}>
              <Row title={group.name} detail={isOwner ? "You're the owner" : "Member"} />
              {isOwner && (
                <Button title="Admin" icon="🛠️" variant="secondary" onPress={() => router.push("/admin")} />
              )}
              <Button title="Leave group" variant="ghost" loading={busy === "leave"} onPress={confirmLeave} />
            </View>
          </Card>
        </Section>
      )}

      <Section title="Account">
        <View style={{ gap: t.spacing.sm }}>
          <Button
            title="Sign out"
            variant="secondary"
            loading={busy === "signout"}
            onPress={async () => {
              setBusy("signout");
              try {
                await signOut();
              } finally {
                setBusy(null);
              }
            }}
          />
          <Button title="Delete account" variant="danger" loading={busy === "delete"} onPress={confirmDelete} />
        </View>
      </Section>

      <Txt variant="caption" tone="faint" align="center">
        Clocked {version}
      </Txt>
    </Screen>
  );
}

function Row({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
}
