// Expo push registration. Optional everywhere: no project id, a simulator or a denial just
// means no pushes.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

export type PushPermission = "granted" | "denied" | "undetermined" | "unavailable";
export type PushResult = "registered" | "denied" | "no_project" | "simulator" | "unavailable" | "error";

/** Show pushes as banners while the app is open. Call once at startup. */
export function configureNotifications(): void {
  if (Platform.OS === "web") return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function projectId(): string | null {
  const fromEas = Constants.easConfig?.projectId;
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const fromExtra = extra?.eas?.projectId;
  const id = fromEas ?? (typeof fromExtra === "string" ? fromExtra : null);
  return id && id.length > 0 ? id : null;
}

export async function pushPermission(): Promise<PushPermission> {
  if (Platform.OS === "web") return "unavailable";
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return "granted";
  if (p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return "granted";
  return p.status === "undetermined" ? "undetermined" : "denied";
}

/**
 * Ask (when `prompt`), then fetch the Expo push token and register it with the server.
 * Without `prompt` it only registers when permission is already granted (safe on every launch).
 */
export async function registerForPush({ prompt }: { prompt: boolean }): Promise<PushResult> {
  if (Platform.OS === "web") return "unavailable";
  let perm = await pushPermission();
  if (perm !== "granted") {
    if (!prompt || perm === "unavailable") return perm === "unavailable" ? "unavailable" : "denied";
    const asked = await Notifications.requestPermissionsAsync();
    perm = asked.granted ? "granted" : "denied";
    if (perm !== "granted") return "denied";
  }
  if (!Device.isDevice) return "simulator";
  const id = projectId();
  if (!id) return "no_project";
  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api.registerPushToken(token.data);
    return "registered";
  } catch {
    return "error";
  }
}
