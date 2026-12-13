import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useState } from "react";
import { Alert } from "react-native";
import { insideOffice, nearestOffice } from "@/lib/geo";
import { enqueueEvent, flushQueue } from "@/lib/queue";
import type { Office } from "@/lib/types";

/** Query keys touched by a visit change. */
export const VISIT_KEYS = [["whoIsIn"], ["myDays"], ["myStats"], ["leaderboard"], ["titles"], ["visits"], ["badges"]];

/** Manual check-in / check-out fallback (when geofencing missed or "Always" isn't granted). */
export function useManualCheck(offices: Office[]) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"in" | "out" | null>(null);

  const refresh = () => Promise.all(VISIT_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));

  async function checkIn() {
    if (offices.length === 0) {
      Alert.alert("No office yet", "Your group owner needs to add an office first.");
      return;
    }
    setBusy("in");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        Alert.alert("Location needed", "To check in by hand, Clocked needs to confirm you're at the office. Allow location in Settings.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const office = offices.find((o) => insideOffice(pos.coords, o));
      if (!office) {
        const near = nearestOffice(pos.coords, offices);
        const where = near ? `${near.office.name} is about ${formatMeters(near.distance)} away.` : "";
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        Alert.alert("You're not at an office", `${where} Check in when you're there.`.trim());
        return;
      }
      await enqueueEvent({ officeId: office.id, type: "enter", at: new Date().toISOString(), source: "manual" });
      await flushQueue();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refresh();
    } catch (e) {
      Alert.alert("Couldn't check in", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function checkOut(officeId: string) {
    setBusy("out");
    try {
      await enqueueEvent({ officeId, type: "exit", at: new Date().toISOString(), source: "manual" });
      await flushQueue();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refresh();
    } catch (e) {
      Alert.alert("Couldn't check out", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return { checkIn, checkOut, busy };
}

function formatMeters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}
