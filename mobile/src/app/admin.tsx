import { useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { Alert } from "react-native";
import { GroupSection } from "@/components/admin/GroupSection";
import { InviteSection } from "@/components/admin/InviteSection";
import { MembersSection } from "@/components/admin/MembersSection";
import { OfficesSection } from "@/components/admin/OfficesSection";
import { Screen, Section } from "@/components/Screen";
import { EmptyState, Loading } from "@/components/States";
import { api } from "@/lib/api";
import { syncGeofences } from "@/lib/geofence";
import { useSession } from "@/lib/session";
import type { MyContext } from "@/lib/types";

export default function AdminScreen() {
  const qc = useQueryClient();
  const { context, refreshContext } = useSession();
  const header = <Stack.Screen options={{ title: "Admin", headerShown: true, headerBackTitle: "Back" }} />;

  if (!context) {
    return (
      <>
        {header}
        <Loading />
      </>
    );
  }
  const group = context.group;
  if (!group || group.role !== "owner") {
    return (
      <Screen safeTop={false}>
        {header}
        <EmptyState emoji="🔐" title="Owners only" message="Only the group owner can change offices and invites." />
      </Screen>
    );
  }

  /** Reload context, then point this phone's geofences at the new office list. */
  async function afterOfficeChange() {
    try {
      const fresh: MyContext = (await refreshContext()) ?? (await api.myContext());
      await syncGeofences(fresh.offices, !!fresh.profile.paused_at);
      await Promise.all([["whoIsIn"], ["leaderboard"], ["myDays"], ["myStats"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
    } catch (e) {
      Alert.alert("Saved, but…", `Couldn't refresh office tracking on this phone: ${e instanceof Error ? e.message : "unknown error"}`);
    }
  }

  async function afterGroupChange() {
    await refreshContext();
    await Promise.all([["leaderboard"], ["myDays"], ["myStats"], ["titles"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
  }

  return (
    <Screen safeTop={false}>
      {header}
      <Section title="Group">
        <GroupSection key={group.id} group={group} onSaved={afterGroupChange} />
      </Section>
      <Section title={`Offices · ${context.offices.length}/20`}>
        <OfficesSection offices={context.offices} onChanged={afterOfficeChange} />
      </Section>
      <Section title="Invite friends">
        <InviteSection groupName={group.name} />
      </Section>
      <Section title="Members">
        <MembersSection myId={context.profile.id} />
      </Section>
    </Screen>
  );
}
