// Clocked `notify` Edge Function: overtake pushes + Friday weekly recap.
// Called hourly at :07 by pg_cron (migration 20261213000010_notify.sql) with
// `Authorization: Bearer <CRON_SECRET>`. Deploy with `--no-verify-jwt`.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  authorized,
  chunk,
  deadTokens,
  findOvertakes,
  groupTokens,
  isoWeekStart,
  isRecapWindow,
  messagesFor,
  overtakeText,
  recapText,
  recapWorthSending,
  safeTimeZone,
  winners,
  type BoardRow,
  type PushMessage,
  type SnapshotRow,
} from "./logic.ts";

const EXPO_URL = "https://exp.host/--/api/v2/push/send";

type Summary = {
  groups: number;
  overtakes: number;
  recaps: number;
  messages: number;
  removedTokens: number;
  errors: string[];
};

Deno.serve(async (req: Request) => {
  if (!authorized(req.headers.get("authorization"), Deno.env.get("CRON_SECRET"))) {
    return json({ error: "unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY" }, 500);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const summary: Summary = { groups: 0, overtakes: 0, recaps: 0, messages: 0, removedTokens: 0, errors: [] };
  const now = new Date();

  const { data: groups, error } = await db.from("groups").select("id, timezone");
  if (error) return json({ error: error.message }, 500);

  for (const g of groups ?? []) {
    summary.groups++;
    try {
      await runGroup(db, g.id as string, safeTimeZone(g.timezone as string | null), now, summary);
    } catch (e) {
      const msg = `group ${g.id}: ${e instanceof Error ? e.message : String(e)}`;
      console.error(msg);
      summary.errors.push(msg);
    }
  }

  return json(summary, summary.errors.length ? 207 : 200);
});

async function runGroup(db: SupabaseClient, groupId: string, tz: string, now: Date, summary: Summary) {
  const weekStart = isoWeekStart(now, tz);

  const { data: rows, error } = await db.rpc("internal_group_leaderboard", { p_group: groupId, p_period: "week" });
  if (error) throw new Error(`leaderboard: ${error.message}`);
  const board: BoardRow[] = (rows ?? []).map((r: Record<string, unknown>) => ({
    user_id: String(r.user_id),
    name: String(r.name ?? "Someone"),
    rank: Number(r.rank),
    points: Number(r.points ?? 0),
    seconds: Number(r.seconds ?? 0),
  }));

  // ---- overtakes ----
  const { data: snap, error: snapErr } = await db
    .from("rank_snapshots")
    .select("user_id, rank")
    .eq("group_id", groupId)
    .eq("week_start", weekStart);
  if (snapErr) throw new Error(`rank_snapshots read: ${snapErr.message}`);

  const overtakes = findOvertakes((snap ?? []) as SnapshotRow[], board);

  // Store the new snapshot before sending, so a failed send can't re-fire next hour.
  await saveSnapshot(db, groupId, weekStart, board);

  // ---- weekly recap (claim first: at most once per group per week) ----
  let recapFor: BoardRow[] = [];
  if (isRecapWindow(now, tz) && recapWorthSending(board)) {
    const { data: claimed, error: claimErr } = await db
      .from("recap_sent")
      .upsert({ group_id: groupId, week_start: weekStart }, { onConflict: "group_id,week_start", ignoreDuplicates: true })
      .select("group_id");
    if (claimErr) throw new Error(`recap_sent: ${claimErr.message}`);
    if ((claimed ?? []).length > 0) recapFor = board;
  }

  if (overtakes.length === 0 && recapFor.length === 0) return;

  const userIds = [...new Set([...overtakes.map((o) => o.victim.user_id), ...recapFor.map((r) => r.user_id)])];
  const { data: tokenRows, error: tokErr } = await db.from("push_tokens").select("token, user_id").in("user_id", userIds);
  if (tokErr) throw new Error(`push_tokens: ${tokErr.message}`);
  const tokens = groupTokens((tokenRows ?? []) as { token: string; user_id: string }[]);

  const messages: PushMessage[] = [];
  for (const o of overtakes) {
    messages.push(...messagesFor(tokens, o.victim.user_id, overtakeText(o.overtaker.name), "overtake"));
  }
  const top = winners(recapFor);
  for (const me of recapFor) {
    messages.push(...messagesFor(tokens, me.user_id, recapText(me, top), "recap"));
  }

  summary.overtakes += overtakes.length;
  if (recapFor.length) summary.recaps++;
  summary.messages += messages.length;
  summary.removedTokens += await sendPushes(db, messages, summary);
}

async function saveSnapshot(db: SupabaseClient, groupId: string, weekStart: string, board: BoardRow[]) {
  // Earlier weeks are no longer needed (the board resets every ISO week).
  const { error: oldErr } = await db.from("rank_snapshots").delete().eq("group_id", groupId).lt("week_start", weekStart);
  if (oldErr) throw new Error(`rank_snapshots prune: ${oldErr.message}`);

  if (board.length > 0) {
    const { error: upErr } = await db.from("rank_snapshots").upsert(
      board.map((r) => ({ group_id: groupId, week_start: weekStart, user_id: r.user_id, rank: r.rank })),
      { onConflict: "group_id,week_start,user_id" },
    );
    if (upErr) throw new Error(`rank_snapshots write: ${upErr.message}`);
  }

  // Drop people who left the group.
  let stale = db.from("rank_snapshots").delete().eq("group_id", groupId).eq("week_start", weekStart);
  if (board.length > 0) stale = stale.not("user_id", "in", `(${board.map((r) => r.user_id).join(",")})`);
  const { error: staleErr } = await stale;
  if (staleErr) throw new Error(`rank_snapshots stale: ${staleErr.message}`);
}

/** Sends in batches of ≤ 100; deletes DeviceNotRegistered tokens. Returns how many were deleted. */
async function sendPushes(db: SupabaseClient, messages: PushMessage[], summary: Summary): Promise<number> {
  if (messages.length === 0) return 0;
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-encoding": "gzip, deflate",
    "content-type": "application/json",
  };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;

  const dead: string[] = [];
  for (const batch of chunk(messages)) {
    try {
      const res = await fetch(EXPO_URL, { method: "POST", headers, body: JSON.stringify(batch) });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.errors) {
        const msg = `expo ${res.status}: ${JSON.stringify(body?.errors ?? body)}`;
        console.error(msg);
        summary.errors.push(msg);
      }
      dead.push(...deadTokens(batch, body?.data));
    } catch (e) {
      const msg = `expo fetch: ${e instanceof Error ? e.message : String(e)}`;
      console.error(msg);
      summary.errors.push(msg);
    }
  }

  if (dead.length === 0) return 0;
  const { error } = await db.from("push_tokens").delete().in("token", dead);
  if (error) {
    summary.errors.push(`push_tokens delete: ${error.message}`);
    return 0;
  }
  return dead.length;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
