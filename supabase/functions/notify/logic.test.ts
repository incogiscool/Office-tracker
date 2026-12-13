import { describe, expect, test } from "bun:test";
import {
  authorized,
  chunk,
  deadTokens,
  findOvertakes,
  formatHours,
  groupTokens,
  isoWeekStart,
  isRecapWindow,
  localParts,
  messagesFor,
  overtakeText,
  recapText,
  recapWorthSending,
  safeEqual,
  safeTimeZone,
  winners,
  type BoardRow,
} from "./logic.ts";

const row = (user_id: string, rank: number, points: number, seconds = points * 360): BoardRow => ({
  user_id,
  name: user_id.toUpperCase(),
  rank,
  points,
  seconds,
});

describe("auth", () => {
  test("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
  test("authorized needs the exact bearer and a configured secret", () => {
    expect(authorized("Bearer s3cret", "s3cret")).toBe(true);
    expect(authorized("Bearer wrong", "s3cret")).toBe(false);
    expect(authorized("s3cret", "s3cret")).toBe(false);
    expect(authorized(null, "s3cret")).toBe(false);
    expect(authorized("Bearer ", "")).toBe(false);
    expect(authorized("Bearer undefined", undefined)).toBe(false);
  });
});

describe("time", () => {
  test("localParts in Dubai (UTC+4)", () => {
    // 2026-12-11 is a Friday. 13:30Z = 17:30 Dubai.
    expect(localParts(new Date("2026-12-11T13:30:00Z"), "Asia/Dubai")).toEqual({
      date: "2026-12-11",
      isoWeekday: 5,
      hour: 17,
    });
    // 22:00Z Sunday = 02:00 Monday in Dubai.
    expect(localParts(new Date("2026-12-13T22:00:00Z"), "Asia/Dubai")).toEqual({
      date: "2026-12-14",
      isoWeekday: 1,
      hour: 2,
    });
  });

  test("midnight is hour 0, not 24", () => {
    expect(localParts(new Date("2026-12-13T20:00:00Z"), "Asia/Dubai").hour).toBe(0);
  });

  test("isoWeekStart is the local Monday", () => {
    expect(isoWeekStart(new Date("2026-12-13T12:00:00Z"), "Asia/Dubai")).toBe("2026-12-07"); // Sunday
    expect(isoWeekStart(new Date("2026-12-13T21:00:00Z"), "Asia/Dubai")).toBe("2026-12-14"); // Mon 01:00 local
    expect(isoWeekStart(new Date("2026-12-13T21:00:00Z"), "Europe/London")).toBe("2026-12-07"); // still Sunday
    expect(isoWeekStart(new Date("2026-12-07T00:00:00Z"), "UTC")).toBe("2026-12-07");
    // Across a year boundary: Thu 2027-01-01 → Mon 2026-12-28.
    expect(isoWeekStart(new Date("2027-01-01T08:00:00Z"), "Asia/Dubai")).toBe("2026-12-28");
  });

  test("isRecapWindow: Friday 17:xx local only", () => {
    expect(isRecapWindow(new Date("2026-12-11T13:00:00Z"), "Asia/Dubai")).toBe(true); // 17:00
    expect(isRecapWindow(new Date("2026-12-11T13:59:59Z"), "Asia/Dubai")).toBe(true); // 17:59
    expect(isRecapWindow(new Date("2026-12-11T14:00:00Z"), "Asia/Dubai")).toBe(false); // 18:00
    expect(isRecapWindow(new Date("2026-12-11T12:59:00Z"), "Asia/Dubai")).toBe(false); // 16:59
    expect(isRecapWindow(new Date("2026-12-10T13:30:00Z"), "Asia/Dubai")).toBe(false); // Thursday
    expect(isRecapWindow(new Date("2026-12-11T17:30:00Z"), "UTC")).toBe(true);
    // DST: New York is UTC-5 in December.
    expect(isRecapWindow(new Date("2026-12-11T22:15:00Z"), "America/New_York")).toBe(true);
  });

  test("safeTimeZone falls back to Dubai", () => {
    expect(safeTimeZone("Europe/Paris")).toBe("Europe/Paris");
    expect(safeTimeZone("Not/AZone")).toBe("Asia/Dubai");
    expect(safeTimeZone(null)).toBe("Asia/Dubai");
  });
});

describe("findOvertakes", () => {
  test("no snapshot sends nothing", () => {
    expect(findOvertakes([], [row("a", 1, 50), row("b", 2, 40)])).toEqual([]);
  });

  test("a simple pass names the overtaker", () => {
    const prev = [
      { user_id: "a", rank: 1 },
      { user_id: "b", rank: 2 },
    ];
    const cur = [row("b", 1, 60), row("a", 2, 50)];
    const out = findOvertakes(prev, cur);
    expect(out).toHaveLength(1);
    expect(out[0].victim.user_id).toBe("a");
    expect(out[0].overtaker.user_id).toBe("b");
  });

  test("unchanged or better ranks send nothing", () => {
    const prev = [
      { user_id: "a", rank: 1 },
      { user_id: "b", rank: 2 },
    ];
    expect(findOvertakes(prev, [row("a", 1, 60), row("b", 2, 50)])).toEqual([]);
  });

  test("names the nearest overtaker, not someone who was already above", () => {
    // Before: a1 b2 c3 d4. Now: a1 d2 b3 c4 → b and c were both passed by d.
    const prev = ["a", "b", "c", "d"].map((user_id, i) => ({ user_id, rank: i + 1 }));
    const cur = [row("a", 1, 90), row("d", 2, 80), row("b", 3, 70), row("c", 4, 60)];
    const out = findOvertakes(prev, cur);
    expect(out.map((o) => [o.victim.user_id, o.overtaker.user_id])).toEqual([
      ["b", "d"],
      ["c", "d"],
    ]);
  });

  test("two people pass you: the one directly above is named", () => {
    // Before: a1 b2 c3. Now: b1 c2 a3.
    const prev = ["a", "b", "c"].map((user_id, i) => ({ user_id, rank: i + 1 }));
    const cur = [row("b", 1, 90), row("c", 2, 80), row("a", 3, 70)];
    const out = findOvertakes(prev, cur);
    expect(out).toHaveLength(1);
    expect(out[0].overtaker.user_id).toBe("c");
  });

  test("ties: moving into a tie is not a pass; breaking a tie is", () => {
    const prev = [
      { user_id: "a", rank: 1 },
      { user_id: "b", rank: 2 },
    ];
    // b catches up to a tie at rank 1 → a's rank unchanged.
    expect(findOvertakes(prev, [row("a", 1, 50), row("b", 1, 50)])).toEqual([]);
    // Was tied at 1, now b leads.
    const tied = [
      { user_id: "a", rank: 1 },
      { user_id: "b", rank: 1 },
    ];
    const out = findOvertakes(tied, [row("b", 1, 60), row("a", 2, 50)]);
    expect(out.map((o) => [o.victim.user_id, o.overtaker.user_id])).toEqual([["a", "b"]]);
  });

  test("a new member above you counts as passing you", () => {
    const prev = [{ user_id: "a", rank: 1 }];
    const out = findOvertakes(prev, [row("n", 1, 30), row("a", 2, 20)]);
    expect(out[0].overtaker.user_id).toBe("n");
  });

  test("a new member (no previous rank) is never a victim", () => {
    const prev = [{ user_id: "a", rank: 1 }];
    expect(findOvertakes(prev, [row("a", 1, 30), row("n", 2, 20)])).toEqual([]);
  });

  test("victims with 0 points are skipped", () => {
    const prev = [
      { user_id: "a", rank: 1 },
      { user_id: "b", rank: 1 },
    ];
    expect(findOvertakes(prev, [row("b", 1, 15), row("a", 2, 0)])).toEqual([]);
  });
});

describe("recap", () => {
  test("formatHours", () => {
    expect(formatHours(0)).toBe("0");
    expect(formatHours(36000)).toBe("10");
    expect(formatHours(138600)).toBe("38.5");
    expect(formatHours("144000")).toBe("40");
    expect(formatHours(3599)).toBe("1");
  });

  test("recapText", () => {
    const board = [row("a", 1, 400, 144000), row("b", 2, 350, 138600)];
    expect(recapText(board[1], winners(board))).toBe("📊 Week done: #2, 38.5h, 350 pts. Winner: A");
    expect(recapText(board[0], winners(board))).toBe("📊 Week done: #1, 40h, 400 pts. Winner: you");
  });

  test("tied winners are all named", () => {
    const board = [row("a", 1, 400), row("b", 1, 400), row("c", 3, 10)];
    expect(recapText(board[2], winners(board))).toEndWith("Winner: A & B");
  });

  test("recapWorthSending", () => {
    expect(recapWorthSending([row("a", 1, 0), row("b", 1, 0)])).toBe(false);
    expect(recapWorthSending([row("a", 1, 10)])).toBe(true);
    expect(recapWorthSending([])).toBe(false);
  });

  test("overtakeText", () => {
    expect(overtakeText("Sara")).toBe("🏃 Sara just passed you on the weekly board");
  });
});

describe("push", () => {
  test("chunk into ≤ 100", () => {
    const items = Array.from({ length: 250 }, (_, i) => i);
    const parts = chunk(items);
    expect(parts.map((p) => p.length)).toEqual([100, 100, 50]);
    expect(parts.flat()).toEqual(items);
    expect(chunk([])).toEqual([]);
  });

  test("messagesFor: one message per token", () => {
    const tokens = groupTokens([
      { token: "t1", user_id: "a" },
      { token: "t2", user_id: "a" },
      { token: "t3", user_id: "b" },
    ]);
    const msgs = messagesFor(tokens, "a", "hi", "recap");
    expect(msgs.map((m) => m.to)).toEqual(["t1", "t2"]);
    expect(msgs[0]).toEqual({ to: "t1", body: "hi", sound: "default", data: { kind: "recap", url: "/leaderboard" } });
    expect(messagesFor(tokens, "nobody", "hi", "recap")).toEqual([]);
  });

  test("deadTokens maps tickets back to tokens by position", () => {
    const batch = messagesFor(
      groupTokens([
        { token: "t1", user_id: "a" },
        { token: "t2", user_id: "a" },
        { token: "t3", user_id: "a" },
      ]),
      "a",
      "x",
      "overtake",
    );
    const tickets = [
      { status: "ok", id: "1" },
      { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } },
      { status: "error", message: "rate", details: { error: "MessageRateExceeded" } },
    ];
    expect(deadTokens(batch, tickets)).toEqual(["t2"]);
    expect(deadTokens(batch, undefined)).toEqual([]);
    expect(deadTokens(batch, { status: "ok" })).toEqual([]);
  });
});
