import { describe, expect, test } from "bun:test";
import {
  MAX_FAILURES,
  PRESENCE_TRUST_MS,
  type QueuedEvent,
  classifyFailure,
  insertEvent,
  shouldGiveUp,
  transitionFor,
} from "./queue-rules";

const T0 = Date.parse("2026-12-13T08:00:00Z");
const iso = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

let n = 0;
function ev(p: Partial<QueuedEvent> & Pick<QueuedEvent, "type">): QueuedEvent {
  n++;
  return {
    clientEventId: `id-${n}`,
    officeId: "a",
    at: iso(0),
    source: "geofence",
    queuedAt: iso(n / 1000),
    failures: 0,
    ...p,
  };
}

describe("insertEvent", () => {
  test("keeps time order even when events arrive late", () => {
    let q: QueuedEvent[] = [];
    q = insertEvent(q, ev({ type: "exit", at: iso(60) }));
    q = insertEvent(q, ev({ type: "enter", at: iso(0) }));
    expect(q.map((e) => e.type)).toEqual(["enter", "exit"]);
  });

  test("ignores a repeated clientEventId", () => {
    const a = ev({ type: "enter" });
    const q = insertEvent(insertEvent([], a), { ...a, at: iso(5) });
    expect(q).toHaveLength(1);
    expect(q[0]!.at).toBe(iso(0));
  });

  test("collapses repeats per office, keeping the earliest", () => {
    let q: QueuedEvent[] = [];
    q = insertEvent(q, ev({ type: "enter", at: iso(10) }));
    q = insertEvent(q, ev({ type: "enter", at: iso(0) }));
    q = insertEvent(q, ev({ type: "exit", at: iso(100) }));
    q = insertEvent(q, ev({ type: "exit", at: iso(120) }));
    expect(q.map((e) => [e.type, e.at])).toEqual([
      ["enter", iso(0)],
      ["exit", iso(100)],
    ]);
  });

  test("offices are independent", () => {
    let q: QueuedEvent[] = [];
    q = insertEvent(q, ev({ type: "enter", officeId: "a", at: iso(0) }));
    q = insertEvent(q, ev({ type: "enter", officeId: "b", at: iso(1) }));
    q = insertEvent(q, ev({ type: "exit", officeId: "a", at: iso(2) }));
    expect(q.map((e) => `${e.officeId}:${e.type}`)).toEqual(["a:enter", "b:enter", "a:exit"]);
  });

  test("ties on time keep queue order", () => {
    let q: QueuedEvent[] = [];
    const first = ev({ type: "exit", officeId: "a", at: iso(0) });
    const second = ev({ type: "enter", officeId: "b", at: iso(0) });
    q = insertEvent(q, second);
    q = insertEvent(q, first);
    expect(q.map((e) => e.clientEventId)).toEqual([first.clientEventId, second.clientEventId]);
  });

  test("an exit then a quick re-enter both stay (the server merges them)", () => {
    let q: QueuedEvent[] = [];
    q = insertEvent(q, ev({ type: "enter", at: iso(0) }));
    q = insertEvent(q, ev({ type: "exit", at: iso(60) }));
    q = insertEvent(q, ev({ type: "enter", at: iso(62) }));
    expect(q.map((e) => e.type)).toEqual(["enter", "exit", "enter"]);
  });
});

describe("classifyFailure", () => {
  test("drops what the server will never accept", () => {
    expect(classifyFailure("stale_event")).toBe("drop");
    expect(classifyFailure("not_member")).toBe("drop");
    expect(classifyFailure("bad_type")).toBe("drop");
  });
  test("keeps network errors without counting them", () => {
    expect(classifyFailure("network")).toBe("retry");
  });
  test("counts anything else", () => {
    expect(classifyFailure("unknown")).toBe("retry_counted");
    expect(classifyFailure("not_owner")).toBe("retry_counted");
  });
});

describe("shouldGiveUp", () => {
  test("after too many counted failures", () => {
    expect(shouldGiveUp(ev({ type: "enter", failures: MAX_FAILURES - 1 }), T0)).toBe(false);
    expect(shouldGiveUp(ev({ type: "enter", failures: MAX_FAILURES }), T0)).toBe(true);
  });
  test("when far older than the server accepts", () => {
    expect(shouldGiveUp(ev({ type: "enter", at: iso(0) }), T0 + 47 * 3600_000)).toBe(false);
    expect(shouldGiveUp(ev({ type: "enter", at: iso(0) }), T0 + 73 * 3600_000)).toBe(true);
  });
});

describe("transitionFor", () => {
  const now = T0 + 3600_000;
  test("first observation inside → enter, outside → exit", () => {
    expect(transitionFor(undefined, "inside", now)).toBe("enter");
    expect(transitionFor(undefined, "outside", now)).toBe("exit");
  });
  test("a change of state is always sent", () => {
    expect(transitionFor({ state: "inside", at: iso(0) }, "outside", now)).toBe("exit");
    expect(transitionFor({ state: "outside", at: iso(0) }, "inside", now)).toBe("enter");
  });
  test("a fresh repeat is skipped", () => {
    expect(transitionFor({ state: "inside", at: iso(0) }, "inside", now)).toBeNull();
    expect(transitionFor({ state: "outside", at: iso(0) }, "outside", now)).toBeNull();
  });
  test("a stale inside is re-sent, a stale outside never", () => {
    const later = T0 + PRESENCE_TRUST_MS + 1;
    expect(transitionFor({ state: "inside", at: iso(0) }, "inside", later)).toBe("enter");
    expect(transitionFor({ state: "outside", at: iso(0) }, "outside", later)).toBeNull();
  });
});
