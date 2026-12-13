// Pure formatting + date helpers. No React Native imports (tested with `bun test`).
import type { BadgeId, Period, TitleId } from "./types";

// ---------- durations / clocks ----------

/** "6h 12m", "45m", "6h", "0m". With `withSeconds`: "6h 12m 05s", "45m 03s", "12s". */
export function formatDuration(seconds: number, opts: { withSeconds?: boolean } = {}): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (opts.withSeconds) {
    const ss = `${String(s).padStart(2, "0")}s`;
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${ss}`;
    if (m > 0) return `${m}m ${ss}`;
    return `${s}s`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Decimal hours, one place: 37800 → "10.5". */
export function formatHours(seconds: number): string {
  const h = Math.max(0, seconds) / 3600;
  return h >= 100 ? String(Math.round(h)) : (Math.round(h * 10) / 10).toString();
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Minutes after midnight → "08:47". Wraps past 24 h. */
export function minutesToClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // ISO 1..7
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

function zonedFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of zonedFormatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday] ?? 1,
  };
}

/** ISO instant → "08:47" in the given time zone. */
export function formatClock(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = zonedParts(d, timeZone);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Minutes after local midnight of an instant. */
export function localMinutes(iso: string, timeZone: string): number {
  const p = zonedParts(new Date(iso), timeZone);
  return p.hour * 60 + p.minute;
}

// ---------- local dates (YYYY-MM-DD in the group's zone) ----------

/** Local date of an instant: "2026-12-13". */
export function localDate(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localDate(now, timeZone);
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function dayString(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return dayString(d);
}

/** ISO day of week of a calendar date: 1 = Monday … 7 = Sunday. */
export function isoDow(day: string): number {
  const w = parseDay(day).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Monday of the ISO week that contains `day`. */
export function startOfIsoWeek(day: string): string {
  return addDays(day, 1 - isoDow(day));
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
}

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** ISO dow → "Mon". */
export function weekdayShort(dow: number): string {
  return WEEKDAY_SHORT[(((dow - 1) % 7) + 7) % 7];
}

/** "Today", "Yesterday", "Mon 8 Dec" (adds the year when it differs from `today`). */
export function dayLabel(day: string, today: string): string {
  const diff = daysBetween(day, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const d = parseDay(day);
  const base = `${weekdayShort(isoDow(day))} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${d.getUTCFullYear()}`;
}

/** "8 Dec 2026" */
export function longDate(day: string): string {
  const d = parseDay(day);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Offset of a zone from UTC at an instant, in minutes (Dubai → 240). */
export function zoneOffsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

/** Local wall time (day + minutes after midnight) in a zone → ISO instant. */
export function zonedTimeToIso(day: string, minutes: number, timeZone: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  let guess = wall - zoneOffsetMinutes(new Date(wall), timeZone) * 60_000;
  // Second pass settles DST edges.
  guess = wall - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  return new Date(guess).toISOString();
}

/** Is this a valid IANA time zone in this runtime? */
export function isValidTimeZone(tz: string): boolean {
  if (!tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "Mon–Fri", "Sun–Thu", or "Mon, Wed, Fri". */
export function workDaysLabel(days: number[]): string {
  const s = [...new Set(days)].sort((a, b) => a - b);
  if (s.length === 0) return "No days";
  if (s.length === 7) return "Every day";
  // Find a run in the circular week (handles Sun–Thu).
  for (let start = 1; start <= 7; start++) {
    const run = Array.from({ length: s.length }, (_, i) => ((start - 1 + i) % 7) + 1);
    if (s.length > 2 && run.every((d) => s.includes(d))) {
      return `${weekdayShort(run[0])}–${weekdayShort(run[run.length - 1])}`;
    }
  }
  return s.map(weekdayShort).join(", ");
}

// ---------- badges / titles / periods ----------

export interface Meta {
  emoji: string;
  name: string;
  description: string;
}

export const BADGE_ORDER: BadgeId[] = ["before_7", "closer", "perfect_week", "club_100", "streak_10", "streak_30"];

export const BADGES: Record<BadgeId, Meta> = {
  before_7: { emoji: "🌅", name: "Before 7", description: "Arrived before 07:00" },
  closer: { emoji: "🔒", name: "Closer", description: "Last out of the group on 5 days" },
  perfect_week: { emoji: "💯", name: "Perfect Week", description: "8 h+ on every work day of a week" },
  club_100: { emoji: "🏛️", name: "100 Club", description: "100 hours in one month" },
  streak_10: { emoji: "🔥", name: "Streak 10", description: "10 work days in a row with 4 h+" },
  streak_30: { emoji: "☄️", name: "Streak 30", description: "30 work days in a row with 4 h+" },
};

export const TITLE_ORDER: TitleId[] = ["early_bird", "iron_man", "night_owl"];

export const TITLES: Record<TitleId, Meta> = {
  early_bird: { emoji: "🐓", name: "Early Bird", description: "First in today" },
  iron_man: { emoji: "🏋️", name: "Iron Man", description: "Most hours today" },
  night_owl: { emoji: "🦉", name: "Night Owl", description: "Last out last time" },
};

export const PERIODS: Period[] = ["today", "week", "month", "all"];

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Today",
  week: "Week",
  month: "Month",
  all: "All",
};

export const PERIOD_LONG: Record<Period, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  all: "All time",
};

// ---------- errors ----------

const ERROR_MESSAGES: Record<string, string> = {
  already_in_group: "You're already in a group.",
  invalid_code: "That invite code doesn't work. Check it and try again.",
  owner_cannot_leave: "The owner can't leave while others are still in the group.",
  not_member: "You're not in this group any more.",
  not_owner: "Only the group owner can do that.",
  stale_event: "That check-in is too old to record.",
  bad_type: "Something went wrong recording that.",
  edit_limit: "You've used your 2 manual fixes for this week. Try again in a few days.",
  invalid_range: "Visits must be 3 min to 16 h long and not in the future.",
  overlap: "That overlaps a visit you already have.",
  office_limit: "A group can have up to 20 offices.",
  not_authenticated: "You're signed out. Sign in again.",
  invalid_name: "Names must be 1–30 characters.",
  invalid_timezone: "That timezone isn't valid.",
  invalid_avatar: "Pick a single emoji.",
  invalid_visibility: "Something went wrong saving that.",
  invalid_token: "Couldn't register for notifications.",
  invalid_work_days: "Pick at least one work day.",
  invalid_location: "That location isn't valid.",
  invalid_radius: "Radius must be 100–1000 m.",
  not_found: "That no longer exists. Pull to refresh.",
  bad_period: "Something went wrong loading that.",
  network: "You're offline. Check your connection and try again.",
};

/** Friendly message for anything thrown by `api.*` (reads `.code` / `.message`). */
export function friendlyError(err: unknown): string {
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === "string") {
      const known = Object.keys(ERROR_MESSAGES).find((k) => msg.includes(k));
      if (known) return ERROR_MESSAGES[known];
    }
  }
  return "Something went wrong. Please try again.";
}

// ---------- leaderboard sorting ----------

export type SortKey = "points" | "hours" | "in" | "out" | "streak";

export const SORT_LABELS: Record<SortKey, string> = {
  points: "Points",
  hours: "Hours",
  in: "Earliest in",
  out: "Latest out",
  streak: "Streak",
};

interface SortableRow {
  rank: number;
  points: number;
  seconds: number;
  avg_in_minutes: number | null;
  avg_out_minutes: number | null;
  streak: number;
}

/** Value to rank by, oriented so that bigger is better; null = no data (sorted last). */
function sortValue(r: SortableRow, key: SortKey): number | null {
  switch (key) {
    case "points":
      return r.points;
    case "hours":
      return r.seconds;
    case "in":
      return r.avg_in_minutes == null ? null : -r.avg_in_minutes;
    case "out":
      return r.avg_out_minutes;
    case "streak":
      return r.streak;
  }
}

/**
 * Client-side re-sort of leaderboard rows. Ties share a rank (1, 1, 3); rows without data go last
 * with rank null. `points` keeps the server's rank.
 */
export function sortLeaderboard<T extends SortableRow>(rows: T[], key: SortKey): { row: T; rank: number | null }[] {
  if (key === "points") {
    return [...rows].sort((a, b) => a.rank - b.rank).map((row) => ({ row, rank: row.rank }));
  }
  const withVal = rows.map((row, i) => ({ row, v: sortValue(row, key), i }));
  withVal.sort((a, b) => {
    if (a.v == null && b.v == null) return a.row.rank - b.row.rank || a.i - b.i;
    if (a.v == null) return 1;
    if (b.v == null) return -1;
    return b.v - a.v || a.row.rank - b.row.rank || a.i - b.i;
  });
  let lastVal: number | null = null;
  let lastRank = 0;
  return withVal.map(({ row, v }, idx) => {
    if (v == null) return { row, rank: null };
    if (v !== lastVal) {
      lastRank = idx + 1;
      lastVal = v;
    }
    return { row, rank: lastRank };
  });
}
