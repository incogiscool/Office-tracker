// Background geofencing. Import this module from the root layout: the task must be defined at
// module load so iOS can deliver region events when it relaunches the app in the background.
// Privacy: only `{ office_id, type, at }` ever leaves the phone; positions stay in memory here.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { classifyPresence } from "./geo";
import { clearPresence, enqueueEvent, flushQueue, readPresence, transitionFor } from "./queue";
import type { PresenceState } from "./queue";
import type { Office } from "./types";

/** SPEC §2.7: permission copy, word for word. */
export const PRIVACY_COPY =
  "Clocked only notices when you enter or leave the office. It never records where you are anywhere else.";

export const GEOFENCE_TASK = "clocked-office-geofence";
/** iOS monitors at most 20 regions per app. */
export const MAX_REGIONS = 20;
const REGIONS_KEY = "clocked.regions.v1";

const supported = Platform.OS === "ios" || Platform.OS === "android";

interface GeofenceTaskData {
  eventType: Location.GeofencingEventType;
  region: Location.LocationRegion;
}

async function observe(officeId: string, observed: PresenceState, at: Date): Promise<boolean> {
  const prev = (await readPresence())[officeId];
  const type = transitionFor(prev, observed, at.getTime());
  if (!type) return false;
  await enqueueEvent({ officeId, type, at, source: "geofence" });
  return true;
}

if (supported && !TaskManager.isTaskDefined(GEOFENCE_TASK)) {
  TaskManager.defineTask<GeofenceTaskData>(GEOFENCE_TASK, async ({ data, error }) => {
    if (error || !data?.region?.identifier) return;
    const observed: PresenceState | null =
      data.eventType === Location.GeofencingEventType.Enter
        ? "inside"
        : data.eventType === Location.GeofencingEventType.Exit
          ? "outside"
          : null;
    if (!observed) return;
    try {
      if (await observe(data.region.identifier, observed, new Date())) await flushQueue();
    } catch {
      // Queued events stay queued; the next foreground flush sends them.
    }
  });
}

// ---------- permissions ----------

export type LocationLevel = "always" | "whenInUse" | "denied" | "undetermined" | "unavailable";

export interface LocationPermission {
  level: LocationLevel;
  /** iOS asks once; after a denial only Settings can change it. */
  canAskAgain: boolean;
  servicesEnabled: boolean;
  /** Precise location off (iOS 14+). Geofencing still works, the foreground check is blurrier. */
  reduced: boolean;
}

export async function permissionState(): Promise<LocationPermission> {
  if (!supported) return { level: "unavailable", canAskAgain: false, servicesEnabled: false, reduced: false };
  const [fg, bg, servicesEnabled] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    Location.hasServicesEnabledAsync().catch(() => true),
  ]);
  const reduced = fg.ios?.accuracy === "reduced";
  let level: LocationLevel;
  if (bg.granted) level = "always";
  else if (fg.granted) level = "whenInUse";
  else if (fg.status === Location.PermissionStatus.UNDETERMINED) level = "undetermined";
  else level = "denied";
  const canAskAgain = level === "whenInUse" ? bg.canAskAgain : fg.canAskAgain;
  return { level, canAskAgain, servicesEnabled, reduced };
}

/** Foreground ("While using") first, then background ("Always"), as iOS requires. */
export async function requestPermissions(): Promise<LocationPermission> {
  if (!supported) return permissionState();
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.granted) {
    try {
      await Location.requestBackgroundPermissionsAsync();
    } catch {
      // Missing background config, or "Allow Once": stay on When In Use.
    }
  }
  return permissionState();
}

// ---------- region monitoring ----------

function regionsFor(offices: readonly Office[]): Location.LocationRegion[] {
  return offices.slice(0, MAX_REGIONS).map((o) => ({
    identifier: o.id,
    latitude: o.lat,
    longitude: o.lng,
    radius: o.radius_m,
    notifyOnEnter: true,
    notifyOnExit: true,
  }));
}

async function isRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedGeofencingAsync(GEOFENCE_TASK);
  } catch {
    return false;
  }
}

export async function stopGeofencing(): Promise<void> {
  if (!supported) return;
  if (await isRunning()) {
    try {
      await Location.stopGeofencingAsync(GEOFENCE_TASK);
    } catch {
      // Already stopped.
    }
  }
  await AsyncStorage.removeItem(REGIONS_KEY);
}

export type GeofenceStatus = "running" | "stopped" | "paused" | "no_offices" | "no_permission" | "unavailable";

/**
 * Make the monitored regions match the group's offices. Restarting re-reports every region's
 * state, so it only restarts when the offices actually changed. Paused stops monitoring and
 * forgets the last reported presence (pausing closes the open visit server-side).
 */
export async function syncGeofences(offices: readonly Office[], paused: boolean): Promise<GeofenceStatus> {
  if (!supported) return "unavailable";
  if (paused) {
    await stopGeofencing();
    await clearPresence();
    return "paused";
  }
  if (offices.length === 0) {
    await stopGeofencing();
    return "no_offices";
  }
  const perm = await permissionState();
  if (perm.level !== "always") {
    await stopGeofencing();
    return "no_permission";
  }
  const regions = regionsFor(offices);
  const signature = JSON.stringify(regions);
  if ((await isRunning()) && (await AsyncStorage.getItem(REGIONS_KEY)) === signature) return "running";
  await Location.startGeofencingAsync(GEOFENCE_TASK, regions);
  await AsyncStorage.setItem(REGIONS_KEY, signature);
  return "running";
}

// ---------- foreground reconcile ----------

const RECONCILE_MIN_GAP_MS = 60_000;
let lastReconcile = 0;
let reconciling: Promise<number> | null = null;

/**
 * One-shot position check when the app comes to the foreground: if the phone is clearly inside
 * or clearly outside an office and that differs from what we last reported, queue the event.
 * The position is compared on the device and discarded. Returns how many events were queued.
 */
export function reconcileNow(offices: readonly Office[], opts: { paused?: boolean } = {}): Promise<number> {
  if (!supported || opts.paused || offices.length === 0) return Promise.resolve(0);
  if (reconciling) return reconciling;
  if (Date.now() - lastReconcile < RECONCILE_MIN_GAP_MS) return Promise.resolve(0);
  reconciling = (async () => {
    // "Always" only: with When In Use there is no exit event, so an automatic clock-in would
    // run until the next app open. Those users check in by hand (SPEC §3).
    const perm = await permissionState();
    if (perm.level !== "always" || !perm.servicesEnabled) return 0;
    const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    lastReconcile = Date.now();
    const at = new Date();
    let queued = 0;
    for (const office of offices.slice(0, MAX_REGIONS)) {
      const presence = classifyPresence(fix.coords, fix.coords.accuracy, office);
      if (presence === "unknown") continue;
      if (await observe(office.id, presence, at)) queued++;
    }
    if (queued > 0) await flushQueue();
    return queued;
  })()
    .catch(() => 0)
    .finally(() => (reconciling = null));
  return reconciling;
}
