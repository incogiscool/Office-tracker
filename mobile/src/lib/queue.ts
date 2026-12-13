// Offline event queue: enter/exit events wait in AsyncStorage until the server takes them.
// Also keeps the last presence we reported per office, which the geofence task and the
// foreground reconcile use to skip repeats. Neither ever stores coordinates.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiError, api } from "./api";
import { uuid } from "./nonce";
import {
  type EnqueueInput,
  type PresenceMap,
  type QueuedEvent,
  classifyFailure,
  insertEvent,
  shouldGiveUp,
} from "./queue-rules";
import { supabase } from "./supabase";

export * from "./queue-rules";

const QUEUE_KEY = "clocked.queue.v1";
const PRESENCE_KEY = "clocked.presence.v1";

// One lock for every read-modify-write on these keys. The geofence task and the UI run in the
// same JS runtime, so a promise chain is enough.
let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const readQueueRaw = () => readJson<QueuedEvent[]>(QUEUE_KEY, []);
const writeQueue = (q: QueuedEvent[]) => AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(q));

/** Snapshot of what's waiting to be sent (oldest first). */
export function readQueue(): Promise<QueuedEvent[]> {
  return locked(readQueueRaw);
}

export function clearQueue(): Promise<void> {
  return locked(() => AsyncStorage.removeItem(QUEUE_KEY));
}

/** Last presence we reported per office id. */
export function readPresence(): Promise<PresenceMap> {
  return locked(() => readJson<PresenceMap>(PRESENCE_KEY, {}));
}

export function clearPresence(): Promise<void> {
  return locked(() => AsyncStorage.removeItem(PRESENCE_KEY));
}

/**
 * Queue an enter/exit (also the manual check-in path: pass `source: "manual"`), and note it as
 * the office's last reported presence. Call `flushQueue()` afterwards to send.
 */
export function enqueueEvent(input: EnqueueInput): Promise<QueuedEvent> {
  const at = input.at instanceof Date ? input.at.toISOString() : (input.at ?? new Date().toISOString());
  const ev: QueuedEvent = {
    clientEventId: input.clientEventId ?? uuid(),
    officeId: input.officeId,
    type: input.type,
    at,
    source: input.source ?? "geofence",
    queuedAt: new Date().toISOString(),
    failures: 0,
  };
  return locked(async () => {
    await writeQueue(insertEvent(await readQueueRaw(), ev));
    const presence = await readJson<PresenceMap>(PRESENCE_KEY, {});
    presence[ev.officeId] = { state: ev.type === "enter" ? "inside" : "outside", at: ev.at };
    await AsyncStorage.setItem(PRESENCE_KEY, JSON.stringify(presence));
    return ev;
  });
}

const removeEvent = (id: string) =>
  locked(async () => writeQueue((await readQueueRaw()).filter((e) => e.clientEventId !== id)));

const bumpFailures = (id: string) =>
  locked(async () =>
    writeQueue(
      (await readQueueRaw()).map((e) => (e.clientEventId === id ? { ...e, failures: e.failures + 1 } : e)),
    ),
  );

export interface FlushResult {
  sent: number;
  dropped: number;
  remaining: number;
}

let inflight: Promise<FlushResult> | null = null;

/**
 * Send queued events in time order. Single-flight: concurrent callers share one run.
 * Stops at the first event that must be retried, so later events never overtake it.
 */
export function flushQueue(): Promise<FlushResult> {
  if (!inflight) inflight = runFlush().finally(() => (inflight = null));
  return inflight;
}

async function runFlush(): Promise<FlushResult> {
  let sent = 0;
  let dropped = 0;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { sent, dropped, remaining: (await readQueue()).length };

  for (;;) {
    const head = (await readQueue())[0];
    if (!head) break;
    if (shouldGiveUp(head, Date.now())) {
      await removeEvent(head.clientEventId);
      dropped++;
      continue;
    }
    try {
      await api.recordEvent({
        officeId: head.officeId,
        type: head.type,
        at: head.at,
        clientEventId: head.clientEventId,
        source: head.source,
      });
      await removeEvent(head.clientEventId);
      sent++;
    } catch (err) {
      const verdict = classifyFailure(err instanceof ApiError ? err.code : "network");
      if (verdict === "drop") {
        await removeEvent(head.clientEventId);
        dropped++;
        continue;
      }
      if (verdict === "retry_counted") await bumpFailures(head.clientEventId);
      break;
    }
  }
  return { sent, dropped, remaining: (await readQueue()).length };
}
