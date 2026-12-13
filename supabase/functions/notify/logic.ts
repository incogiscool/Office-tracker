// Pure logic for the `notify` Edge Function. No Deno APIs here: `bun test`
// runs logic.test.ts against this file.

export type BoardRow = {
  user_id: string;
  name: string;
  rank: number;
  points: number;
  seconds: number | string; // bigint may arrive as a string
};

export type SnapshotRow = { user_id: string; rank: number };

export type PushMessage = {
  to: string;
  body: string;
  sound: "default";
  data: { kind: "overtake" | "recap"; url: string };
};

export type PushTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message?: string; details?: { error?: string } };

export const EXPO_BATCH = 100;
export const DEFAULT_TZ = "Asia/Dubai";

// ---------- auth ----------

/** Constant-time string compare (time depends only on the longer length). */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** True when the header is exactly `Bearer <secret>` and a secret is configured. */
export function authorized(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false; // fail closed
  return safeEqual(header ?? "", `Bearer ${secret}`);
}

// ---------- time ----------

export type LocalParts = { date: string; isoWeekday: number; hour: number };

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** A valid IANA zone, else Asia/Dubai. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}

/** Local calendar date (YYYY-MM-DD), ISO weekday (Mon=1) and hour (0–23) in `tz`. */
export function localParts(now: Date, tz: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    isoWeekday: WEEKDAYS[get("weekday")] ?? 0,
    hour: Number(get("hour")) % 24,
  };
}

/** Monday (YYYY-MM-DD) of the ISO week containing `now`, in `tz`. */
export function isoWeekStart(now: Date, tz: string): string {
  const { date, isoWeekday } = localParts(now, tz);
  const [y, m, d] = date.split("-").map(Number);
  const monday = new Date(Date.UTC(y, m - 1, d - (isoWeekday - 1)));
  return monday.toISOString().slice(0, 10);
}

/** Friday, 17:00–17:59 local time in `tz`. */
export function isRecapWindow(now: Date, tz: string): boolean {
  const { isoWeekday, hour } = localParts(now, tz);
  return isoWeekday === 5 && hour === 17;
}

// ---------- overtakes ----------

export type Overtake = { victim: BoardRow; overtaker: BoardRow };

/**
 * Users whose rank got worse since `prev`, each paired with the nearest person
 * now above them who was not above them before (the one who "just passed you").
 * No snapshot → nothing. Users with 0 points get nothing (avoids a Monday
 * morning burst where everyone at 0 is "passed" by the first arrival).
 */
export function findOvertakes(prev: SnapshotRow[], current: BoardRow[]): Overtake[] {
  if (prev.length === 0) return [];
  const before = new Map(prev.map((r) => [r.user_id, r.rank]));
  const out: Overtake[] = [];
  for (const victim of current) {
    const was = before.get(victim.user_id);
    if (was === undefined || victim.rank <= was || victim.points <= 0) continue;
    let best: BoardRow | null = null;
    for (const v of current) {
      if (v.user_id === victim.user_id || v.rank >= victim.rank) continue;
      const vWas = before.get(v.user_id);
      const wasAbove = vWas !== undefined && vWas < was;
      if (wasAbove) continue;
      if (!best || v.rank > best.rank) best = v; // nearest above; first of a tie
    }
    if (best) out.push({ victim, overtaker: best });
  }
  return out;
}

export function overtakeText(overtakerName: string): string {
  return `🏃 ${overtakerName} just passed you on the weekly board`;
}

// ---------- recap ----------

/** Hours with at most one decimal: 38.5, 40, 0. */
export function formatHours(seconds: number | string): string {
  const h = Math.round(Number(seconds) / 360) / 10;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}

/** Rank-1 rows (ties share). */
export function winners(board: BoardRow[]): BoardRow[] {
  return board.filter((r) => r.rank === 1);
}

/** Nobody earned a point: no recap. */
export function recapWorthSending(board: BoardRow[]): boolean {
  return board.some((r) => r.points > 0);
}

export function recapText(me: BoardRow, top: BoardRow[]): string {
  const names = top.map((w) => (w.user_id === me.user_id ? "you" : w.name));
  const shown = names.length > 3 ? [...names.slice(0, 3), `+${names.length - 3}`] : names;
  const winner = shown.length ? shown.join(" & ") : "nobody";
  return `📊 Week done: #${me.rank}, ${formatHours(me.seconds)}h, ${me.points} pts. Winner: ${winner}`;
}

// ---------- push ----------

/** One message per token, so tickets map 1:1 onto messages. */
export function messagesFor(
  tokensByUser: Map<string, string[]>,
  userId: string,
  body: string,
  kind: PushMessage["data"]["kind"],
): PushMessage[] {
  return (tokensByUser.get(userId) ?? []).map((to) => ({
    to,
    body,
    sound: "default",
    data: { kind, url: "/leaderboard" },
  }));
}

export function groupTokens(rows: { token: string; user_id: string }[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const r of rows) {
    const list = m.get(r.user_id) ?? [];
    list.push(r.token);
    m.set(r.user_id, list);
  }
  return m;
}

export function chunk<T>(items: T[], size = EXPO_BATCH): T[][] {
  if (size < 1) throw new Error("size must be >= 1");
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Tokens whose ticket says DeviceNotRegistered (tickets are in message order). */
export function deadTokens(batch: PushMessage[], tickets: unknown): string[] {
  if (!Array.isArray(tickets)) return [];
  const dead: string[] = [];
  tickets.forEach((t: PushTicket, i) => {
    if (t?.status === "error" && t.details?.error === "DeviceNotRegistered" && batch[i]) {
      dead.push(batch[i].to);
    }
  });
  return dead;
}
