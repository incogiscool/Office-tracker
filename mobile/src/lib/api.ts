// Typed wrappers over the Supabase RPCs in CONTRACT.md. The only place the app talks to the DB.
import { supabase } from "./supabase";
import type {
  ApiErrorCode,
  BadgeRow,
  DayRow,
  EventSource,
  EventType,
  LeaderboardRow,
  Member,
  MyContext,
  MyStats,
  Period,
  RecordEventResult,
  TitleRow,
  Visibility,
  Visit,
  WhoIsInRow,
} from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: ApiErrorCode | "network" | "unknown",
  ) {
    super(message);
  }
}

const KNOWN: ApiErrorCode[] = [
  "already_in_group",
  "invalid_code",
  "owner_cannot_leave",
  "not_member",
  "not_owner",
  "stale_event",
  "bad_type",
  "edit_limit",
  "invalid_range",
  "overlap",
  "office_limit",
  "not_authenticated",
  "invalid_name",
  "invalid_timezone",
  "invalid_avatar",
  "invalid_visibility",
  "invalid_token",
  "invalid_work_days",
  "invalid_location",
  "invalid_radius",
  "not_found",
  "bad_period",
];

function toApiError(err: { message?: string } | null): ApiError {
  const msg = err?.message ?? "Something went wrong";
  const code = KNOWN.find((k) => msg.includes(k));
  if (code) return new ApiError(msg, code);
  if (/network|fetch/i.test(msg)) return new ApiError(msg, "network");
  return new ApiError(msg, "unknown");
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) throw toApiError(error);
  return data as T;
}

const numberish = <T extends object>(row: T, keys: (keyof T)[]): T => {
  const out = { ...row };
  for (const k of keys) {
    const v = out[k];
    if (typeof v === "string") (out as Record<keyof T, unknown>)[k] = Number(v);
  }
  return out;
};

export const api = {
  // membership / profile
  createGroup: (name: string, timezone = "Asia/Dubai") =>
    rpc<string>("create_group", { p_name: name, p_timezone: timezone }),
  joinGroup: (code: string) => rpc<string>("join_group", { p_code: code.trim().toUpperCase() }),
  leaveGroup: () => rpc<void>("leave_group"),
  myContext: () => rpc<MyContext>("my_context"),
  updateProfile: (p: { name?: string; avatar_emoji?: string; visibility?: Visibility }) =>
    rpc<void>("update_profile", {
      p_name: p.name ?? null,
      p_avatar_emoji: p.avatar_emoji ?? null,
      p_visibility: p.visibility ?? null,
    }),
  setPaused: (paused: boolean) => rpc<void>("set_paused", { p_paused: paused }),
  registerPushToken: (token: string) => rpc<void>("register_push_token", { p_token: token }),
  deleteAccount: () => rpc<void>("delete_account"),
  listMembers: () => rpc<Member[]>("list_members"),

  // tracking
  recordEvent: (e: {
    officeId: string;
    type: EventType;
    at: string;
    clientEventId: string;
    source?: EventSource;
  }) =>
    rpc<RecordEventResult>("record_event", {
      p_office_id: e.officeId,
      p_type: e.type,
      p_at: e.at,
      p_client_event_id: e.clientEventId,
      p_source: e.source ?? "geofence",
    }),
  addManualVisit: (officeId: string, enteredAt: string, exitedAt: string) =>
    rpc<string>("add_manual_visit", {
      p_office_id: officeId,
      p_entered_at: enteredAt,
      p_exited_at: exitedAt,
    }),
  whoIsIn: () => rpc<WhoIsInRow[]>("who_is_in"),

  // stats
  leaderboard: async (period: Period) =>
    (await rpc<LeaderboardRow[]>("get_leaderboard", { p_period: period })).map((r) =>
      numberish(r, ["seconds"]),
    ),
  todayTitles: () => rpc<TitleRow[]>("get_today_titles"),
  myDays: async (from: string, to: string) =>
    (await rpc<DayRow[]>("get_my_days", { p_from: from, p_to: to })).map((r) =>
      numberish(r, ["seconds"]),
    ),
  myStats: () => rpc<MyStats>("get_my_stats"),
  badges: (userId?: string) => rpc<BadgeRow[]>("get_badges", { p_user: userId ?? null }),
  myVisits: async (sinceIso: string) => {
    const { data, error } = await supabase
      .from("visits")
      .select("id,user_id,office_id,entered_at,exited_at,source,auto_closed,edited")
      .gte("entered_at", sinceIso)
      .order("entered_at", { ascending: false });
    if (error) throw toApiError(error);
    return (data ?? []) as Visit[];
  },

  // owner
  updateGroup: (name: string, timezone: string, workDays: number[]) =>
    rpc<void>("update_group", { p_name: name, p_timezone: timezone, p_work_days: workDays }),
  upsertOffice: (o: { id?: string | null; name: string; lat: number; lng: number; radius_m: number }) =>
    rpc<string>("upsert_office", {
      p_id: o.id ?? null,
      p_name: o.name,
      p_lat: o.lat,
      p_lng: o.lng,
      p_radius_m: o.radius_m,
    }),
  deleteOffice: (id: string) => rpc<void>("delete_office", { p_id: id }),
  createInvite: (uses = 10, days = 14) => rpc<string>("create_invite", { p_uses: uses, p_days: days }),
  removeMember: (userId: string) => rpc<void>("remove_member", { p_user: userId }),
};

export type Api = typeof api;
