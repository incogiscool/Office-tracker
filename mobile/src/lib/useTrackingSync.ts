// Keeps device tracking in step with the server context: on launch, on every return to the
// foreground, and whenever the offices or the pause state change.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { reconcileNow, syncGeofences } from "./geofence";
import { registerForPush } from "./push";
import { flushQueue } from "./queue";
import { useSession } from "./session";
import { useAppForeground } from "./useAppForeground";

export function useTrackingSync(): void {
  const { context, setupPending } = useSession();
  const queryClient = useQueryClient();
  const group = context?.group ?? null;
  const offices = context?.offices ?? [];
  const paused = context?.profile.paused_at != null;
  const active = group != null && !setupPending;
  const signature = active ? JSON.stringify([paused, offices]) : null;
  const pushDone = useRef(false);

  // Regions follow the offices and the pause switch.
  useEffect(() => {
    if (!signature) return;
    const [isPaused, list] = JSON.parse(signature) as [boolean, typeof offices];
    (async () => {
      await flushQueue().catch(() => undefined);
      await syncGeofences(list, isPaused).catch(() => undefined);
      await reconcileNow(list, { paused: isPaused });
    })();
  }, [signature]);

  // Keep the push token fresh once per launch (never prompts).
  useEffect(() => {
    if (!active || pushDone.current) return;
    pushDone.current = true;
    registerForPush({ prompt: false }).catch(() => undefined);
  }, [active]);

  useAppForeground(() => {
    if (!active) return;
    (async () => {
      await flushQueue().catch(() => undefined);
      await syncGeofences(offices, paused).catch(() => undefined);
      await reconcileNow(offices, { paused });
      // Fresh context too: a changed office list re-runs the effect above.
      await queryClient.invalidateQueries();
    })();
  });
}
