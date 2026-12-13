import { describe, expect, test } from "bun:test";
import {
  addDays,
  BADGE_ORDER,
  BADGES,
  dayLabel,
  daysBetween,
  formatClock,
  formatDuration,
  formatHours,
  friendlyError,
  isoDow,
  isValidTimeZone,
  localDate,
  localMinutes,
  minutesToClock,
  PERIOD_LABELS,
  PERIODS,
  sortLeaderboard,
  startOfIsoWeek,
  TITLE_ORDER,
  TITLES,
  workDaysLabel,
  zonedTimeToIso,
  zoneOffsetMinutes,
} from "./format";

describe("formatDuration", () => {
  test("hours and minutes", () => {
    expect(formatDuration(6 * 3600 + 12 * 60)).toBe("6h 12m");
    expect(formatDuration(6 * 3600 + 12 * 60 + 59)).toBe("6h 12m");
  });
  test("minutes only", () => {
    expect(formatDuration(45 * 60)).toBe("45m");
    expect(formatDuration(59)).toBe("0m");
    expect(formatDuration(0)).toBe("0m");
  });
  test("whole hours", () => expect(formatDuration(3 * 3600)).toBe("3h"));
  test("negative and NaN clamp to zero", () => {
    expect(formatDuration(-50)).toBe("0m");
    expect(formatDuration(Number.NaN)).toBe("0m");
  });
  test("with seconds", () => {
    expect(formatDuration(6 * 3600 + 12 * 60 + 5, { withSeconds: true })).toBe("6h 12m 05s");
    expect(formatDuration(45 * 60 + 3, { withSeconds: true })).toBe("45m 03s");
    expect(formatDuration(12, { withSeconds: true })).toBe("12s");
  });
  test("formatHours", () => {
    expect(formatHours(37800)).toBe("10.5");
    expect(formatHours(0)).toBe("0");
    expect(formatHours(150 * 3600 + 1800)).toBe("151");
  });
});

describe("clock", () => {
  test("minutesToClock", () => {
    expect(minutesToClock(527)).toBe("08:47");
    expect(minutesToClock(0)).toBe("00:00");
    expect(minutesToClock(1439)).toBe("23:59");
    expect(minutesToClock(1440 + 60)).toBe("01:00");
    expect(minutesToClock(-60)).toBe("23:00");
  });
  test("formatClock in Dubai", () => {
    expect(formatClock("2026-12-13T04:47:00Z", "Asia/Dubai")).toBe("08:47");
    expect(formatClock("2026-12-13T20:00:00Z", "Asia/Dubai")).toBe("00:00");
  });
  test("formatClock handles null / bad input", () => {
    expect(formatClock(null, "Asia/Dubai")).toBe("—");
    expect(formatClock("nope", "Asia/Dubai")).toBe("—");
  });
  test("localMinutes", () => {
    expect(localMinutes("2026-12-13T04:47:00Z", "Asia/Dubai")).toBe(527);
  });
});

