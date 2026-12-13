// Contract types. Mirrors CONTRACT.md — keep the two in step.

export type Visibility = "times" | "totals";
export type Role = "owner" | "member";
export type Period = "today" | "week" | "month" | "all";
export type EventType = "enter" | "exit";
export type EventSource = "geofence" | "manual";
export type BadgeId =
  | "before_7"
  | "closer"
  | "perfect_week"
  | "club_100"
  | "streak_10"
  | "streak_30";
export type TitleId = "early_bird" | "iron_man" | "night_owl";

export interface Profile {
  id: string;
  name: string;
  avatar_emoji: string;
  visibility: Visibility;
  paused_at: string | null;
}

export interface Group {
  id: string;
  name: string;
  timezone: string;
  /** ISO day of week, 1 = Monday … 7 = Sunday */
  work_days: number[];
  role: Role;
}

export interface Office {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
}

export interface MyContext {
  profile: Profile;
  group: Group | null;
  offices: Office[];
}

export interface RecordEventResult {
  status: "inside" | "outside";
  visit_id: string | null;
  paused: boolean;
}

export interface WhoIsInRow {
  user_id: string;
  name: string;
  avatar_emoji: string;
  office_id: string;
  office_name: string;
  /** null when that person shows totals only */
  entered_at: string | null;
}

export interface LeaderboardRow {
  user_id: string;
  name: string;
  avatar_emoji: string;
  rank: number;
  points: number;
  seconds: number;
  days: number;
  /** minutes after local midnight; null when hidden or no data */
  avg_in_minutes: number | null;
  avg_out_minutes: number | null;
  streak: number;
  first_in_count: number;
  last_out_count: number;
  edited: boolean;
  is_in: boolean;
  paused: boolean;
}

export interface TitleRow {
  title: TitleId;
  user_id: string;
  name: string;
  avatar_emoji: string;
}

export interface DayRow {
  day: string; // YYYY-MM-DD
  seconds: number;
  first_in: string | null;
  last_out: string | null;
  points: number;
  edited: boolean;
  auto_closed: boolean;
}

export interface MyStats {
  streak: number;
  best_streak: number;
  best_day_seconds: number;
  week_seconds: number;
  week_points: number;
  month_seconds: number;
  total_seconds: number;
}

export interface BadgeRow {
  badge: BadgeId;
  earned_at: string; // YYYY-MM-DD
}

export interface Member {
  user_id: string;
  name: string;
  avatar_emoji: string;
  role: Role;
  joined_at: string;
}

export interface Visit {
  id: string;
  user_id: string;
  office_id: string;
  entered_at: string;
  exited_at: string | null;
  source: EventSource;
  auto_closed: boolean;
  edited: boolean;
}

/** Error codes raised by RPCs (the Postgres exception message). */
export type ApiErrorCode =
  | "already_in_group"
  | "invalid_code"
  | "owner_cannot_leave"
  | "not_member"
  | "not_owner"
  | "stale_event"
  | "bad_type"
  | "edit_limit"
  | "invalid_range"
  | "overlap"
  | "office_limit"
  | "not_authenticated"
  | "invalid_name"
  | "invalid_timezone"
  | "invalid_avatar"
  | "invalid_visibility"
  | "invalid_token"
  | "invalid_work_days"
  | "invalid_location"
  | "invalid_radius"
  | "not_found"
  | "bad_period";
