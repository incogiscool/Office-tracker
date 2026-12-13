// Pure rules for the event queue and presence tracking (no storage, no network), so they can be
// unit-tested under bun. `queue.ts` wires them to AsyncStorage and the API.
import type { ApiErrorCode, EventSource, EventType } from "./types";

export interface QueuedEvent {
  clientEventId: string;
  officeId: string;
  type: EventType;
  /** ISO time the crossing happened (sent to the server as `p_at`). */
  at: string;
  source: EventSource;
  /** ISO time it was queued; breaks ties between events with the same `at`. */
  queuedAt: string;
  /** Failures that weren't plain network errors. */
  failures: number;
}

export interface EnqueueInput {
  officeId: string;
  type: EventType;
  at?: string | Date;
  source?: EventSource;
  clientEventId?: string;
}

export type PresenceState = "inside" | "outside";
export interface PresenceRecord {
  state: PresenceState;
  /** ISO time of the event that set it. */
  at: string;
}
export type PresenceMap = Record<string, PresenceRecord>;

/** The server refuses events older than 48 h; anything past this is pointless to keep. */
export const MAX_EVENT_AGE_MS = 72 * 3600_000;
/** Non-network failures (server errors, auth hiccups) tolerated before an event is dropped. */
export const MAX_FAILURES = 8;
/** How long a stored presence is trusted to skip a repeat of the same state. */
export const PRESENCE_TRUST_MS = 12 * 3600_000;

const DROP_CODES: ReadonlySet<string> = new Set<ApiErrorCode>(["stale_event", "not_member", "bad_type"]);

export type FailureVerdict = "drop" | "retry" | "retry_counted";

/** What to do with an event whose send failed with this error code. */
export function classifyFailure(code: ApiErrorCode | "network" | "unknown" | string): FailureVerdict {
  if (DROP_CODES.has(code)) return "drop";
  if (code === "network") return "retry";
  return "retry_counted";
}

export function shouldGiveUp(ev: QueuedEvent, now: number): boolean {
  if (ev.failures >= MAX_FAILURES) return true;
  const at = Date.parse(ev.at);
  return Number.isFinite(at) && now - at > MAX_EVENT_AGE_MS;
}

function compare(a: QueuedEvent, b: QueuedEvent): number {
  const d = Date.parse(a.at) - Date.parse(b.at);
  if (d !== 0) return d;
  return Date.parse(a.queuedAt) - Date.parse(b.queuedAt);
}

/**
 * Add an event: ignores a repeated clientEventId, keeps the queue in time order and drops
 * redundant repeats (two enters, or two exits, in a row for one office: the server would
 * ignore the second anyway, and the earliest time is the true one).
 */
export function insertEvent(queue: readonly QueuedEvent[], ev: QueuedEvent): QueuedEvent[] {
  if (queue.some((e) => e.clientEventId === ev.clientEventId)) return [...queue];
  const sorted = [...queue, ev].sort(compare);
  const lastType = new Map<string, EventType>();
  const out: QueuedEvent[] = [];
  for (const e of sorted) {
    if (lastType.get(e.officeId) === e.type) continue;
    lastType.set(e.officeId, e.type);
    out.push(e);
  }
  return out;
}

/**
 * Which event (if any) to queue when the phone observes a presence for an office.
 * A repeat of the state we last reported is skipped while it's fresh: iOS re-reports every
 * region's state whenever monitoring (re)starts, and the foreground check runs often.
 * A stale "inside" is re-sent (the server may have auto-closed that visit).
 */
export function transitionFor(
  prev: PresenceRecord | undefined,
  observed: PresenceState,
  now: number,
): EventType | null {
  if (prev && prev.state === observed) {
    const at = Date.parse(prev.at);
    const fresh = Number.isFinite(at) && now - at < PRESENCE_TRUST_MS;
    if (fresh || observed === "outside") return null;
  }
  return observed === "inside" ? "enter" : "exit";
}