describe("local dates", () => {
  test("localDate crosses midnight in the zone", () => {
    expect(localDate(new Date("2026-12-13T21:00:00Z"), "Asia/Dubai")).toBe("2026-12-14");
    expect(localDate(new Date("2026-12-13T21:00:00Z"), "UTC")).toBe("2026-12-13");
  });
  test("addDays across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  test("isoDow / startOfIsoWeek", () => {
    expect(isoDow("2026-12-13")).toBe(7); // Sunday
    expect(isoDow("2026-12-14")).toBe(1); // Monday
    expect(startOfIsoWeek("2026-12-13")).toBe("2026-12-07");
    expect(startOfIsoWeek("2026-12-14")).toBe("2026-12-14");
  });
  test("daysBetween", () => expect(daysBetween("2026-12-01", "2026-12-13")).toBe(12));
  test("dayLabel", () => {
    expect(dayLabel("2026-12-13", "2026-12-13")).toBe("Today");
    expect(dayLabel("2026-12-12", "2026-12-13")).toBe("Yesterday");
    expect(dayLabel("2026-12-08", "2026-12-13")).toBe("Tue 8 Dec");
    expect(dayLabel("2025-12-08", "2026-12-13")).toBe("Mon 8 Dec 2025");
  });
  test("zone offsets and wall time → ISO", () => {
    expect(zoneOffsetMinutes(new Date("2026-12-13T00:00:00Z"), "Asia/Dubai")).toBe(240);
    expect(zonedTimeToIso("2026-12-13", 8 * 60 + 47, "Asia/Dubai")).toBe("2026-12-13T04:47:00.000Z");
    expect(zonedTimeToIso("2026-12-13", 2 * 60, "Asia/Dubai")).toBe("2026-12-12T22:00:00.000Z");
    // DST: London summer is UTC+1
    expect(zonedTimeToIso("2026-07-01", 9 * 60, "Europe/London")).toBe("2026-07-01T08:00:00.000Z");
  });
  test("isValidTimeZone", () => {
    expect(isValidTimeZone("Asia/Dubai")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
  test("workDaysLabel", () => {
    expect(workDaysLabel([1, 2, 3, 4, 5])).toBe("Mon–Fri");
    expect(workDaysLabel([7, 1, 2, 3, 4])).toBe("Sun–Thu");
    expect(workDaysLabel([1, 3, 5])).toBe("Mon, Wed, Fri");
    expect(workDaysLabel([1, 2, 3, 4, 5, 6, 7])).toBe("Every day");
    expect(workDaysLabel([])).toBe("No days");
  });
});

describe("metadata", () => {
  test("every badge and title has metadata", () => {
    for (const b of BADGE_ORDER) expect(BADGES[b].name.length).toBeGreaterThan(0);
    for (const t of TITLE_ORDER) expect(TITLES[t].emoji.length).toBeGreaterThan(0);
    expect(Object.keys(BADGES).length).toBe(BADGE_ORDER.length);
    for (const p of PERIODS) expect(PERIOD_LABELS[p]).toBeTruthy();
  });
  test("friendlyError", () => {
    expect(friendlyError({ code: "edit_limit" })).toContain("2 manual fixes");
    expect(friendlyError(new Error("P0001: overlap"))).toContain("overlaps");
    expect(friendlyError("boom")).toContain("Something went wrong");
  });
});

describe("sortLeaderboard", () => {
  const row = (id: string, o: Partial<{ rank: number; points: number; seconds: number; avg_in_minutes: number | null; avg_out_minutes: number | null; streak: number }>) => ({
    id,
    rank: 1,
    points: 0,
    seconds: 0,
    avg_in_minutes: null,
    avg_out_minutes: null,
    streak: 0,
    ...o,
  });
  const rows = [
    row("a", { rank: 1, points: 100, seconds: 30000, avg_in_minutes: 540, avg_out_minutes: 1100, streak: 2 }),
    row("b", { rank: 2, points: 80, seconds: 36000, avg_in_minutes: 480, avg_out_minutes: null, streak: 5 }),
    row("c", { rank: 3, points: 10, seconds: 36000, avg_in_minutes: null, avg_out_minutes: 1200, streak: 5 }),
  ];
  test("points keeps server rank", () => {
    expect(sortLeaderboard(rows, "points").map((x) => [x.row.id, x.rank])).toEqual([["a", 1], ["b", 2], ["c", 3]]);
  });
  test("hours with shared rank", () => {
    expect(sortLeaderboard(rows, "hours").map((x) => [x.row.id, x.rank])).toEqual([["b", 1], ["c", 1], ["a", 3]]);
  });
  test("earliest in, nulls last", () => {
    expect(sortLeaderboard(rows, "in").map((x) => [x.row.id, x.rank])).toEqual([["b", 1], ["a", 2], ["c", null]]);
  });
  test("latest out, nulls last", () => {
    expect(sortLeaderboard(rows, "out").map((x) => [x.row.id, x.rank])).toEqual([["c", 1], ["a", 2], ["b", null]]);
  });
  test("streak", () => {
    expect(sortLeaderboard(rows, "streak").map((x) => x.row.id)).toEqual(["b", "c", "a"]);
  });
});
